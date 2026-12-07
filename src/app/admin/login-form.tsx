"use client";

import { useActionState } from "react";
import shellStyles from "./admin-shell.module.css";
import styles from "./login-form.module.css";

export type LoginState = {
  error?: string;
};

type LoginFormProps = {
  action: (state: LoginState, data: FormData) => Promise<LoginState>;
  unavailable?: boolean;
};

export default function LoginForm({ action, unavailable = false }: LoginFormProps) {
  const [state, submit, pending] = useActionState(action, {});
  const message = unavailable ? "Вхід тимчасово недоступний." : state.error;

  return (
    <div className={shellStyles.centered}>
      <form
        action={submit}
        className={shellStyles.card}
        aria-labelledby="admin-login-title"
        aria-describedby={message ? "admin-login-message" : undefined}
        aria-busy={pending}
      >
        <h1 className={shellStyles.cardTitle} id="admin-login-title">Вхід власника</h1>
        {message && (
          <p id="admin-login-message" className={styles.message} role={unavailable ? "status" : "alert"}>
            {message}
          </p>
        )}

        <fieldset className={styles.fields} disabled={unavailable}>
          <label className={styles.field}>
            Логін
            <input
              name="login"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={64}
              required
            />
          </label>
          <label className={styles.field}>
            Пароль
            <input name="password" type="password" autoComplete="current-password" maxLength={1024} required />
          </label>
        </fieldset>

        <button className={styles.submit} type="submit" disabled={pending || unavailable}>
          {pending ? "Входимо…" : "Увійти"}
        </button>
      </form>
    </div>
  );
}
