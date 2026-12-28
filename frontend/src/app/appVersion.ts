import Constants from "expo-constants";

/** The version people see (app.json), so no screen shows an old number after a release. */
export const APP_VERSION: string = Constants.expoConfig?.version ?? "";
