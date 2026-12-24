import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";
import { isTeamTestAuthorized } from "@/lib/auth";
import { dbGetAdminStats } from "@/lib/db";
import { getDiskUsage } from "@/lib/storageGuard";
import { isVaultEncryptionEnabled } from "@/lib/vaultCrypto";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!isTeamTestAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const stats = dbGetAdminStats();
    const disk = getDiskUsage();

    return NextResponse.json(
      {
        engraved: {
          cap: config.freeEngravedLimit,
          claimed: stats.freeEngravedClaimed,
          remaining: Math.max(0, config.freeEngravedLimit - stats.freeEngravedClaimed),
        },
        totals: {
          issued: stats.totalIssued,
          paid: stats.paidCount,
          freeTrial: stats.freeTrialCount,
          artifacts: stats.totalArtifacts,
          byClass: stats.byClass,
        },
        last24h: {
          issued: stats.last24hIssued,
        },
        teamTests: stats.teamTestCount,
        encryptionAtRest: isVaultEncryptionEnabled(),
        disk: disk
          ? {
              usedPct: disk.usedPct,
              freeMB: Math.round(disk.freeBytes / (1024 * 1024)),
              totalMB: Math.round(disk.totalBytes / (1024 * 1024)),
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    console.error("[admin/stats] Error:", e);
    return NextResponse.json({ error: "Failed to load stats" }, { status: 500 });
  }
}
