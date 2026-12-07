import Link from "next/link";
import type { ReactNode } from "react";
import type { AdminBooking, AdminBookingDateFilter } from "../../lib/admin-bookings";
import { formatStayDate, getPhoneHref, statusLabels, submittedDate, submittedTime } from "../../lib/booking-presentation";
import BookingDateFilter from "./booking-date-filter";
import BookingTableRow from "./booking-table-row";
import styles from "./booking-list.module.css";

const columns = {
  number: "№",
  submitted: "Подано",
  guest: "Ім’я",
  phone: "Телефон",
  checkIn: "Заїзд",
  checkOut: "Виїзд",
  status: "Статус",
} as const;
const columnLabels = Object.values(columns);

function CellLabel({ column }: { column: keyof typeof columns }) {
  return <span className={styles.cellLabel} aria-hidden="true">{columns[column]}</span>;
}

function BookingRow({ booking, selected, listHref }: { booking: AdminBooking; selected: boolean; listHref: string }) {
  const phoneHref = getPhoneHref(booking.guestPhone);
  const detailsHref = `${listHref}${listHref.includes("?") ? "&" : "?"}zaiavka=${booking.number}#booking-details`;

  return (
    <BookingTableRow href={detailsHref} selected={selected}>
      <th className={styles.number} scope="row" role="rowheader">
        <CellLabel column="number" />
        <Link
          id={`booking-row-${booking.number}`}
          className={styles.opener}
          href={detailsHref}
          prefetch={false}
          aria-label={`Відкрити заявку №${booking.number}`}
          aria-current={selected || undefined}
        >
          {booking.number}
        </Link>
      </th>
      <td role="cell">
        <CellLabel column="submitted" />
        <time className={styles.submitted} dateTime={booking.createdAt.toISOString()}>
          <span>{submittedDate.format(booking.createdAt)}</span>{" "}
          <span>{submittedTime.format(booking.createdAt)}</span>
        </time>
      </td>
      <td role="cell">
        <CellLabel column="guest" />
        {booking.guestName}
      </td>
      <td role="cell">
        <CellLabel column="phone" />
        {phoneHref ? <a className={styles.phone} href={phoneHref}>{booking.guestPhone}</a> : booking.guestPhone}
      </td>
      <td role="cell">
        <CellLabel column="checkIn" />
        <time dateTime={booking.checkIn}>{formatStayDate(booking.checkIn)}</time>
      </td>
      <td role="cell">
        <CellLabel column="checkOut" />
        <time dateTime={booking.checkOut}>{formatStayDate(booking.checkOut)}</time>
      </td>
      <td className={styles.statusCell} role="cell">
        <CellLabel column="status" />
        <div className={styles.statusContent}>
          <span className={styles.status} data-status={booking.status}>{statusLabels[booking.status]}</span>
          <svg className={styles.chevron} viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="m7.5 4.5 5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </td>
    </BookingTableRow>
  );
}

type BookingListProps = {
  bookings: AdminBooking[] | null;
  filter: AdminBookingDateFilter;
  listHref: string;
  selectedNumber?: number;
  details: ReactNode;
};

export default function BookingList({ bookings, filter, listHref, selectedNumber, details }: BookingListProps) {
  return (
    <div className={styles.dashboard}>
      <h1 className={styles.title}>Заявки на бронювання</h1>
      <p className={styles.subtitle}>Бойківська хата · Коростів</p>

      <div className={styles.workArea}>
        <div className={styles.details}>{details}</div>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle} id="admin-bookings-heading">{filter.range ? "Заявки за датами" : "Усі заявки"}</h2>
            <BookingDateFilter from={filter.from} to={filter.to} error={filter.error} />
          </div>
          <div
            key={listHref}
            className={styles.tableScroll}
            data-booking-list-scroll=""
            role="region"
            aria-labelledby="admin-bookings-heading"
            tabIndex={0}
          >
            {bookings === null ? (
              <div className={styles.notice}>
                <p>Не вдалося завантажити заявки.</p>
                <a className={styles.retry} href={listHref}>Спробувати ще раз</a>
              </div>
            ) : (
              <table className={styles.table} role="table" aria-labelledby="admin-bookings-heading">
                <colgroup>
                  <col className={styles.numberColumn} />
                  <col className={styles.submittedColumn} />
                  <col className={styles.guestColumn} />
                  <col className={styles.phoneColumn} />
                  <col className={styles.dateColumn} span={2} />
                  <col className={styles.statusColumn} />
                </colgroup>
                <thead role="rowgroup">
                  <tr role="row">
                    {columnLabels.map((label) => (
                      <th key={label} scope="col" role="columnheader">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {bookings.length === 0 ? (
                    <tr className={styles.emptyRow} role="row">
                      <td className={styles.empty} colSpan={columnLabels.length} role="cell">
                        {filter.range ? "На вибрані дати заявок немає." : "Заявок ще немає."}
                      </td>
                    </tr>
                  ) : bookings.map((booking) => (
                    <BookingRow key={booking.number} booking={booking} selected={booking.number === selectedNumber} listHref={listHref} />
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
