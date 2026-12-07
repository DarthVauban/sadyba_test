import styles from "./activities.module.css";

const activities = [
  {
    title: "Ліс і річка",
    description: "До річки від хати кілька хвилин пішки. Для неспішного дня зберіть перекус, пройдіться берегом і поверніться через хвойний ліс.",
    path: "M16 3 9 14h4L6 23h20l-7-9h4L16 3Zm0 20v6",
  },
  {
    title: "Стежкою на Парашку",
    description: "Один із маршрутів на Парашку починається в Коростові. Стежка йде долиною Бутивлі й уздовж потоку до відкритих краєвидів Бескидів.",
    path: "M3 25 13 6l6 11 3-6 7 14H3Zm7-13 3 4 3-4",
  },
  {
    title: "Карпати взимку",
    description: "За снігу можна вибратися на лижі чи санчата в Славське, Орявчик, Тисовець або на Плай. Після дня на схилах зігрійтеся біля каміна.",
    path: "M16 4v24M5.6 10l20.8 12M5.6 22l20.8-12M12 6l4 4 4-4m-8 20 4-4 4 4M7 13l5-1-1-5m14 12-5 1 1 5M7 19l5 1-1 5m14-12-5-1 1-5",
  },
];

export default function Activities() {
  return (
    <section id="vidpochynok" className={styles.section} aria-labelledby="activities-title" tabIndex={-1}>
      <div className={styles.shell}>
        <p className={styles.kicker}>Відпочинок у Карпатах</p>
        <h2 className={styles.title} id="activities-title">День серед Бескидів</h2>

        <ul className={styles.cards}>
          {activities.map(({ title, description, path }) => (
            <li className={styles.card} key={title}>
              <svg
                className={styles.icon}
                viewBox="0 0 32 32"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={path} />
              </svg>
              <h3 className={styles.cardTitle}>{title}</h3>
              <p className={styles.description}>{description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
