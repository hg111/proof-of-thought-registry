import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { newArtifactId, chainHash } from "@/lib/artifacts";
import {
  dbArtifactsForParent,
  dbLastArtifactForParent,
  dbInsertArtifact,
  dbSetChainPdfKey
} from "@/lib/db";
import { config } from "@/lib/config";
import { isTeamTestAuthorized, verifyOwnerToken } from "@/lib/auth";
import { checkDiskForUpload, getChainUploadLimits } from "@/lib/storageGuard";
import { writeChainPdf } from "@/lib/chainPdf";
import { buildArtifactCertificatePdf } from "@/lib/pdf";
import { putArtifactFile, getArtifactPath } from "@/lib/artifactStorage";
import { isValidSha256Hex } from "@/lib/hashOnly";
import { Readable } from "stream";

export const maxDuration = 300; // 5 minutes for large uploads

function sanitizeFilename(raw: string): string {
  const base = path.basename(String(raw || "artifact.bin"));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned.length > 0 ? cleaned.slice(0, 120) : "artifact.bin";
}

function safeDecodeHeader(raw: string | null): string {
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function waitForDrain(stream: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      stream.off("drain", onDrain);
      stream.off("close", onClose);
      stream.off("error", onError);
    };
    const onDrain = () => { cleanup(); resolve(); };
    const onClose = () => { cleanup(); resolve(); };
    const onError = (err: Error) => { cleanup(); reject(err); };
    stream.once("drain", onDrain);
    stream.once("close", onClose);
    stream.once("error", onError);
  });
}

export async function POST(req: NextRequest) {
  const uploadMode = req.headers.get("x-upload-mode");

  // --- HASH-ONLY MODE (Offline Vault / Zero-Upload Chained Artifact) ---
  if (uploadMode === "hash-only") {
    try {
      const body = await req.json();
      const parentId = String(body?.parentId || "");
      const t = String(body?.token || req.headers.get("x-token") || req.headers.get("x-owner-token") || "");
      const normalizedHash = String(body?.clientHash || "").trim().toLowerCase();
      const filename = sanitizeFilename(String(body?.filename || "offline-artifact"));
      const mimeType =
        String(body?.mimeType || "application/octet-stream").replace(/[^\x20-\x7E]/g, "") ||
        "application/octet-stream";
      const sizeBytes = Number.isFinite(Number(body?.sizeBytes)) ? Math.max(0, Math.floor(Number(body.sizeBytes))) : 0;
      const thoughtCaption = body?.thoughtCaption ? String(body.thoughtCaption).slice(0, 240) : null;

      if (!parentId) {
        return NextResponse.json({ error: "Missing parentId" }, { status: 400 });
      }
      if (!isValidSha256Hex(normalizedHash)) {
        return NextResponse.json(
          { error: "A valid 64-character SHA-256 hex hash is required for Offline Vault (Zero-Upload) mode." },
          { status: 400 }
        );
      }

      const auth = verifyOwnerToken(parentId, t);
      if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      const parent = auth.record;
      const isDev = process.env.NODE_ENV === "development";
      if ((parent.status !== "issued" && parent.status !== "paid") && !isDev) {
        return NextResponse.json({ error: "Parent not valid" }, { status: 400 });
      }

      const isTeamTest = isTeamTestAuthorized(req);
      const { isPaid, maxFiles } = getChainUploadLimits(parent, isTeamTest);
      const diskCheck = checkDiskForUpload(isPaid);
      if (!diskCheck.ok) {
        return NextResponse.json({ error: diskCheck.error }, { status: diskCheck.status });
      }
      if (maxFiles !== null) {
        const existingCount = dbArtifactsForParent(parentId).length;
        if (existingCount >= maxFiles) {
          return NextResponse.json(
            {
              error: isPaid
                ? `Chain page limit reached (${maxFiles} pages per chain). Contact team.proofofthought@gmail.com for expanded custody.`
                : `Early Access limit reached (${maxFiles} pages per chain). Upgrade to a paid tier or contact us for expanded custody.`,
            },
            { status: 403 }
          );
        }
      }

      const artifactId = newArtifactId();
      const last = dbLastArtifactForParent(parentId);
      const prev = last?.chain_hash || parent.content_hash;
      const ch = chainHash(prev, normalizedHash);
      const issuedAtUtc = new Date().toISOString();
      const verifyUrl = `${config.appBaseUrl}/verify/${parentId}`;

      const receipt = await buildArtifactCertificatePdf({
        id: artifactId,
        parentCertificateId: parentId,
        issuedAtUtc,
        registryNo: parent.registry_no ? String(parent.registry_no) : null,
        originalFilename: filename,
        mimeType,
        sizeBytes,
        contentHash: normalizedHash,
        chainHash: ch,
        fileBuffer: undefined,
        caption: thoughtCaption,
        verificationUrl: verifyUrl,
      });

      const receiptPath = putArtifactFile(parentId, artifactId, "receipt.pdf", receipt);

      dbInsertArtifact({
        id: artifactId,
        parent_certificate_id: parentId,
        artifact_type: "hash-only",
        original_filename: filename,
        canonical_hash: normalizedHash,
        chain_hash: ch,
        issued_at: issuedAtUtc,
        storage_key: "hash-only",
        receipt_pdf_key: receiptPath,
        thought_caption: thoughtCaption,
        mime_type: mimeType,
        size_bytes: sizeBytes,
      });

      if (parent.status === "issued") {
        try {
          const chainKey = await writeChainPdf(parentId);
          dbSetChainPdfKey(parentId, chainKey);
        } catch (e) {
          console.error("Chain update failed", e);
        }
      }

      return NextResponse.json({ success: true, redirect: `/success?id=${parentId}&t=${t}` });
    } catch (e: any) {
      console.error("Hash-only artifact error:", e);
      return NextResponse.json({ error: e?.message || "Hash-only sealing failed." }, { status: 500 });
    }
  }

  // --- RAW STREAMING MODE (For Large Files) ---
  if (uploadMode === "raw") {
    let activeStream: fs.WriteStream | null = null;
    let activeFilePath: string | null = null;
    try {
      const parentId = req.headers.get("x-parent-id");
      const filename = sanitizeFilename(safeDecodeHeader(req.headers.get("x-filename")) || "unknown");
      const mimeType = req.headers.get("x-mimetype") || "application/octet-stream";
      const fileSize = parseInt(req.headers.get("x-size") || "0", 10);
      const rawCaption = req.headers.get("x-caption");
      const thoughtCaption = rawCaption ? safeDecodeHeader(rawCaption) : null;
      const t = req.headers.get("x-token") || req.headers.get("x-owner-token") || "";

      if (!parentId || !req.body) {
        return NextResponse.json({ error: "Missing parentId or body" }, { status: 400 });
      }

      const auth = verifyOwnerToken(parentId, t);
      if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      const parent = auth.record;
      const isDev = process.env.NODE_ENV === "development";
      if ((parent.status !== "issued" && parent.status !== "paid") && !isDev) {
        return NextResponse.json({ error: "Parent not valid" }, { status: 400 });
      }

      const isTeamTest = isTeamTestAuthorized(req);
      const { isPaid, maxFileBytes, maxFiles } = getChainUploadLimits(parent, isTeamTest);
      const maxFileMb = Math.round(maxFileBytes / (1024 * 1024));
      const diskCheck = checkDiskForUpload(isPaid);
      if (!diskCheck.ok) {
        return NextResponse.json({ error: diskCheck.error }, { status: diskCheck.status });
      }
      if (maxFiles !== null) {
        const existingCount = dbArtifactsForParent(parentId).length;
        if (existingCount >= maxFiles) {
          return NextResponse.json(
            {
              error: isPaid
                ? `Chain file limit reached (${maxFiles} files per chain). Contact team.proofofthought@gmail.com for expanded custody.`
                : `Early Access limit reached (${maxFiles} files per chain). Upgrade to a paid tier or contact us for expanded custody.`,
            },
            { status: 403 }
          );
        }
      }

      if (Number.isFinite(fileSize) && fileSize > maxFileBytes) {
        return NextResponse.json(
          {
            error: isPaid
              ? `File exceeds maximum allowed size (${maxFileMb} MB per file).`
              : `File exceeds the Early Access limit (${maxFileMb} MB per file). Compress the file, or upgrade to a paid tier for up to 15 MB per file.`,
          },
          { status: 413 }
        );
      }

      // Prepare Streams
      const artifactId = newArtifactId();
      const { full: filePath, key: storageKey } = getArtifactPath(parentId, artifactId, filename);

      const fileStream = fs.createWriteStream(filePath);
      activeStream = fileStream;
      activeFilePath = filePath;
      const hasher = crypto.createHash("sha256");
      let bytesWritten = 0;

      // Stream Processing (Low Memory)
      // @ts-ignore - Readable.fromWeb matches NextRequest body types mostly
      const webStream = Readable.fromWeb(req.body as any);

      for await (const chunk of webStream) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytesWritten += buf.length;
        if (bytesWritten > maxFileBytes) {
          fileStream.destroy();
          try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch { }
          activeStream = null;
          activeFilePath = null;
          return NextResponse.json(
            {
              error: isPaid
                ? `File exceeds maximum allowed size (${maxFileMb} MB per file).`
                : `File exceeds the Early Access limit (${maxFileMb} MB per file). Compress the file, or upgrade to a paid tier for up to 15 MB per file.`,
            },
            { status: 413 }
          );
        }
        hasher.update(buf);
        if (!fileStream.write(buf)) {
          await waitForDrain(fileStream);
        }
      }
      await new Promise<void>((resolve, reject) => {
        fileStream.once("finish", () => resolve());
        fileStream.once("error", (err) => reject(err));
        fileStream.end();
      });
      activeStream = null;
      activeFilePath = null;

      const canonicalHash = hasher.digest("hex");

      // Chain Hash
      const last = dbLastArtifactForParent(parentId);
      const prev = last?.chain_hash || parent.content_hash;
      const ch = chainHash(prev, canonicalHash);

      const verifyUrl = `${config.appBaseUrl}/verify/${parentId}`;

      // Logic: Restore thumbnail for small images (~10MB safety limit)
      let embedBuffer: Buffer | undefined = undefined;
      if (mimeType.startsWith("image/") && bytesWritten < 10 * 1024 * 1024) {
        try {
          embedBuffer = fs.readFileSync(filePath);
        } catch (e) { console.error("Failed to read image for thumb", e); }
      }

      // Generate Receipt (Embed if small image)
      const receipt = await buildArtifactCertificatePdf({
        id: artifactId,
        parentCertificateId: parentId,
        issuedAtUtc: new Date().toISOString(),
        registryNo: parent.registry_no ? String(parent.registry_no) : null,
        originalFilename: filename,
        mimeType: mimeType,
        sizeBytes: bytesWritten,
        contentHash: canonicalHash,
        chainHash: ch,
        fileBuffer: embedBuffer,
        caption: thoughtCaption,
        verificationUrl: verifyUrl,
      });

      const receiptPath = putArtifactFile(parentId, artifactId, "receipt.pdf", receipt);

      dbInsertArtifact({
        id: artifactId,
        parent_certificate_id: parentId,
        artifact_type: mimeType.startsWith("image/") ? "image" : "file",
        original_filename: filename,
        canonical_hash: canonicalHash,
        chain_hash: ch,
        issued_at: new Date().toISOString(),
        storage_key: storageKey,
        receipt_pdf_key: receiptPath,
        thought_caption: thoughtCaption,
        mime_type: mimeType,
        size_bytes: bytesWritten,
      });

      // Update Chain PDF
      if (parent.status === "issued") {
        try {
          const chainKey = await writeChainPdf(parentId);
          dbSetChainPdfKey(parentId, chainKey);
        } catch (e) { console.error("Chain update failed", e); }
      }

      return NextResponse.json({ success: true, redirect: `/success?id=${parentId}&t=${t}` });

    } catch (e: any) {
      if (activeStream) {
        try { activeStream.destroy(); } catch { }
      }
      if (activeFilePath) {
        try { if (fs.existsSync(activeFilePath)) fs.unlinkSync(activeFilePath); } catch { }
      }
      console.error("Streaming Upload Error:", e);
      return NextResponse.json({ error: e.message }, { status: 500 });
    }
  }

  // --- LEGACY MULTIPART MODE (Small Files) ---
  const form = await req.formData();
  const parentId = String(form.get("parentId") || "");
  const t = String(form.get("t") || req.headers.get("x-token") || req.headers.get("x-owner-token") || "");
  const file = form.get("file") as File | null;
  if (!parentId || !file) return NextResponse.json({ error: "missing" }, { status: 400 });

  const auth = verifyOwnerToken(parentId, t);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const parent = auth.record;
  const isDev = process.env.NODE_ENV === "development";
  if ((parent.status !== "issued" && parent.status !== "paid") && !isDev) {
    console.error(`Artifact Upload Failed: Parent ${parentId}, status=${parent?.status}`);
    return NextResponse.json({ error: "parent not issued" }, { status: 400 });
  }

  const isTeamTest = isTeamTestAuthorized(req);
  const { isPaid, maxFileBytes, maxFiles } = getChainUploadLimits(parent, isTeamTest);
  const maxFileMb = Math.round(maxFileBytes / (1024 * 1024));
  const diskCheck = checkDiskForUpload(isPaid);
  if (!diskCheck.ok) {
    return NextResponse.json({ error: diskCheck.error }, { status: diskCheck.status });
  }
  if (maxFiles !== null) {
    const existingCount = dbArtifactsForParent(parentId).length;
    if (existingCount >= maxFiles) {
      return NextResponse.json(
        {
          error: isPaid
            ? `Chain file limit reached (${maxFiles} files per chain). Contact team.proofofthought@gmail.com for expanded custody.`
            : `Early Access limit reached (${maxFiles} files per chain). Upgrade to a paid tier or contact us for expanded custody.`,
        },
        { status: 403 }
      );
    }
  }

  if (file.size > maxFileBytes) {
    return NextResponse.json(
      {
        error: isPaid
          ? `File exceeds maximum allowed size (${maxFileMb} MB per file).`
          : `File exceeds the Early Access limit (${maxFileMb} MB per file). Compress the file, or upgrade to a paid tier for up to 15 MB per file.`,
      },
      { status: 413 }
    );
  }

  const safeName = sanitizeFilename(file.name);
  const buf = Buffer.from(await file.arrayBuffer());

  // 1. Raw Hash (Universal Evidence)
  const canonicalHash = crypto.createHash("sha256").update(buf).digest("hex");

  const thoughtCaptionRaw = form.get("thoughtCaption");
  const thoughtCaption =
    thoughtCaptionRaw == null ? null : String(thoughtCaptionRaw).trim() || null;

  // 2. Chain Hash
  const last = dbLastArtifactForParent(parentId);
  const prev = last?.chain_hash || parent.content_hash;
  const ch = chainHash(prev, canonicalHash);

  const artifactId = newArtifactId();
  const origPath = putArtifactFile(parentId, artifactId, safeName, buf);

  const verifyUrl = `${config.appBaseUrl}/verify/${parentId}`;

  // 3. Generate Certificate (Universal)
  // OPTIMIZATION: Do not pass large buffers to PDF generator to save memory
  const shouldEmbed = file.size < 10 * 1024 * 1024; // 10MB limit for embedding/buffer passing

  const receipt = await buildArtifactCertificatePdf({
    id: artifactId,
    parentCertificateId: parentId,
    issuedAtUtc: new Date().toISOString(),
    registryNo: parent.registry_no ? String(parent.registry_no) : null,

    originalFilename: safeName,
    mimeType: file.type || "application/octet-stream",
    sizeBytes: file.size,
    contentHash: canonicalHash,
    chainHash: ch,

    fileBuffer: shouldEmbed ? buf : undefined, // For optional embedding
    caption: thoughtCaption,
    verificationUrl: verifyUrl,
  });

  const receiptPath = putArtifactFile(parentId, artifactId, "receipt.pdf", receipt);

  dbInsertArtifact({
    id: artifactId,
    parent_certificate_id: parentId,
    artifact_type: file.type?.startsWith("image/") ? "image" : "file", // simplifying for now
    original_filename: safeName,
    canonical_hash: canonicalHash,
    chain_hash: ch,
    issued_at: new Date().toISOString(),
    storage_key: origPath,
    receipt_pdf_key: receiptPath,
    thought_caption: thoughtCaption,
    mime_type: file.type || "application/octet-stream",
    size_bytes: file.size,
  });

  // 4. Update Chain PDF (Optional/Best Effort in Dev)
  if (parent.status === "issued") {
    try {
      const chainKey = await writeChainPdf(parentId);
      dbSetChainPdfKey(parentId, chainKey);
    } catch (e: any) {
      // In dev mode, missing PDF is expected if parent is draft
      if (isDev) {
        console.warn("[Dev Warning] Failed to update chain PDF (expected if draft):", e.message);
      } else {
        throw e; // Rethrow in prod
      }
    }
  }

  return NextResponse.redirect(
    `${config.appBaseUrl}/success?id=${encodeURIComponent(parentId)}&t=${encodeURIComponent(t)}`,
    { status: 303 }
  );
}