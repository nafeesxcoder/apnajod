package __PACKAGE__

import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings

/**
 * Android 14 and later only gives full-screen calls to apps that ask for it, so
 * the call screen would show as a small notification instead. A few seconds after
 * the app opens, this asks once (and once more later, if the answer was Not now)
 * and takes the person straight to the switch.
 */
object FullScreenCallPrompt {
  private const val PREFS = "apnajoda_full_screen_calls"
  private const val ASKED = "asked"
  private const val MAX_ASKS = 2

  fun maybeAsk(activity: Activity) {
    if (Build.VERSION.SDK_INT < 34) return
    val manager = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.canUseFullScreenIntent()) return
    val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val asked = prefs.getInt(ASKED, 0)
    if (asked >= MAX_ASKS) return

    Handler(Looper.getMainLooper()).postDelayed({
      if (activity.isFinishing || activity.isDestroyed) return@postDelayed
      if (manager.canUseFullScreenIntent()) return@postDelayed
      prefs.edit().putInt(ASKED, asked + 1).apply()
      AlertDialog.Builder(activity)
        .setTitle("Allow full-screen calls")
        .setMessage("So a call rings on the whole screen, even when your phone is locked. Turn on \"Allow full-screen notifications\" for Apnajoda.")
        .setPositiveButton("Allow") { _, _ -> openSetting(activity) }
        .setNegativeButton("Not now", null)
        .show()
    }, 4000)
  }

  private fun openSetting(activity: Activity) {
    try {
      activity.startActivity(
        Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + activity.packageName)),
      )
    } catch (e: Exception) {
      // Some phones lack that screen: the app's notification settings have the switch.
      try {
        activity.startActivity(
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName),
        )
      } catch (ignored: Exception) {
      }
    }
  }
}
