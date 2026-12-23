import crypto from "crypto";
import { config } from "@/lib/config";
import { dbGetSubmission, dbMarkIssued, formatRegistryNo } from "@/lib/db";
import { writeCustodyText, writePdf, writeSealPng } from "@/lib/custody";
import { buildCertificatePdf } from "@/lib/pdf";
import type { RecordClass } from "@/lib/records";
import { generateSealPng, toSealDate } from "@/lib/seal";
import { isHashOnlyText } from "@/lib/hashOnly";

export async function issueSubmission(subId: string, recordClassOverride?: RecordClass) {
  const sub = dbGetSubmission(subId);
  if (!sub) {
    throw new Error(`Submission not found: ${subId}`);
  }

  // Idempotent guard: skip if already issued with a persisted PDF key
  if (sub.status === "issued" && (sub as any).pdf_object_key) {
    return { alreadyIssued: true, issuedAtUtc: sub.issued_at };
  }

  const incomingRecordClass = recordClassOverride ?? sub.record_class;

  // Preserve canonical custody text (skip for zero-upload Offline Vault records)
  if (!isHashOnlyText(sub.canonical_text)) {
    writeCustodyText(sub.id, sub.canonical_text);
  }

  // Issuance metadata
  const issuedAtUtc = toSealDate(new Date().toISOString());
  const verificationUrl = `${config.appBaseUrl}/verify/${encodeURIComponent(sub.id)}`;

  // Ensure full 64-hex SHA-256 (no ellipses)
  const rawHash = String(sub.content_hash || "");
  const fullHash =
    rawHash.includes("...") || rawHash.length < 64
      ? crypto.createHash("sha256").update(String(sub.canonical_text || ""), "utf8").digest("hex")
      : rawHash;

  // Optional seal generation (MINTED + ENGRAVED)
  let sealObjectKey: string | null = null;
  let sealBytesForPdf: Buffer | null = null;

  if (incomingRecordClass === "MINTED" || incomingRecordClass === "ENGRAVED") {
    try {
      const registryNo = formatRegistryNo(sub.registry_no);
      const holderName = String(sub.holder_name || "");

      // Transparent seal for embedding in the PDF (600px micro-seal)
      sealBytesForPdf = await generateSealPng({
        certId: sub.id,
        issuedAtUtcIso: issuedAtUtc,
        variant: incomingRecordClass === "ENGRAVED" ? "ENGRAVED" : "MINTED",
        registryNo,
        contentHash: fullHash,
        verificationUrl,
        holderName,
        bg: "transparent",
        resize: 600,
      });

      // Stored seal on disk
      if (incomingRecordClass === "ENGRAVED") {
        const sealBytesWhite = await generateSealPng({
          certId: sub.id,
          issuedAtUtcIso: issuedAtUtc,
          variant: "ENGRAVED",
          registryNo,
          contentHash: fullHash,
          verificationUrl,
          holderName,
          bg: "white",
        });
        sealObjectKey = writeSealPng(sub.id, sealBytesWhite);
      } else {
        sealObjectKey = writeSealPng(sub.id, sealBytesForPdf);
      }
    } catch (sealErr: any) {
      console.error(`[issueSubmission] Seal generation failed for ${sub.id}:`, sealErr?.message || sealErr);
      sealBytesForPdf = null;
      sealObjectKey = null;
    }
  }

  // Build formal certificate PDF
  const pdfBytes = await buildCertificatePdf({
    id: sub.id,
    issuedAtUtc,
    title: sub.title,
    holderName: sub.holder_name,
    holderEmail: sub.holder_email,
    canonicalText: sub.canonical_text,
    contentHash: fullHash,
    registryNo: formatRegistryNo(sub.registry_no),
    verificationUrl,
    sealPngBytes: sealBytesForPdf,
  });

  const pdfObjectKey = writePdf(sub.id, pdfBytes);

  dbMarkIssued(sub.id, issuedAtUtc, pdfObjectKey, sealObjectKey);

  return { alreadyIssued: false, issuedAtUtc, pdfObjectKey, sealObjectKey };
}
