"use client";

import Link from "next/link";
import Divider from "@/components/Divider";

export default function TractionComingSoon() {
  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "48px 0" }}>
      <Link href="/" style={{ fontSize: 13, color: "var(--muted)", textDecoration: "none" }}>
        ← Back to Home
      </Link>

      <div className="kicker" style={{ marginTop: 24 }}>Wave 2 Preview</div>
      <h1 className="h1">Traction Signals &amp; Deal Room</h1>
      <p className="subhead">Coming soon in Wave 2.</p>

      <Divider />

      <div
        style={{
          marginTop: 24,
          padding: "24px 26px",
          borderRadius: 10,
          border: "1px solid var(--rule, #e5e7eb)",
          background: "var(--paper, #ffffff)",
          lineHeight: 1.65,
          fontSize: 15,
        }}
      >
        <p style={{ margin: "0 0 18px 0" }}>
          Traction Signals and Deal Room tools (non-disclosing acknowledgements, private disclosure links, and
          clickwrap NDA templates) are currently being finalized for Wave 2. Every Minted or Engraved certificate
          sealed during Early Access ($0 right now, first 100 digitally engraved seals free) includes access when
          Wave 2 launches.
        </p>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <Link
            href="/start"
            style={{
              display: "inline-block",
              padding: "11px 18px",
              fontSize: 14,
              fontWeight: 600,
              borderRadius: 6,
              border: "1px solid #2563eb",
              background: "#2563eb",
              color: "#ffffff",
              textDecoration: "none",
            }}
          >
            Seal an Idea Free ($0)
          </Link>
          <Link
            href="/contact"
            style={{
              display: "inline-block",
              padding: "11px 18px",
              fontSize: 14,
              fontWeight: 600,
              borderRadius: 6,
              border: "1px solid var(--rule, #d1d5db)",
              color: "var(--text, #111827)",
              textDecoration: "none",
            }}
          >
            Contact Us for Early Access
          </Link>
        </div>
      </div>
    </div>
  );
}
