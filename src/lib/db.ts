import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { config } from "@/lib/config";
import type { RecordClass } from "@/lib/records";
import { encryptVaultText, decryptVaultText } from "@/lib/vaultCrypto";
import { isHashOnlyText } from "@/lib/hashOnly";

type SubmissionRow = {
  id: string;
  created_at: string;
  issued_at: string | null;
  status: string;
  title: string | null;
  holder_name: string | null;
  holder_email: string | null;
  canonical_text: string;
  content_hash: string;
  pdf_path: string | null;
  access_token: string;
  stripe_session_id: string | null;
  stripe_payment_intent: string | null;
  amount_cents: number;
  currency: string;
  registry_no: number | null;
  record_class: RecordClass;
  seal_object_key: string | null;
  verify_slug?: string | null;
  is_public: number; // 0 or 1
  unit_label: string;
  nda_enabled: number; // 0 or 1
  nda_text: string | null;
  pitch_text: string | null;
  summary_text: string | null;
};



const dbFile = path.join(config.dataDir, "registry.sqlite");

export function dbSetSealObjectKey(id: string, key: string) {
  getDb().prepare(`UPDATE submissions SET seal_object_key = ? WHERE id = ?`).run(key, id);
}

export function formatRegistryNo(n: number | null | undefined) {
  if (!n || n < 1) return "—";
  return `R-${String(n).padStart(16, "0")}`;
}



function ensure() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const db = new Database(dbFile);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      issued_at TEXT,
      status TEXT NOT NULL,
      title TEXT,
      holder_name TEXT,
      holder_email TEXT,
      canonical_text TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      pdf_object_key TEXT,
      access_token TEXT NOT NULL,
      stripe_session_id TEXT,
      stripe_payment_intent TEXT,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL,
      registry_no INTEGER,
      record_class TEXT DEFAULT 'GENESIS',
      seal_object_key TEXT,
      verify_slug TEXT,
      receipt_pdf_key TEXT,
      chain_pdf_key TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
    CREATE INDEX IF NOT EXISTS idx_submissions_stripe_session ON submissions(stripe_session_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_registry_no ON submissions(registry_no);
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY,
      parent_certificate_id TEXT NOT NULL,
      artifact_type TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      canonical_hash TEXT NOT NULL,
      chain_hash TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      receipt_pdf_key TEXT NOT NULL,
      thought_caption TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      FOREIGN KEY(parent_certificate_id) REFERENCES submissions(id)
    );

    CREATE INDEX IF NOT EXISTS idx_artifacts_parent ON artifacts(parent_certificate_id);
    CREATE INDEX IF NOT EXISTS idx_artifacts_issued_at ON artifacts(issued_at);
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_roots (
      day_utc TEXT PRIMARY KEY,
      root_hash TEXT NOT NULL,
      leaf_count INTEGER NOT NULL,
      computed_at TEXT NOT NULL,
      published_at TEXT,
      published_url TEXT,
      bitcoin_txid TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_daily_roots_computed_at ON daily_roots(computed_at);
  `);

  // Schema Migration for Anchoring Phase 1
  // We try/catch these individually because IF NOT EXISTS is not supported for ADD COLUMN in SQLite
  const migrationCols = [
    "ALTER TABLE daily_roots ADD COLUMN sequence_number INTEGER",
    "ALTER TABLE daily_roots ADD COLUMN batch_start_at TEXT",
    "ALTER TABLE daily_roots ADD COLUMN batch_end_at TEXT",
    "ALTER TABLE daily_roots ADD COLUMN payload_hex TEXT",
    "ALTER TABLE daily_roots ADD COLUMN status TEXT"
  ];
  for (const sql of migrationCols) {
    try { db.prepare(sql).run(); } catch (e) { /* ignore duplicate column error */ }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS public_chains(
    chain_id TEXT PRIMARY KEY,
    genesis_certificate_id TEXT UNIQUE NOT NULL,
    genesis_issued_at_utc TEXT,
    sealed_count INTEGER DEFAULT 1,
    last_seal_at_utc TEXT,
    custody_status TEXT DEFAULT 'Active',
    is_public INTEGER DEFAULT 0,
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
  );
    CREATE INDEX IF NOT EXISTS idx_public_chains_genesis ON public_chains(genesis_issued_at_utc);
    CREATE INDEX IF NOT EXISTS idx_public_chains_last_seal ON public_chains(last_seal_at_utc);
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS ledger_anchors(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sequence INTEGER, --Monotonic Anchor ID(v1 Protocol)
    window_start_utc TEXT,
    window_end_utc TEXT,
    records_committed INTEGER,
    root_hash_hex TEXT NOT NULL,
    network TEXT DEFAULT 'bitcoin',
    txid TEXT,
    explorer_url TEXT,
    status TEXT DEFAULT 'pending',
    created_at_utc TEXT NOT NULL
  );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS traction_signals(
    id TEXT PRIMARY KEY,
    record_id TEXT NOT NULL,
    type TEXT NOT NULL,
    responder_name TEXT,
    responder_role TEXT,
    val_bucket TEXT,
    val_exact TEXT,
    note TEXT,
    created_at TEXT NOT NULL
  );
    CREATE INDEX IF NOT EXISTS idx_traction_record ON traction_signals(record_id);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS traction_invites(
    token TEXT PRIMARY KEY,
    record_id TEXT NOT NULL,
    creator_name TEXT,
    role_label TEXT,
    is_used INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT,
    custom_title TEXT,
    custom_summary TEXT,
    recipient_name TEXT
  );
    CREATE INDEX IF NOT EXISTS idx_traction_invites_record ON traction_invites(record_id);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS access_tokens (
        id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL,
        token TEXT NOT NULL,
        label TEXT,
        expires_at INTEGER,
        created_at INTEGER,
        created_by TEXT,
        is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS access_logs (
        id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL,
        token_id TEXT,
        accessed_at INTEGER,
        ip_address TEXT,
        user_agent TEXT
    );
  `);

  // --- MIGRATION: fields on traction_invites ---
  const tiCols = db.prepare(`PRAGMA table_info(traction_invites)`).all() as Array<{ name: string }>;
  const tiColNames = new Set(tiCols.map(c => c.name));
  if (!tiColNames.has("custom_title")) db.exec(`ALTER TABLE traction_invites ADD COLUMN custom_title TEXT; `);
  if (!tiColNames.has("custom_summary")) db.exec(`ALTER TABLE traction_invites ADD COLUMN custom_summary TEXT; `);
  if (!tiColNames.has("recipient_name")) db.exec(`ALTER TABLE traction_invites ADD COLUMN recipient_name TEXT; `);

  // --- MIGRATION: access_tokens disclosure_type ---
  const atCols = db.prepare(`PRAGMA table_info(access_tokens)`).all() as Array<{ name: string }>;
  const atColNames = new Set(atCols.map(c => c.name));
  if (!atColNames.has("disclosure_type")) db.exec(`ALTER TABLE access_tokens ADD COLUMN disclosure_type TEXT DEFAULT 'full'; `);
  if (!atColNames.has("nda_accepted_at")) db.exec(`ALTER TABLE access_tokens ADD COLUMN nda_accepted_at INTEGER; `);

  // --- MIGRATION: registry_no and NDA on submissions ---
  const cols = db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>;
  const colNames = new Set(cols.map(c => c.name));

  if (!colNames.has("nda_enabled")) db.exec(`ALTER TABLE submissions ADD COLUMN nda_enabled INTEGER DEFAULT 0; `);
  if (!colNames.has("nda_text")) db.exec(`ALTER TABLE submissions ADD COLUMN nda_text TEXT; `);

  // --- MIGRATION: Tiered Content (Phase 12) ---
  if (!colNames.has("summary_text")) db.exec(`ALTER TABLE submissions ADD COLUMN summary_text TEXT; `);
  if (!colNames.has("pitch_text")) db.exec(`ALTER TABLE submissions ADD COLUMN pitch_text TEXT; `);

  // --- MIGRATION: sequence on ledger_anchors ---
  const laCols = db.prepare(`PRAGMA table_info(ledger_anchors)`).all() as Array<{ name: string }>;
  const laHasSequence = laCols.some(c => c.name === "sequence");
  if (!laHasSequence) {
    db.prepare(`ALTER TABLE ledger_anchors ADD COLUMN sequence INTEGER`).run();
  }

  // --- MIGRATION: thought_caption on artifacts ---
  const aCols = db.prepare(`PRAGMA table_info(artifacts)`).all() as Array<{ name: string }>;
  const hasThoughtCaption = aCols.some(c => c.name === "thought_caption");

  if (!hasThoughtCaption) {
    db.exec(`ALTER TABLE artifacts ADD COLUMN thought_caption TEXT; `);
  }

  const hasMimeType = aCols.some(c => c.name === "mime_type");
  if (!hasMimeType) {
    db.exec(`ALTER TABLE artifacts ADD COLUMN mime_type TEXT; `);
    db.exec(`ALTER TABLE artifacts ADD COLUMN size_bytes INTEGER; `);
  }

  if (!colNames.has("registry_no")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN registry_no INTEGER; `);

    // Backfill existing rows in created_at order (stable enough for MVP)
    const rows = db.prepare(`SELECT id FROM submissions ORDER BY created_at ASC`).all() as Array<{ id: string }>;
    const upd = db.prepare(`UPDATE submissions SET registry_no = ? WHERE id = ? `);
    rows.forEach((r, i) => upd.run(i + 1, r.id));

    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_registry_no ON submissions(registry_no); `);
  }

  // --- COMPREHENSIVE MIGRATIONS ---
  if (!colNames.has("record_class")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN record_class TEXT DEFAULT 'GENESIS'; `);
  }
  if (!colNames.has("pdf_object_key")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN pdf_object_key TEXT; `);
  }
  if (!colNames.has("seal_object_key")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN seal_object_key TEXT; `);
  }
  if (!colNames.has("verify_slug")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN verify_slug TEXT; `);
    db.exec(`UPDATE submissions SET verify_slug = id WHERE verify_slug IS NULL; `);
  }
  if (!colNames.has("receipt_pdf_key")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN receipt_pdf_key TEXT; `);
  }
  if (!colNames.has("chain_pdf_key")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN chain_pdf_key TEXT; `);
  }
  if (!colNames.has("is_public")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN is_public INTEGER DEFAULT 0; `);
  }
  if (!colNames.has("unit_label")) {
    db.exec(`ALTER TABLE submissions ADD COLUMN unit_label TEXT DEFAULT 'PAGE'; `);
  }

  return db;
}



let _db: Database.Database | null = null;

export function getDb() {
  if (!_db) {
    _db = ensure();
  }
  return _db;
}

export function dbCreateDraft(args: {
  id: string;
  title: string | null;
  holderName: string | null;
  holderEmail: string | null;
  canonicalText: string;
  contentHash: string;
  accessToken: string;
  amountCents: number;
  currency: string;
  recordClass?: RecordClass;
  isPublic?: boolean;
}) {
  const db = getDb();
  const next = getDb().prepare(`SELECT COALESCE(MAX(registry_no), 0) + 1 AS n FROM submissions`).get() as { n: number };
  const registryNo = next.n;
  const now = new Date().toISOString();
  const stmt = getDb().prepare(`
INSERT INTO submissions(
    id,
    registry_no,
    created_at,
    issued_at,
    status,
    record_class,
    title,
    holder_name,
    holder_email,
    canonical_text,
    content_hash,
    pdf_object_key,
    seal_object_key,
    verify_slug,
    access_token,
    stripe_session_id,
    stripe_payment_intent,
    amount_cents,
    currency,
    is_public
  ) VALUES(
    @id,
    @registry_no,
    @created_at,
    NULL,
    'draft',
    @record_class,
    @title,
    @holder_name,
    @holder_email,
    @canonical_text,
    @content_hash,
    NULL,
    NULL,
    @verify_slug,
    @access_token,
    NULL,
    NULL,
    @amount_cents,
    @currency,
    @is_public
  );
  `);

  stmt.run({
    id: args.id,
    registry_no: registryNo,
    record_class: args.recordClass ?? "GENESIS",
    created_at: now,
    title: args.title,
    holder_name: args.holderName,
    holder_email: args.holderEmail,
    canonical_text: isHashOnlyText(args.canonicalText)
      ? args.canonicalText
      : encryptVaultText(args.canonicalText),
    content_hash: args.contentHash,
    verify_slug: args.id,
    access_token: args.accessToken,
    amount_cents: args.amountCents,
    currency: args.currency,
    is_public: args.isPublic ? 1 : 0
  });
}

export function dbSetStripeSession(id: string, stripeSessionId: string) {
  getDb().prepare(`UPDATE submissions SET stripe_session_id = ? WHERE id = ? `).run(stripeSessionId, id);
}

export function dbMarkPaidBySession(
  stripeSessionId: string,
  paymentIntent: string,
  recordClass: RecordClass
) {
  getDb().prepare(
    `UPDATE submissions
       SET status = 'paid',
    stripe_payment_intent = ?,
    record_class = ?
      WHERE stripe_session_id = ? `
  ).run(paymentIntent, recordClass, stripeSessionId);
}

export function dbMarkTrialPaid(
  id: string,
  recordClass: RecordClass,
  isTeamTest: boolean = false
) {
  const intent = isTeamTest ? "team_test" : "free_trial";
  getDb().prepare(
    `UPDATE submissions
       SET status = 'paid',
    amount_cents = 0,
    record_class = ?,
    stripe_payment_intent = ?
      WHERE id = ? AND status = 'draft'`
  ).run(recordClass, intent, id);
}

export function dbCountFreeEngravedIssued(): number {
  const row = getDb().prepare(
    `SELECT COUNT(*) AS c FROM submissions
      WHERE record_class = 'ENGRAVED'
        AND stripe_payment_intent = 'free_trial'
        AND status IN ('paid', 'issued')`
  ).get() as { c: number } | undefined;
  return Number(row?.c || 0);
}

export function dbGetAdminStats() {
  const db = getDb();
  const freeEngravedClaimed = dbCountFreeEngravedIssued();

  const teamTestCount = Number(
    (db.prepare(
      `SELECT COUNT(*) AS c FROM submissions
        WHERE stripe_payment_intent = 'team_test'
          AND status IN ('paid', 'issued')`
    ).get() as { c: number } | undefined)?.c || 0
  );

  const totalIssued = Number(
    (db.prepare(
      `SELECT COUNT(*) AS c FROM submissions WHERE status = 'issued'`
    ).get() as { c: number } | undefined)?.c || 0
  );

  const classRows = db.prepare(
    `SELECT record_class, COUNT(*) AS c FROM submissions
      WHERE status IN ('paid', 'issued')
        AND COALESCE(stripe_payment_intent, '') != 'team_test'
      GROUP BY record_class`
  ).all() as Array<{ record_class: string; c: number }>;

  const byClass = { GENESIS: 0, MINTED: 0, ENGRAVED: 0 };
  for (const r of classRows) {
    const key = String(r.record_class || "").toUpperCase();
    if (key === "GENESIS" || key === "MINTED" || key === "ENGRAVED") {
      byClass[key] = Number(r.c || 0);
    }
  }

  const paidCount = Number(
    (db.prepare(
      `SELECT COUNT(*) AS c FROM submissions
        WHERE amount_cents > 0 AND status IN ('paid', 'issued')`
    ).get() as { c: number } | undefined)?.c || 0
  );

  const freeTrialCount = Number(
    (db.prepare(
      `SELECT COUNT(*) AS c FROM submissions
        WHERE stripe_payment_intent = 'free_trial' AND status IN ('paid', 'issued')`
    ).get() as { c: number } | undefined)?.c || 0
  );

  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const last24hIssued = Number(
    (db.prepare(
      `SELECT COUNT(*) AS c FROM submissions
        WHERE status IN ('paid', 'issued')
          AND COALESCE(stripe_payment_intent, '') != 'team_test'
          AND created_at >= ?`
    ).get(cutoffIso) as { c: number } | undefined)?.c || 0
  );

  const totalArtifacts = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM artifacts`).get() as { c: number } | undefined)?.c || 0
  );

  return {
    freeEngravedClaimed,
    teamTestCount,
    totalIssued,
    byClass,
    paidCount,
    freeTrialCount,
    last24hIssued,
    totalArtifacts,
  };
}

export function dbMarkIssued(
  id: string,
  issuedAtUtc: string,
  pdfObjectKey: string,
  sealObjectKey?: string | null,
  receiptPdfKey?: string | null
) {
  getDb().prepare(`
    UPDATE submissions
    SET status = 'issued',
    issued_at = @issued_at,
    pdf_object_key = @pdf_object_key,
    seal_object_key = @seal_object_key,
    receipt_pdf_key = COALESCE(@receipt_pdf_key, @pdf_object_key)
    WHERE id = @id
    `).run({
    id,
    issued_at: issuedAtUtc,
    pdf_object_key: pdfObjectKey,
    seal_object_key: sealObjectKey ?? null,
    receipt_pdf_key: receiptPdfKey ?? null,
  });

  // Update public index
  dbUpdatePublicChainIndex(id);
}

export function dbSetTieredContent(id: string, pitchText: string | null, summaryText: string | null) {
  getDb().prepare(`
    UPDATE submissions
    SET pitch_text = ?, summary_text = ?
    WHERE id = ?
  `).run(pitchText, summaryText, id);
}

function decryptSubmissionRow(row: SubmissionRow | undefined): SubmissionRow | null {
  if (!row) return null;
  if (typeof row.canonical_text === "string") {
    return { ...row, canonical_text: decryptVaultText(row.canonical_text) };
  }
  return row;
}

export function dbGetSubmission(idOrRegistry: string): SubmissionRow | null {
  // 1. Try Registry Number format (R-000... or raw digits)
  if (idOrRegistry.toString().startsWith('R-')) {
    const num = parseInt(idOrRegistry.replace('R-', ''), 10);
    const row = getDb().prepare(`SELECT * FROM submissions WHERE registry_no = ? `).get(num) as SubmissionRow | undefined;
    if (row) return decryptSubmissionRow(row);
  }

  if (/^\d+$/.test(idOrRegistry)) {
    const row = getDb().prepare(`SELECT * FROM submissions WHERE registry_no = ? `).get(idOrRegistry) as SubmissionRow | undefined;
    if (row) return decryptSubmissionRow(row);
  }

  // 2. Fallback to UUID
  const row = getDb().prepare(`SELECT * FROM submissions WHERE id = ? `).get(idOrRegistry) as SubmissionRow | undefined;
  return decryptSubmissionRow(row);
}

export function dbGetByStripeSession(stripeSessionId: string): SubmissionRow | null {
  const row = getDb().prepare(`SELECT * FROM submissions WHERE stripe_session_id = ? `).get(stripeSessionId) as SubmissionRow | undefined;
  return decryptSubmissionRow(row);
}

// --- MVP-2 Sealed Artifacts ---

export type ArtifactRow = {
  id: string;
  parent_certificate_id: string;
  artifact_type: string;
  original_filename: string;
  canonical_hash: string;
  chain_hash: string;
  issued_at: string;
  storage_key: string;
  receipt_pdf_key: string;
  thought_caption: string | null;
  mime_type: string | null;
  size_bytes: number | null;
};

export function dbLastArtifactForParent(parentId: string): ArtifactRow | null {
  const row = getDb().prepare(`
    SELECT * FROM artifacts
    WHERE parent_certificate_id = ?
    ORDER BY issued_at DESC
    LIMIT 1
    `).get(parentId) as ArtifactRow | undefined;

  return row ?? null;
}

export function dbInsertArtifact(a: ArtifactRow) {
  getDb().prepare(`
    INSERT INTO artifacts(
      id, parent_certificate_id, artifact_type, original_filename,
      canonical_hash, chain_hash, issued_at, storage_key, receipt_pdf_key,
      thought_caption, mime_type, size_bytes
    ) VALUES(
      @id, @parent_certificate_id, @artifact_type, @original_filename,
      @canonical_hash, @chain_hash, @issued_at, @storage_key, @receipt_pdf_key,
      @thought_caption, @mime_type, @size_bytes
    )
      `).run({
    ...a,
    thought_caption: a.thought_caption ?? null,
    mime_type: a.mime_type ?? null,
    size_bytes: a.size_bytes ?? null
  });

  // Update public index
  dbUpdatePublicChainIndex(a.parent_certificate_id);
}

export function dbArtifactsForParent(parentId: string): ArtifactRow[] {
  const rows = getDb().prepare(`
  SELECT * FROM artifacts
    WHERE parent_certificate_id = ?
    ORDER BY issued_at ASC
  `).all(parentId) as ArtifactRow[];

  return rows ?? [];
}

export function dbGetArtifact(id: string): ArtifactRow | null {
  const row = getDb().prepare(`SELECT * FROM artifacts WHERE id = ? `).get(id) as ArtifactRow | undefined;
  return row ?? null;
}

export function dbArtifactById(id: string): ArtifactRow | null {
  const row = getDb()
    .prepare(`SELECT * FROM artifacts WHERE id = ? `)
    .get(id) as ArtifactRow | undefined;

  return row ?? null;
}
export type DailyRootRow = {
  day_utc: string;
  root_hash: string;
  leaf_count: number;
  computed_at: string;
  published_at: string | null;
  published_url: string | null;
  bitcoin_txid: string | null;
};

export function dbGetDailyRoot(dayUtc: string): DailyRootRow | null {
  const row = getDb().prepare(`SELECT * FROM daily_roots WHERE day_utc = ? `).get(dayUtc) as DailyRootRow | undefined;
  return row ?? null;
}

export function dbUpsertDailyRoot(r: {
  day_utc: string;
  root_hash: string;
  leaf_count: number;
  computed_at: string;
}) {
  getDb().prepare(`
    INSERT INTO daily_roots(day_utc, root_hash, leaf_count, computed_at)
  VALUES(?, ?, ?, ?)
    ON CONFLICT(day_utc) DO UPDATE SET
  root_hash = excluded.root_hash,
    leaf_count = excluded.leaf_count,
    computed_at = excluded.computed_at
      `).run(r.day_utc, r.root_hash, r.leaf_count, r.computed_at);
}

export function dbMarkDailyRootPublished(dayUtc: string, publishedUrl: string) {
  getDb().prepare(`
    UPDATE daily_roots
    SET published_at = ?, published_url = ?
    WHERE day_utc = ?
      `).run(new Date().toISOString(), publishedUrl, dayUtc);
}

export function dbSetReceiptPdfKey(submissionId: string, receiptPdfKey: string) {
  getDb().prepare(`
    UPDATE submissions
    SET receipt_pdf_key = ?
    WHERE id = ?
      `).run(receiptPdfKey, submissionId);
}

export function dbSetChainPdfKey(submissionId: string, chainPdfKey: string) {
  getDb().prepare(`
    UPDATE submissions
    SET chain_pdf_key = ?
    WHERE id = ?
      `).run(chainPdfKey, submissionId);
}

export function dbSetUnitLabel(id: string, label: string) {
  getDb().prepare(`UPDATE submissions SET unit_label = ? WHERE id = ? `).run(label, id);
}

export type PublicChainRow = {
  chain_id: string;
  genesis_certificate_id: string;
  genesis_issued_at_utc: string | null;
  sealed_count: number;
  last_seal_at_utc: string | null;
  custody_status: string;
  is_public: number;
  created_at_utc: string;
  updated_at_utc: string;
};

export type LedgerAnchorRow = {
  id: number;
  window_start_utc: string | null;
  window_end_utc: string | null;
  records_committed: number | null;
  root_hash_hex: string;
  network: string;
  txid: string | null;
  explorer_url: string | null;
  status: string;
  created_at_utc: string;
};

export function dbGetPublicChains(args: {
  page: number;
  limit: number;
  sort?: "genesis_desc" | "genesis_asc" | "lastseal_desc";
}): { items: PublicChainRow[]; total: number } {
  const db = getDb();
  const offset = (args.page - 1) * args.limit;

  // Sorting logic
  let orderBy = "genesis_issued_at_utc DESC";
  if (args.sort === "genesis_asc") orderBy = "genesis_issued_at_utc ASC";
  if (args.sort === "lastseal_desc") orderBy = "last_seal_at_utc DESC";

  // Count total public chains
  const countRow = db.prepare(`SELECT COUNT(*) as c FROM public_chains WHERE is_public = 1`).get() as { c: number };
  const total = countRow.c;

  // Fetch paginated rows
  const items = db.prepare(`
  SELECT * FROM public_chains 
    WHERE is_public = 1 
    ORDER BY ${orderBy}
  LIMIT ? OFFSET ?
    `).all(args.limit, offset) as PublicChainRow[];

  return { items, total };
}

export function dbUpdatePublicChainIndex(submissionId: string) {
  // This logic derives the aggregate state for a chain given *any* submission ID in that chain.
  // 1. Find the genesis (root) for this submission.
  // 2. Aggregate all artifacts/submissions in that lineage.
  // 3. Update public_chains table.

  const db = getDb();

  // First, find the row to get genesis. 
  // NOTE: For MVP, we assume submissionId IS the genesis or directly linked. 
  // If we have multi-hop artifacts, we might need to walk up. 
  // However, `dbArtifactsForParent` assumes 1 level of artifacts.

  const sub = db.prepare(`SELECT * FROM submissions WHERE id = ? `).get(submissionId) as SubmissionRow | undefined;
  if (!sub) return;

  // Ideally, if this is an artifact, we'd find the parent. 
  // But dbArtifactsForParent takes the parent ID.
  // We'll simplisticly assume submissionId refers to the 'Certificate' (Genesis).
  // If submissionId is actually an artifact ID, we need to handle that, but `submissions` table only stores certificates.
  // Artifacts are in `artifacts` table. 

  const genesisId = sub.id;
  const genesisTime = sub.issued_at;
  const isPublic = sub.is_public;

  // Count artifacts
  const artifactsCountRow = db.prepare(`SELECT COUNT(*) as c FROM artifacts WHERE parent_certificate_id = ? `).get(genesisId) as { c: number };
  const sealedCount = 1 + artifactsCountRow.c; // Genesis + artifacts

  // Find last seal time
  const lastArtifact = db.prepare(`SELECT issued_at FROM artifacts WHERE parent_certificate_id = ? ORDER BY issued_at DESC LIMIT 1`).get(genesisId) as { issued_at: string } | undefined;
  const lastSeal = lastArtifact ? lastArtifact.issued_at : genesisTime;

  const chainId = formatRegistryNo(sub.registry_no); // "R-..."
  const now = new Date().toISOString();

  // Upsert into public_chains
  db.prepare(`
    INSERT INTO public_chains(
      chain_id, genesis_certificate_id, genesis_issued_at_utc, sealed_count,
      last_seal_at_utc, custody_status, is_public, created_at_utc, updated_at_utc
    ) VALUES(
      @chain_id, @genesis_certificate_id, @genesis_issued_at_utc, @sealed_count,
      @last_seal_at_utc, 'Active', @is_public, @now, @now
    )
    ON CONFLICT(chain_id) DO UPDATE SET
  genesis_issued_at_utc = excluded.genesis_issued_at_utc,
    sealed_count = excluded.sealed_count,
    last_seal_at_utc = excluded.last_seal_at_utc,
    is_public = excluded.is_public,
    updated_at_utc = excluded.updated_at_utc
      `).run({
    chain_id: chainId,
    genesis_certificate_id: genesisId,
    genesis_issued_at_utc: genesisTime,
    sealed_count: sealedCount,
    last_seal_at_utc: lastSeal,
    is_public: isPublic,
    now: now
  });
}

export function dbGetLatestAnchor() {
  const db = getDb();
  // Get the latest persisted root (either PENDING or ANCHORED)
  const row = db.prepare(`
  SELECT * FROM daily_roots 
    ORDER BY sequence_number DESC, computed_at DESC 
    LIMIT 1
    `).get() as any;

  if (!row) return null;

  // Map to UI "Anchor" type
  // Status mapping: PENDING_L2 -> pending, ANCHORED_L2 -> confirmed
  const isConfirmed = row.status?.includes("ANCHORED");

  return {
    root_hash_hex: row.root_hash,
    network: "L2 (OPTIMISM MAINNET)", // Updated for Anchoring Phase 1
    status: isConfirmed ? "confirmed" : "pending",
    txid: row.published_url ? row.published_url.split("/tx/")[1] : null,
    explorer_url: row.published_url
  };
}

// --- Traction Signals (Phase 2) ---

export function dbGetRecentSubmissions(limit: number = 10, ids?: string[]) {
  const db = getDb();
  if (ids && ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    return db.prepare(`
        SELECT id, registry_no, title, created_at 
        FROM submissions 
        WHERE id IN (${placeholders})
        ORDER BY created_at DESC
        LIMIT ?
    `).all(...ids, limit) as { id: string, registry_no: number, title: string, created_at: string }[];
  }

  // Fallback to global recent if no IDs provided (or we can decide to return empty)
  // For "My Records" logic, we usually want ONLY the IDs we asked for.
  // But to preserve existing behavior for global view (if any), we keep the fallback?
  // Actually, for privacy, we might want to ONLY return IDs if requested.
  // But for the "Public Ledger" / "Discovery" feel, maybe global is okay?
  // Let's keep global fallback for now but the UI will prefer IDs.

  return db.prepare(`
        SELECT id, registry_no, title, created_at 
        FROM submissions 
        ORDER BY created_at DESC
  LIMIT ?
    `).all(limit) as { id: string, registry_no: number, title: string, created_at: string }[];
}

export type TractionSignalRow = {
  id: string;
  record_id: string;
  type: string; // 'ack', 'valuation', 'request_more', 'decline'
  responder_name: string | null;
  responder_role: string | null; // e.g. 'Investor', 'Expert'
  val_bucket: string | null;     // e.g. '$10k-$50k'
  val_exact: string | null;      // e.g. '$25,000'
  note: string | null;
  created_at: string;
};

export function dbInsertSignal(s: TractionSignalRow) {
  getDb().prepare(`
    INSERT INTO traction_signals(
      id, record_id, type, responder_name, responder_role,
      val_bucket, val_exact, note, created_at
    ) VALUES(
      @id, @record_id, @type, @responder_name, @responder_role,
      @val_bucket, @val_exact, @note, @created_at
    )
      `).run(s);
}

export function dbGetSignalsForRecord(recordId: string): TractionSignalRow[] {
  return getDb().prepare(`
  SELECT * FROM traction_signals 
    WHERE record_id = ?
    ORDER BY created_at DESC
      `).all(recordId) as TractionSignalRow[];
}

// --- Traction Invites ---

export function dbCreateInvite(
  token: string,
  recordId: string,
  creatorName: string,
  roleLabel: string,
  createdAt: string,
  customTitle?: string,
  customSummary?: string,
  recipientName?: string
) {
  getDb().prepare(`
    INSERT INTO traction_invites(
        token, record_id, creator_name, role_label, is_used, created_at,
        custom_title, custom_summary, recipient_name
      )
  VALUES(?, ?, ?, ?, 0, ?, ?, ?, ?)
  `).run(
    token, recordId, creatorName, roleLabel, createdAt,
    customTitle || null, customSummary || null, recipientName || null
  );
}

export function dbGetInvite(token: string) {
  return getDb().prepare(`SELECT * FROM traction_invites WHERE token = ? `).get(token) as {
    token: string, record_id: string, creator_name: string, role_label: string,
    is_used: number, created_at: string, expires_at: string | null,
    custom_title: string | null, custom_summary: string | null, recipient_name: string | null
  } | undefined;
}

export function dbGetInvitesForRecord(recordId: string) {
  return getDb().prepare(`
    SELECT * FROM traction_invites 
    WHERE record_id = ? 
    ORDER BY created_at DESC
  `).all(recordId) as Array<{
    token: string, record_id: string, creator_name: string, role_label: string,
    is_used: number, created_at: string, recipient_name: string | null
  }>;
}

// --- Access Tokens (Phase 11) ---

import { randomBytes, randomUUID } from "crypto";

export interface AccessToken {
  id: string;
  record_id: string;
  token: string;
  label: string;
  expires_at: number | null;
  is_active: number;
  disclosure_type: string; // 'pitch' | 'summary' | 'full'
}

export function dbCreateAccessToken(recordId: string, label: string = "Standard Link", durationHours: number = 72, disclosureType: string = "full"): string {
  const db = getDb();
  const token = randomBytes(24).toString('hex');
  const id = randomUUID();
  const expiresAt = Date.now() + (durationHours * 60 * 60 * 1000);

  db.prepare(`
        INSERT INTO access_tokens (id, record_id, token, label, expires_at, created_at, disclosure_type)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, recordId, token, label, expiresAt, Date.now(), disclosureType);

  return token;
}

export function dbVerifyAccessToken(token: string): { valid: boolean; recordId?: string; tokenId?: string; disclosureType?: string; ndaAcceptedAt?: number } {
  const db = getDb();
  const row = db.prepare(`
        SELECT id, record_id, expires_at, is_active, disclosure_type, nda_accepted_at
        FROM access_tokens 
        WHERE token = ?
    `).get(token) as { id: string, record_id: string, expires_at: number, is_active: number, disclosure_type: string, nda_accepted_at: number } | undefined;

  if (!row) return { valid: false };
  if (!row.is_active) return { valid: false };
  if (row.expires_at && Date.now() > row.expires_at) return { valid: false };

  return {
    valid: true,
    recordId: row.record_id,
    tokenId: row.id,
    disclosureType: row.disclosure_type || 'full',
    ndaAcceptedAt: row.nda_accepted_at
  };
}

export function dbAcceptNDA(token: string) {
  getDb().prepare(`UPDATE access_tokens SET nda_accepted_at = ? WHERE token = ?`).run(Date.now(), token);
}

export function dbUpdateRecordNDA(recordId: string, enabled: boolean, text: string) {
  getDb().prepare(`UPDATE submissions SET nda_enabled = ?, nda_text = ? WHERE id = ?`).run(enabled ? 1 : 0, text, recordId);
}

export function dbLogAccess(recordId: string, tokenId: string | null, ip: string, ua: string) {
  const db = getDb();
  db.prepare(`
        INSERT INTO access_logs (id, record_id, token_id, accessed_at, ip_address, user_agent)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), recordId, tokenId, Date.now(), ip, ua);
}

export function dbGetAccessLogs(recordId: string): any[] {
  const db = getDb();
  return db.prepare(`
    SELECT al.*, at.label as token_label 
    FROM access_logs al
    LEFT JOIN access_tokens at ON al.token_id = at.id
    WHERE al.record_id = ?
    ORDER BY al.accessed_at DESC
  `).all(recordId);
}

export function dbGetAccessTokens(recordId: string): any[] {
  const db = getDb();
  return db.prepare(`
    SELECT * FROM access_tokens
    WHERE record_id = ?
    ORDER BY created_at DESC
  `).all(recordId);
}