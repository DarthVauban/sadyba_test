"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import { uk } from "react-day-picker/locale";
import "react-day-picker/style.css";
import { formatStayDate } from "../../lib/booking-presentation";
import { calendarDate, calendarFormatters, calendarLabels, dateKey, timeZone } from "../booking-calendar";
import bookingStyles from "../booking.module.css";
import styles from "./booking-date-filter.module.css";

type BookingDateFilterProps = {
  from?: string;
  to?: string;
  error?: string;
};

type Selection = { from: string; to?: string };
type Draft = Selection & { choosingEnd: boolean };

const dayLabel = new Intl.DateTimeFormat("uk-UA", { timeZone, dateStyle: "full" });

function selectionLabel({ from, to }: Selection): string {
  return to && to !== from ? `${formatStayDate(from)} – ${formatStayDate(to)}` : formatStayDate(from);
}

export default function BookingDateFilter({ from, to, error }: BookingDateFilterProps) {
  const router = useRouter();
  const dialogId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const firstDate = from ?? to;
  const committed = firstDate && !error ? { from: firstDate, to: from ? to : undefined } : undefined;
  const committedLabel = committed ? selectionLabel(committed) : "Усі дати";

  useEffect(() => {
    if (dialog.current?.open) dialog.current.close();
  }, [from, to, error]);

  function openCalendar() {
    if (!dialog.current || dialog.current.open) return;

    setDraft(committed ? { ...committed, choosingEnd: false } : undefined);
    setOpen(true);
    dialog.current.showModal();
  }

  function closeCalendar() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function chooseDay(day: Date) {
    const date = dateKey(day);
    setDraft((current) => {
      if (!current?.choosingEnd) return { from: date, choosingEnd: true };
      if (current.from === date) return { from: date, choosingEnd: false };

      const [start, end] = [current.from, date].sort();
      return { from: start, to: end, choosingEnd: false };
    });
  }

  function apply(selection?: Selection) {
    const query = new URLSearchParams();
    if (selection) {
      query.set("from", selection.from);
      if (selection.to && selection.to !== selection.from) query.set("to", selection.to);
    }

    dialog.current?.close();
    router.push(query.size ? `/admin?${query}` : "/admin", { scroll: false });
  }

  return (
    <div className={styles.filter}>
      <button
        type="button"
        ref={trigger}
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-describedby={error ? `${dialogId}-error` : undefined}
        onClick={openCalendar}
      >
        <span className={styles.triggerLabel}>Дати проживання</span>
        <span className={styles.triggerValue}>{committedLabel}</span>
        <span className={styles.arrow} aria-hidden="true">▾</span>
      </button>
      {error && <p className={styles.error} id={`${dialogId}-error`} role="alert">{error}</p>}

      <dialog
        id={dialogId}
        className={`${bookingStyles.calendarTheme} ${styles.dialog}`}
        ref={dialog}
        aria-labelledby={`${dialogId}-title`}
        onClose={closeCalendar}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.panel}>
          <header className={styles.header}>
            <h3 id={`${dialogId}-title`}>Дати проживання</h3>
            <button className={styles.close} type="button" aria-label="Закрити календар" onClick={() => dialog.current?.close()}>
              <span aria-hidden="true">×</span>
            </button>
          </header>
          {open && (
            <div className={`${bookingStyles.calendar} ${styles.calendar}`}>
              <DayPicker
                mode="range"
                locale={uk}
                weekStartsOn={1}
                timeZone={timeZone}
                noonSafe
                defaultMonth={firstDate ? calendarDate(firstDate) : undefined}
                selected={draft ? { from: calendarDate(draft.from), to: draft.to ? calendarDate(draft.to) : undefined } : undefined}
                onSelect={(_, day) => chooseDay(day)}
                formatters={calendarFormatters}
                labels={{
                  ...calendarLabels,
                  labelDayButton: (date, modifiers) => `${dayLabel.format(date)}${modifiers.selected ? ", обрано" : ""}`,
                }}
                autoFocus
              />
            </div>
          )}
          <p className={styles.selection} role="status">
            {draft ? selectionLabel(draft) : "Оберіть один день або дві дати для періоду."}
          </p>
          <div className={styles.actions}>
            {(committed || draft || error) && (
              <button className={styles.clear} type="button" onClick={() => apply()}>Скинути</button>
            )}
            <button className={styles.submit} type="button" disabled={!draft} onClick={() => apply(draft)}>
              Фільтрувати
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
