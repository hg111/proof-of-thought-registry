import fs from "fs";
import { config } from "@/lib/config";

export function isPaidRecord(sub: any): boolean {
  return Number(sub?.amount_cents || 0) > 0 && sub?.stripe_payment_intent !== "free_trial";
}

export function getChainUploadLimits(sub: any, isTeamTest: boolean = false): {
  isPaid: boolean;
  isTeamTest: boolean;
  maxFileBytes: number;
  maxFiles: number | null;
} {
  const teamBypass = isTeamTest || sub?.stripe_payment_intent === "team_test";
  if (teamBypass) {
    return {
      isPaid: true,
      isTeamTest: true,
      maxFileBytes: config.teamMaxArtifactBytes,
      maxFiles: null,
    };
  }
  const isPaid = isPaidRecord(sub);
  return {
    isPaid,
    isTeamTest: false,
    maxFileBytes: isPaid ? config.paidMaxArtifactBytes : config.freeMaxArtifactBytes,
    maxFiles: isPaid ? config.paidMaxArtifactsPerChain : config.freeMaxArtifactsPerChain,
  };
}

export function getDiskUsage(dirPath: string = config.dataDir): {
  totalBytes: number;
  freeBytes: number;
  usedPct: number;
} | null {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const stat = (fs as any).statfsSync?.(dirPath);
    if (!stat || !stat.blocks || !stat.bsize) return null;
    const totalBytes = Number(stat.blocks) * Number(stat.bsize);
    const availBlocks = Number(stat.bavail ?? stat.bfree ?? 0);
    const freeBytes = availBlocks * Number(stat.bsize);
    if (totalBytes <= 0) return null;
    const usedPct = Math.round(((totalBytes - freeBytes) / totalBytes) * 1000) / 10;
    return { totalBytes, freeBytes, usedPct };
  } catch {
    return null;
  }
}

export function checkDiskForUpload(isPaid: boolean): {
  ok: true;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const usage = getDiskUsage();
  if (!usage) return { ok: true };

  if (usage.usedPct >= config.diskHardLimitPct) {
    return {
      ok: false,
      status: 507,
      error: "Storage capacity is temporarily full. Please try again later or contact team.proofofthought@gmail.com.",
    };
  }
  if (!isPaid && usage.usedPct >= config.diskSoftLimitPct) {
    return {
      ok: false,
      status: 507,
      error: "Early Access file storage is temporarily full. Text sealing remains open — upgrade to a paid tier or contact us for high-capacity custody.",
    };
  }
  return { ok: true };
}

export function checkDiskForSeal(): {
  ok: true;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const usage = getDiskUsage();
  if (!usage) return { ok: true };

  if (usage.usedPct >= config.diskHardLimitPct) {
    return {
      ok: false,
      status: 507,
      error: "Registry storage is temporarily at capacity. Please try again later or contact team.proofofthought@gmail.com.",
    };
  }
  return { ok: true };
}
