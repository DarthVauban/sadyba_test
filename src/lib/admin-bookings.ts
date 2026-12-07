import "server-only";

import { redirect } from "next/navigation";
import type { TransactionSql } from "postgres";
import { getOwnerSessionState } from "./admin-auth";
import { getBookingRevision } from "./booking-revision";
import { parseBookingDate } from "./booking-server";
import { getDatabase } from "./database";

export type AdminBooking = {
  number: number;
  createdAt: Date;
  guestName: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  status: "pending" | "confirmed" | "rejected" | "cancelled";
  notificationStatus: "pending" | "sent" | "failed";
};

export function parseBookingNumber(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const number = Number(value);
  return number <= 2_147_483_647 ? number : null;
}

type BookingDateRange = { from: string; to: string };

export type AdminBookingDateFilter = {
  from?: string;
  to?: string;
  range?: BookingDateRange;
  error?: string;
};

export function parseAdminBookingDateFilter(fromValue: unknown, toValue: unknown): AdminBookingDateFilter {
  const from = parseBookingDate(fromValue)?.value;
  const to = parseBookingDate(toValue)?.value;
  if ((fromValue && !from) || (toValue && !to)) {
    return { from, to, error: "Вкажіть коректні дати." };
  }
  if (from && to && from > to) {
    return { from, to, error: "Кінцева дата має бути не раніше початкової." };
  }

  const start = from ?? to;
  const end = to ?? from;
  return { from, to, range: start && end ? { from: start, to: end } : undefined };
}

export async function getAdminBookings(range?: BookingDateRange): Promise<{ bookings: AdminBooking[] | null; revision: string | null }> {
  const session = await getOwnerSessionState();
  if (session === "invalid") redirect("/admin/login");
  if (session === "unavailable") return { bookings: null, revision: null };

  try {
    // Read the revision first so the list can never be older than its revision.
    const revision = await getBookingRevision();
    const sql = getDatabase();
    // The filter includes both chosen days. A stay ends on the morning of checkout.
    const dateCondition = range ? sql`WHERE check_in <= ${range.to}::date AND check_out > ${range.from}::date` : sql``;
    const bookings = await sql<AdminBooking[]>`
      SELECT booking_number AS number,
             created_at AS "createdAt",
             guest_name AS "guestName",
             guest_phone AS "guestPhone",
             to_char(check_in, 'YYYY-MM-DD') AS "checkIn",
             to_char(check_out, 'YYYY-MM-DD') AS "checkOut",
             status,
             notification_status AS "notificationStatus"
      FROM booking_private.requests
      ${dateCondition}
      ORDER BY created_at DESC, booking_number DESC
    `;
    return { bookings, revision };
  } catch (error) {
    console.error("Admin booking list failed.", error instanceof Error ? error.name : "UnknownError");
    return { bookings: null, revision: null };
  }
}

type Decision = "confirmed" | "rejected";
type DecisionResult = "saved" | "conflict" | "stale";
type CancellationResult = "saved" | "unchanged";

async function lockBookingStatus(transaction: TransactionSql) {
  // The cabin has one calendar. Serialize updates that change which nights are booked.
  await transaction`SELECT pg_advisory_xact_lock(hashtext('booking_private.requests'), hashtext('status'))`;
}

export async function decidePendingBooking(number: number, status: Decision): Promise<DecisionResult> {
  try {
    return await getDatabase().begin(async (transaction): Promise<DecisionResult> => {
      await lockBookingStatus(transaction);

      const [updated] = await transaction`
        UPDATE booking_private.requests
        SET status = ${status}
        WHERE booking_number = ${number} AND status = 'pending'
        RETURNING status
      `;
      if (updated) return "saved";

      const [current] = await transaction<{ status: AdminBooking["status"] }[]>`
        SELECT status FROM booking_private.requests WHERE booking_number = ${number}
      `;
      return current?.status === status ? "saved" : "stale";
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23P01" &&
      "constraint_name" in error && error.constraint_name === "requests_confirmed_periods_do_not_overlap") {
      return "conflict";
    }
    throw error;
  }
}

export async function cancelConfirmedBooking(number: number): Promise<CancellationResult> {
  return getDatabase().begin(async (transaction): Promise<CancellationResult> => {
    await lockBookingStatus(transaction);

    const [updated] = await transaction`
      UPDATE booking_private.requests
      SET status = 'cancelled'
      WHERE booking_number = ${number} AND status = 'confirmed'
      RETURNING booking_number
    `;
    return updated ? "saved" : "unchanged";
  });
}
