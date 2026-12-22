import { NextRequest, NextResponse } from "next/server";
import { canonicalize } from "@/lib/canonicalize";
import { sha256Hex } from "@/lib/hash";
import { newCertificateId } from "@/lib/ids";
import { newAccessToken } from "@/lib/tokens";
import { dbCreateDraft } from "@/lib/db";
import { safeText, isProbablyEmail } from "@/lib/safety";
import { RecordClass, priceForRecordClass } from "@/lib/records";
import { config } from "@/lib/config";
import { checkRateLimit, getClientIp } from "@/lib/auth";
import { checkDiskForSeal } from "@/lib/storageGuard";


export const runtime = "nodejs";



export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(`draft:${getClientIp(req)}`, 30, 60 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many submissions. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 60) } }
      );
    }

    const diskCheck = checkDiskForSeal();
    if (!diskCheck.ok) {
      return NextResponse.json({ error: diskCheck.error }, { status: diskCheck.status });
    }

    const body = await req.json();

    const recordClass = (body?.recordClass as RecordClass) ?? "GENESIS";
    const amountCents = priceForRecordClass(recordClass);
    const currency = "usd";

    const title = safeText(body?.title ?? "", 160) || null;
    const holderName = safeText(body?.holderName ?? "", 120) || null;
    const holderEmailRaw = safeText(body?.holderEmail ?? "", 160);
    const holderEmail = holderEmailRaw ? (isProbablyEmail(holderEmailRaw) ? holderEmailRaw : null) : null;

    const rawText = String(body?.text ?? "");
    const canonicalText = canonicalize(rawText);
    if (!canonicalText.trim().length) {
      return NextResponse.json({ error: "Submission text is required." }, { status: 400 });
    }
    if (canonicalText.length > config.maxTextChars) {
      return NextResponse.json(
        { error: `Submission exceeds maximum length (${config.maxTextChars} characters).` },
        { status: 413 }
      );
    }
    const contentHash = sha256Hex(canonicalText);

    const id = newCertificateId();
    const token = newAccessToken();



    dbCreateDraft({
      id,
      title,
      holderName,
      holderEmail,
      canonicalText,
      contentHash,
      accessToken: token,
      amountCents,
      currency,
      recordClass,
      isPublic: !!body?.isPublic
    });

    return NextResponse.json({ id, token });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Error." }, { status: 400 });
  }
}
