package expo.modules.callringer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The Decline button: stops the ringing at once, then tells the server in the background. */
class CallDeclineReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    CallRingService.stop(context)
    val url = intent.getStringExtra(CallDecline.EXTRA_URL) ?: return
    val key = intent.getStringExtra(CallDecline.EXTRA_KEY) ?: return
    val pending = goAsync()
    Thread {
      try {
        CallDecline.send(url, key)
      } finally {
        pending.finish()
      }
    }.start()
  }
}
