import { redirect } from "next/navigation";
import { isOwnerSignedIn } from "../../../lib/admin-auth";
import { getTelegramSettings } from "../../../lib/telegram-settings";
import { logoutOwner } from "../actions";
import AdminShell from "../admin-shell";
import shellStyles from "../admin-shell.module.css";
import TelegramForm from "./telegram-form";
import styles from "./telegram-form.module.css";

export default async function AdminSettingsPage() {
  if (!(await isOwnerSignedIn())) redirect("/admin/login");
  const settings = await getTelegramSettings();

  return (
    <AdminShell activeTab="settings" actions={
      <form action={logoutOwner}>
        <button className={shellStyles.headerAction} type="submit">Вийти</button>
      </form>
    }>
      <div className={styles.settings}>
        <h1 className={styles.title}>Налаштування</h1>
        <TelegramForm settings={settings} />
      </div>
    </AdminShell>
  );
}
