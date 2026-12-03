package expo.modules.callringer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * An incoming call while the app is closed: shows the call notification (Accept,
 * Decline, and the full-screen call screen when the phone allows it) and rings the
 * phone's own ringtone itself, so the call is heard even when the full screen cannot
 * open (phone unlocked, or full-screen not allowed). Stops when the call is
 * answered or turned down, or after a minute.
 */
class CallRingService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      finishRinging()
      return START_NOT_STICKY
    }
    val call = intent ?: return START_NOT_STICKY
    val notification = buildNotification(call)
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      // Not allowed to run in front here: show the call and ring anyway.
      (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION_ID, notification)
    }
    Ringer.start(this)
    return START_NOT_STICKY
  }

  /** Android 14+ stops a short service after 3 minutes; ours is long done by then. */
  override fun onTimeout(startId: Int) {
    finishRinging()
  }

  override fun onDestroy() {
    Ringer.stop()
    super.onDestroy()
  }

  private fun finishRinging() {
    Ringer.stop()
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
    if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    stopSelf()
  }

  private fun buildNotification(call: Intent): Notification {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      // Silent: Ringer plays the phone's ringtone (at the phone's ring volume).
      val channel = NotificationChannel(CHANNEL, "Incoming call screen", NotificationManager.IMPORTANCE_HIGH)
      channel.setSound(null, null)
      channel.enableVibration(false)
      channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      manager.createNotificationChannel(channel)
    }
    val callerName = call.getStringExtra(EXTRA_CALLER_NAME) ?: "Apnajoda"
    val video = call.getStringExtra(EXTRA_MODE) == "video"
    val screen = callScreen(call, null, 0)
    return NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(callerName)
      .setContentText(if (video) "Incoming video call" else "Incoming audio call")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setSilent(true)
      .setFullScreenIntent(screen, true)
      .setContentIntent(screen)
      .addAction(0, "Decline", callScreen(call, "decline", 1))
      .addAction(0, "Accept", callScreen(call, "accept", 2))
      .setTimeoutAfter(60_000)
      .build()
  }

  /** The app's call screen (by name: it lives in the app), optionally with Accept or Decline already chosen. */
  private fun callScreen(call: Intent, action: String?, requestCode: Int): PendingIntent {
    val intent = Intent().setClassName(packageName, "$packageName.IncomingCallActivity").apply {
      for (key in listOf(EXTRA_CALL_ID, EXTRA_CALLER_ID, EXTRA_CALLER_NAME, EXTRA_MODE, EXTRA_RINGTONE)) {
        putExtra(key, call.getStringExtra(key))
      }
      if (action != null) putExtra(EXTRA_ACTION, action)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_HISTORY)
    }
    return PendingIntent.getActivity(this, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  companion object {
    const val CHANNEL = "incoming_call_screen"
    const val NOTIFICATION_ID = 4242
    const val ACTION_STOP = "expo.modules.callringer.STOP"
    const val EXTRA_CALL_ID = "callId"
    const val EXTRA_CALLER_ID = "callerId"
    const val EXTRA_CALLER_NAME = "callerName"
    const val EXTRA_MODE = "mode"
    const val EXTRA_RINGTONE = "ringtone"
    /** "accept" or "decline", when chosen from the notification's buttons. */
    const val EXTRA_ACTION = "action"

    /** Starts ringing for a call; false when Android would not let it start. */
    fun start(context: Context, data: Map<String, String>): Boolean {
      val intent = Intent(context, CallRingService::class.java).apply {
        for (key in listOf(EXTRA_CALL_ID, EXTRA_CALLER_ID, EXTRA_CALLER_NAME, EXTRA_MODE, EXTRA_RINGTONE)) {
          putExtra(key, data[key])
        }
      }
      return try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (e: Exception) {
        false
      }
    }

    /** The call was answered or turned down: stop ringing and remove the notification. */
    fun stop(context: Context) {
      Ringer.stop()
      (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
      try {
        context.startService(Intent(context, CallRingService::class.java).setAction(ACTION_STOP))
      } catch (e: Exception) {
        // Not running: nothing to stop.
      }
    }
  }
}
