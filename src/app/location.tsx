import LocationMap from "./location-map";
import styles from "./location.module.css";

const latitude = 49.01863;
const longitude = 23.42147;
const routeUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${latitude},${longitude}`)}`;

export default function Location() {
  return (
    <section id="yak-distatysia" className={styles.section} aria-labelledby="location-title" tabIndex={-1}>
      <div className={styles.shell}>
        <div className={styles.details}>
          <p className={styles.kicker}>Розташування</p>
          <h2 className={styles.title} id="location-title">Як дістатися</h2>
          <p className={styles.description}>
            Автомобілем їдьте трасою М-06 до Коростова. Якщо подорожуєте потягом, виходьте
            на станції Сколе й далі добирайтеся до села.
          </p>

          <address className={styles.address}>
            вул. Лесі Українки, 87, с. Коростів<br />
            Львівська область<br />
            <a className={styles.phone} href="tel:+380501509492">+380 50 150 94 92</a>
          </address>

          <a className={styles.route} href={routeUrl} target="_blank" rel="noopener noreferrer">
            Прокласти маршрут
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M6 18 18 6m-7 0h7v7" />
            </svg>
          </a>
        </div>

        <LocationMap latitude={latitude} longitude={longitude} />
      </div>
    </section>
  );
}
