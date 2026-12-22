"use client";

import "./start.css";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Notice from "@/components/Notice";
import { TENANT_CONFIG } from "@/lib/tenant";
import { config } from "@/lib/config";
import type { RecordClass } from "@/lib/records";

function StartPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isLight = searchParams.get("theme") === "light";

  const [title, setTitle] = useState("");
  const [holderName, setHolderName] = useState("");
  const [holderEmail, setHolderEmail] = useState("");
  const [text, setText] = useState("");
  const [recordClass, setRecordClass] = useState<RecordClass>("GENESIS");
  const [isPublic, setIsPublic] = useState(false);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [trialStatus, setTrialStatus] = useState({
    engravedCap: 100,
    engravedRemaining: 100,
    teamTestMode: false,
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

  async function onSubmit() {
    setErr(null);
    setBusy(true);

    try {
      const r1 = await fetch("/api/submissions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, holderName, holderEmail, text, recordClass, isPublic }),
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
              This text will be canonically hashed. Ensure it is complete.
            </p>
            <span style={{ fontSize: 12, opacity: 0.65, whiteSpace: "nowrap" }}>
              {text.length.toLocaleString()} / 50,000 chars
            </span>
          </div>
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
          <strong>Before sealing:</strong> By submitting, you confirm you are authorized to upload this content. This creates a timestamped cryptographic record of existence and possession — it does not establish legal ownership, grant patent rights, or impose confidentiality on third parties.
        </div>

        <button className="start-btn" onClick={onSubmit} disabled={busy || text.trim().length === 0}>
          {busy ? "Sealing…" : isFreeTrialTier ? "Seal Free ($0)" : "Proceed to Payment"}
        </button>

        {!busy && text.trim().length === 0 && (
          <p className="start-sub" style={{ fontSize: 12, marginTop: 8, textAlign: "center", opacity: 0.75 }}>
            Enter your text in Section 2 above to enable sealing.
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