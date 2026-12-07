import "server-only";

export function getConfiguredSiteOrigin() {
  const siteUrl = process.env.SITE_URL?.trim();
  const productionDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const value = siteUrl || (productionDomain ? `https://${productionDomain}` : "");
  if (!/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(value) || !URL.canParse(value)) return null;

  const url = new URL(value);
  const demoHttp = url.protocol === "http:" && Boolean(siteUrl) && process.env.DEMO_HTTP === "1";
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return url.protocol === "https:" || localHttp || demoHttp ? { origin: url.origin, demoHttp } : null;
}
