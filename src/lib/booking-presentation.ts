import type { AdminBooking } from "./admin-bookings";

export const statusLabels: Record<AdminBooking["status"], string> = {
  pending: "Нова",
  confirmed: "Підтверджена",
  rejected: "Відхилена",
  cancelled: "Скасована",
};

export const submittedDate = new Intl.DateTimeFormat("uk-UA", {
  timeZone: "Europe/Kyiv",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export const submittedTime = new Intl.DateTimeFormat("uk-UA", {
  timeZone: "Europe/Kyiv",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatStayDate(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

export function getPhoneHref(phone: string): string | undefined {
  const number = phone.replace(/[\s().-]/gu, "");
  return /^\+?\d{7,15}$/.test(number) ? `tel:${number}` : undefined;
}

const nightLabels = { zero: "ночей", one: "ніч", two: "ночі", few: "ночі", many: "ночей", other: "ночі" };
const nightPlural = new Intl.PluralRules("uk-UA");

export function formatBookingNights(checkIn: string, checkOut: string) {
  const nights = (Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000;
  return `${nights} ${nightLabels[nightPlural.select(nights)]}`;
}
