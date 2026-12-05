import { API_URL } from "./config";

/** One line of "What's new": an Ionicons name, a short title and a line about it. */
export type UpdateNote = { icon: string; title: string; text: string };

export type AppUpdate = {
  /** none: the newest version. optional: an update is out (can dismiss). required: must update. */
  update: "none" | "optional" | "required";
  /** The newest Android version code. */
  latest: number;
  /** Where to get it (the Play Store page). */
  storeUrl: string;
  /** What the new version brings (empty when the server sends none). */
  notes: UpdateNote[];
};

/** The server's "What's new" lines, keeping only well-formed ones. */
function readNotes(value: unknown): UpdateNote[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((n): n is Record<string, unknown> => !!n && typeof n === "object" && typeof (n as { title?: unknown }).title === "string")
    .slice(0, 12)
    .map((n) => ({ icon: String(n.icon ?? "sparkles"), title: String(n.title), text: typeof n.text === "string" ? n.text : "" }));
}

/** Asks the server whether this installed version is behind. No sign-in is needed. */
export const appUpdateApi = {
  async check(installedCode: number): Promise<AppUpdate | null> {
    try {
      const response = await fetch(`${API_URL}/app-update?code=${encodeURIComponent(String(installedCode))}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data || typeof data.update !== "string") return null;
      return { update: data.update, latest: Number(data.latest), storeUrl: String(data.storeUrl), notes: readNotes(data.notes) };
    } catch {
      return null;
    }
  },
};
