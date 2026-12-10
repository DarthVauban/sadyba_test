import Image from "next/image";
import styles from "./about-cabin.module.css";

export default function AboutCabin() {
  return (
    <section id="pro-khatu" className={styles.section} aria-labelledby="cabin-title" tabIndex={-1}>
      <div className={styles.shell}>
        <div className={styles.intro}>
          <div>
            <p className={styles.kicker}>Про садибу</p>
            <h2 className={styles.title} id="cabin-title">
              Столітня<br />бойківська хата
            </h2>
          </div>
          <div className={styles.copy}>
            <p>
              На першому поверсі є вітальня з каміном і ванна кімната. Нагорі розташовані
              чотири двомісні спальні, два санвузли з душем і вихід на терасу.
            </p>
            <p>
              Зранку можна випити каву на терасі, а вдень відпочити в альтанці серед плодових
              дерев. Про сніданок із бойківськими стравами запитайте господарів. На подвір’ї є місце для авто.
            </p>
          </div>
        </div>

        <div className={styles.photos}>
          <figure className={styles.figure}>
            <div className={`${styles.frame} ${styles.exterior}`}>
              <Image
                src="/images/boikivska-khata-hero-panorama.png"
                alt="Дерев’яна бойківська хата з накритою терасою та сходами"
                fill
                sizes="(max-width: 720px) 92vw, (max-width: 1440px) 49vw, 704px"
              />
            </div>
            <figcaption className={styles.caption}>Бойківська хата та сад улітку</figcaption>
          </figure>
          <figure className={`${styles.figure} ${styles.interiorFigure}`}>
            <div className={`${styles.frame} ${styles.interior}`}>
              <Image
                src="/images/vitalnia-z-kaminom.jpg"
                alt="Світла вітальня з дерев’яними лавами й каміном праворуч"
                fill
                sizes="(max-width: 720px) 92vw, (max-width: 1440px) 36vw, 511px"
              />
            </div>
            <figcaption className={styles.caption}>Вітальня з каміном і тканими доріжками</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
