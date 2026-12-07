import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { getDatabase } from "./database";
import { getConfiguredSiteOrigin } from "./site-origin";
import { isTelegramBotToken, verifyTelegramBot } from "./telegram-api";

export type TelegramSettings = {
  available: boolean;
  connectedBot: string | null;
};

export type ActiveTelegramBot = { encrypted: string; token: string; botId: string };

type StoredTelegramBot = {
  encrypted: string;
  legacyChatId: string | null;
  legacyListMessageId: string | null;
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

function decodeActiveBot({ encrypted }: StoredTelegramBot, key: Buffer): ActiveTelegramBot {
  const data = Buffer.from(encrypted, "base64url");
  const tagEnd = ivLength + tagLength;
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, ivLength));
  decipher.setAuthTag(data.subarray(ivLength, tagEnd));
  const token = Buffer.concat([decipher.update(data.subarray(tagEnd)), decipher.final()]).toString("utf8");
  const botId = token.slice(0, token.indexOf(":"));
  if (!isTelegramBotToken(token) || !Number.isSafeInteger(Number(botId))) {
    throw new Error("Invalid stored Telegram bot token.");
  }
  return { encrypted, token, botId };
}

function readStoredBot(sql: Sql | TransactionSql, lock = false) {
  return sql<StoredTelegramBot[]>`
    SELECT encrypted_token AS encrypted, chat_id::text AS "legacyChatId",
           booking_list_message_id::text AS "legacyListMessageId"
    FROM booking_private.telegram_connections
    WHERE slot = 'active'
    ${lock ? sql`FOR UPDATE` : sql``}
  `;
}

async function importLegacySubscriber(transaction: TransactionSql, active: StoredTelegramBot, botId: string) {
  if (!active.legacyChatId) return;

  await transaction`
    INSERT INTO booking_private.telegram_subscribers (bot_id, chat_id, booking_list_message_id)
    VALUES (${botId}::bigint, ${active.legacyChatId}::bigint, ${active.legacyListMessageId}::bigint)
    ON CONFLICT (bot_id, chat_id) DO NOTHING
  `;
  await transaction`
    UPDATE booking_private.telegram_connections
    SET chat_id = NULL, booking_list_message_id = NULL,
        menu_installed_at = NULL, menu_install_attempted_at = NULL
    WHERE slot = 'active'
  `;
}

export async function getTelegramSettings(): Promise<TelegramSettings> {
  const unavailable = { available: false, connectedBot: null };
  if (!getTokenKey() || !getTelegramSiteOrigin()) return unavailable;

  try {
    const [bot] = await getDatabase()<{ username: string }[]>`
      SELECT bot_username AS username
      FROM booking_private.telegram_connections
      WHERE slot = 'active'
    `;
    return { available: true, connectedBot: bot?.username ?? null };
  } catch (error) {
    console.error("Could not load Telegram settings.", error instanceof Error ? error.name : "UnknownError");
    return unavailable;
  }
}

export async function connectTelegramBot(token: string): Promise<"connected" | "webhook" | "unavailable"> {
  const key = getTokenKey();
  if (!key || !getTelegramSiteOrigin()) return "unavailable";

  const { username, hasWebhook } = await verifyTelegramBot(token);
  if (hasWebhook) return "webhook";
  await getDatabase().begin(async (transaction) => {
    const [active] = await readStoredBot(transaction, true);
    let previous: ActiveTelegramBot | undefined;
    if (active) {
      try {
        previous = decodeActiveBot(active, key);
      } catch (error) {
        if (active.legacyChatId) throw error;
      }
      if (previous) await importLegacySubscriber(transaction, active, previous.botId);
    }

    // Re-saving the current token leaves in-flight polling and deliveries valid.
    const encrypted = previous?.token === token ? previous.encrypted : encryptToken(token, key);
    await transaction`
      INSERT INTO booking_private.telegram_connections (slot, bot_username, encrypted_token)
      VALUES ('active', ${username}, ${encrypted})
      ON CONFLICT (slot) DO UPDATE SET
        bot_username = EXCLUDED.bot_username, encrypted_token = EXCLUDED.encrypted_token
    `;
    await transaction`DELETE FROM booking_private.telegram_connections WHERE slot = 'pending'`;
  });

  return "connected";
}

export async function getActiveTelegramBot(): Promise<ActiveTelegramBot | null> {
  const key = getTokenKey();
  if (!key) return null;
  const sql = getDatabase();
  const [active] = await readStoredBot(sql);
  if (!active) return null;
  if (!active.legacyChatId) return decodeActiveBot(active, key);

  return sql.begin(async (transaction) => {
    const [current] = await readStoredBot(transaction, true);
    if (!current) return null;
    const bot = decodeActiveBot(current, key);
    await importLegacySubscriber(transaction, current, bot.botId);
    return bot;
  });
}
