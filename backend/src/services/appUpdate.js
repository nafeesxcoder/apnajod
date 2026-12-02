/**
 * The app's update popup. The server knows the newest Android version code
 * (LATEST_VERSION_CODE: bump it when that version is live on Play). An installed
 * version below it is told there is an update, with the Play Store link.
 */
const LATEST_VERSION_CODE = 7;
/** An installed version below this must update before it can use the app. */
const MIN_VERSION_CODE = 1;
const STORE_URL = "https://play.google.com/store/apps/details?id=com.apnajoda.app";

/** What an installed version (its Android version code) should be told. */
function updateFor(installedCode) {
  const code = Number(installedCode);
  let update = "none";
  if (Number.isFinite(code) && code > 0) {
    if (code < MIN_VERSION_CODE) update = "required";
    else if (code < LATEST_VERSION_CODE) update = "optional";
  }
  return { update, latest: LATEST_VERSION_CODE, storeUrl: STORE_URL };
}

module.exports = { updateFor, LATEST_VERSION_CODE, MIN_VERSION_CODE, STORE_URL };
