import { getAdminBookings, parseAdminBookingDateFilter, parseBookingNumber } from "../../lib/admin-bookings";
import { logoutOwner } from "./actions";
import AdminShell from "./admin-shell";
import BookingDetails, { BookingDetailsPlaceholder } from "./booking-details";
import BookingLiveUpdates from "./booking-live-updates";
import BookingList from "./booking-list";
import styles from "./admin-shell.module.css";

type AdminSearchParams = Partial<Record<"zaiavka" | "from" | "to", string | string[]>>;

export default async function AdminPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  const { zaiavka, from, to } = await searchParams;
  const filter = parseAdminBookingDateFilter(from, to);
  const { bookings, revision } = await getAdminBookings(filter.range);
  const selectedNumber = parseBookingNumber(zaiavka);
  const selectedBooking = bookings?.find((booking) => booking.number === selectedNumber);
  const listQuery = new URLSearchParams();
  if (filter.range && filter.from) listQuery.set("from", filter.from);
  if (filter.range && filter.to) listQuery.set("to", filter.to);
  const listHref = listQuery.size ? `/admin?${listQuery}` : "/admin";

  return (
    <AdminShell dashboard activeTab="bookings" actions={
      <form action={logoutOwner}>
        <button type="submit" className={styles.headerAction}>Вийти</button>
      </form>
    }>
      <BookingLiveUpdates revision={revision} />
      <BookingList
        bookings={bookings}
        filter={filter}
        listHref={listHref}
        selectedNumber={selectedBooking?.number}
        details={selectedBooking
          ? <BookingDetails key={selectedBooking.number} booking={selectedBooking} listHref={listHref} />
          : <BookingDetailsPlaceholder />}
      />
    </AdminShell>
  );
}
