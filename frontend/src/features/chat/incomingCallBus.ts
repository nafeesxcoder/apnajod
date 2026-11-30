/**
 * Hands an incoming call from a notification (tapped, or Accept / Decline /
 * Reply on it) to the app's call screen. If the screen is not mounted yet
 * (the app was closed), the call waits here until it mounts.
 */
export type IncomingCallPayload = {
  callId: string;
  callerId: string;
  callerName: string;
  mode: "audio" | "video";
  /** Accept was tapped on the notification: pick up at once. */
  autoAccept?: boolean;
};

type Listener = (payload: IncomingCallPayload) => void;

const listeners = new Set<Listener>();
let waiting: IncomingCallPayload | null = null;

export function showIncomingCall(payload: IncomingCallPayload): void {
  if (listeners.size === 0) {
    waiting = payload;
    return;
  }
  listeners.forEach((listener) => listener(payload));
}

export function onShowIncomingCall(listener: Listener): () => void {
  listeners.add(listener);
  if (waiting) {
    const pending = waiting;
    waiting = null;
    listener(pending);
  }
  return () => {
    listeners.delete(listener);
  };
}
