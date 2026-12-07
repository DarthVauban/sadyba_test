import "server-only";

import { getAvailabilityRevision } from "./booking-revision";
import { getDatabase } from "./database";

type Subscriber = (revision: string) => void;

const subscribers = new Map<Subscriber, string | undefined>();
let interval: ReturnType<typeof setInterval> | undefined;
let listening = false;
let reading = false;
let readAgain = false;

async function refreshRevision() {
  if (!subscribers.size || reading) return;
  reading = true;

  try {
    const revision = await getAvailabilityRevision();
    if (!/^(0|[1-9][0-9]{0,18})$/.test(revision)) return;

    for (const [subscriber, lastRevision] of subscribers) {
      if (revision === lastRevision) continue;
      subscribers.set(subscriber, revision);
      subscriber(revision);
    }
  } catch {
    // The next poll retries without interrupting open streams.
  } finally {
    reading = false;
    if (readAgain) {
      readAgain = false;
      void refreshRevision();
    }
  }
}

function onNotification() {
  if (!subscribers.size) return;
  if (reading) {
    readAgain = true;
    return;
  }

  void refreshRevision();
}

async function startListener() {
  if (listening) return;

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || (URL.canParse(databaseUrl) && new URL(databaseUrl).port === "6543")) return;

  listening = true;
  // Keep one worker-owned subscription. Postgres.js restores it after reconnects.
  try {
    await getDatabase().listen("booking_availability", onNotification, onNotification);
  } catch {
    // Transaction poolers and temporary failures are covered by revision polling.
  }
}

export function subscribeToAvailability(subscriber: Subscriber): () => void {
  subscribers.set(subscriber, undefined);
  if (interval === undefined) {
    interval = setInterval(refreshRevision, 1_000);
    void startListener();
  }
  void refreshRevision();

  return () => {
    subscribers.delete(subscriber);
    if (!subscribers.size) {
      clearInterval(interval);
      interval = undefined;
      readAgain = false;
    }
  };
}
