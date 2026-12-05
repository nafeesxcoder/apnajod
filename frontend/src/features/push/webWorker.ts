/**
 * The web app lives under /app on apnajoda.com, and so does its service worker.
 * A worker registered at the root would also take over the website there.
 */
export const WEB_WORKER_URL = "/app/sw.js";
export const WEB_WORKER_SCOPE = "/app/";
