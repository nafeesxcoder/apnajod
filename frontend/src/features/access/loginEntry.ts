/**
 * The website's "Log in" button opens the web app at /app/?login=1. A signed-out
 * visitor then goes straight to the log-in form instead of the welcome page.
 * Only the web reads this; the phone app never has a query string.
 */
export function asksForLogIn(search: string): boolean {
  return new URLSearchParams(search).get("login") === "1";
}
