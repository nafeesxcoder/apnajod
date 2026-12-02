import { API_URL } from "./config";

export type AppUpdate = {
  /** none: the newest version. optional: an update is out (can dismiss). required: must update. */
  update: "none" | "optional" | "required";
  /** The newest Android version code. */
  latest: number;
  /** Where to get it (the Play Store page). */
  storeUrl: string;
};

/** Asks the server whether this installed version is behind. No sign-in is needed. */
export const appUpdateApi = {
  async check(installedCode: number): Promise<AppUpdate | null> {
    try {
      const response = await fetch(`${API_URL}/app-update?code=${encodeURIComponent(String(installedCode))}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data || typeof data.update !== "string") return null;
      return { update: data.update, latest: Number(data.latest), storeUrl: String(data.storeUrl) };
    } catch {
      return null;
    }
  },
};
