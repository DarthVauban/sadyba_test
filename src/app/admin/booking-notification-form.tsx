"use client";

import { useActionState, useEffect, useRef } from "react";
import type { AdminBooking } from "../../lib/admin-bookings";
import { resendBookingNotification, type NotificationActionState } from "./actions";
import styles from "./booking-details.module.css";

type BookingNotificationFormProps = {
  bookingNumber: number;
  status: AdminBooking["notificationStatus"];
};

const initialState: NotificationActionState = {};

export default function BookingNotificationForm({ bookingNumber, status }: BookingNotificationFormProps) {
  const [state, submit, pending] = useActionState(resendBookingNotification, initialState);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const canSend = status === "pending" || status === "failed";

  useEffect(() => {
    if (!canSend && !pending && state.message) {
      statusRef.current?.focus({ preventScroll: true });
    }
  }, [canSend, pending, state.message]);

  if (!canSend && !pending && !state.error && !state.message) return null;

  return (
    <>
      {canSend && (
        <form className={styles.notificationForm} action={submit} aria-busy={pending}>
          <input type="hidden" name="bookingNumber" value={bookingNumber} />
          <button className={styles.notificationAction} type="submit" disabled={pending}>
            {status === "failed" ? "Повторити надсилання" : "Надіслати сповіщення"}
          </button>
        </form>
      )}

      {!pending && state.error && (
        <p className={`${styles.feedback} ${styles.notificationFeedback} ${styles.error}`} role="alert">
          {state.error}
        </p>
      )}
      <p className={`${styles.feedback} ${styles.notificationFeedback}`} role="status" ref={statusRef} tabIndex={-1}>
        {pending ? "Надсилаємо сповіщення…" : state.error ? null : state.message}
      </p>
    </>
  );
}
