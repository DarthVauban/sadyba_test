import Image from "next/image";
import Link from "next/link";
import styles from "./site-brand.module.css";

export default function SiteBrand({ variant = "header" }: { variant?: "header" | "footer" }) {
  const inFooter = variant === "footer";

  return (
    <Link href="/" className={styles.brand} data-variant={variant} aria-label="Садиба «Бадьорий олень», головна">
      <span className={styles.mark}>
        <Image
          src="/brand/olen-light.png"
          width={1400}
          height={1430}
          sizes={inFooter ? "(max-width: 720px) 64px, 89px" : "(max-width: 352px) 54px, (max-width: 720px) 64px, 97px"}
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
