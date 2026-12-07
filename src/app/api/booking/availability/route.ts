import { bookingErrorResponse, getBookingAvailability } from "../../../../lib/booking-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);

  try {
    const dates = await getBookingAvailability(searchParams.get("from"), searchParams.get("to"));
    return Response.json(dates, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return bookingErrorResponse(error);
  }
}
