import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";
import {
  TEAM_TEST_COOKIE,
  getTeamTestCookieValue,
  verifyAdminSecretValue,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const baseUrl = config.appBaseUrl || new URL(req.url).origin;
  const off = req.nextUrl.searchParams.get("off") === "1";

  if (off) {
    const res = NextResponse.redirect(new URL("/start", baseUrl));
    res.cookies.set({
      name: TEAM_TEST_COOKIE,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  const secret =
    req.nextUrl.searchParams.get("secret") || req.headers.get("x-admin-secret");

  if (!verifyAdminSecretValue(secret)) {
    return NextResponse.json(
      { error: "Invalid or missing ADMIN_SECRET." },
      { status: 403 }
    );
  }

  const cookieVal = getTeamTestCookieValue();
  if (!cookieVal) {
    return NextResponse.json(
      { error: "Server missing ADMIN_SECRET." },
      { status: 500 }
    );
  }

  const host = req.headers.get("host") || "";
  const isLocal =
    host.includes("localhost") ||
    host.includes("127.0.0.1") ||
    host.includes("0.0.0.0") ||
    req.url.includes("localhost");

  const res = NextResponse.redirect(new URL("/start", baseUrl));
  res.cookies.set({
    name: TEAM_TEST_COOKIE,
    value: cookieVal,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !isLocal,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
}
