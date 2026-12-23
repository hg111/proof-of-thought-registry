export const isWillsTheme = process.env.NEXT_PUBLIC_TENANT?.toLowerCase()?.startsWith('will');

export const TENANT_CONFIG = {
    appName: isWillsTheme ? "WILL-SAFE™" : "PROOF OF THOUGHT™",
    heroTitle: isWillsTheme ? "Secure your will and legacy in 30 seconds." : "Seal proof of your idea in 30 seconds.",
    heroSubhead: isWillsTheme 
        ? "Create a permanent, cryptographically verifiable, time-stamped record of your estate documents."
        : "Create a permanent, cryptographically verifiable, time-stamped record showing that you possessed a specific submission at a specific point in time — without public disclosure.",
    disclaimerSmall: isWillsTheme 
        ? "No lawyers required to cryptographically seal your document." 
        : "Not a patent filing or legal advice. Seal first. Share smarter.",
    whatItIs: isWillsTheme ? [
        "A formal cryptographic certificate of your estate documents",
        "A private custody vault that preserves your legacy",
        "A time-stamped chain of your will as it evolves",
        "A secure deal room to share access with family or executors"
    ] : [
        "A formal cryptographic certificate of existence & possession",
        "A private custody vault that preserves your sealed ideas",
        "A cryptographic chain records your idea as it evolves over time",
        "Early traction signals for original ideas (coming soon)"
    ],
    whatItIsNot: isWillsTheme ? [
        "Not a substitute for formal legal execution in some jurisdictions",
        "Not a public registry of your private assets",
        "Not legal advice",
        "Not a disclosure of your will"
    ] : [
        "Not a patent filing",
        "Not legal advice",
        "Not a government registry",
        "Not a disclosure or publication of your idea",
        "Not a determination of legal ownership or third-party confidentiality"
    ],
    howItWorks: isWillsTheme ? [
        { title: "Upload your document.", desc: "Paste or upload the text of your will or trust." },
        { title: "We time-seal and preserve it.", desc: "We compute a cryptographic fingerprint and record custody." },
        { title: "Receive your certificate.", desc: "Download a formal PDF with a private verification link." },
        { title: "Grant access.", desc: "Securely give executors access via the Deal Room." }
    ] : [
        { title: "Enter your idea.", desc: "Paste your original text." },
        { title: "We time-seal and preserve it.", desc: "We compute a cryptographic fingerprint and record custody." },
        { title: "Receive your certificate.", desc: "Download a formal PDF with a public verification link." },
        { title: "Get traction.", desc: "Receive early market validation or valuation signals." }
    ],
    startTitle: isWillsTheme ? "Create a Cryptographic Will Record" : "Create a Cryptographic Certificate of Possession",
    startSection2: isWillsTheme ? "2. The Document" : "2. The Thought",
    startPlaceholder: isWillsTheme ? "Paste or type the contents of your will, trust, or estate document here..." : "Enter your idea, claim, or prose here directly...",
    tierDescriptions: {
        genesis: isWillsTheme 
            ? "Create a permanent, cryptographically verifiable, time-stamped record of your estate documents."
            : "Create a permanent, cryptographically verifiable, time-stamped record showing that you possessed an original idea at a specific moment in time.",
        minted: isWillsTheme
            ? "Everything in Genesis, plus Traction Dashboard. Track verification signals and chain-of-custody analytics for your estate."
            : "Everything in Genesis, plus an embedded Minted evidentiary seal on your certificate and included access to the Traction Dashboard when Wave 2 launches.",
        engraved: isWillsTheme
            ? "Everything in Minted, plus Deal Room. Securely give executors access via clicking a private link, and attach Clickwrap NDAs."
            : "Everything in Minted, plus high-resolution downloadable Engraved Seal (PNG) and included access to Deal Room when Wave 2 launches. (Paid $99 orders also unlock 15 MB/file, 25 files/chain custody.)"
    },
    recordType: isWillsTheme ? "Estate Record" : "Genesis Record",
    whitepaperLinkText: "", // Hidden during Wave 1 launch pending legal/provisional review
    footerTagline: isWillsTheme ? "WILL-SAFE™ \u2022 Cryptographic Custody" : "PROOF OF THOUGHT™ \u2022 Patent Pending",
};
