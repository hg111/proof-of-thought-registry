import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";
import {
  checkRateLimit,
  getClientIp,
  isTeamTestAuthorized,
  verifyOwnerToken,
} from "@/lib/auth";
import { checkDiskForSeal } from "@/lib/storageGuard";
import { dbCountFreeEngravedIssued, dbMarkTrialPaid } from "@/lib/db";
import { issueSubmission } from "@/lib/issue";
import type { RecordClass } from "@/lib/records";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const isTeamTest = isTeamTestAuthorized(req);

  if (!isTeamTest && !config.freeTrialEnabled) {
    return NextResponse.json({ error: "Early Access is not currently enabled." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body?.id || "").trim();
    const token = String(body?.token || "").trim();
    const requestedClass = String(body?.recordClass || "").toUpperCase();

    if (!id || !token) {
      return NextResponse.json({ error: "Missing id or token." }, { status: 400 });
    }

    const auth = verifyOwnerToken(id, token);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const sub = auth.record;

    const rc = (requestedClass || sub.record_class || "GENESIS") as RecordClass;
    if (rc !== "GENESIS" && rc !== "MINTED" && rc !== "ENGRAVED") {
      return NextResponse.json({ error: "Invalid record class." }, { status: 400 });
    }

    // Allow idempotent redirect if already issued
    if (sub.status === "issued") {
      return NextResponse.json({
        url: `/success?id=${encodeURIComponent(sub.id)}&t=${encodeURIComponent(sub.access_token)}`,
      });
    }

    // Disk circuit breaker always applies (even in Team Test Mode)
    const diskCheck = checkDiskForSeal();
    if (!diskCheck.ok) {
      return NextResponse.json({ error: diskCheck.error }, { status: diskCheck.status });
    }

    if (!isTeamTest) {
      const clientIp = getClientIp(req);

      if (rc === "ENGRAVED") {
        const claimed = dbCountFreeEngravedIssued();
        if (claimed >= config.freeEngravedLimit) {
          return NextResponse.json(
            {
              error: `All ${config.freeEngravedLimit} free Founding Engraved spots have been claimed. Genesis & Minted remain free, or proceed with paid Engraved checkout ($99).`,
            },
            { status: 410 }
          );
        }

        const engravedRl = checkRateLimit(
          `trial-engraved:${clientIp}`,
          1,
          30 * 24 * 60 * 60 * 1000
        );
        if (!engravedRl.allowed) {
          return NextResponse.json(
            {
              error: "Limit of 1 free Founding Engraved certificate per user. Genesis and Minted remain free during Early Access.",
            },
            { status: 429, headers: { "Retry-After": String(engravedRl.retryAfterSec || 3600) } }
          );
        }
      } else {
        const rl = checkRateLimit(
          `trial:${clientIp}`,
          config.freeTrialDailyLimit,
          24 * 60 * 60 * 1000
        );
        if (!rl.allowed) {
          return NextResponse.json(
            { error: "Daily free trial limit reached. Please try again tomorrow." },
            { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 3600) } }
          );
        }
      }
    }

    // Reserve spot immediately; team_test records are excluded from the 100 cap
    dbMarkTrialPaid(sub.id, rc, isTeamTest);
    await issueSubmission(sub.id, rc);

    return NextResponse.json({
      url: `/success?id=${encodeURIComponent(sub.id)}&t=${encodeURIComponent(sub.access_token)}&animate=true`,
    });
  } catch (e: any) {
    console.error("[trial-issue] Error:", e);
    return NextResponse.json({ error: e?.message || "Failed to issue Early Access certificate." }, { status: 500 });
  }
}
