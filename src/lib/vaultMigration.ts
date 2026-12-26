import fs from "fs";
import path from "path";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { isHashOnlyText } from "@/lib/hashOnly";
import {
  isVaultEncryptionEnabled,
  isEncryptedText,
  encryptVaultText,
  decryptVaultText,
  isEncryptedBuffer,
  encryptVaultBuffer,
  decryptVaultBuffer,
} from "@/lib/vaultCrypto";

const VAULT_SUBDIRS = ["custody", "pdf", "submissions", "artifacts"] as const;
const HEADER_PEEK_LEN = 36;
const MAX_ERRORS = 20;

export type VaultMigrationResult = {
  ok: boolean;
  dryRun: boolean;
  scope: string;
  db: {
    scanned: number;
    toEncrypt: number;
    encrypted: number;
    alreadyEncrypted: number;
    hashOnlySkipped: number;
    vacuumed: boolean;
    vacuumError?: string;
  };
  files: {
    scanned: number;
    toEncrypt: number;
    encrypted: number;
    alreadyEncrypted: number;
    failed: number;
    bytesEncrypted: number;
    errors: string[];
  };
};

type RawSubmissionIdRow = {
  id: string;
  pdf_object_key: string | null;
  receipt_pdf_key: string | null;
  chain_pdf_key: string | null;
};

type RawSubmissionTextRow = {
  id: string;
  canonical_text: string | null;
};

function resolveTargetSubmission(recordId: string): RawSubmissionIdRow | null {
  const db = getDb();
  const raw = String(recordId || "").trim();
  if (!raw) return null;

  if (raw.startsWith("R-")) {
    const num = parseInt(raw.slice(2), 10);
    if (Number.isFinite(num)) {
      const byReg = db
        .prepare(
          `SELECT id, pdf_object_key, receipt_pdf_key, chain_pdf_key FROM submissions WHERE registry_no = ?`
        )
        .get(num) as RawSubmissionIdRow | undefined;
      if (byReg) return byReg;
    }
  } else if (/^\d+$/.test(raw)) {
    const byNum = db
      .prepare(
        `SELECT id, pdf_object_key, receipt_pdf_key, chain_pdf_key FROM submissions WHERE registry_no = ?`
      )
      .get(parseInt(raw, 10)) as RawSubmissionIdRow | undefined;
    if (byNum) return byNum;
  }

  const byId = db
    .prepare(
      `SELECT id, pdf_object_key, receipt_pdf_key, chain_pdf_key FROM submissions WHERE id = ?`
    )
    .get(raw) as RawSubmissionIdRow | undefined;
  return byId ?? null;
}

function safeResolveVaultFile(keyOrPath: string | null | undefined, dataDir: string): string | null {
  let k = String(keyOrPath || "").trim();
  if (!k) return null;
  k = k.replace(/^data[\\/]/, "");

  const base = path.resolve(dataDir);
  const candidate = path.resolve(path.isAbsolute(k) ? k : path.join(base, k));
  if (!candidate.startsWith(base + path.sep)) return null;

  const rel = path.relative(base, candidate).replaceAll("\\", "/");
  const topDir = rel.split("/")[0];
  if (!VAULT_SUBDIRS.includes(topDir as (typeof VAULT_SUBDIRS)[number])) {
    return null;
  }

  return candidate;
}

function collectFilesRecursive(dirPath: string, out: Set<string>): void {
  if (!fs.existsSync(dirPath)) return;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const name = entry.name;
    if (name.startsWith(".") || name.endsWith(".enc.tmp")) continue;
    const full = path.join(dirPath, name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, out);
    } else if (entry.isFile()) {
      out.add(path.resolve(full));
    }
  }
}

function peekHeaderIsEncrypted(fullPath: string): boolean {
  const fd = fs.openSync(fullPath, "r");
  try {
    const head = Buffer.alloc(HEADER_PEEK_LEN);
    const bytesRead = fs.readSync(fd, head, 0, HEADER_PEEK_LEN, 0);
    if (bytesRead < HEADER_PEEK_LEN) return false;
    return isEncryptedBuffer(head);
  } finally {
    fs.closeSync(fd);
  }
}

export function migrateLegacyVaultToAes256(opts: {
  dryRun: boolean;
  recordId?: string | null;
}): VaultMigrationResult {
  if (!isVaultEncryptionEnabled()) {
    throw new Error("VAULT_ENCRYPTION_KEY is not configured.");
  }

  const dryRun = Boolean(opts.dryRun);
  const requestedId = String(opts.recordId || "").trim();
  const dataDir = path.resolve(config.dataDir);
  const db = getDb();

  let targetRow: RawSubmissionIdRow | null = null;
  if (requestedId) {
    targetRow = resolveTargetSubmission(requestedId);
    if (!targetRow) {
      throw new Error(`Submission not found: ${requestedId}`);
    }
  }
  const targetId = targetRow?.id ?? null;

  const dbStats: VaultMigrationResult["db"] = {
    scanned: 0,
    toEncrypt: 0,
    encrypted: 0,
    alreadyEncrypted: 0,
    hashOnlySkipped: 0,
    vacuumed: false,
  };

  const fileStats: VaultMigrationResult["files"] = {
    scanned: 0,
    toEncrypt: 0,
    encrypted: 0,
    alreadyEncrypted: 0,
    failed: 0,
    bytesEncrypted: 0,
    errors: [],
  };

  // --- Step A: SQLite submissions.canonical_text ---
  const rows = (
    targetId
      ? db.prepare(`SELECT id, canonical_text FROM submissions WHERE id = ?`).all(targetId)
      : db.prepare(`SELECT id, canonical_text FROM submissions`).all()
  ) as RawSubmissionTextRow[];

  const pendingDbUpdates: Array<{ id: string; encrypted: string }> = [];

  for (const row of rows) {
    dbStats.scanned += 1;
    const rawText = row.canonical_text;

    if (!rawText || isHashOnlyText(rawText)) {
      dbStats.hashOnlySkipped += 1;
      continue;
    }

    if (isEncryptedText(rawText)) {
      dbStats.alreadyEncrypted += 1;
      continue;
    }

    if (dryRun) {
      dbStats.toEncrypt += 1;
      continue;
    }

    const enc = encryptVaultText(rawText);
    if (!isEncryptedText(enc) || decryptVaultText(enc) !== rawText) {
      throw new Error(`Database encryption round-trip failed for submission ${row.id}`);
    }
    pendingDbUpdates.push({ id: row.id, encrypted: enc });
  }

  if (!dryRun && pendingDbUpdates.length > 0) {
    const updateStmt = db.prepare(`UPDATE submissions SET canonical_text = ? WHERE id = ?`);
    const applyBatch = db.transaction((items: Array<{ id: string; encrypted: string }>) => {
      for (const item of items) {
        updateStmt.run(item.encrypted, item.id);
      }
    });
    applyBatch(pendingDbUpdates);
    dbStats.encrypted = pendingDbUpdates.length;
  }

  // --- Step B: Vault files under dataDir (strictly custody/, pdf/, submissions/, artifacts/) ---
  const targetFiles = new Set<string>();

  if (targetId && targetRow) {
    const candidates = [
      path.join(dataDir, "custody", `${targetId}.txt`),
      path.join(dataDir, "pdf", `${targetId}.pdf`),
      safeResolveVaultFile(targetRow.pdf_object_key, dataDir),
      safeResolveVaultFile(targetRow.receipt_pdf_key, dataDir),
      safeResolveVaultFile(targetRow.chain_pdf_key, dataDir),
    ];

    for (const candidate of candidates) {
      if (!candidate) continue;
      const base = path.basename(candidate);
      if (base.startsWith(".") || base.endsWith(".enc.tmp")) continue;
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        targetFiles.add(path.resolve(candidate));
      }
    }

    collectFilesRecursive(path.join(dataDir, "submissions", targetId), targetFiles);
    collectFilesRecursive(path.join(dataDir, "artifacts", targetId), targetFiles);
  } else {
    for (const subDir of VAULT_SUBDIRS) {
      collectFilesRecursive(path.join(dataDir, subDir), targetFiles);
    }
  }

  for (const fullPath of Array.from(targetFiles).sort()) {
    fileStats.scanned += 1;
    const tmpPath = `${fullPath}.enc.tmp`;
    try {
      if (peekHeaderIsEncrypted(fullPath)) {
        fileStats.alreadyEncrypted += 1;
        continue;
      }

      if (dryRun) {
        fileStats.toEncrypt += 1;
        continue;
      }

      const plain = fs.readFileSync(fullPath);
      const enc = encryptVaultBuffer(plain);
      if (!isEncryptedBuffer(enc) || !decryptVaultBuffer(enc).equals(plain)) {
        throw new Error("Round-trip verification failed");
      }

      fs.writeFileSync(tmpPath, enc);
      fs.renameSync(tmpPath, fullPath);

      fileStats.encrypted += 1;
      fileStats.bytesEncrypted += plain.length;
    } catch (err: any) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
      fileStats.failed += 1;
      if (fileStats.errors.length < MAX_ERRORS) {
        const rel = path.relative(dataDir, fullPath).replaceAll("\\", "/");
        fileStats.errors.push(`${rel}: ${err?.message || String(err)}`);
      }
    }
  }

  // --- Step C: Scrub freed SQLite plaintext pages ---
  if (!dryRun && dbStats.encrypted > 0) {
    try {
      db.pragma("wal_checkpoint(TRUNCATE)");
      db.exec("VACUUM");
      dbStats.vacuumed = true;
    } catch (err: any) {
      dbStats.vacuumed = false;
      dbStats.vacuumError = err?.message || String(err);
    }
  }

  return {
    ok: fileStats.failed === 0,
    dryRun,
    scope: targetId || "all",
    db: dbStats,
    files: fileStats,
  };
}
