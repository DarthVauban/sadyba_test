import AboutCabin from "./about-cabin";
import Activities from "./activities";
import Booking from "./booking";
import Gallery from "./gallery";
import Hero from "./hero";
import KorostivHistory from "./korostiv-history";
import Location from "./location";
import SiteFooter from "./site-footer";
import SiteHeader from "./site-header";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <AboutCabin />
        <KorostivHistory />
        <Activities />
        <Gallery />
        <Location />
        <Booking />
      </main>
      <SiteFooter />
    </>
  );
}
