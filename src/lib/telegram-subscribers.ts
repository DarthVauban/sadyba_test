import "server-only";

import { getDatabase } from "./database";
import type { ActiveTelegramBot } from "./telegram-settings";

type TelegramSubscriptionContext = Pick<ActiveTelegramBot, "botId" | "encrypted">;

function isPrivateSubscriberChat(chatId: string, senderId: string) {
  const id = Number(chatId);
  return chatId === senderId && Number.isSafeInteger(id) && id > 0 && String(id) === chatId;
}

export async function subscribeTelegramChat(bot: TelegramSubscriptionContext, chatId: string, senderId: string) {
  if (!isPrivateSubscriberChat(chatId, senderId)) return false;

  const [subscription] = await getDatabase()`
    INSERT INTO booking_private.telegram_subscribers AS subscriber (bot_id, chat_id)
    SELECT ${bot.botId}::bigint, ${chatId}::bigint
    FROM booking_private.telegram_connections
    WHERE slot = 'active' AND encrypted_token = ${bot.encrypted}
    FOR SHARE
    ON CONFLICT (bot_id, chat_id) DO UPDATE
      SET subscribed_at = CASE WHEN subscriber.unsubscribed_at IS NULL
        THEN subscriber.subscribed_at ELSE statement_timestamp() END,
        unsubscribed_at = NULL
    RETURNING chat_id
  `;
  return Boolean(subscription);
}

export async function unsubscribeTelegramChat(bot: TelegramSubscriptionContext, chatId: string, senderId: string) {
  if (!isPrivateSubscriberChat(chatId, senderId)) return false;

  const [subscription] = await getDatabase()`
    UPDATE booking_private.telegram_subscribers
    SET unsubscribed_at = statement_timestamp()
    WHERE bot_id = ${bot.botId}::bigint AND chat_id = ${chatId}::bigint AND unsubscribed_at IS NULL
      AND EXISTS (
        SELECT 1 FROM booking_private.telegram_connections
        WHERE slot = 'active' AND encrypted_token = ${bot.encrypted}
      )
    RETURNING chat_id
  `;
  return Boolean(subscription);
}

export async function isSubscribedTelegramChat(bot: TelegramSubscriptionContext, chatId: string, senderId: string) {
  if (!isPrivateSubscriberChat(chatId, senderId)) return false;

  const [subscription] = await getDatabase()`
    SELECT 1 FROM booking_private.telegram_subscribers
    WHERE bot_id = ${bot.botId}::bigint AND chat_id = ${chatId}::bigint AND unsubscribed_at IS NULL
      AND EXISTS (
        SELECT 1 FROM booking_private.telegram_connections
        WHERE slot = 'active' AND encrypted_token = ${bot.encrypted}
      )
  `;
  return Boolean(subscription);
}
