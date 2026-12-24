"use client";

import "./start.css";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Notice from "@/components/Notice";
import { TENANT_CONFIG } from "@/lib/tenant";
import { config } from "@/lib/config";
import type { RecordClass } from "@/lib/records";
import {
  canonicalizeClientText,
  isValidSha256Hex,
  sha256HexFromBuffer,
  sha256HexFromText,
} from "@/lib/hashOnly";

function StartPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isLight = searchParams.get("theme") === "light";
  const initialModeParam = (searchParams.get("mode") || "").toLowerCase();

  const [title, setTitle] = useState("");
  const [holderName, setHolderName] = useState("");
  const [holderEmail, setHolderEmail] = useState("");
  const [text, setText] = useState("");
  const [recordClass, setRecordClass] = useState<RecordClass>("GENESIS");
  const [isPublic, setIsPublic] = useState(false);

  const [custodyMode, setCustodyMode] = useState<"VAULT" | "HASH_ONLY">(
    initialModeParam === "offline" || initialModeParam === "hash-only" ? "HASH_ONLY" : "VAULT"
  );
  const [hashSource, setHashSource] = useState<"file" | "text" | "paste">("file");
  const [localFileName, setLocalFileName] = useState<string | null>(null);
  const [localFileSize, setLocalFileSize] = useState<number | null>(null);
  const [localHashText, setLocalHashText] = useState("");
  const [pastedHash, setPastedHash] = useState("");
  const [clientHash, setClientHash] = useState("");
  const [hashingBusy, setHashingBusy] = useState(false);
  const [hashErr, setHashErr] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [trialStatus, setTrialStatus] = useState({
    engravedCap: 100,
    engravedRemaining: 100,
    teamTestMode: false,
    encryptionAtRest: false,
  });

  useEffect(() => {
    fetch("/api/trial-status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.engravedRemaining === "number" && typeof d.engravedCap === "number") {
          setTrialStatus({
            engravedCap: d.engravedCap,
            engravedRemaining: d.engravedRemaining,
            teamTestMode: !!d.teamTestMode,
            encryptionAtRest: !!d.encryptionAtRest,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    // Override global body background for full-page theme consistency
    document.body.style.background = isLight ? "#f3f4f6" : "#050608";
    return () => { document.body.style.background = ""; };
  }, [isLight]);

  function toggleTheme() {
    const newTheme = isLight ? "dark" : "light";
    const params = new URLSearchParams(searchParams.toString());
    if (newTheme === "light") {
      params.set("theme", "light");
    } else {
      params.delete("theme");
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  const isEngravedFree =
    trialStatus.teamTestMode || (config.freeTrialEnabled && trialStatus.engravedRemaining > 0);
  const isFreeTrialTier =
    trialStatus.teamTestMode ||
    (config.freeTrialEnabled &&
      (recordClass === "GENESIS" ||
        recordClass === "MINTED" ||
        (recordClass === "ENGRAVED" && isEngravedFree)));

  async function onPickLocalFile(file: File | null) {
    setHashErr(null);
    if (!file) {
      setLocalFileName(null);
      setLocalFileSize(null);
      setClientHash("");
      return;
    }
    setLocalFileName(file.name);
    setLocalFileSize(file.size);
    setHashingBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const digest = await sha256HexFromBuffer(buf);
      setClientHash(digest);
    } catch (e: any) {
      setClientHash("");
      setHashErr(e?.message || "Failed to hash file locally.");
    } finally {
      setHashingBusy(false);
    }
  }

  useEffect(() => {
    if (custodyMode !== "HASH_ONLY") return;
    if (hashSource === "paste") {
      setHashErr(null);
      const clean = pastedHash.trim().toLowerCase();
      setClientHash(isValidSha256Hex(clean) ? clean : "");
      return;
    }
    if (hashSource === "text") {
      setHashErr(null);
      if (!localHashText.trim()) {
        setClientHash("");
        return;
      }
      let cancelled = false;
      setHashingBusy(true);
      sha256HexFromText(canonicalizeClientText(localHashText))
        .then((digest) => {
          if (!cancelled) setClientHash(digest);
        })
        .catch((e: any) => {
          if (!cancelled) {
            setClientHash("");
            setHashErr(e?.message || "Failed to hash text locally.");
          }
        })
        .finally(() => {
          if (!cancelled) setHashingBusy(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [custodyMode, hashSource, localHashText, pastedHash]);

  const canSeal =
    custodyMode === "HASH_ONLY" ? isValidSha256Hex(clientHash) && !hashingBusy : text.trim().length > 0;

  async function onSubmit() {
    setErr(null);
    setBusy(true);

    try {
      const payload =
        custodyMode === "HASH_ONLY"
          ? {
              title,
              holderName,
              holderEmail,
              recordClass,
              isPublic,
              custodyMode: "HASH_ONLY",
              clientHash: clientHash.trim().toLowerCase(),
            }
          : {
              title,
              holderName,
              holderEmail,
              text,
              recordClass,
              isPublic,
              custodyMode: "VAULT",
            };

      const r1 = await fetch("/api/submissions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j1 = await r1.json();
      if (!r1.ok) throw new Error(j1?.error || "Failed to create submission.");

      const endpoint = isFreeTrialTier ? "/api/trial-issue" : "/api/checkout";
      const r2 = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: j1.id, token: j1.token, recordClass }),
      });
      const j2 = await r2.json();
      if (!r2.ok) throw new Error(j2?.error || (isFreeTrialTier ? "Failed to issue certificate." : "Failed to create checkout."));

      window.location.href = j2.url;
    } catch (e: any) {
      setErr(e?.message || "Error.");
      setBusy(false);
    }
  }

  return (
    <div className={`start-page ${isLight ? "light-mode" : ""}`}>
      <div className="start-container">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="start-kicker">Start</div>
          <button
            onClick={toggleTheme}
            className="start-toggle-btn"
            title="Toggle Day/Night Mode"
          >
            {isLight ? '🌙 Night' : '☀️ Day'}
          </button>
        </div>

        <h1 className="start-h1">{TENANT_CONFIG.startTitle}</h1>
        <p className="start-sub">
          {config.freeTrialEnabled
            ? "Your submission will be canonicalized, fingerprinted (SHA-256), preserved in custody, and issued immediately as a formal PDF — $0 during Early Access (no credit card required)."
            : "Your submission will be canonicalized, fingerprinted (SHA-256), preserved in custody, and issued as a formal PDF after payment."}
        </p>

        {trialStatus.teamTestMode && (
          <div
            style={{
              marginTop: 16,
              padding: "12px 16px",
              borderRadius: 8,
              border: "1px solid rgba(245, 158, 11, 0.55)",
              background: isLight ? "rgba(245, 158, 11, 0.12)" : "rgba(245, 158, 11, 0.15)",
              fontSize: 13,
              lineHeight: 1.5,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <span>
              <strong>Team Test Mode active:</strong> Test seals will not count toward the {trialStatus.engravedCap} Founding Engraved limit or rate limits.
            </span>
            <span style={{ display: "flex", gap: 12, fontSize: 12.5 }}>
              <a
                href="/api/admin/stats"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: isLight ? "#92400e" : "#fcd34d", fontWeight: 600, textDecoration: "underline" }}
              >
                Live Stats
              </a>
              <a
                href="/api/admin/test-mode?off=1"
                style={{ color: isLight ? "#92400e" : "#fcd34d", fontWeight: 600, textDecoration: "underline" }}
              >
                Exit Test Mode
              </a>
            </span>
          </div>
        )}

        {config.freeTrialEnabled && (
          <div
            style={{
              marginTop: 16,
              padding: "12px 16px",
              borderRadius: 8,
              border: "1px solid rgba(106, 166, 255, 0.35)",
              background: isLight ? "rgba(66, 153, 225, 0.08)" : "rgba(106, 166, 255, 0.1)",
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            <strong>Early Access: $0 (No Credit Card Required)</strong> — Genesis &amp; Minted are free (up to 5/day), plus the first {trialStatus.engravedCap} Engraved Instruments ($99 value) are free (limit 1 per user · <strong>{trialStatus.engravedRemaining} / {trialStatus.engravedCap} remaining</strong>). Every certificate you seal stays permanent.
          </div>
        )}

        <hr className="start-divider" />

        <div className="start-section">
          <h3 className="start-section-hdr">1. Identity</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div>
              <label className="start-label">Record Title (optional)</label>
              <input
                className="start-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Project Orion"
              />
            </div>
            <div>
              <label className="start-label">Holder Name (optional)</label>
              <input
                className="start-input"
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                placeholder="e.g. Dr. A. Smith"
              />
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <label className="start-label">Holder Email (optional)</label>
            <input
              className="start-input"
              value={holderEmail}
              onChange={(e) => setHolderEmail(e.target.value)}
              placeholder="For receipt delivery"
            />
          </div>
        </div>

        <div className="start-section">
          <h3 className="start-section-hdr">{TENANT_CONFIG.startSection2} ({TENANT_CONFIG.recordType})</h3>

          <label className="start-label" style={{ marginBottom: 10 }}>Choose Vault Mode</label>
          <div className="start-radio-group" style={{ marginBottom: 20 }}>
            <label className={`start-radio-card ${custodyMode === "VAULT" ? "selected" : ""}`}>
              <input
                type="radio"
                name="custodyMode"
                value="VAULT"
                checked={custodyMode === "VAULT"}
                onChange={() => {
                  setCustodyMode("VAULT");
                  setErr(null);
                }}
              />
              <div>
                <div className="start-tier-title">
                  Private Online Vault{" "}
                  {trialStatus.encryptionAtRest && (
                    <span
                      style={{
                        opacity: 0.78,
                        fontWeight: 500,
                        fontSize: 12,
                        color: isLight ? "#047857" : "#6ee7b7",
                      }}
                    >
                      AES-256-GCM Encrypted
                    </span>
                  )}
                </div>
                <div className="start-tier-desc">
                  {trialStatus.encryptionAtRest
                    ? "Encrypted in transit (HTTPS) and at rest (AES-256-GCM). Downloadable anytime via your private control link."
                    : "Store your verbatim text privately online. Downloadable anytime with your private control link."}
                </div>
              </div>
            </label>

            <label className={`start-radio-card ${custodyMode === "HASH_ONLY" ? "selected" : ""}`}>
              <input
                type="radio"
                name="custodyMode"
                value="HASH_ONLY"
                checked={custodyMode === "HASH_ONLY"}
                onChange={() => {
                  setCustodyMode("HASH_ONLY");
                  setErr(null);
                  if (hashSource === "file" && !localFileName) {
                    setClientHash("");
                  }
                }}
              />
              <div>
                <div className="start-tier-title">
                  Offline Vault (Zero-Upload){" "}
                  <span style={{ opacity: 0.72, fontWeight: 500, fontSize: 12 }}>Max Privacy</span>
                </div>
                <div className="start-tier-desc">
                  Your idea never leaves your device. Your browser computes the SHA-256 fingerprint locally and sends only the 64-character hash.
                </div>
              </div>
            </label>
          </div>

          <details
            style={{
              marginBottom: 20,
              padding: "10px 14px",
              borderRadius: 8,
              border: isLight ? "1px solid #e2e8f0" : "1px solid rgba(255,255,255,0.12)",
              background: isLight ? "#f8fafc" : "rgba(255,255,255,0.025)",
              fontSize: 12.5,
              lineHeight: 1.55,
            }}
          >
            <summary
              style={{
                cursor: "pointer",
                fontWeight: 600,
                color: isLight ? "#1e3a8a" : "#93c5fd",
                userSelect: "none",
              }}
            >
              How is my idea protected? (Plain-English Security Overview)
            </summary>
            <div style={{ marginTop: 10, color: isLight ? "#334155" : "rgba(233,237,247,0.85)" }}>
              <p style={{ margin: "0 0 8px 0" }}>
                <strong>Private Online Vault:</strong> Protected in transit with HTTPS and encrypted at rest using <strong>AES-256-GCM</strong>, the same standard trusted by banks, Apple FileVault, 1Password, and U.S. government systems:
              </p>
              <ul style={{ margin: "0 0 10px 18px", padding: 0 }}>
                <li style={{ marginBottom: 4 }}>
                  <strong>Practically unbreakable strength:</strong> A 256-bit key has more combinations than atoms in the observable universe and remains secure even against future quantum computers.
                </li>
                <li style={{ marginBottom: 4 }}>
                  <strong>Built-in tamper detection:</strong> GCM attaches an integrity seal to every encrypted record, so even a single altered bit on disk is immediately rejected.
                </li>
                <li>
                  <strong>Protected backups:</strong> Raw database copies and disk snapshots appear as unreadable random noise without the separate secret key.
                </li>
              </ul>
              <p style={{ margin: "0 0 8px 0" }}>
                <strong>Offline Vault (Zero-Upload):</strong> Prefer not to trust any server at all? Your browser computes the SHA-256 fingerprint locally, so zero bytes of your idea ever leave your device.
              </p>
              <a
                href={`/security${isLight ? "?theme=light" : ""}`}
                style={{
                  color: isLight ? "#2563eb" : "#60a5fa",
                  fontWeight: 600,
                  textDecoration: "underline",
                }}
              >
                Read full Security &amp; Custody Overview →
              </a>
            </div>
          </details>

          {custodyMode === "VAULT" ? (
            <>
              <label className="start-label">Original Submission (Verbatim)</label>
              <textarea
                className="start-textarea"
                value={text}
                maxLength={50000}
                onChange={(e) => setText(e.target.value)}
                placeholder={TENANT_CONFIG.startPlaceholder}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 8 }}>
                <p className="start-sub" style={{ fontSize: 12, margin: 0 }}>
                  This text will be canonically hashed and stored privately in your online vault.
                </p>
                <span style={{ fontSize: 12, opacity: 0.65, whiteSpace: "nowrap" }}>
                  {text.length.toLocaleString()} / 50,000 chars
                </span>
              </div>
            </>
          ) : (
            <div
              style={{
                padding: 16,
                borderRadius: 10,
                border: isLight ? "1px solid #cbd5e1" : "1px solid rgba(255,255,255,0.14)",
                background: isLight ? "#f8fafc" : "rgba(255,255,255,0.03)",
              }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                {([
                  ["file", "Hash a Local File"],
                  ["text", "Hash Text Locally"],
                  ["paste", "Paste SHA-256 Hash"],
                ] as const).map(([key, label]) => {
                  const active = hashSource === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setHashSource(key);
                        setHashErr(null);
                        if (key === "file" && !localFileName) setClientHash("");
                        if (key === "text" && !localHashText.trim()) setClientHash("");
                        if (key === "paste") {
                          const clean = pastedHash.trim().toLowerCase();
                          setClientHash(isValidSha256Hex(clean) ? clean : "");
                        }
                      }}
                      style={{
                        padding: "7px 13px",
                        fontSize: 12.5,
                        fontWeight: 600,
                        borderRadius: 6,
                        border: active
                          ? "1px solid #3b82f6"
                          : isLight
                          ? "1px solid #cbd5e1"
                          : "1px solid rgba(255,255,255,0.18)",
                        background: active ? "rgba(59, 130, 246, 0.16)" : "transparent",
                        color: active
                          ? isLight
                            ? "#1d4ed8"
                            : "#93c5fd"
                          : isLight
                          ? "#334155"
                          : "rgba(233,237,247,0.85)",
                        cursor: "pointer",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {hashSource === "file" && (
                <label
                  style={{
                    display: "block",
                    padding: "20px 16px",
                    borderRadius: 8,
                    border: isLight ? "1px dashed #94a3b8" : "1px dashed rgba(255,255,255,0.28)",
                    textAlign: "center",
                    cursor: "pointer",
                    fontSize: 13.5,
                  }}
                >
                  <input
                    type="file"
                    style={{ display: "none" }}
                    onChange={(e) => onPickLocalFile(e.target.files?.[0] ?? null)}
                  />
                  {localFileName ? (
                    <span>
                      Selected: <strong>{localFileName}</strong>
                      {localFileSize !== null ? ` (${(localFileSize / 1024).toFixed(1)} KB)` : ""}
                      <span style={{ display: "block", fontSize: 12, opacity: 0.7, marginTop: 4 }}>
                        Click to choose a different file
                      </span>
                    </span>
                  ) : (
                    <span>
                      Click to select any local file (PDF, CAD, ZIP, image, code, or doc)
                      <span style={{ display: "block", fontSize: 12, opacity: 0.7, marginTop: 4 }}>
                        Hashed locally in your browser. Zero bytes are uploaded.
                      </span>
                    </span>
                  )}
                </label>
              )}

              {hashSource === "text" && (
                <>
                  <textarea
                    className="start-textarea"
                    value={localHashText}
                    onChange={(e) => setLocalHashText(e.target.value)}
                    placeholder="Type or paste your idea here. It is hashed locally in your browser and never sent to our server."
                  />
                  <p className="start-sub" style={{ fontSize: 12, marginTop: 8, marginBottom: 0 }}>
                    Only the resulting 64-character SHA-256 fingerprint leaves your browser.
                  </p>
                </>
              )}

              {hashSource === "paste" && (
                <>
                  <label className="start-label">64-Character SHA-256 Hex Fingerprint</label>
                  <input
                    className="start-input"
                    value={pastedHash}
                    onChange={(e) => setPastedHash(e.target.value)}
                    placeholder="e.g. a8f4725a8c20e49c5ae973a297487f677c92300d117a6d50af630c186ee284f8"
                    style={{ fontFamily: "monospace", fontSize: 13 }}
                  />
                  <p className="start-sub" style={{ fontSize: 12, marginTop: 8, marginBottom: 0 }}>
                    Generated offline via CLI (e.g. <code>shasum -a 256 yourfile.pdf</code> or <code>sha256sum yourfile.pdf</code>).
                  </p>
                </>
              )}

              {hashErr && (
                <p style={{ fontSize: 12.5, color: isLight ? "#b91c1c" : "#fca5a5", marginTop: 10, marginBottom: 0 }}>
                  {hashErr}
                </p>
              )}

              {hashingBusy && (
                <p style={{ fontSize: 12.5, opacity: 0.8, marginTop: 10, marginBottom: 0 }}>
                  Computing SHA-256 locally in your browser...
                </p>
              )}

              {isValidSha256Hex(clientHash) && !hashingBusy && (
                <div
                  style={{
                    marginTop: 14,
                    padding: "12px 14px",
                    borderRadius: 8,
                    border: "1px solid rgba(16, 185, 129, 0.45)",
                    background: isLight ? "rgba(16, 185, 129, 0.08)" : "rgba(16, 185, 129, 0.12)",
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: isLight ? "#047857" : "#6ee7b7",
                      marginBottom: 4,
                    }}
                  >
                    Computed locally in your browser. Zero bytes of your content will be uploaded.
                  </div>
                  <div style={{ fontFamily: "monospace", fontSize: 12, wordBreak: "break-all" }}>
                    {clientHash}
                  </div>
                </div>
              )}

              <p style={{ fontSize: 12, opacity: 0.78, marginTop: 12, marginBottom: 0, lineHeight: 1.5 }}>
                <strong>Offline vault reminder:</strong> Save an exact, unmodified copy of your original file or text in your own offline vault so you can prove a match anytime.
              </p>
            </div>
          )}
        </div>

        {err && (
          <div style={{ marginBottom: 32 }}>
            <Notice title="Error">{err}</Notice>
          </div>
        )}

        <div className="start-section">
          <h3 className="start-section-hdr">3. Custody &amp; issuance</h3>

          <label className="start-label" style={{ marginBottom: 12 }}>Select Instrument Class</label>

          <div className="start-radio-group">
            {/* GENESIS */}
            <label className={`start-radio-card ${recordClass === "GENESIS" ? "selected" : ""}`}>
              <input
                type="radio"
                name="recordClass"
                value="GENESIS"
                checked={recordClass === "GENESIS"}
                onChange={() => setRecordClass("GENESIS")}
              />
              <div>
                <div className="start-tier-title">
                  {config.freeTrialEnabled ? (
                    <>
                      Genesis Record — $0{" "}
                      <span style={{ textDecoration: "line-through", opacity: 0.5, fontWeight: 400, marginLeft: 4 }}>$29</span>{" "}
                      <span style={{ opacity: 0.65, fontWeight: 400, fontSize: 12 }}>(Free during Early Access)</span>
                    </>
                  ) : (
                    "Genesis Record — $29"
                  )}
                </div>
                <div className="start-tier-desc">
                  {TENANT_CONFIG.tierDescriptions.genesis}
                </div>
              </div>
            </label>

            {/* MINTED */}
            <label className={`start-radio-card ${recordClass === "MINTED" ? "selected" : ""}`}>
              <input
                type="radio"
                name="recordClass"
                value="MINTED"
                checked={recordClass === "MINTED"}
                onChange={() => setRecordClass("MINTED")}
              />
              <div>
                <div className="start-tier-title">
                  {config.freeTrialEnabled ? (
                    <>
                      Minted Instrument — $0{" "}
                      <span style={{ textDecoration: "line-through", opacity: 0.5, fontWeight: 400, marginLeft: 4 }}>$49</span>{" "}
                      <span style={{ opacity: 0.65, fontWeight: 400, fontSize: 12 }}>(Free during Early Access)</span>
                    </>
                  ) : (
                    "Minted Instrument — $49"
                  )}
                </div>
                <div className="start-tier-desc" dangerouslySetInnerHTML={{ __html: TENANT_CONFIG.tierDescriptions.minted.replace("Traction Dashboard", "<strong>Traction Dashboard</strong>") }}>
                </div>
              </div>
            </label>

            {/* ENGRAVED */}
            <label className={`start-radio-card ${recordClass === "ENGRAVED" ? "selected" : ""}`}>
              <input
                type="radio"
                name="recordClass"
                value="ENGRAVED"
                checked={recordClass === "ENGRAVED"}
                onChange={() => setRecordClass("ENGRAVED")}
              />
              <div>
                <div className="start-tier-title">
                  {isEngravedFree ? (
                    <>
                      Engraved Instrument — $0{" "}
                      <span style={{ textDecoration: "line-through", opacity: 0.5, fontWeight: 400, marginLeft: 4 }}>$99</span>{" "}
                      <span style={{ opacity: 0.65, fontWeight: 400, fontSize: 12 }}>
                        (First {trialStatus.engravedCap} Free · {trialStatus.engravedRemaining}/{trialStatus.engravedCap} left)
                      </span>
                    </>
                  ) : (
                    "Engraved Instrument — $99"
                  )}
                </div>
                <div className="start-tier-desc" dangerouslySetInnerHTML={{ __html: TENANT_CONFIG.tierDescriptions.engraved.replace("Deal Room", "<strong>Deal Room</strong>") }}>
                </div>
              </div>
            </label>
          </div>

          <div style={{ margin: "24px 0", height: 1, background: isLight ? "#eee" : "rgba(255,255,255,0.1)" }}></div>

          <div className="start-checkbox-box">
            <label style={{ display: "flex", gap: 12, cursor: "pointer", userSelect: "none" }}>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                style={{ width: 16, height: 16, marginTop: 2, accentColor: "#6aa6ff" }}
              />
              <div>
                <span className="start-tier-title">List on Public Ledger</span>
                <span className="start-tier-desc" style={{ display: "block" }}>
                  Your Chain ID will be indexed publicly. Content remains private.
                </span>
              </div>
            </label>
          </div>
        </div>

        <div
          style={{
            marginBottom: 16,
            padding: "12px 14px",
            borderRadius: 6,
            border: isLight ? "1px solid #d1d5db" : "1px solid rgba(255,255,255,0.12)",
            background: isLight ? "#f9fafb" : "rgba(255,255,255,0.03)",
            fontSize: 12.5,
            lineHeight: 1.5,
            color: isLight ? "#374151" : "rgba(233,237,247,0.8)",
          }}
        >
          <strong>Before sealing:</strong>{" "}
          {custodyMode === "HASH_ONLY"
            ? "Only your 64-character SHA-256 fingerprint will be transmitted. No original content is uploaded or stored. Keep an unmodified copy offline to verify later. This creates a timestamped hash record, not legal ownership, patent rights, or confidentiality against third parties."
            : "By submitting, you confirm you are authorized to upload this content. This creates a timestamped cryptographic record of existence and possession. It does not establish legal ownership, grant patent rights, or impose confidentiality on third parties."}
        </div>

        <button className="start-btn" onClick={onSubmit} disabled={busy || !canSeal}>
          {busy ? "Sealing…" : isFreeTrialTier ? "Seal Free ($0)" : "Proceed to Payment"}
        </button>

        {!busy && !canSeal && (
          <p className="start-sub" style={{ fontSize: 12, marginTop: 8, textAlign: "center", opacity: 0.75 }}>
            {custodyMode === "HASH_ONLY"
              ? "Select a file, enter text to hash locally, or paste a valid 64-character SHA-256 hash above to enable sealing."
              : "Enter your text in Section 2 above to enable sealing."}
          </p>
        )}

        <p className="start-disclaimer">
          By continuing, you agree to our{" "}
          <a href="/terms" style={{ color: "inherit", textDecoration: "underline" }}>Terms</a>{" "}
          and{" "}
          <a href="/privacy" style={{ color: "inherit", textDecoration: "underline" }}>Privacy Policy</a>{" "}
          and acknowledge this is not legal advice.
        </p>
      </div>
    </div>
  );
}

export default function StartPage() {
  return (
    <Suspense fallback={null}>
      <StartPageContent />
    </Suspense>
  );
}