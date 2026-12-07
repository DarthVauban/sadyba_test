import "server-only";

import { setTimeout as delay } from "node:timers/promises";
import { pollTelegramUpdates, TelegramApiError } from "./telegram-api";
import { handleTelegramBookingAction } from "./telegram-booking-actions";
import { handleTelegramBookingMessage, installTelegramBookingMenu } from "./telegram-booking-menu";
import { getActiveTelegramBot } from "./telegram-settings";

const runtime = globalThis as typeof globalThis & { sadybaTelegramPolling?: boolean };

function logTelegramPollingError(message: string, error: unknown) {
  console.error(message, {
    type: error instanceof Error ? error.name : "UnknownError",
    ...(error instanceof TelegramApiError && error.code !== undefined ? { code: error.code } : {}),
  });
}

async function pollTelegram() {
  let token: string | undefined;
  let offset: number | undefined;

  for (;;) {
    try {
      const bot = await getActiveTelegramBot({ pauseForPairing: true });
      if (!bot) {
        await delay(3_000, undefined, { ref: false });
        continue;
      }
      if (bot.token !== token) {
        token = bot.token;
        offset = undefined;
      }

      if (!bot.menuInstalled) {
        try {
          await installTelegramBookingMenu(bot);
        } catch (error) {
          logTelegramPollingError("Telegram booking menu installation failed.", error);
        }
      }

      const updates = await pollTelegramUpdates(bot.token, offset);
      for (const update of updates) {
        try {
          if (update.callback) await handleTelegramBookingAction(bot.token, update.callback);
          if (update.message) await handleTelegramBookingMessage(bot.token, update.message);
        } catch (error) {
          logTelegramPollingError("Telegram update processing failed.", error);
        }
        offset = Math.max(offset ?? 0, update.updateId + 1);
      }

      if (!updates.length) await delay(750, undefined, { ref: false });
    } catch (error) {
      logTelegramPollingError("Telegram polling failed.", error);
      await delay(5_000, undefined, { ref: false });
    }
  }
}

export function startTelegramPolling() {
  if (runtime.sadybaTelegramPolling) return;
  runtime.sadybaTelegramPolling = true;
  void pollTelegram();
}
