import { subscribeToAvailability } from "../../../../../lib/availability-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const encoder = new TextEncoder();

export function GET(request: Request): Response {
  let dispose = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (request.signal.aborted) {
        controller.close();
        return;
      }

      let stopped = false;

      function stop() {
        if (stopped) return;
        stopped = true;
        clearInterval(heartbeat);
        clearTimeout(deadline);
        unsubscribe();
        request.signal.removeEventListener("abort", close);
      }

      function close() {
        if (stopped) return;
        stop();
        controller.close();
      }

      function send(event: string) {
        if (!stopped) controller.enqueue(encoder.encode(event));
      }

      send("retry: 1000\n\n");
      const unsubscribe = subscribeToAvailability((revision) => send(`event: availability\ndata: ${revision}\n\n`));
      const heartbeat = setInterval(() => send(": heartbeat\n\n"), 15_000);
      const deadline = setTimeout(close, 45_000);
      dispose = stop;
      request.signal.addEventListener("abort", close, { once: true });
    },
    cancel() {
      dispose();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
