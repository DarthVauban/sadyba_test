import Image from "next/image";
import styles from "./korostiv-history.module.css";

export default function KorostivHistory() {
  return (
    <section id="korostiv" className={styles.section} aria-labelledby="korostiv-title" tabIndex={-1}>
      <div className={styles.panorama} aria-hidden="true">
        <Image src="/images/beskydy-panorama.webp" alt="" fill sizes="100vw" />
      </div>

      <div className={styles.shell}>
        <div className={styles.story}>
          <p className={styles.kicker}>Коростів і його історія</p>
          <h2 className={styles.title} id="korostiv-title">Між двома річками</h2>
          <div className={styles.copy}>
            <p>
              Коростів лежить у долині Бутивлі та Оряви. На початку XX століття сюди вже
              приїжджали на відпочинок до пансіонату «Засвіття», який місцеві називали Райтманівкою.
            </p>
            <p>
              У селі збереглися дерев’яна церква святої Параскеви та дзвіниця. Під час прогулянки
              тут можна роздивитися традиційну бойківську архітектуру.
            </p>
          </div>
          <p className={styles.milestone}>
            <span className={styles.year}>1518</span>
            <span className={styles.yearLabel}>перша письмова згадка про Коростів</span>
          </p>
        </div>

        <figure className={styles.figure}>
          <div className={styles.frame}>
            <Image
              src="/images/korostiv-lisysti-skhyly.jpg"
              alt="Зелене подвір’я садиби з дерев’яною огорожею на тлі лісистого схилу"
              fill
              sizes="(max-width: 800px) 92vw, (max-width: 1440px) 39vw, 559px"
            />
          </div>
          <figcaption className={styles.caption}>Лісисті схили за подвір’ям садиби</figcaption>
        </figure>
      </div>
    </section>
  );
}
