import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { getDatabase } from "./database";
import { getConfiguredSiteOrigin } from "./site-origin";

const sessionCookie = "sadyba-admin-session";
const sessionDuration = 12 * 60 * 60;

function cookieOptions(maxAge: number) {
  return {
    path: "/admin",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !getConfiguredSiteOrigin()?.demoHttp,
    maxAge,
  } as const;
}

function getCredentials() {
  const login = process.env.ADMIN_LOGIN?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!login || login.length > 64 || !password || password.length > 1024 || !process.env.DATABASE_URL) {
    return null;
  }
  return { login, password };
}

export function isOwnerLoginConfigured() {
  return getCredentials() !== null;
}

function sameValue(first: string, second: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(first), digest(second));
}

function getSessionHash(token: string | undefined, credentials: NonNullable<ReturnType<typeof getCredentials>>) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  // Binding the lookup key to the credentials invalidates old sessions when either value changes.
  return createHmac("sha256", credentials.password)
    .update(`session:${credentials.login}\0${token}`)
    .digest("hex");
}

export async function getOwnerSessionState(): Promise<"valid" | "invalid" | "unavailable"> {
  const credentials = getCredentials();
  if (!credentials) return "invalid";

  const cookieStore = await cookies();
  const sessionHash = getSessionHash(cookieStore.get(sessionCookie)?.value, credentials);
  if (!sessionHash) return "invalid";

  try {
    const [session] = await getDatabase()`
      SELECT 1 FROM booking_private.admin_sessions
      WHERE session_hash = ${sessionHash} AND expires_at > statement_timestamp()
    `;
    return session ? "valid" : "invalid";
  } catch (error) {
    console.error("Owner session check failed.", error instanceof Error ? error.name : "UnknownError");
    return "unavailable";
  }
}

export async function isOwnerSignedIn() {
  return (await getOwnerSessionState()) === "valid";
}

type LoginResult = "signed-in" | "invalid" | "limited" | "unavailable";

export async function startOwnerSession(login: string, password: string): Promise<LoginResult> {
  const credentials = getCredentials();
  if (!credentials) return "unavailable";

  // Vercel supplies this header. Other environments share a single limit.
  const ip = process.env.VERCEL === "1" ? (await headers()).get("x-vercel-forwarded-for") : null;
  const sourceHash = createHmac("sha256", credentials.password)
    .update(`login:${ip && isIP(ip) ? ip : "local"}`)
    .digest("hex");
  const sql = getDatabase();
  const [attempt] = await sql`
    INSERT INTO booking_private.admin_login_limits AS limits (source_hash, attempts, expires_at)
    VALUES (${sourceHash}, 1, statement_timestamp() + interval '10 minutes')
    ON CONFLICT (source_hash) DO UPDATE
      SET attempts = CASE WHEN limits.expires_at <= statement_timestamp() THEN 1 ELSE limits.attempts + 1 END,
          expires_at = CASE WHEN limits.expires_at <= statement_timestamp() THEN EXCLUDED.expires_at ELSE limits.expires_at END
      WHERE limits.attempts < 10 OR limits.expires_at <= statement_timestamp()
    RETURNING attempts
  `;
  if (!attempt) return "limited";

  const loginMatches = sameValue(login.trim().toLowerCase(), credentials.login);
  const passwordMatches = sameValue(password, credentials.password);
  if (!loginMatches || !passwordMatches) return "invalid";

  const cookieStore = await cookies();
  const previous = getSessionHash(cookieStore.get(sessionCookie)?.value, credentials);
  const token = randomBytes(32).toString("base64url");
  const sessionHash = getSessionHash(token, credentials);

  await sql.begin(async (transaction) => {
    await transaction`
      DELETE FROM booking_private.admin_login_limits
      WHERE source_hash = ${sourceHash} OR expires_at <= statement_timestamp()
    `;
    await transaction`
      DELETE FROM booking_private.admin_sessions
      WHERE session_hash = ${previous} OR expires_at <= statement_timestamp()
    `;
    await transaction`
      INSERT INTO booking_private.admin_sessions (session_hash, expires_at)
      VALUES (${sessionHash}, statement_timestamp() + ${sessionDuration} * interval '1 second')
    `;
  });

  cookieStore.set(sessionCookie, token, cookieOptions(sessionDuration));
  return "signed-in";
}

export async function endOwnerSession() {
  const cookieStore = await cookies();
  const credentials = getCredentials();
  const sessionHash = credentials && getSessionHash(cookieStore.get(sessionCookie)?.value, credentials);

  try {
    if (sessionHash) {
      await getDatabase()`DELETE FROM booking_private.admin_sessions WHERE session_hash = ${sessionHash}`;
    }
  } finally {
    cookieStore.set(sessionCookie, "", cookieOptions(0));
  }
}
