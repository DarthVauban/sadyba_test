import "server-only";

import { setTimeout } from "node:timers/promises";
import type { Sql } from "postgres";
import { getDatabase } from "./database";
import { sendTelegramText, TelegramApiError } from "./telegram-api";
import { formatTelegramBooking, type TelegramBooking } from "./telegram-booking-message";
import { getActiveTelegramBot, getTelegramSiteOrigin } from "./telegram-settings";

export type BookingNotificationResult =
  | "sent"
  | "already-sent"
  | "busy"
  | "not-found"
  | "disconnected"
  | "no-subscribers"
  | "unavailable"
  | "failed";

const batchSize = 5;
const batchInterval = 1_000;
let nextBatchAt = 0;

type NotificationTarget = { id: string } | { number: number };
type ActiveBot = NonNullable<Awaited<ReturnType<typeof getActiveTelegramBot>>>;
type BroadcastOutcome = "sent" | "no-subscribers" | "unavailable" | "failed";
type ClaimedBooking = TelegramBooking & {
  id: string;
  claimId: string;
  startedAt: string;
  notificationStatus: "pending" | "failed";
};
type Subscriber = { chatId: string; subscribedAt: string };

function logNotificationError(message: string, error: unknown) {
  console.error(message, {
    type: error instanceof Error ? error.constructor.name : "UnknownError",
    ...(error instanceof TelegramApiError && error.code !== undefined ? { code: error.code } : {}),
  });
}

function activeBotCondition(sql: Sql, bot: ActiveBot) {
  return sql`EXISTS (
    SELECT 1 FROM booking_private.telegram_connections
    WHERE slot = 'active' AND encrypted_token = ${bot.encrypted}
  )`;
}

async function waitForBatch() {
  // Space wave starts across simultaneous broadcasts in this process.
  const now = performance.now();
  const start = Math.max(now, nextBatchAt);
  nextBatchAt = start + batchInterval;
  if (start > now) await setTimeout(start - now);
}

async function sendToSubscriber(
  sql: Sql,
  bot: ActiveBot,
  booking: ClaimedBooking,
  subscriber: Subscriber,
  message: ReturnType<typeof formatTelegramBooking>,
) {
  try {
    await sendTelegramText(bot.token, subscriber.chatId, message.text, message.options);
  } catch (error) {
    if (error instanceof TelegramApiError && error.reason === "recipient-unavailable") {
      await sql`
        UPDATE booking_private.telegram_subscribers SET unsubscribed_at = statement_timestamp()
        WHERE bot_id = ${bot.botId}::bigint AND chat_id = ${subscriber.chatId}::bigint
          AND unsubscribed_at IS NULL AND subscribed_at = ${subscriber.subscribedAt}::text::timestamptz
          AND ${activeBotCondition(sql, bot)}
      `;
      return;
    }
    logNotificationError("Telegram recipient delivery failed.", error);
    return error instanceof TelegramApiError && error.code === 429 ? "rate-limited" : undefined;
  }

  await sql`
    INSERT INTO booking_private.telegram_booking_deliveries (booking_id, bot_id, chat_id)
    VALUES (${booking.id}::uuid, ${bot.botId}::bigint, ${subscriber.chatId}::bigint)
    ON CONFLICT (booking_id, bot_id, chat_id) DO NOTHING
  `;
}

async function finishBooking(
  sql: Sql,
  bot: ActiveBot,
  booking: ClaimedBooking,
  outcome: BroadcastOutcome,
): Promise<BookingNotificationResult> {
  const status = outcome === "no-subscribers" ? "pending" : outcome === "unavailable" ? booking.notificationStatus : outcome;
  const [finished] = await sql<{ active: boolean }[]>`
    WITH bot AS (SELECT ${activeBotCondition(sql, bot)} AS active)
    UPDATE booking_private.requests
    SET notification_status = CASE WHEN bot.active THEN ${status} ELSE notification_status END,
        notification_sent_at = CASE
          WHEN NOT bot.active THEN notification_sent_at
          WHEN ${status} = 'sent' THEN statement_timestamp()
        END,
        notification_claim_id = NULL, notification_claimed_at = NULL
    FROM bot
    WHERE id = ${booking.id}::uuid AND notification_claim_id = ${booking.claimId}::uuid
    RETURNING bot.active
  `;
  if (!finished) return "busy";
  return finished.active ? outcome : "unavailable";
}

async function broadcastBooking(
  sql: Sql,
  bot: ActiveBot,
  booking: ClaimedBooking,
  origin: string,
): Promise<BroadcastOutcome> {
  const message = formatTelegramBooking(booking, origin);
  const activeRecipients = sql`
    FROM booking_private.telegram_subscribers AS subscriber
    WHERE subscriber.bot_id = ${bot.botId}::bigint AND subscriber.unsubscribed_at IS NULL
      AND subscriber.subscribed_at <= ${booking.startedAt}::text::timestamptz
  `;
  const pendingRecipients = sql`
    ${activeRecipients}
      AND NOT EXISTS (
        SELECT 1 FROM booking_private.telegram_booking_deliveries AS delivery
        WHERE delivery.booking_id = ${booking.id}::uuid
          AND delivery.bot_id = subscriber.bot_id AND delivery.chat_id = subscriber.chat_id
      )
  `;

  let lastChatId = "0";
  while (true) {
    await waitForBatch();
    // Keep the one-minute claim fresh before each bounded wave. No transaction spans an API call.
    const [lease] = await sql`
      UPDATE booking_private.requests SET notification_claimed_at = statement_timestamp()
      WHERE id = ${booking.id}::uuid AND notification_claim_id = ${booking.claimId}::uuid
        AND ${activeBotCondition(sql, bot)}
      RETURNING id
    `;
    if (!lease) return "unavailable";

    const recipients = await sql<Subscriber[]>`
      SELECT subscriber.chat_id::text AS "chatId", subscriber.subscribed_at::text AS "subscribedAt"
      ${pendingRecipients} AND subscriber.chat_id > ${lastChatId}::bigint AND ${activeBotCondition(sql, bot)}
      ORDER BY subscriber.chat_id LIMIT ${batchSize}
    `;
    if (!recipients.length) break;

    const wave = await Promise.allSettled(recipients.map((subscriber) => sendToSubscriber(sql, bot, booking, subscriber, message)));
    const unrecorded = wave.find((delivery) => delivery.status === "rejected");
    if (unrecorded) throw unrecorded.reason;
    if (wave.some((delivery) => delivery.status === "fulfilled" && delivery.value === "rate-limited")) break;
    if (recipients.length < batchSize) break;

    lastChatId = recipients[recipients.length - 1].chatId;
  }

  const [summary] = await sql<{ remaining: boolean; active: boolean }[]>`
    SELECT EXISTS (SELECT 1 ${pendingRecipients}) AS remaining,
           EXISTS (SELECT 1 ${activeRecipients}) AS active
  `;
  if (summary.remaining) return "failed";
  return summary.active ? "sent" : "no-subscribers";
}

async function deliverBookingNotification(target: NotificationTarget): Promise<BookingNotificationResult> {
  try {
    const origin = getTelegramSiteOrigin();
    if (!origin) return "unavailable";
    const bot = await getActiveTelegramBot();
    if (!bot) return "disconnected";

    const sql = getDatabase();
    const manual = "number" in target;
    const lookup = manual ? sql`booking_number = ${target.number}` : sql`id = ${target.id}::uuid`;
    const [booking] = await sql<ClaimedBooking[]>`
      UPDATE booking_private.requests
      SET notification_claim_id = gen_random_uuid(), notification_claimed_at = statement_timestamp()
      WHERE ${lookup}
        AND (notification_status = 'pending' OR (${manual} AND notification_status = 'failed'))
        AND ${activeBotCondition(sql, bot)}
        AND (
          notification_claim_id IS NULL
          OR (${manual} AND notification_claimed_at <= statement_timestamp() - interval '1 minute')
        )
      RETURNING id, notification_claim_id AS "claimId", notification_claimed_at::text AS "startedAt",
                notification_status AS "notificationStatus", booking_number AS number,
                created_at AS "createdAt", guest_name AS "guestName", guest_phone AS "guestPhone",
                to_char(check_in, 'YYYY-MM-DD') AS "checkIn", to_char(check_out, 'YYYY-MM-DD') AS "checkOut", status
    `;
    if (!booking) {
      if (!manual) return "busy";

      const [current] = await sql<{ status: string }[]>`
        SELECT notification_status AS status FROM booking_private.requests WHERE ${lookup}
      `;
      if (!current) return "not-found";
      return current.status === "sent" ? "already-sent" : "busy";
    }

    let outcome: BroadcastOutcome;
    try {
      outcome = await broadcastBooking(sql, bot, booking, origin);
    } catch (error) {
      logNotificationError("Telegram notification processing failed.", error);
      outcome = "unavailable";
    }
    return await finishBooking(sql, bot, booking, outcome);
  } catch (error) {
    logNotificationError("Telegram notification processing failed.", error);
    return "unavailable";
  }
}

export async function notifyNewBooking(id: string): Promise<void> {
  await deliverBookingNotification({ id });
}

export async function sendBookingNotification(number: number): Promise<BookingNotificationResult> {
  if (!Number.isInteger(number) || number < 1 || number > 2_147_483_647) return "not-found";

  return deliverBookingNotification({ number });
}
