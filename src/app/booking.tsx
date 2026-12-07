import BookingWidget from "./booking-widget";
import styles from "./booking.module.css";

export default function Booking() {
  return (
    <section id="bronuvannia" className={styles.section} aria-labelledby="booking-title" tabIndex={-1}>
      <div className={styles.shell}>
        <div className={styles.intro}>
          <p className={styles.kicker}>Бронювання</p>
          <h2 className={styles.title} id="booking-title">Оберіть<br className={styles.titleBreak} /> свої дати</h2>
          <p className={styles.description}>
            Виберіть заїзд і виїзд у календарі та залиште номер телефону.
            Ми зателефонуємо, щоб узгодити деталі й підтвердити бронювання.
          </p>
          <p className={styles.note}>Вартість повідомимо перед підтвердженням бронювання.</p>
        </div>
        <BookingWidget />
      </div>
    </section>
  );
}
