import { after } from "next/server";
import { bookingErrorResponse, createBookingRequest } from "../../../../lib/booking-server";
import { notifyNewBooking } from "../../../../lib/telegram-notifications";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    const payload: unknown = await request.json().catch(() => null);
    const { id, created } = await createBookingRequest(payload);
    if (created) after(() => notifyNewBooking(id));
    return Response.json({ id }, { status: created ? 201 : 200 });
  } catch (error) {
    return bookingErrorResponse(error);
  }
}
