package expo.modules.callringer

import android.app.NotificationManager
import android.app.KeyguardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Calls ring like WhatsApp: the phone's own ringtone and ring volume. The app uses
 * this while it is open; with the app closed the call push starts CallRingService.
 * Also opens the phone's settings that let a call ring with the app closed.
 */
class CallRingerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CallRinger")

    /** Rings the phone's ringtone (or vibrates, as the phone is set) for up to a minute. */
    Function("startRing") {
      Ringer.start(context)
    }

    /** This build shows chat pushes itself, with a Reply box (v24+); older builds lack it. */
    Function("supportsChatReply") {
      true
    }

    /** Stops ringing, and any call notification and ringing service from a push. */
    Function("stopRing") {
      CallRingService.stop(context)
    }

    /** Whether the phone is locked now: a call opened from its notification then takes the whole screen. */
    Function("isDeviceLocked") {
      (context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked
    }

    /** The call is over: the app no longer shows over the lock screen. */
    Function("releaseLockScreen") {
      appContext.currentActivity?.let { activity ->
        activity.runOnUiThread { CallScreenLock.set(activity, false) }
      }
    }

    /** While a call rings the screen stays lit, also over the lock screen. */
    Function("keepScreenOn") { on: Boolean ->
      appContext.currentActivity?.let { activity ->
        activity.runOnUiThread { CallScreenLock.keepScreenOn(activity, on) }
      }
    }

    /** Xiaomi's and Vivo's "Show on Lock screen" switch (true on every other phone). */
    Function("canShowOnLockScreen") {
      PhoneMakerPermissions.canShowOnLockScreen(context)
    }

    /** Xiaomi's Autostart switch (true on every other phone). */
    Function("canAutostart") {
      PhoneMakerPermissions.canAutostart(context)
    }

    /** Opens the phone's "Other permissions" for the app, where "Show on Lock screen" is; else the app's settings. */
    Function("openLockScreenSettings") {
      val pkg = context.packageName
      open(
        listOf(
          Intent("miui.intent.action.APP_PERM_EDITOR")
            .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
            .putExtra("extra_pkgname", pkg),
          Intent("permission.intent.action.softPermissionDetail")
            .setClassName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.SoftPermissionDetailActivity")
            .putExtra("packagename", pkg),
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg")),
        ),
      )
    }

    /** Android 14+: whether a call may open on the full screen (always true before 14). */
    Function("canUseFullScreen") {
      if (Build.VERSION.SDK_INT < 34) return@Function true
      (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).canUseFullScreenIntent()
    }

    /** Opens the switch for full-screen calls (Android 14+), else the app's notification settings. */
    Function("openFullScreenSettings") {
      val pkg = context.packageName
      val tries = mutableListOf<Intent>()
      if (Build.VERSION.SDK_INT >= 34) tries += Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$pkg"))
      if (Build.VERSION.SDK_INT >= 26) tries += Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
      tries += Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg"))
      open(tries)
    }

    /** The phone maker, so the app knows when to point at Autostart (Xiaomi, Oppo, Vivo...). */
    Function("manufacturer") {
      Build.MANUFACTURER.lowercase()
    }

    /**
     * Opens the phone maker's Autostart screen, which these phones need on for a
     * call to ring when the app is closed; else the app's own settings page.
     */
    Function("openAutostartSettings") {
      val pkg = context.packageName
      val tries = listOf(
        Intent().setComponent(ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
        Intent().setComponent(ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")),
        Intent().setComponent(ComponentName("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity")),
        Intent().setComponent(ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")),
        Intent().setComponent(ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager")),
        Intent().setComponent(ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")),
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg")),
      )
      open(tries)
    }
  }

  /** Opens the first screen this phone has; true when one opened. */
  private fun open(intents: List<Intent>): Boolean {
    for (intent in intents) {
      try {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
      } catch (e: Exception) {
        // Not on this phone: try the next.
      }
    }
    return false
  }
}
