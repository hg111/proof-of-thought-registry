import Link from "next/link";
import Divider from "@/components/Divider";

export default function TermsPage() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "48px 0" }}>
      <Link href="/" style={{ fontSize: 13, color: "var(--muted)", textDecoration: "none" }}>
        ← Back to Home
      </Link>

      <div className="kicker" style={{ marginTop: 24 }}>Legal</div>
      <h1 className="h1">Terms of Service</h1>
      <p className="subhead">Effective Date: December 2026</p>

      <Divider />

      <div style={{ lineHeight: 1.7, fontSize: 15 }}>
        <h2 className="h2" style={{ marginTop: 24 }}>1. Service Scope</h2>
        <p>
          Proof of Thought provides cryptographic timestamping, hashing (SHA-256), and custodial recordkeeping
          for digital submissions. It establishes evidence that specific canonical content existed at a recorded
          point in time.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>2. Not Legal Advice or a Patent Filing</h2>
        <p>
          Certificates and public ledger entries do <strong>not</strong> constitute legal advice, patent filing,
          copyright registration, trademark protection, or any governmental filing. A timestamped record supports
          proof of existence and possession at a point in time; it does not determine who legally owns the
          submitted content or replace patents, provisional applications, NDAs, or copyright registrations.
          Consult a qualified attorney for intellectual property protection.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>3. User Authorization &amp; Warranties</h2>
        <p>
          By submitting content, you represent and warrant that you have the right and authority to submit it,
          and that your submission does not violate any confidentiality, employment, intellectual property, or
          third-party obligations.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>4. Early Access &amp; Fair Use</h2>
        <p>
          During Early Access, Genesis and Minted certificates are offered at $0 with no credit card required
          and no future charges; records sealed during Early Access remain permanent and verifiable. To preserve
          custody reliability and prevent abuse, automated submissions, excessive daily requests, and oversized
          uploads may be rate-limited or rejected.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>5. Immutable Custody Notice</h2>
        <p>
          Once a record is issued and hashed into the registry, its cryptographic fingerprint cannot be altered
          without invalidating verification proofs. Do not submit illegal content or material you do not have the
          right to possess.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>6. Control Links &amp; Recovery</h2>
        <p>
          Access to private records, sealed files, and certificate downloads is governed by your private control
          link and token. Keep it stored safely offline — anyone holding your control link can access and append
          to that record.
        </p>

        <h2 className="h2" style={{ marginTop: 24 }}>7. Contact</h2>
        <p>
          Questions regarding these terms can be sent to{" "}
          <a href="mailto:team.proofofthought@gmail.com">team.proofofthought@gmail.com</a>.
        </p>
      </div>
    </div>
  );
}
