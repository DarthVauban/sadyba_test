import Image from "next/image";
import Link from "next/link";
import styles from "./site-brand.module.css";

export default function SiteBrand({ variant = "header" }: { variant?: "header" | "footer" }) {
  const inFooter = variant === "footer";

  return (
    <Link href="/" className={styles.brand} data-variant={variant} aria-label="Садиба «Бадьорий олень», головна">
      <span className={styles.mark}>
        <Image
          src="/brand/olen-portrait-bw.png"
          width={728}
          height={688}
          sizes={inFooter ? "(max-width: 720px) 40px, 55px" : "(max-width: 352px) 34px, (max-width: 720px) 40px, 61px"}
          alt=""
          loading={inFooter ? "lazy" : "eager"}
          className={styles.logoImage}
        />
      </span>
      <span className={styles.brandText}>
        <span className={styles.brandDescriptor}>Садиба</span>
        <span className={styles.wordmark}>Бадьорий олень</span>
      </span>
    </Link>
  );
}
