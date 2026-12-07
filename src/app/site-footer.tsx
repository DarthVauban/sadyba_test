import SiteBrand from "./site-brand";
import styles from "./site-footer.module.css";

export default function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}><SiteBrand variant="footer" /></div>
        <p className={styles.location}>Коростів, Львівщина</p>
        <a className={styles.backToTop} href="#pochatok">
          <span>На початок сторінки <span aria-hidden="true">↑</span></span>
        </a>
      </div>
    </footer>
  );
}
