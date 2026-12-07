"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { endOwnerSession, isOwnerSignedIn, startOwnerSession } from "../../lib/admin-auth";
import { cancelConfirmedBooking, decidePendingBooking, parseBookingNumber } from "../../lib/admin-bookings";
import { sendBookingNotification } from "../../lib/telegram-notifications";
import type { LoginState } from "./login-form";

const invalidCredentials = "Невірний логін або пароль.";
const unavailable = "Вхід тимчасово недоступний. Спробуйте пізніше.";

export async function loginOwner(_previousState: LoginState, formData: FormData): Promise<LoginState> {
  const login = formData.get("login");
  const password = formData.get("password");
  if (typeof login !== "string" || !login.trim() || login.length > 64 ||
      typeof password !== "string" || !password || password.length > 1024) {
    return { error: invalidCredentials };
  }

  let result;
  try {
    result = await startOwnerSession(login, password);
  } catch (error) {
    console.error("Owner login failed.", error instanceof Error ? error.name : "UnknownError");
    return { error: unavailable };
  }

  switch (result) {
    case "limited":
      return { error: "Забагато спроб входу. Спробуйте трохи пізніше." };
    case "invalid":
      return { error: invalidCredentials };
    case "unavailable":
      return { error: unavailable };
    case "signed-in":
      redirect("/admin");
  }
}

export async function logoutOwner() {
  try {
    await endOwnerSession();
  } catch (error) {
    console.error("Owner session revocation failed.", error instanceof Error ? error.name : "UnknownError");
  }
  redirect("/admin/login");
}

export type BookingActionState = { error?: string; message?: string };
export type NotificationActionState = { error?: string; message?: string };

const bookingStatusMessages = {
  confirmed: "Заявку підтверджено.",
  rejected: "Заявку відхилено.",
  cancelled: "Бронювання скасовано.",
};

export async function updateBookingStatus(_previousState: BookingActionState, formData: FormData): Promise<BookingActionState> {
  if (!(await isOwnerSignedIn())) redirect("/admin/login");

  const number = parseBookingNumber(formData.get("bookingNumber"));
  const status = formData.get("status");
  if (number === null || (status !== "confirmed" && status !== "rejected" && status !== "cancelled")) {
    return { error: "Не вдалося визначити заявку або дію. Відкрийте заявку ще раз." };
  }
  if (status === "cancelled" && formData.get("cancellationConfirmed") !== "yes") {
    return { error: "Підтвердьте скасування бронювання." };
  }

  let result;
  try {
    result = status === "cancelled" ? await cancelConfirmedBooking(number) : await decidePendingBooking(number, status);
  } catch (error) {
    console.error("Admin booking decision failed.", error instanceof Error ? error.name : "UnknownError");
    return { error: "Не вдалося змінити статус заявки. Спробуйте ще раз." };
  }

  revalidatePath("/admin");
  switch (result) {
    case "conflict":
      return { error: "Ці дати вже зайняті іншим підтвердженим бронюванням." };
    case "unchanged":
    case "stale":
      return { error: "Ця дія вже недоступна. Перевірте поточний статус заявки." };
    case "saved":
      return { message: bookingStatusMessages[status] };
  }
}

export async function resendBookingNotification(
  _previousState: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  if (!(await isOwnerSignedIn())) redirect("/admin/login");

  const number = parseBookingNumber(formData.get("bookingNumber"));
  if (number === null) return { error: "Не вдалося визначити заявку. Відкрийте її ще раз." };

  const result = await sendBookingNotification(number);
  revalidatePath("/admin");

  switch (result) {
    case "sent":
      return { message: "Сповіщення надіслано в Telegram." };
    case "already-sent":
      return { message: "Сповіщення вже надіслано." };
    case "busy":
      return { error: "Сповіщення вже надсилається. Перевірте статус трохи пізніше." };
    case "not-found":
      return { error: "Заявку не знайдено." };
    case "disconnected":
      return { error: "Спершу підключіть бота в налаштуваннях." };
    case "no-subscribers":
      return { error: "Підписників ще немає. Відкрийте бота в Telegram і натисніть «Почати»." };
    case "unavailable":
      return { error: "Надсилання тимчасово недоступне. Спробуйте пізніше." };
    case "failed":
      return { error: "Не вдалося надіслати сповіщення. Спробуйте ще раз." };
  }
}
