"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import styles from "./booking-list.module.css";

type BookingTableRowProps = {
  href: string;
  selected: boolean;
  children: ReactNode;
};

export default function BookingTableRow({ href, selected, children }: BookingTableRowProps) {
  const router = useRouter();
  const rowRef = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    const scroll = row?.closest<HTMLElement>("[data-booking-list-scroll]");
    if (!selected || !row || !scroll || scroll.scrollHeight <= scroll.clientHeight) return;

    const rowRect = row.getBoundingClientRect();
    const scrollRect = scroll.getBoundingClientRect();
    const padding = Number.parseFloat(getComputedStyle(scroll).scrollPaddingTop) || 0;
    const above = rowRect.top - scrollRect.top - padding;
    const below = rowRect.bottom - scrollRect.bottom;

    if (above < 0 || (below > 0 && rowRect.height > scroll.clientHeight - padding)) {
      scroll.scrollTop += above;
    } else if (below > 0) {
      scroll.scrollTop += below;
    }
  }, [selected]);

  function openBooking(event: MouseEvent<HTMLTableRowElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    const target = event.target;
    if (
      !(target instanceof Element) ||
      target.closest("a, button, input, select, textarea, label, summary, [contenteditable='true']") ||
      document.getSelection()?.isCollapsed === false
    ) {
      return;
    }

    router.push(href);
  }

  return (
    <tr ref={rowRef} className={styles.row} role="row" data-selected={selected || undefined} onClick={openBooking}>
      {children}
    </tr>
  );
}
