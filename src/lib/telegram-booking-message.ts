import "server-only";

import type { AdminBooking } from "./admin-bookings";
import { formatBookingNights, formatStayDate, statusLabels, submittedDate, submittedTime } from "./booking-presentation";
import type { TelegramMessageOptions } from "./telegram-api";

export type TelegramBooking = Omit<AdminBooking, "notificationStatus">;

export function escapeTelegramHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function formatTelegramBooking(booking: TelegramBooking, origin: string) {
  const url = new URL("/admin", origin);
  url.searchParams.set("zaiavka", String(booking.number));
  url.hash = "booking-details";

  const title = booking.status === "pending" ? "Нова заявка" : "Заявка";
  const text = [
    `🏡 <b>${title} №${booking.number}</b>`,
    `🕒 <b>Подано</b> ${submittedDate.format(booking.createdAt)} о ${submittedTime.format(booking.createdAt)}`,
    `📌 <b>Статус</b> ${statusLabels[booking.status]}`,
    "",
    `👤 <b>Гість</b> ${escapeTelegramHtml(booking.guestName)}`,
    `☎️ <b>Телефон</b> ${escapeTelegramHtml(booking.guestPhone)}`,
    "",
    `📅 <b>Заїзд</b> ${formatStayDate(booking.checkIn)}`,
    `📅 <b>Виїзд</b> ${formatStayDate(booking.checkOut)}`,
    `🌙 <b>Тривалість</b> ${formatBookingNights(booking.checkIn, booking.checkOut)}`,
    "",
    `🔗 <a href="${escapeTelegramHtml(url.href)}">Відкрити в адмінці</a>`,
  ].join("\n");

  const inlineKeyboard = [];
  if (booking.status === "pending") {
    inlineKeyboard.push([
      { text: "✅ Підтвердити", callback_data: `booking:confirm:${booking.number}` },
      { text: "❌ Відхилити", callback_data: `booking:reject:${booking.number}` },
    ]);
  }
  if (booking.status === "confirmed") {
    inlineKeyboard.push([{ text: "Скасувати бронювання", callback_data: `booking:cancel-preview:${booking.number}` }]);
  }

  const options: TelegramMessageOptions = { parseMode: "HTML", keyboard: { inline_keyboard: inlineKeyboard } };
  return { text, options };
}

export function formatTelegramCancellation(booking: TelegramBooking, listPage?: number) {
  const number = booking.number;
  const confirm = listPage === undefined ? `booking:cancel:${number}` : `booking-list:cancel:${number}:${listPage}`;
  const back = listPage === undefined ? `booking:cancel-back:${number}` : `booking-list:confirmed:page:${listPage}`;
  const text = [
    `<b>Скасувати бронювання №${number}?</b>`,
    escapeTelegramHtml(booking.guestName),
    `Заїзд ${formatStayDate(booking.checkIn)} · Виїзд ${formatStayDate(booking.checkOut)}`,
    "",
    "Заявка отримає статус «Скасована».",
  ].join("\n");
  const options: TelegramMessageOptions = {
    parseMode: "HTML",
    keyboard: {
      inline_keyboard: [[
        { text: "Так, скасувати", callback_data: confirm },
        { text: "Назад", callback_data: back },
      ]],
    },
  };
  return { text, options };
}
