import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session-token";

const PUBLIC_PATHS = new Set([
  "/unlock",
  "/api/auth/unlock",
  "/api/auth/logout",
  "/api/cron/reminders",
  "/manifest.webmanifest",
  "/sw.js",
  "/icon.svg",
  "/favicon.ico",
]);

export async function middleware(request: NextRequest) {
  const passcode = process.env.LIFEHUB_PASSCODE?.trim();
  if (!passcode) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/_next/") || PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  const cookieVal = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const secret = process.env.LIFEHUB_SESSION_SECRET;
  const valid = await verifySessionToken(cookieVal, passcode, secret);
  if (valid) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const unlockUrl = new URL("/unlock", request.url);
  const nextTarget = `${pathname}${search}`;
  if (nextTarget && nextTarget !== "/") {
    unlockUrl.searchParams.set("next", nextTarget);
  }
  return NextResponse.redirect(unlockUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
