import "./globals.css";
import type { Metadata } from "next";
import { NavWrapper } from "@/components/NavWrapper";
import { TENANT_CONFIG, isWillsTheme } from "@/lib/tenant";

function getSiteUrl(): URL {
  const raw = process.env.APP_BASE_URL;
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // fall through to production URL
    }
  }
  return new URL("https://www.proof-of-thought.com");
}

const BRAND_NAME = isWillsTheme ? TENANT_CONFIG.appName : "Proof of Thought™";
const OG_TITLE = `${BRAND_NAME}: Seal Proof of Your Idea in 30 Seconds`;
const OG_DESCRIPTION =
  "Timestamp what you created in 30 seconds. Kept private, never made public. Early Access: $0 (first 100 digitally engraved seals free).";

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: TENANT_CONFIG.appName, // Dynamic based on tenant
  description: OG_DESCRIPTION,
  openGraph: {
    type: "website",
    url: "/",
    siteName: TENANT_CONFIG.appName,
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    images: [
      {
        url: "/assets/og-card-v2.jpg",
        width: 2400,
        height: 1260,
        type: "image/jpeg",
        alt: `${BRAND_NAME}: Seal Proof of Your Idea in 30 Seconds`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    images: ["/assets/og-card-v2.jpg"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`bg-gray-50 text-gray-900 ${isWillsTheme ? 'theme-wills' : ''}`}>
        <NavWrapper />
        <div className="container mx-auto px-6">{children}</div>
      </body>
    </html>
  );
}
