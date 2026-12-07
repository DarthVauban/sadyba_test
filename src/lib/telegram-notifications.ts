import "server-only";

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
  | "unavailable"
  | "failed";

type NotificationTarget = { id: string } | { number: number };
type ClaimedBooking = TelegramBooking & {
  id: string;
  claimId: string;
};

function logNotificationError(message: string, error: unknown) {
  console.error(message, {
    type: error instanceof Error ? error.constructor.name : "UnknownError",
    ...(error instanceof TelegramApiError && error.code !== undefined ? { code: error.code } : {}),
  });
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
        AND (
          notification_claim_id IS NULL
          OR (${manual} AND notification_claimed_at <= statement_timestamp() - interval '1 minute')
        )
      RETURNING id, notification_claim_id AS "claimId", booking_number AS number,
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

    let delivery: "sent" | "failed" = "sent";
    try {
      const { text, options } = formatTelegramBooking(booking, origin);
      await sendTelegramText(bot.token, bot.chatId, text, options);
    } catch (error) {
      logNotificationError("Telegram notification failed.", error);
      delivery = "failed";
    }

    const [finished] = await sql`
      UPDATE booking_private.requests
      SET notification_status = ${delivery},
          notification_sent_at = CASE WHEN ${delivery} = 'sent' THEN statement_timestamp() END,
          notification_claim_id = NULL, notification_claimed_at = NULL
      WHERE id = ${booking.id}::uuid AND notification_claim_id = ${booking.claimId}::uuid
      RETURNING id
    `;
    return finished ? delivery : "busy";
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
