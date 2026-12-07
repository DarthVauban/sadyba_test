"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { galleryPhotos } from "./gallery-photos";
import styles from "./gallery.module.css";

const photoCount = galleryPhotos.length;
const trackId = "gallery-photos";
const viewerId = "gallery-photo-viewer";
// Repeat the first photo so a forward swipe can wrap from the last photo.
const slides = photoCount > 1 ? [...galleryPhotos, galleryPhotos[0]] : galleryPhotos;

function slideLeft(track: HTMLUListElement, index: number) {
  return (track.children[index] as HTMLElement).offsetLeft;
}

function nearestSlide(track: HTMLUListElement) {
  let nearest = 0;
  let distance = Infinity;

  for (let index = 0; index < track.children.length; index += 1) {
    const slideDistance = Math.abs(track.scrollLeft - slideLeft(track, index));
    if (slideDistance < distance) {
      nearest = index;
      distance = slideDistance;
    }
  }

  return nearest;
}

export default function Gallery() {
  const trackRef = useRef<HTMLUListElement>(null);
  const viewerRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const requestedSlide = useRef<number | null>(null);
  const [activePhoto, setActivePhoto] = useState(0);
  const [openedPhoto, setOpenedPhoto] = useState<(typeof galleryPhotos)[number] | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || photoCount < 2) return;

    const settle = () => {
      const index = nearestSlide(track);
      const photo = index % photoCount;
      requestedSlide.current = null;
      if (index !== photo) {
        track.scrollTo({ left: slideLeft(track, photo), behavior: "instant" });
      }
      setActivePhoto(photo);
    };

    if (typeof track.onscrollend !== "undefined") {
      track.addEventListener("scrollend", settle);
      return () => track.removeEventListener("scrollend", settle);
    }

    let timer: ReturnType<typeof setTimeout>;
    function scheduleSettle() {
      clearTimeout(timer);
      timer = setTimeout(settle, 150);
    }

    track.addEventListener("scroll", scheduleSettle);
    return () => {
      track.removeEventListener("scroll", scheduleSettle);
      clearTimeout(timer);
    };
  }, []);

  function move(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track || photoCount < 2) return;

    const index = requestedSlide.current ?? nearestSlide(track);
    const photo = index % photoCount;
    const next = photo + direction;
    const jump = next < 0 || index !== photo;
    const target = jump ? (next + photoCount) % photoCount : next;
    requestedSlide.current = target;
    track.scrollTo({ left: slideLeft(track, target), behavior: jump ? "instant" : "auto" });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
  }

  function openPhoto(index: number, button: HTMLButtonElement) {
    const viewer = viewerRef.current;
    if (!viewer || viewer.open) return;

    openerRef.current = button;
    setOpenedPhoto(galleryPhotos[index]);
    viewer.showModal();
  }

  function handleViewerClose() {
    setOpenedPhoto(null);
    openerRef.current?.focus({ preventScroll: true });
    openerRef.current = null;
  }

  return (
    <section id="galereia" className={styles.section} aria-labelledby="gallery-title" tabIndex={-1}>
      <div className={styles.shell}>
        <div className={styles.intro}>
          <div>
            <p className={styles.kicker}>Фотогалерея</p>
            <h2 className={styles.title} id="gallery-title">Садиба в кадрі</h2>
          </div>
          <p className={styles.description}>
            Дерев’яні балки, ткані доріжки й вишивка. За вікнами видно сад, а взимку схили навколо хати вкриває сніг.
          </p>
        </div>

        <div className={styles.stage}>
          <ul
            ref={trackRef}
            id={trackId}
            className={styles.track}
            aria-label="Фотографії садиби"
            tabIndex={photoCount > 1 ? 0 : undefined}
            onKeyDown={handleKeyDown}
          >
            {slides.map(({ src, alt, label }, index) => {
              const repeated = index >= photoCount;
              const photo = (
                <Image
                  src={src}
                  alt={repeated ? "" : alt}
                  fill
                  sizes="(max-width: 720px) calc(100vw - 2.5rem), (max-width: 1440px) 87vw, 1248px"
                  draggable={false}
                />
              );

              return (
                <li key={`${src}-${index}`} className={styles.slide} aria-hidden={repeated || undefined}>
                  {repeated ? (
                    <div className={styles.frame}>{photo}</div>
                  ) : (
                    <button
                      className={styles.frame}
                      type="button"
                      aria-label={`Збільшити фото «${label}»`}
                      aria-haspopup="dialog"
                      aria-controls={viewerId}
                      tabIndex={activePhoto === index ? 0 : -1}
                      onClick={(event) => openPhoto(index, event.currentTarget)}
                    >
                      {photo}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <div className={styles.photoOverlay} aria-hidden="true">
            <span className={styles.expand}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
              </svg>
            </span>
          </div>
        </div>

        {photoCount > 1 && (
          <div className={styles.controls}>
            <span className={styles.count} role="status" aria-label={`Фото ${activePhoto + 1} з ${photoCount}`}>
              {activePhoto + 1} / {photoCount}
            </span>
            <button className={styles.previous} type="button" aria-label="Попереднє фото" aria-controls={trackId} onClick={() => move(-1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M4 12h15m-6-6 6 6-6 6" />
              </svg>
            </button>
            <button type="button" aria-label="Наступне фото" aria-controls={trackId} onClick={() => move(1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M4 12h15m-6-6 6 6-6 6" />
              </svg>
            </button>
          </div>
        )}

        <dialog
          ref={viewerRef}
          id={viewerId}
          className={styles.viewer}
          aria-label="Збільшене фото"
          style={openedPhoto ? { "--viewer-photo-ratio": openedPhoto.width / openedPhoto.height } as CSSProperties : undefined}
          onClose={handleViewerClose}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <button className={styles.viewerClose} type="button" aria-label="Закрити фото" onClick={() => viewerRef.current?.close()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
          {openedPhoto && (
            <Image
              className={styles.viewerImage}
              src={openedPhoto.src}
              alt={openedPhoto.alt}
              width={openedPhoto.width}
              height={openedPhoto.height}
              sizes="(max-width: 720px) calc(100vw - 2rem), 1120px"
              loading="eager"
            />
          )}
        </dialog>
      </div>
    </section>
  );
}
