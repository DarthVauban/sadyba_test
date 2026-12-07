"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import SiteBrand from "./site-brand";
import styles from "./site-header.module.css";

const menuItems: { label: string; href?: string }[] = [
  { label: "Про хату", href: "#pro-khatu" },
  { label: "Що робити", href: "#vidpochynok" },
  { label: "Галерея", href: "#galereia" },
  { label: "Як дістатися", href: "#yak-distatysia" },
];
const mobileMenuId = "site-mobile-menu";

function SectionMenu({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  return (
    <nav className={className} aria-label="Розділи лендингу">
      <ul className={styles.links}>
        {menuItems.map(({ label, href }) => (
          <li key={label}>
            {href ? (
              <a href={href} onClick={onNavigate}>{label}</a>
            ) : (
              <span role="link" aria-disabled="true">{label}</span>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && menuOpen) {
      event.preventDefault();
      setMenuOpen(false);
      menuTrigger.current?.focus();
    }
  }

  return (
    <header id="pochatok" className={styles.header} data-menu-open={menuOpen} onKeyDown={handleKeyDown} tabIndex={-1}>
      <div className={styles.inner}>
        <SiteBrand />

        <SectionMenu className={styles.desktopMenu} />

        <div className={styles.controls}>
          <a className={styles.booking} href="#bronuvannia" onClick={() => setMenuOpen(false)}>
            Бронювання <span aria-hidden="true">↓</span>
          </a>
          <button
            ref={menuTrigger}
            className={styles.menuTrigger}
            type="button"
            aria-label={menuOpen ? "Закрити меню" : "Відкрити меню"}
            aria-expanded={menuOpen}
            aria-controls={mobileMenuId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className={styles.menuGlyph} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div id={mobileMenuId} className={styles.menuPanel} inert={!menuOpen}>
        <div className={styles.menuClip}>
          <SectionMenu className={styles.mobileNav} onNavigate={() => setMenuOpen(false)} />
        </div>
      </div>
    </header>
  );
}
