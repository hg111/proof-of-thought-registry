import crypto from "crypto";
import type { NextRequest } from "next/server";
import { dbGetSubmission } from "@/lib/db";

function sha256Buffer(input: string): Buffer {
  return crypto.createHash("sha256").update(input, "utf8").digest();
}

function safeEqualString(a: string, b: string): boolean {
  const ha = sha256Buffer(a);
  const hb = sha256Buffer(b);
  return crypto.timingSafeEqual(ha, hb);
}

export function getOwnerToken(
  req: NextRequest,
  body?: Record<string, any> | null
): string | null {
  const token =
    req.headers.get("x-owner-token") ||
    req.headers.get("x-token") ||
    req.nextUrl.searchParams.get("t") ||
    req.nextUrl.searchParams.get("owner_token") ||
    body?.owner_token ||
    body?.t ||
    null;
  if (!token) return null;
  const trimmed = String(token).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function verifyOwnerToken(
  recordId: string,
  ownerToken: string | null | undefined
) {
  const sub = dbGetSubmission(String(recordId || ""));
  if (!sub) {
    return { ok: false as const, status: 404, error: "Record not found" };
  }
  const provided = ownerToken ? String(ownerToken).trim() : "";
  if (!provided || !sub.access_token) {
    return { ok: false as const, status: 403, error: "Unauthorized" };
  }
  if (!safeEqualString(String(sub.access_token), provided)) {
    return { ok: false as const, status: 403, error: "Unauthorized" };
  }
  return { ok: true as const, record: sub };
}

export const TEAM_TEST_COOKIE = "pot_team_test";

export function verifyAdminSecretValue(secret: string | null | undefined): boolean {
  const expected = String(process.env.ADMIN_SECRET || "").trim();
  if (!expected) return false;
  const provided = String(secret || "").trim();
  if (!provided) return false;
  return safeEqualString(expected, provided);
}

export function getTeamTestCookieValue(): string | null {
  const secret = String(process.env.ADMIN_SECRET || "").trim();
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update("pot_team_test_v1").digest("hex");
}

export function isAdminAuthorized(req: NextRequest): boolean {
  return verifyAdminSecretValue(req.headers.get("x-admin-secret"));
}

export function isTeamTestCookieValid(cookieValue: string | null | undefined): boolean {
  const expectedCookie = getTeamTestCookieValue();
  if (!expectedCookie) return false;
  const actualCookie = String(cookieValue || "").trim();
  if (!actualCookie) return false;
  return safeEqualString(expectedCookie, actualCookie);
}

export function isTeamTestAuthorized(req: NextRequest): boolean {
  if (isAdminAuthorized(req)) return true;
  return isTeamTestCookieValid(req.cookies.get(TEAM_TEST_COOKIE)?.value);
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

const rateLimitBuckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = rateLimitBuckets.get(key) || [];
  const pruned = existing.filter((ts) => ts > cutoff);

  if (pruned.length === 0) {
    rateLimitBuckets.delete(key);
  }

  if (pruned.length >= maxRequests) {
    rateLimitBuckets.set(key, pruned);
    const oldest = pruned[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  pruned.push(now);
  rateLimitBuckets.set(key, pruned);

  // Opportunistic cleanup to keep memory bounded
  if (rateLimitBuckets.size > 5000) {
    rateLimitBuckets.forEach((timestamps, k) => {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        rateLimitBuckets.delete(k);
      } else {
        rateLimitBuckets.set(k, kept);
      }
    });
  }

  return { allowed: true };
}

export function sanitizeRecordForClient(
  record: any,
  opts: { showSummary: boolean; revealedCanonicalText?: string | null }
) {
  return {
    id: record.id,
    registry_no: record.registry_no,
    created_at: record.created_at,
    issued_at: record.issued_at,
    status: record.status,
    title: record.title,
    holder_name: record.holder_name,
    content_hash: record.content_hash,
    record_class: record.record_class,
    verify_slug: record.verify_slug,
    is_public: record.is_public,
    unit_label: record.unit_label,
    nda_enabled: record.nda_enabled,
    nda_text: record.nda_text,
    pitch_text: record.pitch_text,
    summary_text: opts.showSummary ? record.summary_text : null,
    canonical_text: opts.revealedCanonicalText || undefined,
    content_text_masked: !opts.revealedCanonicalText,
  };
}
