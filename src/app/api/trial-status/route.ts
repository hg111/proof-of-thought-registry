import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";
import { isTeamTestAuthorized } from "@/lib/auth";
import { dbCountFreeEngravedIssued } from "@/lib/db";
import { isVaultEncryptionEnabled } from "@/lib/vaultCrypto";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const engravedCap = config.freeEngravedLimit;
    const engravedClaimed = dbCountFreeEngravedIssued();
    const engravedRemaining = Math.max(0, engravedCap - engravedClaimed);

    return NextResponse.json(
      {
        freeTrialEnabled: config.freeTrialEnabled,
        engravedCap,
        engravedClaimed,
        engravedRemaining,
        teamTestMode: isTeamTestAuthorized(req),
        encryptionAtRest: isVaultEncryptionEnabled(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    console.error("[trial-status] Error:", e);
    return NextResponse.json({ error: "Failed to load trial status" }, { status: 500 });
  }
}
