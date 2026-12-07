"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useTransition } from "react";

const intervalMs = 2_000;
const requestTimeoutMs = 6_000;

export default function BookingLiveUpdates({ revision }: { revision: string | null }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const refreshIfChanged = useEffectEvent((currentRevision: string) => {
    if (refreshing || currentRevision === revision) return false;

    startRefresh(() => router.refresh());
    return true;
  });

  useEffect(() => {
    if (refreshing) return;

    let disposed = false;
    let leaving = false;
    let refreshQueued = false;
    let rerunAfterAbort = false;
    let timer: number | undefined;
    let request: AbortController | undefined;

    function canCheck() {
      return !disposed && !leaving && document.visibilityState === "visible" && navigator.onLine;
    }

    function clearTimer() {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    }

    function scheduleCheck(delay: number) {
      clearTimer();
      if (!canCheck()) return;

      timer = window.setTimeout(() => {
        timer = undefined;
        refreshQueued = false;
        void check();
      }, delay);
    }

    async function check() {
      if (!canCheck() || request) return;

      const controller = new AbortController();
      request = controller;
      const deadline = window.setTimeout(() => controller.abort(), requestTimeoutMs);

      try {
        const response = await fetch("/admin/booking-revision", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!canCheck() || controller.signal.aborted) return;

        if (response.status === 401) {
          leaving = true;
          router.replace("/admin/login");
          return;
        }
        if (response.status !== 200) return;

        const payload: unknown = await response.json();
        if (
          canCheck() && !controller.signal.aborted &&
          typeof payload === "object" && payload !== null &&
          "revision" in payload && typeof payload.revision === "string"
        ) {
          refreshQueued = refreshIfChanged(payload.revision);
        }
      } catch {
        // A later probe retries transient request and response errors.
      } finally {
        window.clearTimeout(deadline);
        request = undefined;
        scheduleCheck(rerunAfterAbort ? 0 : intervalMs);
        rerunAfterAbort = false;
      }
    }

    function pause() {
      clearTimer();
      request?.abort();
    }

    function resume() {
      if (!canCheck()) return;
      if (refreshQueued) {
        if (timer === undefined) scheduleCheck(intervalMs);
        return;
      }
      if (request) {
        rerunAfterAbort = request.signal.aborted;
        return;
      }

      scheduleCheck(0);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") resume();
      else pause();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", resume);
    window.addEventListener("offline", pause);
    scheduleCheck(intervalMs);

    return () => {
      disposed = true;
      pause();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", pause);
    };
  }, [refreshing, router]);

  return null;
}
