"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LatLngBoundsLiteral, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import styles from "./location.module.css";

const preview = "/images/karta-korostova.png";
// Web Mercator bounds used to render the 1460 × 860 map from the approved mockup.
const previewBounds: LatLngBoundsLiteral = [
  [49.01257857193189, 23.405805899353027],
  [49.024680692432966, 23.437134100646972],
];

type LocationMapProps = {
  latitude: number;
  longitude: number;
};

function EstatePin({ latitude, longitude, fallback = false }: LocationMapProps & { fallback?: boolean }) {
  return (
    <span className={fallback ? `${styles.pin} ${styles.previewPin}` : styles.pin}>
      <svg viewBox="0 0 36 42" fill="none" aria-hidden="true">
        <path d="M18 42C13 37 2 27 2 18a16 16 0 1 1 32 0c0 9-11 19-16 24Z" fill="currentColor" stroke="#fffaf2" strokeWidth="2" />
        <circle cx="18" cy="18" r="4.5" stroke="#fffaf2" strokeWidth="2" />
      </svg>
      <span className={styles.mapLabel}>
        <strong>Бадьорий олень</strong>
        <span className={styles.coordinates}>{latitude}, {longitude}</span>
      </span>
    </span>
  );
}

export default function LocationMap({ latitude, longitude }: LocationMapProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [pinHost, setPinHost] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let map: LeafletMap | undefined;

    import("leaflet").then((leaflet) => {
      if (disposed) return;

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const center = leaflet.latLng(latitude, longitude);
      const bounds = leaflet.latLngBounds(previewBounds);
      const interactiveMap = leaflet.map(canvas, {
        attributionControl: false,
        zoomControl: false,
        minZoom: 10,
        maxZoom: 19,
        zoomSnap: 0,
        zoomAnimation: !reduceMotion,
        fadeAnimation: !reduceMotion,
        inertia: !reduceMotion,
      });
      map = interactiveMap;
      interactiveMap.setView(center, interactiveMap.getBoundsZoom(bounds, true), { animate: false });

      const previewPane = interactiveMap.createPane("local-preview");
      previewPane.style.zIndex = "190";
      leaflet.imageOverlay(preview, bounds, { pane: "local-preview" }).addTo(interactiveMap);

      leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        updateWhenIdle: true,
        keepBuffer: 1,
      }).addTo(interactiveMap);

      leaflet.control.zoom({
        position: "topright",
        zoomInTitle: "Збільшити масштаб",
        zoomOutTitle: "Зменшити масштаб",
      }).addTo(interactiveMap);

      const markerContent = document.createElement("div");
      const icon = leaflet.divIcon({
        html: markerContent,
        className: styles.marker,
        iconSize: [36, 42],
        iconAnchor: [18, 42],
      });
      leaflet.marker(center, { icon, interactive: false, keyboard: false }).addTo(interactiveMap);
      setPinHost(markerContent);
    }).catch(() => {
      map?.remove();
      map = undefined;
    });

    return () => {
      disposed = true;
      map?.remove();
    };
  }, [latitude, longitude]);

  const pinProps = { latitude, longitude };

  return (
    <div className={styles.map}>
      {!pinHost && (
        <>
          <Image
            className={styles.mapImage}
            src={preview}
            width={1460}
            height={860}
            alt="Карта села Коростів і його околиць"
            unoptimized
          />
          <EstatePin {...pinProps} fallback />
        </>
      )}
      <div
        ref={canvasRef}
        className={styles.mapCanvas}
        data-ready={Boolean(pinHost)}
        role="region"
        aria-label="Інтерактивна карта Коростова"
        aria-hidden={!pinHost || undefined}
      />
      {pinHost && createPortal(<EstatePin {...pinProps} />, pinHost)}
      <a className={styles.attribution} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        © OpenStreetMap contributors
      </a>
    </div>
  );
}
