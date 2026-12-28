/**
 * The ticks under your own message.
 *
 * One grey-white tick when it is sent, two when it is delivered, two blue
 * when the other person has read it - the convention every messaging app
 * shares, so it needs no explanation.
 *
 * The read state used to be #898F96, a mid grey, on the navy bubble these
 * sit on. That is dimmer than the unread tick beside it, so reading a
 * message made its ticks fade rather than turn blue, and the receipt that
 * the server was delivering correctly looked broken.
 */
import type { ChatMessage } from "../../storage";
import { palette } from "../../theme";

/** White-ish, legible on the navy bubble, for a message not yet read. */
export const TICK_PENDING = "rgba(255,255,255,.78)";

/** What the ticks show. Before the server has the message: a clock, or that it was not sent. */
export type ReceiptState = ChatMessage["status"] | NonNullable<ChatMessage["sendState"]>;

export function receiptIcon(status: ReceiptState) {
  if (status === "failed") return "alert-circle";
  if (status === "sending" || status === "waiting") return "time-outline";
  return status === "sent" ? "checkmark" : "checkmark-done";
}

export function receiptColor(status: ReceiptState) {
  if (status === "failed") return "#FFC2C7";
  return status === "read" ? palette.tickRead : TICK_PENDING;
}

export function receiptLabel(status: ReceiptState) {
  if (status === "failed") return "Not sent";
  if (status === "sending") return "Sending";
  if (status === "waiting") return "Waiting for a connection";
  if (status === "sent") return "Sent · one tick";
  if (status === "delivered") return "Delivered · two ticks";
  return "Read · blue ticks";
}
