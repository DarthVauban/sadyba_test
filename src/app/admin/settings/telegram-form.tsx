"use client";

import { useActionState } from "react";
import type { TelegramSettings } from "../../../lib/telegram-settings";
import { saveTelegramBot, type TelegramActionState } from "./actions";
import styles from "./telegram-form.module.css";

const initialState: TelegramActionState = {};

export default function TelegramForm({ settings }: { settings: TelegramSettings }) {
  const [state, save, saving] = useActionState(saveTelegramBot, initialState);
  const { available, connectedBot } = settings;

  return (
    <section className={styles.panel} aria-labelledby="telegram-settings-heading">
      <h2 id="telegram-settings-heading">Сповіщення в Telegram</h2>
      {!available ? (
        <p className={styles.connection} role="status">Налаштування Telegram тимчасово недоступні.</p>
      ) : (
        <>
          <p className={styles.connection} data-connected={Boolean(connectedBot)}>
            {connectedBot ? (
              <><strong>Бот підключений</strong>{" "}<span>@{connectedBot}</span></>
            ) : (
              <strong>Бот ще не підключений</strong>
            )}
          </p>

          {connectedBot && (
            <div className={styles.instructions}>
              <p>Кожен, хто натисне «Почати» у чаті з ботом, отримуватиме повні заявки й зможе керувати ними.</p>
              <a
                className={styles.secondaryButton}
                href={`https://t.me/${encodeURIComponent(connectedBot)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Відкрити бота в Telegram
              </a>
            </div>
          )}

          <form action={save} className={styles.tokenForm} aria-busy={saving}>
            <label className={styles.field}>
              Токен Telegram-бота
              <input
                name="token"
                type="password"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={100}
                aria-describedby="telegram-token-help"
                required
              />
            </label>
            <p className={styles.help} id="telegram-token-help">Вставте токен, який ви отримали в BotFather.</p>
            <button className={styles.primaryButton} type="submit" disabled={saving}>
              {connectedBot ? "Змінити бота" : "Підключити бота"}
            </button>
          </form>
          {!saving && state.error && <p className={styles.error} role="alert">{state.error}</p>}
          <p className={styles.feedback} role="status">
            {saving ? "Зберігаємо налаштування…" : state.message}
          </p>
        </>
      )}
    </section>
  );
}
