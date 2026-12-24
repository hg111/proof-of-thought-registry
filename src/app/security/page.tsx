import Link from "next/link";
import Divider from "@/components/Divider";

export default function SecurityPage() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "48px 0" }}>
      <Link href="/" className="small" style={{ fontSize: 13, color: "var(--muted)", textDecoration: "none" }}>
        ← Back to Home
      </Link>

      <div className="kicker" style={{ marginTop: 24 }}>Security &amp; Custody</div>
      <h1 className="h1">How Your Idea Is Protected</h1>
      <p className="subhead">
        A plain-English overview of how Proof of Thought™ protects your ideas, what stays private, and which vault mode fits your comfort level.
      </p>

      <Divider />

      <div style={{ lineHeight: 1.7, fontSize: 15 }}>
        <h2 className="h2" style={{ marginTop: 24 }}>1. Two Ways to Protect Your Idea</h2>
        <p>
          You can choose the level of privacy that fits your workflow before sealing anything:
        </p>
        <ul className="list">
          <li>
            <strong>Offline Vault (Zero-Upload):</strong> Your idea never leaves your computer. Your browser creates a unique SHA-256 digital fingerprint locally, and only that 64-character fingerprint is sent to us to be timestamped and sealed. Zero bytes of your text or file ever touch our servers.
          </li>
          <li>
            <strong>Private Online Vault (Encrypted at Rest):</strong> If you want a convenient online backup you can download anytime, your submission and attached files are encrypted in transit over HTTPS and encrypted at rest on our server using <strong>AES-256-GCM</strong>.
          </li>
        </ul>

        <h2 className="h2" style={{ marginTop: 28 }}>2. Why AES-256-GCM Matters (In Plain English)</h2>
        <p>
          AES-256-GCM is the same encryption standard trusted by major banks, Apple FileVault, 1Password, and U.S. government Top Secret systems. Here is what that gives you:
        </p>
        <ul className="list">
          <li>
            <strong>Practically unbreakable strength:</strong> A 256-bit key has more possible combinations than atoms in the observable universe. Even against future quantum computers, it retains roughly 128 bits of effective security, which remains unbreakable.
          </li>
          <li>
            <strong>Built-in tamper detection:</strong> Unlike older encryption methods that only scramble bytes, GCM attaches a cryptographic integrity seal to every encrypted record and file. If even a single bit on disk is altered or corrupted, decryption immediately rejects it instead of silently returning broken data.
          </li>
          <li>
            <strong>Protects raw backups and disk snapshots:</strong> If anyone ever obtained a raw copy of our database or disk backup without the separate secret encryption key, every Online Vault idea, PDF, and uploaded file appears as unreadable random noise.
          </li>
        </ul>

        <h2 className="h2" style={{ marginTop: 28 }}>3. What Is Public vs. What Stays Private</h2>
        <ul className="list">
          <li>
            <strong>Public verification pages (/verify):</strong> Display only non-sensitive metadata: Certificate ID, Registry Number, UTC timestamp, vault mode, hash algorithm, SHA-256 fingerprint, and issuance status.
          </li>
          <li>
            <strong>Optional Public Ledger:</strong> If you opt to list a record, only its Chain ID, timestamps, entry count, and status are indexed publicly.
          </li>
          <li>
            <strong>Always private:</strong> Your original text, uploaded files, PDFs, and email address are never published, never sold, and never used to train AI models.
          </li>
        </ul>

        <h2 className="h2" style={{ marginTop: 28 }}>4. Honest Security Boundaries</h2>
        <p>
          We believe in being straightforward about trust boundaries. In the <strong>Private Online Vault</strong>, encryption protects your data in transit and at rest, while our server holds the encryption key in isolated environment variables so it can generate PDF certificates and serve downloads when you open your private Control Link.
        </p>
        <p>
          If you want zero reliance on any server holding a key, choose <strong>Offline Vault (Zero-Upload)</strong>. Because zero bytes of your content are ever uploaded, there is nothing stored on our servers to access or leak. Just keep an exact, unmodified copy of your original file or text safely backed up offline.
        </p>

        <h2 className="h2" style={{ marginTop: 28 }}>5. Independent Verification &amp; Control Links</h2>
        <p>
          Every public verification page includes a browser-based <strong>Local Verifier</strong> so anyone can drop an original file or paste text locally to confirm an exact SHA-256 match with zero uploads.
        </p>
        <p>
          Your private Control Link acts like the password to your record. Store it (and your downloaded Control Slip) safely, and do not share it publicly.
        </p>

        <h2 className="h2" style={{ marginTop: 28 }}>6. Questions</h2>
        <p>
          For security questions or responsible disclosure, email{" "}
          <a href="mailto:team.proofofthought@gmail.com">team.proofofthought@gmail.com</a>.
        </p>

        <div style={{ marginTop: 32 }}>
          <Link href="/start" style={{ color: "var(--accent, #2563eb)", fontWeight: 600, textDecoration: "none" }}>
            Seal an idea now →
          </Link>
        </div>
      </div>
    </div>
  );
}
