import { NextRequest, NextResponse } from "next/server";
import { isTeamTestAuthorized } from "@/lib/auth";
import { isVaultEncryptionEnabled } from "@/lib/vaultCrypto";
import { migrateLegacyVaultToAes256 } from "@/lib/vaultMigration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!isTeamTestAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isVaultEncryptionEnabled()) {
    return NextResponse.json(
      { error: "VAULT_ENCRYPTION_KEY is not configured." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const id = req.nextUrl.searchParams.get("id");
    const result = migrateLegacyVaultToAes256({ dryRun: true, recordId: id });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    const status = String(e?.message || "").startsWith("Submission not found:") ? 404 : 500;
    return NextResponse.json(
      { error: e?.message || "Dry-run audit failed." },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isTeamTestAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isVaultEncryptionEnabled()) {
    return NextResponse.json(
      { error: "VAULT_ENCRYPTION_KEY is not configured." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    let body: { dryRun?: boolean; id?: string } = {};
    const rawBody = await req.text();
    if (rawBody.trim().length > 0) {
      body = JSON.parse(rawBody);
    }

    const id = body?.id || req.nextUrl.searchParams.get("id");
    const dryRun = Boolean(body?.dryRun);
    const result = migrateLegacyVaultToAes256({ dryRun, recordId: id });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    const msg = e?.message || "Migration failed.";
    const status = msg.startsWith("Submission not found:") ? 404 : 500;
    return NextResponse.json(
      { error: msg },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
}
