"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isOwnerSignedIn } from "../../../lib/admin-auth";
import { isTelegramBotToken, TelegramApiError } from "../../../lib/telegram-api";
import { completeTelegramPairing, startTelegramPairing } from "../../../lib/telegram-settings";

export type TelegramActionState = { error?: string; message?: string };

const unavailable = "Підключення Telegram тимчасово недоступне. Спробуйте пізніше.";
const tokenError = "Telegram не прийняв токен. Перевірте його в BotFather і спробуйте ще раз.";
const webhookError = "Бот уже працює через webhook. Для сповіщень можна використати окремого бота.";

function pairingError(error: unknown): TelegramActionState {
  if (error instanceof TelegramApiError) {
    if (error.code === 401 || error.code === 404) return { error: tokenError };
    if (error.code === 409) return { error: "Підключення цього бота зайняте іншим сервісом. Спробуйте пізніше." };
  }

  console.error("Telegram connection failed.", error instanceof Error ? error.name : "UnknownError");
  return { error: unavailable };
}

export async function saveTelegramBot(_previousState: TelegramActionState, formData: FormData): Promise<TelegramActionState> {
  if (!(await isOwnerSignedIn())) redirect("/admin/login");

  const value = formData.get("token");
  const token = typeof value === "string" ? value.trim() : "";
  if (!isTelegramBotToken(token)) return { error: "Вставте токен бота, який ви отримали від BotFather." };

  try {
    const result = await startTelegramPairing(token);
    if (result === "unavailable") return { error: unavailable };
    if (result === "webhook") return { error: webhookError };
  } catch (error) {
    return pairingError(error);
  }

  revalidatePath("/admin/settings");
  return {};
}

export async function finishTelegramConnection(): Promise<TelegramActionState> {
  if (!(await isOwnerSignedIn())) redirect("/admin/login");

  let result;
  try {
    result = await completeTelegramPairing();
  } catch (error) {
    return pairingError(error);
  }

  switch (result) {
    case "unavailable":
      return { error: unavailable };
    case "waiting":
      return { error: "Відкрийте бота за посиланням і натисніть Start у Telegram. Потім повторіть перевірку." };
    case "expired":
      revalidatePath("/admin/settings");
      return { error: "Посилання для підключення застаріло. Введіть токен ще раз." };
    case "connected":
      revalidatePath("/admin/settings");
      return { message: "Бота підключено. Нові заявки надходитимуть у ваш Telegram." };
  }
}

export async function checkTelegramConnection(): Promise<void> {
  if (!(await isOwnerSignedIn())) return;

  try {
    if (await completeTelegramPairing() === "connected") {
      revalidatePath("/admin/settings");
    }
  } catch (error) {
    console.error("Telegram connection check failed.", error instanceof Error ? error.name : "UnknownError");
  }
}
