import Link from "next/link";
import Divider from "@/components/Divider";

export default function PrivacyPage() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "48px 0" }}>
      <Link href="/" style={{ fontSize: 13, color: "var(--muted)", textDecoration: "none" }}>
        ← Back to Home
      </Link>

      <div className="kicker" style={{ marginTop: 24 }}>Legal</div>
      <h1 className="h1">Privacy Policy</h1>
      <p className="subhead">Effective Date: December 2026</p>

      <Divider />

      <div style={{ lineHeight: 1.7, fontSize: 15 }}>
        <h2 className="h2" style={{ marginTop: 24 }}>1. Private by Default</h2>
        <p>
          Submitted content, attached artifacts, and holder email addresses are kept private by default. Public
          verification pages display only non-sensitive metadata (Certificate ID, Registry Number, timestamp,
          hash algorithm, SHA-256 hash, and issuance status).
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>2. Optional Public Ledger Listing</h2>
        <p>
          If you explicitly opt to list a record on the Public Ledger, only its Chain ID, timestamps, count of
          sealed entries, and status are indexed publicly. The underlying text and files remain private.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>3. Data We Collect</h2>
        <ul className="list">
          <li>Submission text, optional title, holder name, optional holder email, and uploaded chain files.</li>
          <li>Cryptographic hashes, generated PDF certificates, seals, and timestamps.</li>
          <li>Transient request IP addresses for rate limiting and abuse prevention.</li>
          <li>Payment session identifiers processed securely via Stripe when paid tiers are used.</li>
        </ul>

        <h2 className="h2" style={{ marginTop: 24 }}>4. No AI Training or Secondary Commercialization</h2>
        <p>
          We do not use your submitted ideas, documents, or attached artifacts to train AI or machine learning
          models, and we do not sell, license, or commercially exploit your private content.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>5. Control Link &amp; Token Responsibility</h2>
        <p>
          We use capability tokens in private control links rather than requiring user accounts. Treat your
          private control link like a password — do not share it publicly.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>6. Contact</h2>
        <p>
          For privacy questions or inquiries, email{" "}
          <a href="mailto:team.proofofthought@gmail.com">team.proofofthought@gmail.com</a>.
        </p>
      </div>
    </div>
  );
}
