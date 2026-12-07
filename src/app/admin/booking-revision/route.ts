import { getOwnerSessionState } from "../../../lib/admin-auth";
import { getBookingRevision } from "../../../lib/booking-revision";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(): Promise<Response> {
  const session = await getOwnerSessionState();
  if (session !== "valid") {
    return new Response(null, { status: session === "invalid" ? 401 : 503, headers });
  }

  try {
    const revision = await getBookingRevision();
    return Response.json({ revision }, { headers });
  } catch (error) {
    console.error("Booking revision check failed.", error instanceof Error ? error.name : "UnknownError");
    return new Response(null, { status: 503, headers });
  }
}
