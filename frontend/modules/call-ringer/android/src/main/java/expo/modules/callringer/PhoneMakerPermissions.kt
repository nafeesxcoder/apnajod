package expo.modules.callringer

import android.app.AppOpsManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Process

/**
 * Xiaomi, Redmi and Poco phones have switches of their own, off for a new app, on top of
 * Android's: without "Show on Lock screen" a call on a locked phone is only a notification,
 * and without Autostart it may not ring with the app closed. Android has no public way to
 * read them, so they are read by their number; anything unreadable counts as allowed, so
 * nobody is asked for a switch their phone does not have. Vivo (and iQOO) has the same lock
 * screen switch, read from its own permission list.
 */
object PhoneMakerPermissions {
  private const val OP_AUTOSTART = 10008
  private const val OP_SHOW_ON_LOCK_SCREEN = 10020

  fun canShowOnLockScreen(context: Context): Boolean =
    if (Build.MANUFACTURER.equals("vivo", ignoreCase = true)) vivoShowsOnLockScreen(context)
    else allowed(context, OP_SHOW_ON_LOCK_SCREEN)

  fun canAutostart(context: Context): Boolean = allowed(context, OP_AUTOSTART)

  private fun vivoShowsOnLockScreen(context: Context): Boolean = try {
    context.contentResolver.query(
      Uri.parse("content://com.vivo.permissionmanager.provider.permission/control_locked_screen_action"),
      null,
      "pkgname = ?",
      arrayOf(context.packageName),
      null,
    )?.use { row ->
      val state = row.getColumnIndex("currentstate")
      // 0 is allowed, 1 is not.
      if (state >= 0 && row.moveToFirst()) row.getInt(state) != 1 else true
    } ?: true
  } catch (e: Exception) {
    true
  }

  private fun allowed(context: Context, op: Int): Boolean {
    if (!Build.MANUFACTURER.equals("xiaomi", ignoreCase = true)) return true
    return try {
      val manager = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val check = AppOpsManager::class.java.getMethod(
        "checkOpNoThrow",
        Int::class.javaPrimitiveType,
        Int::class.javaPrimitiveType,
        String::class.java,
      )
      check.invoke(manager, op, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
    } catch (e: Exception) {
      true
    }
  }
}
