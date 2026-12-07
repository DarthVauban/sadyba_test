import "server-only";

import { getDatabase } from "./database";
import {
  deleteTelegramMessage,
  editTelegramMessage,
  sendTelegramReplyKeyboard,
  sendTelegramText,
  TelegramApiError,
  type TelegramIncomingMessage,
} from "./telegram-api";
import { formatTelegramBookingList } from "./telegram-booking-list";
import { getLinkedTelegramOwner } from "./telegram-settings";

const bookingsButton = "Всі заявки";

async function sendBookingMenu(token: string, chatId: string) {
  await sendTelegramReplyKeyboard(token, chatId, "📋 Натисніть «Всі заявки», щоб переглянути нові й підтверджені заявки.", {
    keyboard: [[{ text: bookingsButton }]],
    is_persistent: true,
    resize_keyboard: true,
  });
}

export async function installTelegramBookingMenu(bot: { token: string; chatId: string; encrypted: string }) {
  const sql = getDatabase();
  const [attempt] = await sql<{ claimedAt: string }[]>`
    UPDATE booking_private.telegram_connections
    SET menu_install_attempted_at = statement_timestamp()
    WHERE slot = 'active' AND encrypted_token = ${bot.encrypted} AND chat_id = ${bot.chatId}::bigint
      AND menu_installed_at IS NULL
      AND (menu_install_attempted_at IS NULL OR menu_install_attempted_at <= statement_timestamp() - interval '1 minute')
    RETURNING menu_install_attempted_at::text AS "claimedAt"
  `;
  if (!attempt) return;

  await sendBookingMenu(bot.token, bot.chatId);
  await sql`
    UPDATE booking_private.telegram_connections
    SET menu_installed_at = statement_timestamp(), menu_install_attempted_at = NULL
    WHERE slot = 'active' AND encrypted_token = ${bot.encrypted} AND chat_id = ${bot.chatId}::bigint
      AND menu_install_attempted_at = ${attempt.claimedAt}::text::timestamptz
  `;
}

export async function handleTelegramBookingMessage(token: string, message: TelegramIncomingMessage) {
  if (message.text !== bookingsButton && message.text !== "/start") return;
  const owner = await getLinkedTelegramOwner(token, message.chatId, message.senderId);
  if (!owner) return;

  if (message.text === "/start") {
    await sendBookingMenu(owner.token, owner.chatId);
    return;
  }

  const listReady = await getDatabase().begin(async (transaction) => {
    // Lock the active pairing so concurrent requests cannot create separate lists.
    const [connection] = await transaction<{ messageId: string | null }[]>`
      SELECT booking_list_message_id::text AS "messageId"
      FROM booking_private.telegram_connections
      WHERE slot = 'active' AND encrypted_token = ${owner.encrypted} AND chat_id = ${owner.chatId}::bigint
      FOR UPDATE
    `;
    if (!connection) return false;

    const { text, options } = await formatTelegramBookingList(0, "pending", transaction);
    if (connection.messageId !== null) {
      try {
        await editTelegramMessage(owner.token, owner.chatId, Number(connection.messageId), text, options);
        return true;
      } catch (error) {
        if (!(error instanceof TelegramApiError)) throw error;
        if (error.reason === "message-not-modified") return true;
        if (error.reason !== "message-not-found" && error.reason !== "message-cannot-be-edited") throw error;
      }
    }

    const messageId = await sendTelegramText(owner.token, owner.chatId, text, options);
    await transaction`
      UPDATE booking_private.telegram_connections SET booking_list_message_id = ${messageId}::bigint
      WHERE slot = 'active'
    `;
    return true;
  });

  if (listReady) await deleteTelegramMessage(owner.token, owner.chatId, message.messageId);
}
