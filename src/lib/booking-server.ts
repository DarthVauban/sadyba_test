import "server-only";

import { getDatabase } from "./database";

const millisecondsPerDay = 86_400_000;
const maxAvailabilityDays = 366;

type BookingRequest = {
  checkIn: string;
  checkOut: string;
  name: string;
  phone: string;
  requestId: string;
};

type Availability = { today: string; unavailable: string[]; revision: string };
type BookingReceipt = { id: string; created: boolean };
type BookingConflict = "unavailable" | "idempotency_conflict";
type CreationResult =
  | { id: string; outcome: "created" | "existing" }
  | { id: null; outcome: "past" | BookingConflict };

class BookingError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409,
    readonly code?: BookingConflict,
  ) {
    super(message);
  }
}

export function parseBookingDate(value: unknown): { value: string; time: number } | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000")
  ) {
    return null;
  }

  const time = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    return null;
  }

  return { value, time };
}

function parseBookingRequest(value: unknown): BookingRequest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BookingError("Перевірте дані заявки та спробуйте ще раз.", 400);
  }

  const fields = value as Record<string, unknown>;
  const checkIn = parseBookingDate(fields.checkIn);
  const checkOut = parseBookingDate(fields.checkOut);
  if (!checkIn || !checkOut || checkIn.time >= checkOut.time) {
    throw new BookingError("Оберіть дати заїзду й виїзду щонайменше на одну ніч.", 400);
  }

  const name = typeof fields.name === "string" ? fields.name.trim().replace(/\s+/gu, " ") : "";
  if (!name || Array.from(name).length > 120 || /\p{Cc}/u.test(name)) {
    throw new BookingError("Вкажіть ім’я довжиною до 120 символів.", 400);
  }

  const phone = typeof fields.phone === "string" ? fields.phone.trim() : "";
  const normalizedPhone = phone.replace(/[\s().-]/gu, "");
  if (phone.length > 32 || !/^\+?\d{7,15}$/.test(normalizedPhone)) {
    throw new BookingError("Вкажіть коректний номер телефону.", 400);
  }

  const { requestId } = fields;
  if (
    typeof requestId !== "string" ||
    requestId.length !== 36 ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId)
  ) {
    throw new BookingError("Перевірте дані заявки та спробуйте ще раз.", 400);
  }

  return {
    checkIn: checkIn.value,
    checkOut: checkOut.value,
    name,
    phone: normalizedPhone,
    requestId,
  };
}

export async function getBookingAvailability(from: string | null, to: string | null) {
  const start = parseBookingDate(from);
  const end = parseBookingDate(to);
  if (!start || !end || start.time >= end.time) {
    throw new BookingError("Вкажіть коректний період для перегляду календаря.", 400);
  }
  if (end.time - start.time > maxAvailabilityDays * millisecondsPerDay) {
    throw new BookingError("Для календаря можна перевірити до 366 днів за раз.", 400);
  }

  const [availability] = await getDatabase()<Availability[]>`
    SELECT
      to_char((statement_timestamp() AT TIME ZONE 'Europe/Kyiv')::date, 'YYYY-MM-DD') AS today,
      live.availability_revision::text AS revision,
      ARRAY(
        SELECT to_char(period.start_date + night.day_offset, 'YYYY-MM-DD')
        FROM booking_private.requests AS request
        CROSS JOIN LATERAL generate_series(
          greatest(request.check_in, period.start_date) - period.start_date,
          least(request.check_out, period.end_date) - period.start_date - 1
        ) AS night(day_offset)
        WHERE request.status = 'confirmed'
          AND daterange(request.check_in, request.check_out, '[)')
              && daterange(period.start_date, period.end_date, '[)')
        ORDER BY night.day_offset
      ) AS unavailable
    FROM (VALUES (${start.value}::date, ${end.value}::date)) AS period(start_date, end_date)
    CROSS JOIN booking_private.booking_revision AS live
    WHERE live.singleton
  `;

  if (!availability) throw new Error("Booking revision row is missing.");
  return availability;
}

export async function createBookingRequest(payload: unknown): Promise<BookingReceipt> {
  const input = parseBookingRequest(payload);

  const [result] = await getDatabase()<CreationResult[]>`
    SELECT id, outcome
    FROM booking_private.create_request(
      ${input.requestId}::uuid, ${input.name}::text, ${input.phone}::text,
      ${input.checkIn}::date, ${input.checkOut}::date
    )
  `;

  switch (result.outcome) {
    case "past":
      throw new BookingError("Оберіть заїзд сьогодні або в майбутньому.", 400);
    case "unavailable":
      throw new BookingError(
        "Деякі вибрані ночі вже зайняті. Перевірте календар і оберіть інші дати.",
        409,
        "unavailable",
      );
    case "idempotency_conflict":
      throw new BookingError(
        "Заявку з цим номером запиту вже подано з іншими даними.",
        409,
        "idempotency_conflict",
      );
    default:
      return { id: result.id, created: result.outcome === "created" };
  }
}

export function bookingErrorResponse(error: unknown): Response {
  if (error instanceof BookingError) {
    return Response.json(
      { message: error.message, ...(error.code && { code: error.code }) },
      { status: error.status },
    );
  }

  console.error("Booking service failed.", error instanceof Error ? error.name : "UnknownError");
  return Response.json(
    { message: "Сервіс бронювання тимчасово недоступний. Спробуйте ще раз трохи згодом." },
    { status: 503 },
  );
}
