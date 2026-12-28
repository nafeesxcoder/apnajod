package expo.modules.callringer

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.WindowManager

/**
 * An incoming call opens the app itself, on its own call screen, like WhatsApp:
 * apnajoda://incoming-call?action=ring|accept|decline&callId=...&callerId=...&callerName=...&mode=...
 * While that call is on screen the app shows over the lock screen and wakes the
 * screen; the app lets go of that (releaseLockScreen) once the call is over.
 */
object CallScreenLock {
  private const val SCHEME = "apnajoda"
  private const val HOST = "incoming-call"
  /** A call rings for a minute at most. */
  private const val RING_MS = 60_000L

  /** The app, opened on the call: ring (show it), accept, or decline. */
  fun openApp(context: Context, fields: Map<String, String?>, action: String, requestCode: Int): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    val uri = Uri.Builder().scheme(SCHEME).authority(HOST).appendQueryParameter("action", action)
    for (key in listOf("callId", "callerId", "callerName", "mode")) {
      uri.appendQueryParameter(key, fields[key] ?: "")
    }
    launch.action = Intent.ACTION_VIEW
    launch.data = uri.build()
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      requestCode,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** Called by the app's main screen when it opens or gets a new link: a call shows over the lock screen. */
  @JvmStatic
  fun apply(activity: Activity, intent: Intent?) {
    val data = intent?.data ?: return
    if (data.scheme == SCHEME && data.host == HOST) {
      set(activity, true)
      keepScreenOn(activity, true)
      // The app turns this off itself; this is for when it never gets to (signed out, no network).
      activity.window.decorView.postDelayed({ keepScreenOn(activity, false) }, RING_MS)
    }
  }

  /** Over the lock screen a phone goes dark after about 10 seconds; a ringing call keeps it lit. */
  fun keepScreenOn(activity: Activity, on: Boolean) {
    val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
    if (on) activity.window.addFlags(flag) else activity.window.clearFlags(flag)
  }

  fun set(activity: Activity, on: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      activity.setShowWhenLocked(on)
      activity.setTurnScreenOn(on)
    } else {
      @Suppress("DEPRECATION")
      val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      if (on) activity.window.addFlags(flags) else activity.window.clearFlags(flags)
    }
  }
}
