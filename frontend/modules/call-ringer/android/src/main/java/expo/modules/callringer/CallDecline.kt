package expo.modules.callringer

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * The Decline button on a call's notification. The server is told straight away, using
 * the key the call push carried, so the app does not have to open and no sign-in is
 * needed. A push without that key (sent before this) still opens the app to decline, as before.
 */
object CallDecline {
  const val EXTRA_URL = "declineUrl"
  const val EXTRA_KEY = "declineKey"

  /** The Decline button's action: a background send, or opening the app when there is no key. */
  fun action(context: Context, fields: Map<String, String?>, requestCode: Int): PendingIntent? {
    val url = fields[EXTRA_URL]
    val key = fields[EXTRA_KEY]
    if (url.isNullOrEmpty() || key.isNullOrEmpty()) {
      return CallScreenLock.openApp(context, fields, "decline", requestCode)
    }
    val intent = Intent(context, CallDeclineReceiver::class.java)
      .putExtra(EXTRA_URL, url)
      .putExtra(EXTRA_KEY, key)
    return PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** Sends the decline; true when the server took it. Call it off the main thread. */
  fun send(url: String, key: String): Boolean {
    return try {
      val connection = URL(url).openConnection() as HttpURLConnection
      connection.requestMethod = "POST"
      connection.connectTimeout = 8000
      connection.readTimeout = 8000
      connection.doOutput = true
      connection.setRequestProperty("Content-Type", "application/json")
      connection.outputStream.use { it.write(JSONObject().put("key", key).toString().toByteArray(Charsets.UTF_8)) }
      val ok = connection.responseCode in 200..299
      connection.disconnect()
      ok
    } catch (e: Exception) {
      false
    }
  }
}
