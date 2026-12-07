import { TZDate } from "react-day-picker";

export const timeZone = "Europe/Kyiv";
const weekdays = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const keyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const monthFormatter = new Intl.DateTimeFormat("uk-UA", { timeZone, month: "long" });

export function dateKey(date: Date): string {
  const parts = keyFormatter.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")?.padStart(4, "0")}-${part("month")}-${part("day")}`;
}

export function calendarDate(key: string): Date {
  const noonUtc = `${key}T12:00:00Z`;
  const date = new TZDate(noonUtc, timeZone);
  date.setHours(0, 0, 0, 0);
  // Historical offsets could include seconds and push a rounded midnight into the previous day.
  return dateKey(date) === key ? date : new TZDate(noonUtc, timeZone);
}

function monthCaption(date: Date): string {
  const month = monthFormatter.format(date);
  return `${month[0].toUpperCase()}${month.slice(1)} ${dateKey(date).slice(0, 4)}`;
}

export const calendarFormatters = {
  formatCaption: monthCaption,
  formatWeekdayName: (date: Date) => weekdays[new Date(`${dateKey(date)}T00:00:00Z`).getUTCDay()],
};

export const calendarLabels = {
  labelGrid: monthCaption,
  labelNav: () => "Навігація календарем",
  labelPrevious: () => "Попередній місяць",
  labelNext: () => "Наступний місяць",
};
