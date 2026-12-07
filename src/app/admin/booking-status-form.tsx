"use client";

import { useActionState, useEffect, useRef } from "react";
import type { AdminBooking } from "../../lib/admin-bookings";
import { updateBookingStatus, type BookingActionState } from "./actions";
import styles from "./booking-details.module.css";

const initialState: BookingActionState = {};

export default function BookingStatusForm({ bookingNumber, status }: { bookingNumber: number; status: AdminBooking["status"] }) {
  const [state, submit, pending] = useActionState(updateBookingStatus, initialState);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const cancellationConfirmation = useRef<HTMLInputElement>(null);
  const canDecide = status === "pending";
  const canCancel = status === "confirmed";

  useEffect(() => {
    document.getElementById("booking-details")?.focus({ preventScroll: true });
  }, [bookingNumber]);

  useEffect(() => {
    if (!canDecide && !pending && (state.error || state.message)) {
      const feedback = state.error ? alertRef.current : statusRef.current;
      feedback?.focus({ preventScroll: true });
    }
  }, [canDecide, pending, state.error, state.message]);

  if (!canDecide && !canCancel && !pending && !state.error && !state.message) return null;

  return (
    <div className={styles.actionArea}>
      {(canDecide || canCancel) && (
        <form
          action={submit}
          className={styles.actions}
          aria-label="Змінити статус заявки"
          aria-busy={pending}
          onSubmit={canCancel ? (event) => {
            const confirmation = cancellationConfirmation.current;
            if (!confirmation || !window.confirm("Скасувати це бронювання? Статус заявки зміниться на «Скасована».")) {
              event.preventDefault();
              return;
            }
            confirmation.value = "yes";
          } : undefined}
        >
          <input type="hidden" name="bookingNumber" value={bookingNumber} />
          {canDecide ? (
            <>
              <button className={styles.confirm} type="submit" name="status" value="confirmed" disabled={pending}>
                Підтвердити
              </button>
              <button className={styles.reject} type="submit" name="status" value="rejected" disabled={pending}>
                Відхилити
              </button>
            </>
          ) : (
            <>
              <input ref={cancellationConfirmation} type="hidden" name="cancellationConfirmed" defaultValue="" />
              <button className={styles.cancel} type="submit" name="status" value="cancelled" disabled={pending}>
                Скасувати бронювання
              </button>
            </>
          )}
        </form>
      )}

      {!pending && state.error && (
        <p className={`${styles.feedback} ${styles.error}`} ref={alertRef} role="alert" tabIndex={-1}>
          {state.error}
        </p>
      )}
      <p className={styles.feedback} ref={statusRef} role="status" tabIndex={-1}>
        {pending ? "Зберігаємо зміни…" : state.error ? null : state.message}
      </p>
    </div>
  );
}
