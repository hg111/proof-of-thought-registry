"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Divider from "@/components/Divider";

export default function VerifyPortalPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    router.push(`/verify/${encodeURIComponent(trimmed)}`);
  };

  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "48px 0" }}>
      <Link href="/" style={{ fontSize: 13, color: "var(--muted)", textDecoration: "none" }}>
        ← Back to Home
      </Link>

      <div className="kicker" style={{ marginTop: 24 }}>Verification Portal</div>
      <h1 className="h1">Verify a certificate</h1>
      <p className="subhead">
        Enter a Certificate ID or Registry Number (for example, <code>R-0000000000000001</code>) to check its timestamped cryptographic record.
      </p>

      <Divider />

      <form onSubmit={handleSubmit} style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 24 }}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Certificate ID or Registry No."
          aria-label="Certificate ID or Registry Number"
          style={{
            flex: "1 1 280px",
            padding: "12px 14px",
            fontSize: 14,
            borderRadius: 6,
            border: "1px solid var(--rule, #d1d5db)",
            background: "var(--paper, #ffffff)",
            color: "var(--text, #111827)",
          }}
        />
        <button
          type="submit"
          disabled={!query.trim()}
          style={{
            padding: "12px 20px",
            fontSize: 14,
            fontWeight: 600,
            borderRadius: 6,
            border: "1px solid #4299e1",
            background: "#2563eb",
            color: "#ffffff",
            cursor: query.trim() ? "pointer" : "not-allowed",
            opacity: query.trim() ? 1 : 0.6,
          }}
        >
          Verify Record
        </button>
      </form>

      <div
        style={{
          marginTop: 48,
          padding: "20px 24px",
          borderRadius: 8,
          border: "1px solid var(--rule, #e5e7eb)",
          background: "var(--paper, #f9fafb)",
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Have an original idea of your own?</div>
        <p className="small" style={{ marginBottom: 12 }}>
          Create a permanent, cryptographically verifiable timestamped record in 30 seconds — $0 during Early Access (no credit card required).
        </p>
        <Link href="/start" style={{ color: "var(--accent, #2563eb)", fontWeight: 600, textDecoration: "none" }}>
          Seal your first thought free →
        </Link>
      </div>
    </div>
  );
}
