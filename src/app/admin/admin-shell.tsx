import type { ReactNode } from "react";
import Link from "next/link";
import SiteBrand from "../site-brand";
import styles from "./admin-shell.module.css";

type AdminShellProps = {
  children: ReactNode;
  actions?: ReactNode;
  dashboard?: boolean;
  activeTab?: "bookings" | "settings";
};

export default function AdminShell({ children, actions, dashboard = false, activeTab }: AdminShellProps) {
  return (
    <div className={dashboard ? `${styles.shell} ${styles.dashboard}` : styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerContent} data-with-nav={activeTab ? "true" : undefined}>
          <SiteBrand />
          {activeTab && (
            <nav className={styles.navigation} aria-label="Кабінет власника">
              <Link href="/admin" aria-current={activeTab === "bookings" ? "page" : undefined}>Заявки</Link>
              <Link href="/admin/settings" aria-current={activeTab === "settings" ? "page" : undefined}>
                Налаштування
              </Link>
            </nav>
          )}
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
