import "server-only";

import type { IncomingMessage } from "node:http";
import https from "node:https";

const requestTimeout = 5_000;
const longPollSeconds = 15;
const longPollRequestTimeout = 20_000;
const maxResponseBytes = 4 * 1024 * 1024;

type TelegramMethod =
  | "getMe"
  | "getWebhookInfo"
  | "getUpdates"
  | "sendMessage"
  | "editMessageText"
  | "deleteMessage"
  | "answerCallbackQuery";

export type TelegramMessageOptions = {
  parseMode?: "HTML";
  keyboard?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> };
};

export type TelegramReplyKeyboard = {
  keyboard: ReadonlyArray<ReadonlyArray<{ text: string }>>;
  is_persistent: true;
  resize_keyboard: true;
};

export type TelegramCallback = {
  id: string;
  data: string;
  chatId: string;
  senderId: string;
  messageId: number;
};

export type TelegramIncomingMessage = { chatId: string; senderId: string; text: string; messageId: number };

export type TelegramUpdate = {
  updateId: number;
  callback?: TelegramCallback;
  message?: TelegramIncomingMessage;
};

export type TelegramApiErrorReason = "message-not-modified" | "message-not-found" | "message-cannot-be-edited";

export class TelegramApiError extends Error {
  constructor(readonly code?: number, readonly reason?: TelegramApiErrorReason) {
    super("Telegram Bot API request failed.");
    this.name = "TelegramApiError";
  }
}

export function isTelegramBotToken(value: string): boolean {
  return value === value.trim() && /^[1-9][0-9]{0,15}:[A-Za-z0-9_-]{30,64}$/.test(value);
}

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isPrivateChatId(value: string): boolean {
  const id = Number(value);
  return isPositiveSafeInteger(id) && String(id) === value;
}

function getPrivateHumanChatId(chatValue: unknown, senderValue: unknown): string | null {
  const chat = asObject(chatValue);
  const sender = asObject(senderValue);
  if (chat?.type !== "private" || sender?.is_bot !== false || !isPositiveSafeInteger(chat.id) || sender.id !== chat.id) {
    return null;
  }

  return String(chat.id);
}

function isCallbackData(data: unknown): data is string {
  return typeof data === "string" && data.length > 0 && Buffer.byteLength(data) <= 64;
}

function getEditErrorReason(description: unknown): TelegramApiErrorReason | undefined {
  if (typeof description !== "string") return undefined;

  const normalized = description.trim().toLowerCase().replace(/\s+/g, " ").replace(/^bad request:\s*/, "");
  if (normalized === "message is not modified" || normalized === "message not modified" ||
      normalized.startsWith("message is not modified:")) {
    return "message-not-modified";
  }
  if (normalized === "message to edit not found" || normalized === "message not found") {
    return "message-not-found";
  }
  if (normalized === "message can't be edited" || normalized === "message cannot be edited") {
    return "message-cannot-be-edited";
  }

  return undefined;
}

async function readTelegramResponse(response: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let bytes = 0;

  try {
    for await (const chunk of response) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > maxResponseBytes) return null;
      chunks.push(buffer);
    }

    return asObject(JSON.parse(Buffer.concat(chunks, bytes).toString("utf8")));
  } catch {
    return null;
  }
}

async function telegramRequest(
  token: string,
  method: TelegramMethod,
  body: Record<string, unknown> = {},
  timeout = requestTimeout,
): Promise<unknown> {
  if (!isTelegramBotToken(token)) throw new TelegramApiError();

  const { status, payload } = await new Promise<{
    status: number | undefined;
    payload: Record<string, unknown> | null;
  }>((resolve, reject) => {
    const json = JSON.stringify(body);
    // The token is part of the path, so keep this request outside Next's fetch tracing.
    const request = https.request(
      {
        protocol: "https:",
        hostname: "api.telegram.org",
        port: 443,
        path: `/bot${token}/${method}`,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(json),
          "cache-control": "no-store",
        },
        signal: AbortSignal.timeout(timeout),
      },
      (response) => {
        void readTelegramResponse(response).then(
          (payload) => resolve({ status: response.statusCode, payload }),
          reject,
        );
      },
    );

    request.on("error", reject);
    request.end(json);
  }).catch(() => {
    // Transport errors can contain the request path and token.
    throw new TelegramApiError();
  });

  if (status !== undefined && status >= 300 && status < 400) {
    throw new TelegramApiError(status);
  }

  const succeeded = status !== undefined && status >= 200 && status < 300;
  if (succeeded && payload?.ok === true && "result" in payload) {
    return payload.result;
  }

  const apiCode = payload?.error_code;
  if (payload?.ok === false && typeof apiCode === "number" && Number.isSafeInteger(apiCode) && apiCode > 0) {
    const reason = method === "editMessageText" && status === 400 && apiCode === 400
      ? getEditErrorReason(payload.description)
      : undefined;
    throw new TelegramApiError(apiCode, reason);
  }

  throw new TelegramApiError(succeeded ? undefined : status);
}

export async function verifyTelegramBot(token: string): Promise<{ username: string; hasWebhook: boolean }> {
  const bot = asObject(await telegramRequest(token, "getMe"));
  const username = bot?.username;
  if (
    bot?.is_bot !== true ||
    typeof username !== "string" ||
    username !== username.trim() ||
    !/^[A-Za-z0-9_]{1,32}$/.test(username)
  ) {
    throw new TelegramApiError();
  }

  const webhook = asObject(await telegramRequest(token, "getWebhookInfo"));
  if (typeof webhook?.url !== "string") throw new TelegramApiError();

  return { username, hasWebhook: webhook.url !== "" };
}

export async function findTelegramChat(token: string, challenge: string): Promise<string | null> {
  if (challenge !== challenge.trim() || !/^[A-Za-z0-9_-]{1,64}$/.test(challenge)) {
    throw new TelegramApiError();
  }

  // Supplying an offset could acknowledge updates belonging to a different consumer.
  const updates = await telegramRequest(token, "getUpdates", { limit: 100, timeout: 0 });
  if (!Array.isArray(updates)) throw new TelegramApiError();

  const command = `/start ${challenge}`;
  for (const update of updates) {
    const message = asObject(asObject(update)?.message);
    if (message?.text !== command) continue;

    const chatId = getPrivateHumanChatId(message.chat, message.from);
    if (chatId) return chatId;
  }

  return null;
}

function getMessageFields(chatId: string, text: string, options?: TelegramMessageOptions) {
  if (!isPrivateChatId(chatId) || !text.trim() || [...text].length > 4096) {
    throw new TelegramApiError();
  }
  if (options?.keyboard?.inline_keyboard.some((row) =>
    row.some((button) => !button.text.trim() || !isCallbackData(button.callback_data)),
  )) {
    throw new TelegramApiError();
  }

  return { chat_id: chatId, text, parse_mode: options?.parseMode, reply_markup: options?.keyboard };
}

function requireMessageId(result: unknown): number {
  const messageId = asObject(result)?.message_id;
  if (typeof messageId !== "number" || !Number.isSafeInteger(messageId)) {
    throw new TelegramApiError();
  }
  return messageId;
}

export async function sendTelegramText(
  token: string,
  chatId: string,
  text: string,
  options?: TelegramMessageOptions,
): Promise<number> {
  const messageId = requireMessageId(await telegramRequest(token, "sendMessage", getMessageFields(chatId, text, options)));
  if (messageId <= 0) throw new TelegramApiError();

  return messageId;
}

export async function sendTelegramReplyKeyboard(
  token: string,
  chatId: string,
  text: string,
  keyboard: TelegramReplyKeyboard,
): Promise<void> {
  requireMessageId(await telegramRequest(token, "sendMessage", {
    ...getMessageFields(chatId, text),
    reply_markup: keyboard,
  }));
}

export async function editTelegramMessage(
  token: string,
  chatId: string,
  messageId: number,
  text: string,
  options: TelegramMessageOptions,
): Promise<void> {
  if (!isPositiveSafeInteger(messageId)) throw new TelegramApiError();

  requireMessageId(await telegramRequest(token, "editMessageText", {
    ...getMessageFields(chatId, text, options),
    message_id: messageId,
  }));
}

export async function deleteTelegramMessage(token: string, chatId: string, messageId: number): Promise<void> {
  if (!isPrivateChatId(chatId) || !isPositiveSafeInteger(messageId)) throw new TelegramApiError();

  const result = await telegramRequest(token, "deleteMessage", { chat_id: chatId, message_id: messageId });
  if (result !== true) throw new TelegramApiError();
}

export async function answerTelegramCallback(
  token: string,
  callbackId: string,
  text: string,
  showAlert = false,
): Promise<void> {
  if (!callbackId.trim() || [...text].length > 200) throw new TelegramApiError();

  const result = await telegramRequest(token, "answerCallbackQuery", {
    callback_query_id: callbackId,
    text,
    show_alert: showAlert,
  });
  if (result !== true) throw new TelegramApiError();
}

function parseCallback(value: unknown): TelegramCallback | undefined {
  const query = asObject(value);
  const id = query?.id;
  const data = query?.data;
  const message = asObject(query?.message);
  const messageId = message?.message_id;
  const chatId = getPrivateHumanChatId(message?.chat, query?.from);
  if (typeof id !== "string" || !id.trim() || !isCallbackData(data) || !chatId || !isPositiveSafeInteger(messageId)) {
    return undefined;
  }

  return { id, data, chatId, senderId: chatId, messageId };
}

function parseIncomingMessage(value: unknown): TelegramIncomingMessage | undefined {
  const message = asObject(value);
  const text = message?.text;
  const messageId = message?.message_id;
  const chatId = getPrivateHumanChatId(message?.chat, message?.from);
  if (!chatId || typeof text !== "string" || !text.length || !isPositiveSafeInteger(messageId)) return undefined;

  return { chatId, senderId: chatId, text, messageId };
}

export async function pollTelegramUpdates(token: string, offset?: number): Promise<TelegramUpdate[]> {
  if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0)) throw new TelegramApiError();

  const result = await telegramRequest(token, "getUpdates", {
    offset,
    limit: 100,
    timeout: longPollSeconds,
    allowed_updates: ["message", "callback_query"],
  }, longPollRequestTimeout);
  if (!Array.isArray(result)) throw new TelegramApiError();

  const updates: TelegramUpdate[] = [];
  for (const value of result) {
    const update = asObject(value);
    const updateId = update?.update_id;
    if (!isPositiveSafeInteger(updateId)) continue;

    const callback = parseCallback(update?.callback_query);
    if (callback) {
      updates.push({ updateId, callback });
      continue;
    }

    const message = parseIncomingMessage(update?.message);
    updates.push(message ? { updateId, message } : { updateId });
  }

  return updates;
}
