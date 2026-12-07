"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { TelegramSettings } from "../../../lib/telegram-settings";
import { checkTelegramConnection, finishTelegramConnection, saveTelegramBot, type TelegramActionState } from "./actions";
import styles from "./telegram-form.module.css";

const initialState: TelegramActionState = {};

function botHandle(username: string) {
  return username.startsWith("@") ? username : `@${username}`;
}

function telegramLink(value: string | undefined) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.origin === "https://t.me" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function ActionFeedback({ state, pending, pendingText }: { state: TelegramActionState; pending: boolean; pendingText: string }) {
  return (
    <>
      {!pending && state.error && <p className={styles.error} role="alert">{state.error}</p>}
      <p className={styles.feedback} role="status">
        {pending ? pendingText : state.error ? null : state.message}
      </p>
    </>
  );
}

export default function TelegramForm({ settings }: { settings: TelegramSettings }) {
  const [saveState, save, saving] = useActionState(saveTelegramBot, initialState);
  const [finishState, finish, finishing] = useActionState(finishTelegramConnection, initialState);
  const [checking, startChecking] = useTransition();
  const [lastAction, setLastAction] = useState<"save" | "finish">();
  const checkInProgress = useRef(false);
  const pendingHeading = useRef<HTMLHeadingElement>(null);
  const connectionStatus = useRef<HTMLParagraphElement>(null);
  const { available, connectedBot, pending } = settings;
  const working = saving || finishing || checking;
  const botUrl = telegramLink(pending?.url);
  const previousBotUrl = useRef(botUrl);

  useEffect(() => {
    if (!available || !botUrl || saving || finishing) return;

    function checkOnReturn() {
      if (document.visibilityState !== "visible" || checkInProgress.current) return;

      checkInProgress.current = true;
      startChecking(async () => {
        try {
          await checkTelegramConnection();
        } catch {
          // The manual action remains available if the automatic check cannot reach the server.
        } finally {
          checkInProgress.current = false;
        }
      });
    }

    window.addEventListener("focus", checkOnReturn);
    document.addEventListener("visibilitychange", checkOnReturn);
    return () => {
      window.removeEventListener("focus", checkOnReturn);
      document.removeEventListener("visibilitychange", checkOnReturn);
    };
  }, [available, botUrl, saving, finishing, startChecking]);

  useEffect(() => {
    if (working) return;

    const newBotUrl = botUrl && botUrl !== previousBotUrl.current;
    previousBotUrl.current = botUrl;
    if (lastAction === "save" && newBotUrl) {
      pendingHeading.current?.focus();
    }
    if (lastAction === "finish" && finishState.message && connectedBot && !botUrl) {
      connectionStatus.current?.focus();
    }
  }, [working, lastAction, finishState.message, botUrl, connectedBot]);

  return (
    <section className={styles.panel} aria-labelledby="telegram-settings-heading">
      <h2 id="telegram-settings-heading">Сповіщення в Telegram</h2>
      {!available ? (
        <p className={styles.connection} role="status">Налаштування Telegram тимчасово недоступні.</p>
      ) : (
        <>
          <p className={styles.connection} data-connected={Boolean(connectedBot)} ref={connectionStatus} role="status" tabIndex={-1}>
            {connectedBot ? (
              <><strong>Бот підключений</strong>{" "}<span>{botHandle(connectedBot)}</span></>
            ) : pending ? (
              <strong>Підключення очікує завершення</strong>
            ) : (
              <strong>Бот ще не підключений</strong>
            )}
          </p>

          {pending && (
            <div className={styles.pending}>
              <h3 ref={pendingHeading} tabIndex={-1}>Завершіть підключення</h3>
              <p>Відкрийте бота {botHandle(pending.username)} у Telegram і натисніть «Start» («Почати»). Після повернення сюди підключення перевіриться автоматично.</p>
              <div className={styles.pendingActions}>
                {botUrl ? (
                  <a className={styles.secondaryButton} href={botUrl} target="_blank" rel="noopener noreferrer">
                    Відкрити бота в Telegram
                  </a>
                ) : (
                  <p className={styles.error}>Посилання на бота недоступне. Вставте токен ще раз.</p>
                )}
                <form action={finish} onSubmit={() => setLastAction("finish")} aria-busy={finishing}>
                  <button className={styles.primaryButton} type="submit" disabled={working}>
                    Завершити підключення
                  </button>
                </form>
              </div>
            </div>
          )}
          <ActionFeedback
            state={lastAction === "save" ? initialState : finishState}
            pending={finishing}
            pendingText="Перевіряємо підключення…"
          />

          <form action={save} onSubmit={() => setLastAction("save")} className={styles.tokenForm} aria-busy={saving}>
            <label className={styles.field}>
              Токен Telegram-бота
              <input
                name="token"
                type="password"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="telegram-token-help"
                required
              />
            </label>
            <p className={styles.help} id="telegram-token-help">Вставте токен, який ви отримали в BotFather.</p>
            <button className={styles.primaryButton} type="submit" disabled={working}>
              {connectedBot ? "Змінити бота" : "Підключити бота"}
            </button>
          </form>
          <ActionFeedback
            state={lastAction === "finish" ? initialState : saveState}
            pending={saving}
            pendingText="Зберігаємо налаштування…"
          />
        </>
      )}
    </section>
  );
}
