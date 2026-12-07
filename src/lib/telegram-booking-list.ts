import "server-only";

import type { Sql, TransactionSql } from "postgres";
import type { AdminBooking } from "./admin-bookings";
import { formatBookingNights, formatStayDate, submittedDate, submittedTime } from "./booking-presentation";
import { getDatabase } from "./database";
import type { TelegramMessageOptions } from "./telegram-api";
import { escapeTelegramHtml } from "./telegram-booking-message";

export type TelegramBookingListStatus = "pending" | "confirmed";

type ListBooking = Pick<AdminBooking, "number" | "guestName" | "guestPhone" | "checkIn" | "checkOut">;
type BookingPage = { total: number; page: number; bookings: ListBooking[] };

const pageSize = 4;

export async function formatTelegramBookingList(
  requestedPage = 0,
  status: TelegramBookingListStatus = "pending",
  sql: Sql | TransactionSql = getDatabase(),
): Promise<{ text: string; options: TelegramMessageOptions }> {
  const wantedPage = Number.isSafeInteger(requestedPage) ? Math.max(0, requestedPage) : 0;
  const [{ total, page, bookings }] = await sql<BookingPage[]>`
    WITH counts AS (
      SELECT count(*)::integer AS total
      FROM booking_private.requests
      WHERE status = ${status}
    ), pagination AS (
      SELECT total,
             least(${wantedPage}::bigint, greatest(total - 1, 0) / ${pageSize}::integer)::integer AS current_page
      FROM counts
    )
    SELECT total, current_page AS page, coalesce((
      SELECT json_agg(bookings ORDER BY bookings.created_at DESC, bookings.number DESC)
      FROM (
        SELECT booking_number AS number, created_at,
               guest_name AS "guestName", guest_phone AS "guestPhone",
               to_char(check_in, 'YYYY-MM-DD') AS "checkIn", to_char(check_out, 'YYYY-MM-DD') AS "checkOut"
        FROM booking_private.requests
        WHERE status = ${status}
        ORDER BY created_at DESC, booking_number DESC
        LIMIT ${pageSize}
        OFFSET (SELECT current_page * ${pageSize}::integer FROM pagination)
      ) AS bookings
    ), '[]'::json) AS bookings
    FROM pagination
  `;

  const pageCount = Math.ceil(total / pageSize);
  const confirmed = status === "confirmed";
  const pageCallback = confirmed ? "booking-list:confirmed:page" : "booking-list:page";
  const inlineKeyboard = bookings.map(({ number }) => confirmed
    ? [{ text: `№${number} Скасувати`, callback_data: `booking-list:cancel-preview:${number}:${page}` }]
    : [
        { text: `✅ №${number} Підтвердити`, callback_data: `booking-list:confirm:${number}:${page}` },
        { text: `❌ №${number} Відхилити`, callback_data: `booking-list:reject:${number}:${page}` },
      ]);

  const navigation = [];
  if (page > 0) navigation.push({ text: "‹ Попередня", callback_data: `${pageCallback}:${page - 1}` });
  if (page + 1 < pageCount) navigation.push({ text: "Наступна ›", callback_data: `${pageCallback}:${page + 1}` });
  if (navigation.length) inlineKeyboard.push(navigation);
  inlineKeyboard.push([confirmed
    ? { text: "Нові заявки", callback_data: "booking-list:page:0" }
    : { text: "Підтверджені", callback_data: "booking-list:confirmed:page:0" }]);

  const updatedAt = new Date();
  const count = total === 0 ? "Усього: 0" : `Усього: ${total} · Сторінка ${page + 1} з ${pageCount}`;
  const updated = `Оновлено ${submittedDate.format(updatedAt)} о ${submittedTime.format(updatedAt)} (Київ)`;
  // Four names of at most 120 characters and normalized phone numbers fit even after HTML escaping.
  const entries = total === 0
    ? [confirmed ? "Поки немає підтверджених заявок." : "Поки немає заявок, які очікують на рішення."]
    : bookings.map((booking) => [
        `<b>№${booking.number}</b> ${escapeTelegramHtml(booking.guestName)}`,
        `Телефон ${escapeTelegramHtml(booking.guestPhone)}`,
        `Заїзд ${formatStayDate(booking.checkIn)} · Виїзд ${formatStayDate(booking.checkOut)}`,
        formatBookingNights(booking.checkIn, booking.checkOut),
      ].join("\n"));
  const title = confirmed ? "Підтверджені заявки" : "Нові заявки";
  const text = [`<b>${title}</b>\n${count}\n${updated}`, ...entries].join("\n\n");

  return { text, options: { parseMode: "HTML", keyboard: { inline_keyboard: inlineKeyboard } } };
}
