import { NextResponse } from "next/server";
import {
  computeSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  timingSafeStringEqual,
} from "@/lib/session-token";

export async function POST(request: Request) {
  const expectedPasscode = process.env.LIFEHUB_PASSCODE?.trim();
  if (!expectedPasscode) {
    return NextResponse.json({ ok: true, mode: "open" });
  }

  let submitted = "";
  try {
    const body = (await request.json()) as { passcode?: unknown };
    if (typeof body.passcode === "string") {
      submitted = body.passcode;
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  if (!submitted || !timingSafeStringEqual(submitted, expectedPasscode)) {
    return NextResponse.json(
      { error: "Incorrect passcode." },
      { status: 401 }
    );
  }

  const token = await computeSessionToken(
    expectedPasscode,
    process.env.LIFEHUB_SESSION_SECRET
  );
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
