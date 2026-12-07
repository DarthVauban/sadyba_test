import Link from "next/link";
import type { AdminBooking } from "../../lib/admin-bookings";
import BookingNotificationForm from "./booking-notification-form";
import BookingStatusForm from "./booking-status-form";
import { formatBookingNights, formatStayDate, getPhoneHref, statusLabels, submittedDate, submittedTime } from "../../lib/booking-presentation";
import listStyles from "./booking-list.module.css";
import styles from "./booking-details.module.css";

const notificationLabels: Record<AdminBooking["notificationStatus"], string> = {
  pending: "Очікує надсилання",
  sent: "Надіслано",
  failed: "Помилка надсилання",
};

export function BookingDetailsPlaceholder() {
  return (
    <aside className={`${styles.details} ${styles.placeholder}`} aria-label="Деталі заявки">
      <p>Виберіть заявку зі списку.</p>
    </aside>
  );
}

export default function BookingDetails({ booking, listHref }: { booking: AdminBooking; listHref: string }) {
  const phoneHref = getPhoneHref(booking.guestPhone);

  return (
    <aside id="booking-details" className={styles.details} aria-labelledby="booking-details-heading" tabIndex={-1}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id="booking-details-heading">Заявка №{booking.number}</h2>
          <span className={listStyles.status} data-status={booking.status}>{statusLabels[booking.status]}</span>
        </div>
        <Link className={styles.close} href={`${listHref}#booking-row-${booking.number}`} aria-label="Закрити деталі заявки">
          <span aria-hidden="true">×</span>
        </Link>
      </header>

      <p className={styles.submitted}>
        Подано{" "}
        <time dateTime={booking.createdAt.toISOString()}>
          {submittedDate.format(booking.createdAt)} о {submittedTime.format(booking.createdAt)}
        </time>
      </p>

      <div className={styles.contact}>
        <p className={styles.guest}>{booking.guestName}</p>
        {phoneHref ? <a className={listStyles.phone} href={phoneHref}>{booking.guestPhone}</a> : booking.guestPhone}
      </div>

      <div className={styles.stay}>
        <dl className={styles.dates}>
          <div>
            <dt>Заїзд</dt>
            <dd><time dateTime={booking.checkIn}>{formatStayDate(booking.checkIn)}</time></dd>
          </div>
          <div>
            <dt>Виїзд</dt>
            <dd><time dateTime={booking.checkOut}>{formatStayDate(booking.checkOut)}</time></dd>
          </div>
        </dl>
        <p className={styles.nights}>{formatBookingNights(booking.checkIn, booking.checkOut)}</p>
      </div>

      <div className={styles.notification}>
        <h3>Сповіщення Telegram</h3>
        <p className={styles.notificationStatus} data-status={booking.notificationStatus}>
          {notificationLabels[booking.notificationStatus]}
        </p>
        <BookingNotificationForm
          key={booking.number}
          bookingNumber={booking.number}
          status={booking.notificationStatus}
        />
      </div>

      <BookingStatusForm
        key={booking.number}
        bookingNumber={booking.number}
        status={booking.status}
      />
    </aside>
  );
}
