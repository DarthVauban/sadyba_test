import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getDatabase } from "./database";
import { getConfiguredSiteOrigin } from "./site-origin";
import { findTelegramChat, verifyTelegramBot } from "./telegram-api";

export type TelegramSettings = {
  available: boolean;
  connectedBot: string | null;
  pending: { username: string; url: string } | null;
};

const ivLength = 12;
const tagLength = 16;

function getTokenKey() {
  const value = process.env.TELEGRAM_TOKEN_KEY?.trim();
  return value && /^[a-fA-F0-9]{64}$/.test(value) ? Buffer.from(value, "hex") : null;
}

export function getTelegramSiteOrigin() {
  return getConfiguredSiteOrigin()?.origin ?? null;
}

function encryptToken(token: string, key: Buffer) {
  const iv = randomBytes(ivLength);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function decryptToken(value: string, key: Buffer) {
  const encrypted = Buffer.from(value, "base64url");
  const tagEnd = ivLength + tagLength;
  const decipher = createDecipheriv("aes-256-gcm", key, encrypted.subarray(0, ivLength));
  decipher.setAuthTag(encrypted.subarray(ivLength, tagEnd));
  return Buffer.concat([decipher.update(encrypted.subarray(tagEnd)), decipher.final()]).toString("utf8");
}

export async function getTelegramSettings(): Promise<TelegramSettings> {
  const unavailable = { available: false, connectedBot: null, pending: null };
  if (!getTokenKey() || !getTelegramSiteOrigin()) return unavailable;

  try {
    const connections = await getDatabase()<{ slot: "active" | "pending"; username: string; code: string | null }[]>`
      SELECT slot, bot_username AS username, pairing_code AS code
      FROM booking_private.telegram_connections
      WHERE slot = 'active' OR expires_at > statement_timestamp()
    `;
    const candidate = connections.find((connection) => connection.slot === "pending");
    return {
      available: true,
      connectedBot: connections.find((connection) => connection.slot === "active")?.username ?? null,
      pending: candidate?.code ? {
        username: candidate.username,
        url: `https://t.me/${candidate.username}?start=${candidate.code}`,
      } : null,
    };
  } catch (error) {
    console.error("Could not load Telegram settings.", error instanceof Error ? error.name : "UnknownError");
    return unavailable;
  }
}

export async function startTelegramPairing(token: string): Promise<"ready" | "webhook" | "unavailable"> {
  const key = getTokenKey();
  if (!key || !getTelegramSiteOrigin()) return "unavailable";

  const { username, hasWebhook } = await verifyTelegramBot(token);
  if (hasWebhook) return "webhook";

  const encrypted = encryptToken(token, key);
  const code = randomBytes(24).toString("base64url");
  await getDatabase()`
    INSERT INTO booking_private.telegram_connections (slot, bot_username, encrypted_token, pairing_code, expires_at)
    VALUES ('pending', ${username}, ${encrypted}, ${code}, statement_timestamp() + interval '30 minutes')
    ON CONFLICT (slot) DO UPDATE SET bot_username = EXCLUDED.bot_username,
      encrypted_token = EXCLUDED.encrypted_token, pairing_code = EXCLUDED.pairing_code, expires_at = EXCLUDED.expires_at
  `;
  return "ready";
}

export async function completeTelegramPairing(): Promise<"connected" | "waiting" | "expired" | "unavailable"> {
  const key = getTokenKey();
  if (!key || !getTelegramSiteOrigin()) return "unavailable";

  const sql = getDatabase();
  const [candidate] = await sql<{ encrypted: string; code: string }[]>`
    SELECT encrypted_token AS encrypted, pairing_code AS code
    FROM booking_private.telegram_connections
    WHERE slot = 'pending' AND expires_at > statement_timestamp()
  `;
  if (!candidate) return "expired";

  const chatId = await findTelegramChat(decryptToken(candidate.encrypted, key), candidate.code);
  if (!chatId) return "waiting";

  const [active] = await sql`
    WITH pairing AS (
      DELETE FROM booking_private.telegram_connections
      WHERE slot = 'pending' AND pairing_code = ${candidate.code} AND expires_at > statement_timestamp()
      RETURNING bot_username, encrypted_token
    )
    INSERT INTO booking_private.telegram_connections (slot, bot_username, encrypted_token, chat_id)
    SELECT 'active', bot_username, encrypted_token, ${chatId}::bigint FROM pairing
    ON CONFLICT (slot) DO UPDATE SET bot_username = EXCLUDED.bot_username,
      encrypted_token = EXCLUDED.encrypted_token, chat_id = EXCLUDED.chat_id,
      menu_installed_at = NULL, menu_install_attempted_at = NULL, booking_list_message_id = NULL
    RETURNING slot
  `;
  return active ? "connected" : "expired";
}

export async function getActiveTelegramBot({ pauseForPairing = false } = {}) {
  const key = getTokenKey();
  if (!key) return null;

  const [active] = await getDatabase()<{ encrypted: string; chatId: string; menuInstalled: boolean }[]>`
    SELECT active.encrypted_token AS encrypted, active.chat_id::text AS "chatId",
           active.menu_installed_at IS NOT NULL AS "menuInstalled"
    FROM booking_private.telegram_connections AS active
    WHERE active.slot = 'active'
      AND (NOT ${pauseForPairing} OR NOT EXISTS (
        SELECT 1 FROM booking_private.telegram_connections AS candidate
        WHERE candidate.slot = 'pending' AND candidate.bot_username = active.bot_username
          AND candidate.expires_at > statement_timestamp()
      ))
  `;
  return active ? { ...active, token: decryptToken(active.encrypted, key) } : null;
}

export async function getLinkedTelegramOwner(token: string, chatId: string, senderId: string) {
  if (chatId !== senderId) return null;

  const active = await getActiveTelegramBot();
  return active?.chatId === chatId && active.token === token ? active : null;
}
