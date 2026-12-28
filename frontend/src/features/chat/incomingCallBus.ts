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

let ringing = false;

/** The call screen says whether a call is ringing here now, so nothing else opens over it. */
export function setIncomingCallShowing(on: boolean): void {
  ringing = on;
}

export function isIncomingCallShowing(): boolean {
  return ringing;
}

const overListeners = new Set<() => void>();

/** A call link opened the app, but its call is over: the call screen lets the lock screen back, unless another call is on. */
export function incomingCallOver(): void {
  overListeners.forEach((listener) => listener());
}

export function onIncomingCallOver(listener: () => void): () => void {
  overListeners.add(listener);
  return () => {
    overListeners.delete(listener);
  };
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
