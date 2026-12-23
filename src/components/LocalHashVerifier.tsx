"use client";

import { useState } from "react";
import { canonicalizeClientText, sha256HexFromBuffer, sha256HexFromText } from "@/lib/hashOnly";

interface LocalHashVerifierProps {
  expectedHash: string;
  issuedAt: string | null;
  isHashOnly?: boolean;
}

type VerifyState =
  | { kind: "idle" }
  | { kind: "hashing" }
  | { kind: "match"; computed: string; detail: string }
  | { kind: "mismatch"; computed: string; detail: string }
  | { kind: "error"; message: string };

export default function LocalHashVerifier({
  expectedHash,
  issuedAt,
  isHashOnly = false,
}: LocalHashVerifierProps) {
  const [tab, setTab] = useState<"file" | "text">("file");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [state, setState] = useState<VerifyState>({ kind: "idle" });

  const normalizedExpected = String(expectedHash || "")
    .replace(/^SHA-256:\s*/i, "")
    .trim()
    .toLowerCase();

  async function onPickFile(file: File | null) {
    if (!file) {
      setFileName(null);
      setState({ kind: "idle" });
      return;
    }
    setFileName(file.name);
    setState({ kind: "hashing" });
    try {
      const buf = await file.arrayBuffer();
      const computed = await sha256HexFromBuffer(buf);
      if (computed === normalizedExpected) {
        setState({
          kind: "match",
          computed,
          detail: `Exact SHA-256 match for "${file.name}".`,
        });
      } else {
        setState({
          kind: "mismatch",
          computed,
          detail: `The file "${file.name}" does not match this certificate's fingerprint (even a 1-byte change alters SHA-256).`,
        });
      }
    } catch (e: any) {
      setState({ kind: "error", message: e?.message || "Could not hash file locally." });
    }
  }

  async function onVerifyText() {
    if (!text.trim()) {
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "hashing" });
    try {
      const canonicalHash = await sha256HexFromText(canonicalizeClientText(text));
      const rawHash = await sha256HexFromText(text);
      if (canonicalHash === normalizedExpected) {
        setState({
          kind: "match",
          computed: canonicalHash,
          detail: "Exact SHA-256 match (canonicalized text).",
        });
      } else if (rawHash === normalizedExpected) {
        setState({
          kind: "match",
          computed: rawHash,
          detail: "Exact SHA-256 match (raw UTF-8 text).",
        });
      } else {
        setState({
          kind: "mismatch",
          computed: canonicalHash,
          detail: "This text does not match the sealed fingerprint. Check for extra spaces, edits, or line endings.",
        });
      }
    } catch (e: any) {
      setState({ kind: "error", message: e?.message || "Could not hash text locally." });
    }
  }

  return (
    <div
      style={{
        marginTop: 20,
        marginBottom: 20,
        padding: "20px 22px",
        borderRadius: 10,
        border: "1px solid var(--rule, #d1d5db)",
        background: "var(--paper, #f9fafb)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>
          Local File / Text Verifier (Zero-Upload)
        </div>
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            padding: "3px 9px",
            borderRadius: 999,
            border: "1px solid rgba(16, 185, 129, 0.45)",
            background: "rgba(16, 185, 129, 0.10)",
            color: "#047857",
          }}
        >
          Runs 100% in your browser
        </span>
      </div>

      <p className="small" style={{ marginTop: 8, marginBottom: 14, lineHeight: 1.5 }}>
        {isHashOnly
          ? "This certificate uses Offline Vault (Zero-Upload) mode. Select the original file or paste the original text below to verify locally that it matches the sealed SHA-256 fingerprint."
          : "Verify an original file or text against this certificate's SHA-256 fingerprint locally in your browser without sending anything to our servers."}
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <button
          type="button"
          onClick={() => { setTab("file"); setState({ kind: "idle" }); }}
          style={{
            padding: "7px 14px",
            fontSize: 13,
            fontWeight: 600,
            borderRadius: 6,
            border: tab === "file" ? "1px solid #2563eb" : "1px solid var(--rule, #d1d5db)",
            background: tab === "file" ? "rgba(37, 99, 235, 0.10)" : "transparent",
            color: tab === "file" ? "#2563eb" : "var(--text, #374151)",
            cursor: "pointer",
          }}
        >
          Verify Local File
        </button>
        <button
          type="button"
          onClick={() => { setTab("text"); setState({ kind: "idle" }); }}
          style={{
            padding: "7px 14px",
            fontSize: 13,
            fontWeight: 600,
            borderRadius: 6,
            border: tab === "text" ? "1px solid #2563eb" : "1px solid var(--rule, #d1d5db)",
            background: tab === "text" ? "rgba(37, 99, 235, 0.10)" : "transparent",
            color: tab === "text" ? "#2563eb" : "var(--text, #374151)",
            cursor: "pointer",
          }}
        >
          Verify Pasted Text
        </button>
      </div>

      {tab === "file" ? (
        <div>
          <label
            style={{
              display: "block",
              padding: "16px",
              borderRadius: 8,
              border: "1px dashed var(--rule, #9ca3af)",
              textAlign: "center",
              cursor: "pointer",
              fontSize: 13.5,
            }}
          >
            <input
              type="file"
              style={{ display: "none" }}
              onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            />
            {fileName ? (
              <span>Selected: <strong>{fileName}</strong> (click to choose another file)</span>
            ) : (
              <span>Click to select any local file (PDF, CAD, ZIP, image, doc) to hash in your browser</span>
            )}
          </label>
        </div>
      ) : (
        <div>
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value); setState({ kind: "idle" }); }}
            placeholder="Paste original text here to compute its SHA-256 hash locally..."
            rows={5}
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 6,
              border: "1px solid var(--rule, #d1d5db)",
              background: "var(--bg, #ffffff)",
              color: "var(--text, #111827)",
              fontSize: 13.5,
              boxSizing: "border-box",
            }}
          />
          <button
            type="button"
            onClick={onVerifyText}
            disabled={!text.trim() || state.kind === "hashing"}
            style={{
              marginTop: 10,
              padding: "9px 16px",
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 6,
              border: "1px solid #2563eb",
              background: "#2563eb",
              color: "#ffffff",
              cursor: text.trim() ? "pointer" : "not-allowed",
              opacity: text.trim() ? 1 : 0.6,
            }}
          >
            {state.kind === "hashing" ? "Hashing locally..." : "Check SHA-256 Match"}
          </button>
        </div>
      )}

      {state.kind === "hashing" && (
        <p className="small" style={{ marginTop: 12 }}>Computing SHA-256 locally in your browser...</p>
      )}

      {state.kind === "match" && (
        <div
          style={{
            marginTop: 14,
            padding: "12px 14px",
            borderRadius: 8,
            border: "1px solid rgba(16, 185, 129, 0.5)",
            background: "rgba(16, 185, 129, 0.10)",
            color: "#065f46",
            fontSize: 13,
            lineHeight: 1.5,
          }}
        >
          <strong>Verified Match{issuedAt ? ` (existed by ${issuedAt})` : ""}</strong>
          <div>{state.detail}</div>
          <div style={{ fontFamily: "monospace", fontSize: 11.5, wordBreak: "break-all", marginTop: 6 }}>
            {state.computed}
          </div>
          <div style={{ fontSize: 11.5, marginTop: 6, opacity: 0.9 }}>
            Verified locally in your browser. Zero bytes were uploaded.
          </div>
        </div>
      )}

      {state.kind === "mismatch" && (
        <div
          style={{
            marginTop: 14,
            padding: "12px 14px",
            borderRadius: 8,
            border: "1px solid rgba(239, 68, 68, 0.5)",
            background: "rgba(239, 68, 68, 0.08)",
            color: "#991b1b",
            fontSize: 13,
            lineHeight: 1.5,
          }}
        >
          <strong>Hash Mismatch</strong>
          <div>{state.detail}</div>
          <div style={{ fontFamily: "monospace", fontSize: 11.5, wordBreak: "break-all", marginTop: 6 }}>
            Computed: {state.computed}
          </div>
          <div style={{ fontSize: 11.5, marginTop: 6, opacity: 0.9 }}>
            Checked locally in your browser. Zero bytes were uploaded.
          </div>
        </div>
      )}

      {state.kind === "error" && (
        <div
          style={{
            marginTop: 14,
            padding: "10px 12px",
            borderRadius: 6,
            border: "1px solid rgba(245, 158, 11, 0.5)",
            background: "rgba(245, 158, 11, 0.10)",
            fontSize: 12.5,
          }}
        >
          {state.message}
        </div>
      )}
    </div>
  );
}
