"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { DayPicker } from "react-day-picker";
import { uk } from "react-day-picker/locale";
import "react-day-picker/style.css";
import { calendarDate, calendarFormatters, calendarLabels, dateKey, timeZone } from "./booking-calendar";
import styles from "./booking.module.css";

const dayMilliseconds = 86_400_000;
const availabilityDays = 366;
const availabilityTimeout = 8000;
const availabilityFallbackInterval = 5000;
const dateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;
const revisionPattern = /^(0|[1-9]\d{0,18})$/;
const dayFormatter = new Intl.DateTimeFormat("uk-UA", { timeZone, dateStyle: "full" });
const pluralRules = new Intl.PluralRules("uk-UA");

type Stay = { checkIn: string; checkOut?: string };
type DateWindow = { from: string; to: string };
type Availability = { today: string; revision: string; unavailable: string[] };
type AvailabilitySnapshot = { revision: string; unavailable: Set<string> };
type AvailabilityResult = { key: string; snapshot?: AvailabilitySnapshot; error?: true };
type BookingReply = { id?: string; code?: string; message?: string };

function startOfMonth(key: string): string {
  return `${key.slice(0, 7)}-01`;
}

function nextMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

function midnightUtc(key: string): number {
  return Date.parse(`${key}T00:00:00Z`);
}

function displayDate(key?: string): string {
  return key?.split("-").reverse().join(".") ?? "";
}

function nightLabel(nights: number): string {
  const plural = pluralRules.select(nights);
  const word = plural === "one" ? "ніч" : plural === "few" ? "ночі" : "ночей";
  return `${nights} ${word}`;
}

function availabilityWindows(month: string, checkIn?: string, checkOut?: string): DateWindow[] {
  const visible = { from: month, to: nextMonth(month) };
  if (!checkIn) return [visible];

  const end = checkOut ?? (checkIn < visible.to
    ? visible.to
    : new Date(midnightUtc(checkIn) + dayMilliseconds).toISOString().slice(0, 10));
  if (checkIn >= end) return [visible];
  if (end < visible.from || checkIn > visible.to) {
    return [visible, { from: checkIn, to: end }];
  }

  return [{
    from: checkIn < visible.from ? checkIn : visible.from,
    to: end > visible.to ? end : visible.to,
  }];
}

function splitAvailabilityWindow({ from, to }: DateWindow): DateWindow[] {
  const end = midnightUtc(to);
  const span = availabilityDays * dayMilliseconds;
  const windows: DateWindow[] = [];

  for (let start = midnightUtc(from); start < end; start += span) {
    windows.push({
      from: new Date(start).toISOString().slice(0, 10),
      to: new Date(Math.min(start + span, end)).toISOString().slice(0, 10),
    });
  }
  return windows;
}

async function requestAvailability({ from, to }: DateWindow, signal: AbortSignal): Promise<Availability> {
  const query = new URLSearchParams({ from, to });
  const response = await fetch(`/api/booking/availability?${query}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Availability request failed");

  const result: Partial<Availability> | null = await response.json();
  if (
    !result || typeof result.today !== "string" || !dateKeyPattern.test(result.today) ||
    !isAvailabilityRevision(result.revision) ||
    !Array.isArray(result.unavailable) ||
    !result.unavailable.every((day) => typeof day === "string" && dateKeyPattern.test(day))
  ) {
    throw new Error("Invalid availability response");
  }
  return {
    today: result.today,
    revision: result.revision,
    unavailable: result.unavailable.filter((day) => day >= from && day < to),
  };
}

function isAvailabilityRevision(value: unknown): value is string {
  return typeof value === "string" && revisionPattern.test(value);
}

function isNewerRevision(revision: string, current?: string): boolean {
  return current === undefined || revision.length > current.length ||
    (revision.length === current.length && revision > current);
}

function canRefreshInBackground(): boolean {
  return document.visibilityState === "visible" && navigator.onLine;
}

function newRequestId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export default function BookingWidget() {
  // A pre-rendered page can be opened long after its build date.
  const hydrated = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  if (hydrated) return <BookingInteraction />;

  return (
    <div className={styles.widget} aria-busy="true">
      <div className={styles.calendar}>
        <p className={styles.calendarStatus} role="status">Завантажуємо календар…</p>
      </div>
      <div className={styles.form}>
        <div className={styles.formHeader}><h3>Ваша заявка</h3></div>
      </div>
    </div>
  );
}

function BookingInteraction() {
  const [today, setToday] = useState(() => dateKey(new Date()));
  const [month, setMonth] = useState(() => startOfMonth(today));
  const [stay, setStay] = useState<Stay>();
  const [availabilityResult, setAvailabilityResult] = useState<AvailabilityResult>();
  const [refresh, setRefresh] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string>();
  const submitButton = useRef<HTMLButtonElement>(null);
  const successDialog = useRef<HTMLDialogElement>(null);
  const hasNavigated = useRef(false);
  const sending = useRef(false);
  const requestIds = useRef(new Map<string, string>());
  const latestRevision = useRef<string | undefined>(undefined);
  const refreshAvailability = useRef<(() => void) | null>(null);

  const { checkIn, checkOut } = stay ?? {};
  const [visible, additional] = availabilityWindows(month, checkIn, checkOut);
  const { from, to } = visible;
  const extraFrom = additional?.from;
  const extraTo = additional?.to;
  const queryKey = [from, to, extraFrom, extraTo].join(":");
  const availability = availabilityResult?.key === queryKey ? availabilityResult : undefined;
  const unavailable = availability?.snapshot?.unavailable;

  useEffect(() => {
    const windows = splitAvailabilityWindow({ from, to });
    if (extraFrom && extraTo) {
      windows.push(...splitAvailabilityWindow({ from: extraFrom, to: extraTo }));
    }

    let disposed = false;
    let request: AbortController | undefined;
    let timer: number | undefined;
    let timerDelay = 0;
    let errorDelay = 1000;

    function schedule(wait = 0) {
      if (disposed || request) return;
      if (timer !== undefined) {
        if (wait || timerDelay === 0) return;
        window.clearTimeout(timer);
      }
      timerDelay = wait;
      timer = window.setTimeout(() => {
        timer = undefined;
        if (wait === 0 || canRefreshInBackground()) void loadAvailability();
      }, wait);
    }

    async function loadAvailability() {
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), availabilityTimeout);
      let retry = 0;

      try {
        const results = await Promise.all(windows.map((dateWindow) => requestAvailability(dateWindow, controller.signal)));
        if (disposed) return;
        if (controller.signal.aborted) throw new Error("Availability request timed out");

        for (const result of results) {
          if (isNewerRevision(result.revision, latestRevision.current)) latestRevision.current = result.revision;
        }
        const revision = latestRevision.current;
        // Every window must reflect the same database revision, including when an update arrived in flight.
        if (!revision || results.some((result) => result.revision !== revision)) {
          retry = 250;
          return;
        }

        const latestToday = results.map((result) => result.today).sort().at(-1);
        if (latestToday) {
          setToday(latestToday);
          const firstMonth = startOfMonth(latestToday);
          const preserveMonth = hasNavigated.current;
          setMonth((current) => !preserveMonth || current < firstMonth ? firstMonth : current);
        }
        setAvailabilityResult({
          key: queryKey,
          snapshot: { revision, unavailable: new Set(results.flatMap((result) => result.unavailable)) },
        });
        errorDelay = 1000;
      } catch {
        if (disposed) return;
        controller.abort();
        setAvailabilityResult((current) => ({
          key: queryKey,
          snapshot: current?.key === queryKey ? current.snapshot : undefined,
          error: true,
        }));
        retry = errorDelay;
        errorDelay = Math.min(errorDelay * 2, availabilityTimeout);
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
        if (retry) schedule(retry);
      }
    }

    refreshAvailability.current = schedule;
    schedule();

    return () => {
      disposed = true;
      refreshAvailability.current = null;
      window.clearTimeout(timer);
      request?.abort();
    };
  }, [extraFrom, extraTo, from, queryKey, refresh, to]);

  useEffect(() => {
    let events: EventSource | undefined;
    let receivedRevision = false;

    function disconnect() {
      events?.close();
      events = undefined;
      receivedRevision = false;
    }

    function connect() {
      if (typeof EventSource === "undefined" || (events && events.readyState !== EventSource.CLOSED)) return;
      disconnect();
      const stream = new EventSource("/api/booking/availability/updates");
      events = stream;

      stream.addEventListener("availability", (event) => {
        if (events !== stream) return;
        const revision: unknown = (event as MessageEvent).data;
        if (!isAvailabilityRevision(revision)) return;
        receivedRevision = true;
        if (!isNewerRevision(revision, latestRevision.current)) return;
        latestRevision.current = revision;
        refreshAvailability.current?.();
      });
      stream.addEventListener("error", () => {
        if (events === stream) receivedRevision = false;
      });
    }

    function synchronize() {
      if (!canRefreshInBackground()) {
        disconnect();
        return;
      }
      connect();
      if (!receivedRevision) refreshAvailability.current?.();
    }

    function wake() {
      synchronize();
      if (canRefreshInBackground()) refreshAvailability.current?.();
    }

    synchronize();
    const fallbackTimer = window.setInterval(synchronize, availabilityFallbackInterval);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    window.addEventListener("offline", synchronize);
    return () => {
      disconnect();
      window.clearInterval(fallbackTimer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", synchronize);
    };
  }, []);

  const choosingCheckout = Boolean(checkIn && !checkOut && checkIn >= today && !unavailable?.has(checkIn));
  const checkoutLimit = choosingCheckout && checkIn && unavailable
    ? [...unavailable].sort().find((date) => date >= checkIn)
    : undefined;
  const unavailableStay = Boolean(checkIn && (
    checkIn < today || unavailable?.has(checkIn) ||
    (checkOut && unavailable && [...unavailable].some((date) => date >= checkIn && date < checkOut))
  ));
  const selectedRange = checkIn && !unavailableStay
    ? { from: calendarDate(checkIn), to: checkOut ? calendarDate(checkOut) : undefined }
    : undefined;
  const nights = checkIn && checkOut ? (midnightUtc(checkOut) - midnightUtc(checkIn)) / dayMilliseconds : 0;

  function isDayDisabled(day: Date): boolean {
    const date = dateKey(day);
    if (submitting || date < today) return true;
    if (!unavailable) return false;
    if (choosingCheckout && checkIn && date > checkIn) {
      return Boolean(checkoutLimit && date > checkoutLimit);
    }
    return unavailable.has(date);
  }

  function clearStay() {
    setStay(undefined);
    setFormError(undefined);
  }

  function chooseDate(day: Date) {
    // Until the API responds, dates still receive keyboard focus for month navigation.
    if (!unavailable || isDayDisabled(day)) return;
    const date = dateKey(day);
    setFormError(undefined);

    if (choosingCheckout && checkIn && date > checkIn) {
      setStay({ checkIn, checkOut: date });
    } else if (choosingCheckout && date === checkIn) {
      setStay(undefined);
    } else {
      setStay({ checkIn: date });
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    if (!checkIn || !checkOut || nights < 1) {
      setFormError("Оберіть дати заїзду й виїзду в календарі.");
      return;
    }
    if (!unavailable || unavailableStay || availability?.snapshot?.revision !== latestRevision.current) {
      setFormError("Перевірте доступність обраних дат у календарі.");
      return;
    }

    const guestName = name.trim().replace(/\s+/gu, " ");
    const guestPhone = phone.trim().replace(/[\s().-]/gu, "");
    if (!guestName || Array.from(guestName).length > 120) {
      setFormError("Вкажіть ім’я довжиною до 120 символів.");
      return;
    }
    if (!/^\+?\d{7,15}$/.test(guestPhone)) {
      setFormError("Вкажіть коректний номер телефону.");
      return;
    }

    sending.current = true;
    setSubmitting(true);
    setFormError(undefined);
    const payload = { checkIn, checkOut, name: guestName, phone: guestPhone };
    const fingerprint = JSON.stringify(payload);

    try {
      let requestId = requestIds.current.get(fingerprint);
      if (!requestId) {
        requestId = newRequestId();
        requestIds.current.set(fingerprint, requestId);
      }
      const response = await fetch("/api/booking/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId }),
      });
      const result: BookingReply | null = await response.json().catch(() => null);

      if (!response.ok) {
        if (result?.code === "unavailable") {
          setStay(undefined);
          setRefresh((value) => value + 1);
        }
        if (result?.code === "idempotency_conflict") requestIds.current.delete(fingerprint);
        setFormError(typeof result?.message === "string" ? result.message : "Не вдалося надіслати заявку. Спробуйте ще раз.");
        return;
      }
      if (typeof result?.id !== "string" || !result.id) throw new Error("Missing booking receipt");

      setStay(undefined);
      setName("");
      setPhone("");
      setRefresh((value) => value + 1);
    } catch {
      setFormError("Не вдалося отримати відповідь. Спробуйте надіслати заявку ще раз.");
      return;
    } finally {
      sending.current = false;
      setSubmitting(false);
    }

    successDialog.current?.showModal();
  }

  const calendarHint = unavailableStay
    ? "Доступність обраних дат змінилася. Оберіть інший період."
    : choosingCheckout
      ? "Оберіть дату виїзду."
      : checkOut
        ? "Дати обрано."
        : "Оберіть дату заїзду.";

  return (
    <div className={styles.widget}>
      <div className={styles.calendar} role="group" aria-label="Календар бронювання">
        <DayPicker
          mode="range"
          min={1}
          timeZone={timeZone}
          locale={uk}
          weekStartsOn={1}
          today={calendarDate(today)}
          startMonth={calendarDate(startOfMonth(today))}
          month={calendarDate(month)}
          onMonthChange={(date) => {
            hasNavigated.current = true;
            setMonth(startOfMonth(dateKey(date)));
          }}
          selected={selectedRange}
          onSelect={(_, day) => chooseDate(day)}
          disabled={isDayDisabled}
          disableNavigation={submitting}
          formatters={calendarFormatters}
          labels={{
            ...calendarLabels,
            labelDayButton: (date, modifiers) => {
              const key = dateKey(date);
              const label = dayFormatter.format(date);
              if (!unavailableStay && key === checkIn) return `${label}, дата заїзду`;
              if (!unavailableStay && key === checkOut) return `${label}, дата виїзду`;
              if (modifiers.checkoutOnly) return `${label}, доступно лише для виїзду`;
              if (modifiers.unavailable || modifiers.disabled) return `${label}, недоступно`;
              if (modifiers.pending) return `${label}, доступність перевіряється`;
              return modifiers.selected ? `${label}, обрано` : label;
            },
          }}
          modifiers={{
            unavailable: (date) => unavailable?.has(dateKey(date)) ?? false,
            pending: (date) => !unavailable && dateKey(date) >= today,
            checkoutOnly: (date) => dateKey(date) === checkoutLimit,
            blocked: (date) => Boolean(checkoutLimit && dateKey(date) > checkoutLimit),
          }}
          modifiersClassNames={{
            unavailable: styles.unavailableDay,
            pending: styles.pendingDay,
            checkoutOnly: styles.checkoutOnlyDay,
            blocked: styles.blockedDay,
          }}
        />
        <div className={styles.calendarStatus}>
          <span role="status">
            {!availability ? "Перевіряємо доступність дат…" : availability.error && !unavailableStay
              ? unavailable ? "Не вдалося оновити доступність дат." : "Доступність дат тимчасово не завантажилася."
              : calendarHint}
          </span>
          {availability?.error && (
            <button type="button" onClick={() => setRefresh((value) => value + 1)}>Спробувати ще раз</button>
          )}
          {stay && !submitting && (
            <button type="button" onClick={clearStay}>Змінити дати</button>
          )}
        </div>
        <ul className={styles.legend} aria-label="Позначення в календарі">
          <li><span className={styles.legendSwatch} data-kind="free" aria-hidden="true" />Вільно</li>
          <li><span className={styles.legendSwatch} data-kind="unavailable" aria-hidden="true" />Недоступно</li>
          <li><span className={styles.legendSwatch} data-kind="selected" aria-hidden="true" />Ваші дати</li>
        </ul>
      </div>
      <form className={styles.form} onSubmit={submit} aria-label="Ваша заявка" aria-busy={submitting}>
        <div className={styles.formHeader}>
          <h3>Ваша заявка</h3>
          <span className={styles.nights} aria-live="polite">{nights > 0 ? nightLabel(nights) : ""}</span>
        </div>
        <div className={styles.dateFields}>
          <label className={styles.field}>
            Заїзд
            <input type="text" name="checkIn" value={displayDate(checkIn)} placeholder="Оберіть дату" readOnly />
          </label>
          <label className={styles.field}>
            Виїзд
            <input type="text" name="checkOut" value={displayDate(checkOut)} placeholder="Оберіть дату" readOnly />
          </label>
        </div>
        <label className={styles.field}>
          Ім’я
          <input
            name="name"
            autoComplete="name"
            placeholder="Ваше ім’я"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            readOnly={submitting}
          />
        </label>
        <label className={styles.field}>
          Телефон
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            placeholder="+380"
            maxLength={32}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            required
            readOnly={submitting}
          />
        </label>
        <button ref={submitButton} className={styles.submit} type="submit" disabled={submitting}>
          {submitting ? "Надсилаємо…" : "Надіслати заявку"} <span aria-hidden="true">→</span>
        </button>
        {formError && <p className={styles.formError} role="alert">{formError}</p>}
      </form>
      <dialog
        ref={successDialog}
        className={styles.successDialog}
        aria-labelledby="booking-success-title"
        aria-describedby="booking-success-description"
        onClose={() => submitButton.current?.focus({ preventScroll: true })}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.successContent}>
          <span className={styles.successIcon} aria-hidden="true">✓</span>
          <h3 id="booking-success-title">Заявку отримано</h3>
          <p id="booking-success-description">Власник зв’яжеться з вами для підтвердження бронювання.</p>
          <form method="dialog">
            <button className={styles.submit} type="submit">Гаразд</button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
