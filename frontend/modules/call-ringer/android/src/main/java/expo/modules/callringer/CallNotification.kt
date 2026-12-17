package expo.modules.callringer

import android.app.Notification
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat

/**
 * The incoming call notification: a compact card with the caller and two round buttons,
 * Decline and Accept. The call service and the push fallback both use it, so they look the same.
 */
object CallNotification {
  fun build(context: Context, fields: Map<String, String?>): Notification {
    val name = fields["callerName"]?.takeIf { it.isNotBlank() } ?: "Apnajoda"
    val video = fields["mode"] == "video"
    val views = RemoteViews(context.packageName, R.layout.call_notification)
    views.setImageViewBitmap(R.id.call_avatar, avatar(name))
    views.setTextViewText(R.id.call_name, name)
    views.setTextViewText(R.id.call_sub, if (video) "Video call" else "Audio call")
    views.setOnClickPendingIntent(R.id.call_decline, CallDecline.action(context, fields, 1))
    views.setOnClickPendingIntent(R.id.call_accept, CallScreenLock.openApp(context, fields, "accept", 2))
    val screen = CallScreenLock.openApp(context, fields, "ring", 0)
    return NotificationCompat.Builder(context, CallRingService.CHANNEL)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(name)
      .setContentText(if (video) "Incoming video call" else "Incoming audio call")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setCustomContentView(views)
      .setCustomBigContentView(views)
      .setCustomHeadsUpContentView(views)
      .setFullScreenIntent(screen, true)
      .setContentIntent(screen)
      .setTimeoutAfter(60_000)
      .build()
  }

  /** The caller's first letter in a round badge (no photo is sent with the call). */
  private fun avatar(name: String): Bitmap {
    val size = 192
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val circle = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#E0457B") }
    canvas.drawCircle(size / 2f, size / 2f, size / 2f, circle)
    val letter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = size * 0.46f
      textAlign = Paint.Align.CENTER
      typeface = Typeface.DEFAULT_BOLD
    }
    val baseline = size / 2f - (letter.descent() + letter.ascent()) / 2f
    canvas.drawText(name.take(1).uppercase(), size / 2f, baseline, letter)
    return bitmap
  }
}
