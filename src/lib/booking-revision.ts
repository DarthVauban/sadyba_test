import "server-only";

import { getDatabase } from "./database";

export async function getBookingRevision(): Promise<string> {
  const [row] = await getDatabase()<{ revision: string }[]>`
    SELECT revision::text AS revision
    FROM booking_private.booking_revision
    WHERE singleton
  `;

  if (!row) throw new Error("Booking revision row is missing.");

  return row.revision;
}

export async function getAvailabilityRevision(): Promise<string> {
  const [row] = await getDatabase()<{ revision: string }[]>`
    SELECT availability_revision::text AS revision
    FROM booking_private.booking_revision
    WHERE singleton
  `;
  if (!row) throw new Error("Booking revision row is missing.");
  return row.revision;
}
