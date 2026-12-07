export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.TELEGRAM_POLLING === "1") {
    const { startTelegramPolling } = await import("./lib/telegram-polling");
    startTelegramPolling();
  }
}
