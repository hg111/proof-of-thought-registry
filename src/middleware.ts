// src/middleware.ts
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const COOKIE_NAME = "pot_private_access";

const PUBLIC_TRACTION_APIS = [
  "/api/traction/record",
  "/api/traction/signals",
  "/api/traction/invite/validate",
  "/api/traction/submit",
  "/api/traction/accept-nda",
  "/api/traction/request-disclosure",
];

function isPublicPath(pathname: string) {
  // Next internals + static assets
  if (pathname.startsWith("/_next")) return true;
  if (pathname.startsWith("/favicon")) return true;
  if (pathname === "/robots.txt") return true;
  if (pathname.startsWith("/sitemap")) return true;
  if (pathname.startsWith("/assets")) return true;

  // Public verification & verifier portals
  if (pathname.startsWith("/verify")) return true;
  if (pathname.startsWith("/public-verify")) return true;
  if (pathname.startsWith("/v/")) return true;
  if (pathname === "/v") return true;
  if (pathname.startsWith("/ack/recipient")) return true;

  // Public informational & legal pages
  if (pathname === "/contact") return true;
  if (pathname === "/terms") return true;
  if (pathname === "/privacy") return true;
  if (pathname === "/security") return true;

  // Stripe webhook must remain reachable
  if (pathname.startsWith("/api/webhooks/stripe")) return true;

  // Gate page + gate form action must be public
  if (pathname === "/gate") return true;
  if (pathname === "/api/private-access") return true;

  // Public Ledger
  if (pathname.startsWith("/public-ledger")) return true;
  if (pathname.startsWith("/api/public-ledger")) return true;

  // Public-facing traction APIs only (never blanket-bypass /api/traction/*)
  if (PUBLIC_TRACTION_APIS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return true;
  }

  // Everything else is gated when ENABLE_PRIVATE_GATE=true
  return false;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const tractionEnabled = process.env.NEXT_PUBLIC_ENABLE_TRACTION_UI === "true";

  if (!tractionEnabled) {
    if (pathname === "/api/traction" || pathname.startsWith("/api/traction/")) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (
      pathname === "/v" ||
      pathname.startsWith("/v/") ||
      pathname === "/ack" ||
      pathname.startsWith("/ack/")
    ) {
      const url = req.nextUrl.clone();
      url.pathname = "/traction";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // Private gate is opt-in only; public launch runs with gate disabled by default
  if (process.env.ENABLE_PRIVATE_GATE !== "true") {
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) return NextResponse.next();

  const hasAccess = req.cookies.get(COOKIE_NAME)?.value === "1";
  if (hasAccess) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/gate";
  url.searchParams.set("next", pathname + (search || ""));
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/:path*"],
};
