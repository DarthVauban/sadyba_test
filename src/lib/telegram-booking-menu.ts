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
import type { ActiveTelegramBot } from "./telegram-settings";
import { subscribeTelegramChat, unsubscribeTelegramChat } from "./telegram-subscribers";

const bookingsButton = "Всі заявки";

async function sendBookingMenu(token: string, chatId: string) {
  await sendTelegramReplyKeyboard(token, chatId, "🔔 Сповіщення увімкнено. Натисніть «Всі заявки», щоб переглянути нові й підтверджені заявки.", {
    keyboard: [[{ text: bookingsButton }]],
    is_persistent: true,
    resize_keyboard: true,
  });
}

export async function handleTelegramBookingMessage(
  bot: ActiveTelegramBot,
  message: TelegramIncomingMessage,
) {
  const { chatId, senderId, text } = message;
  if (chatId !== senderId) return;

  if (text === "/start") {
    if (await subscribeTelegramChat(bot, chatId, senderId)) await sendBookingMenu(bot.token, chatId);
    return;
  }
  if (text === "/stop") {
    if (await unsubscribeTelegramChat(bot, chatId, senderId)) {
      await sendTelegramReplyKeyboard(bot.token, chatId,
        "Сповіщення вимкнено. Щоб підписатися знову, надішліть /start.", { remove_keyboard: true });
    }
    return;
  }
  if (text !== bookingsButton) return;

  const listReady = await getDatabase().begin(async (transaction) => {
    // Lock the subscriber so concurrent requests cannot create separate lists for the same chat.
    const [connection] = await transaction<{ messageId: string | null }[]>`
      SELECT booking_list_message_id::text AS "messageId"
      FROM booking_private.telegram_subscribers
      WHERE bot_id = ${bot.botId}::bigint AND chat_id = ${chatId}::bigint AND unsubscribed_at IS NULL
        AND EXISTS (
          SELECT 1 FROM booking_private.telegram_connections
          WHERE slot = 'active' AND encrypted_token = ${bot.encrypted}
        )
      FOR UPDATE
    `;
    if (!connection) return false;

    const { text, options } = await formatTelegramBookingList(0, "pending", transaction);
    if (connection.messageId !== null) {
      try {
        await editTelegramMessage(bot.token, chatId, Number(connection.messageId), text, options);
        return true;
      } catch (error) {
        if (!(error instanceof TelegramApiError)) throw error;
        if (error.reason === "message-not-modified") return true;
        if (error.reason !== "message-not-found" && error.reason !== "message-cannot-be-edited") throw error;
      }
    }

    const messageId = await sendTelegramText(bot.token, chatId, text, options);
    await transaction`
      UPDATE booking_private.telegram_subscribers SET booking_list_message_id = ${messageId}::bigint
      WHERE bot_id = ${bot.botId}::bigint AND chat_id = ${chatId}::bigint
    `;
    return true;
  });

  if (listReady) await deleteTelegramMessage(bot.token, chatId, message.messageId);
}
