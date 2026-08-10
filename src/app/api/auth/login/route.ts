import { NextResponse } from "next/server";
import { AUTH_COOKIE, cookieMaxAgeSeconds, createToken } from "@/lib/auth";

export const runtime = "nodejs";

/** Length-independent comparison, so we don't leak the passcode character by character. */
function matches(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function POST(request: Request) {
  const passcode = process.env.APP_PASSCODE;
  const secret = process.env.AUTH_SECRET;
  if (!passcode || !secret) {
    return NextResponse.json(
      { error: "APP_PASSCODE and AUTH_SECRET need to be set before you can sign in." },
      { status: 500 },
    );
  }

  let supplied = "";
  try {
    const body = (await request.json()) as { passcode?: unknown };
    supplied = typeof body.passcode === "string" ? body.passcode : "";
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  if (!matches(supplied, passcode)) {
    return NextResponse.json({ error: "That's not the passcode." }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE, await createToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: cookieMaxAgeSeconds(),
  });
  return response;
}
