import "server-only";

import { cancelConfirmedBooking, decidePendingBooking, parseBookingNumber } from "./admin-bookings";
import { statusLabels } from "./booking-presentation";
import { getDatabase } from "./database";
import { answerTelegramCallback, editTelegramMessage, TelegramApiError, type TelegramCallback, type TelegramMessageOptions } from "./telegram-api";
import { formatTelegramBookingList, type TelegramBookingListStatus } from "./telegram-booking-list";
import { formatTelegramBooking, formatTelegramCancellation, type TelegramBooking } from "./telegram-booking-message";
import { getTelegramSiteOrigin, type ActiveTelegramBot } from "./telegram-settings";
import { isSubscribedTelegramChat } from "./telegram-subscribers";

type BookingListLocation = { page: number; status: TelegramBookingListStatus };

async function answerCallback(token: string, callback: TelegramCallback, text: string, showAlert = false) {
  try {
    await answerTelegramCallback(token, callback.id, text, showAlert);
  } catch (error) {
    if (!(error instanceof TelegramApiError && error.code === 400)) throw error;
  }
}

async function updateMessage(
  token: string,
  callback: TelegramCallback,
  message: { text: string; options: TelegramMessageOptions },
) {
  try {
    await editTelegramMessage(token, callback.chatId, callback.messageId, message.text, message.options);
  } catch (error) {
    // Replayed callbacks can target a message that already shows this state.
    if (!(error instanceof TelegramApiError && error.code === 400)) throw error;
  }
}

async function getTelegramBooking(number: number): Promise<TelegramBooking | undefined> {
  const [booking] = await getDatabase()<TelegramBooking[]>`
    SELECT booking_number AS number, created_at AS "createdAt", guest_name AS "guestName",
           guest_phone AS "guestPhone", to_char(check_in, 'YYYY-MM-DD') AS "checkIn",
           to_char(check_out, 'YYYY-MM-DD') AS "checkOut", status
    FROM booking_private.requests WHERE booking_number = ${number}
  `;
  return booking;
}

async function updateBookingView(
  token: string,
  callback: TelegramCallback,
  booking: TelegramBooking | undefined,
  list?: BookingListLocation,
) {
  if (list) {
    await updateMessage(token, callback, await formatTelegramBookingList(list.page, list.status));
    return;
  }

  const origin = getTelegramSiteOrigin();
  if (origin && booking) await updateMessage(token, callback, formatTelegramBooking(booking, origin));
}

function currentBookingFeedback(booking: TelegramBooking | undefined) {
  return booking ? `Поточний статус — «${statusLabels[booking.status]}».` : "Заявку не знайдено.";
}

async function showCancellation(
  token: string,
  callback: TelegramCallback,
  number: number,
  back: boolean,
  list?: BookingListLocation,
) {
  const booking = await getTelegramBooking(number);
  if (!booking || back || booking.status !== "confirmed") {
    await answerCallback(token, callback, back && booking ? "" : currentBookingFeedback(booking), !booking);
    await updateBookingView(token, callback, booking, list);
    return;
  }

  await answerCallback(token, callback, "");
  await updateMessage(token, callback, formatTelegramCancellation(booking, list?.page));
}

async function cancelTelegramBooking(
  token: string,
  callback: TelegramCallback,
  number: number,
  list?: BookingListLocation,
) {
  let result;
  try {
    result = await cancelConfirmedBooking(number);
  } catch (error) {
    console.error("Telegram booking cancellation failed.", error instanceof Error ? error.name : "UnknownError");
    await answerCallback(token, callback, "Не вдалося скасувати бронювання. Спробуйте ще раз.", true);
    return;
  }

  if (result === "saved") await answerCallback(token, callback, "Бронювання скасовано.");

  const booking = result === "saved" && list ? undefined : await getTelegramBooking(number);
  if (result === "unchanged") await answerCallback(token, callback, currentBookingFeedback(booking), !booking);

  await updateBookingView(token, callback, booking, list);
}

export async function handleTelegramBookingAction(
  bot: ActiveTelegramBot,
  callback: TelegramCallback,
) {
  if (!(await isSubscribedTelegramChat(bot, callback.chatId, callback.senderId))) return;
  const { token } = bot;

  const navigation = /^booking-list:(?:(confirmed):)?page:(0|[1-9]\d{0,8})$/.exec(callback.data);
  if (navigation) {
    const message = await formatTelegramBookingList(Number(navigation[2]), navigation[1] ? "confirmed" : "pending");
    await answerCallback(token, callback, "");
    await updateMessage(token, callback, message);
    return;
  }

  const listCancellation = /^booking-list:(cancel-preview|cancel):([1-9]\d{0,9}):(0|[1-9]\d{0,8})$/.exec(callback.data);
  const cancellation = listCancellation ?? /^booking:(cancel-preview|cancel-back|cancel):([1-9]\d{0,9})$/.exec(callback.data);
  if (cancellation) {
    const number = parseBookingNumber(cancellation[2]);
    if (number === null) return;

    const list: BookingListLocation | undefined = listCancellation
      ? { page: Number(listCancellation[3]), status: "confirmed" }
      : undefined;
    if (cancellation[1] === "cancel") {
      await cancelTelegramBooking(token, callback, number, list);
    } else {
      await showCancellation(token, callback, number, cancellation[1] === "cancel-back", list);
    }
    return;
  }

  const listDecision = /^booking-list:(confirm|reject):([1-9]\d{0,9}):(0|[1-9]\d{0,8})$/.exec(callback.data);
  const match = listDecision ?? /^booking:(confirm|reject):([1-9]\d{0,9})$/.exec(callback.data);
  const number = parseBookingNumber(match?.[2]);
  if (!match || number === null) return;

  const decision = match[1] === "confirm" ? "confirmed" : "rejected";
  let result;
  try {
    result = await decidePendingBooking(number, decision);
  } catch (error) {
    console.error("Telegram booking decision failed.", error instanceof Error ? error.name : "UnknownError");
    await answerCallback(token, callback, "Спробуйте змінити статус ще раз.", true);
    return;
  }

  if (result === "conflict") {
    await answerCallback(token, callback, "Ці дати вже зайняті іншим бронюванням.", true);
    return;
  }

  const list: BookingListLocation | undefined = listDecision
    ? { page: Number(listDecision[3]), status: "pending" }
    : undefined;
  const booking = await getTelegramBooking(number);
  if (!booking) {
    await answerCallback(token, callback, "Заявку не знайдено.", true);
    await updateBookingView(token, callback, booking, list);
    return;
  }

  const feedback = result === "saved"
    ? (decision === "confirmed" ? "Заявку підтверджено." : "Заявку відхилено.")
    : currentBookingFeedback(booking);

  await answerCallback(token, callback, feedback);
  await updateBookingView(token, callback, booking, list);
}
