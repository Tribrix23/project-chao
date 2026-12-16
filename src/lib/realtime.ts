export interface RealtimeEventPayload {
  source: "supabase-webhook" | "admin" | "staff" | "dispatch" | "kiosk";
  table?: string;
  eventType?: string;
  timestamp: string;
}

type Listener = (event: RealtimeEventPayload) => void;

const globalForRealtime = globalThis as typeof globalThis & {
  __smartAssistRealtimeListeners?: Set<Listener>;
};

function getListeners(): Set<Listener> {
  if (!globalForRealtime.__smartAssistRealtimeListeners) {
    globalForRealtime.__smartAssistRealtimeListeners = new Set<Listener>();
  }
  return globalForRealtime.__smartAssistRealtimeListeners;
}

export function subscribeRealtime(listener: Listener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitRealtimeEvent(
  event: Omit<RealtimeEventPayload, "timestamp"> & { timestamp?: string }
): void {
  const payload: RealtimeEventPayload = {
    ...event,
    timestamp: event.timestamp ?? new Date().toISOString(),
  };
  for (const listener of getListeners()) {
    try {
      listener(payload);
    } catch {
      // Ignore closed/broken stream listeners
    }
  }
}
