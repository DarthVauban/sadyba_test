import Image from "next/image";
import styles from "./hero.module.css";

const features = [
  {
    label: "Будинок цілком",
    path: "M4 14 16 5l12 9M8 12v14h16V12M13 26v-8h6v8",
  },
  {
    label: "До 8 гостей",
    path: "M5 26v-3c0-3 3-5 7-5s7 2 7 5v3M16 11a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm5 7c4 0 6 2 6 5v2M21 8a3.5 3.5 0 0 1 0 7",
  },
  {
    label: "4 двомісні спальні",
    path: "M5 9v16m22-8v8M5 22h22M5 19l3-2h17l2 2M8 15v-2h6v4m3 0v-4h6v4",
  },
  {
    label: "Камін і тераса",
    path: "M16 5c5 5 5 9 5 12l3-4c4 8 1 14-8 14-7 0-10-4-9-9l3-4 2 4c3-4 4-8 4-13Zm-3 21c-2-3 1-6 3-7 2 1 4 4 4 7",
  },
];

export default function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.backdrop}>
        <Image
          src="/images/boikivska-khata-hero-panorama.png"
          alt=""
          fill
          preload
          sizes="(max-width: 45rem) 64rem, (max-width: 62.5rem) 83rem, (max-width: 94rem) 94rem, 100vw"
          className={styles.photo}
        />
      </div>
      <div className={`${styles.shell} ${styles.content}`}>
        <p className={styles.location}>
          <span className={styles.pin} aria-hidden="true" />
          Коростів · Сколівські Бескиди
        </p>
        <h1 className={styles.title} id="hero-title">
          Карпати{" "}
          <br />
          у своєму ритмі<span>.</span>
        </h1>
        <p className={styles.description}>
          Окрема бойківська хата в Коростові, між хвойним лісом і гірською річкою.
        </p>
        <div className={styles.actions}>
          <a className={styles.primary} href="#bronuvannia">
            Перевірити дати <span aria-hidden="true">↓</span>
          </a>
          <a className={styles.secondary} href="#pro-khatu">
            Познайомитися з хатою
          </a>
        </div>
      </div>
      <ul className={`${styles.shell} ${styles.features}`} aria-label="Зручності садиби">
        {features.map(({ label, path }) => (
          <li className={styles.feature} key={label}>
            <svg
              viewBox="0 0 32 32"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={path} />
            </svg>
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
