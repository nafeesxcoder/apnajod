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
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * An incoming call while the app is closed: posts the call notification (Accept,
 * Decline) and rings the phone's own ringtone itself. The call notification is a
 * normal one, so it pops up on the screen like any call; swiping it away keeps it in
 * the notification shade while the call keeps ringing. Tapping it, or the full screen
 * when the phone allows it, opens the app on its own call screen, where the call is
 * answered or turned down. Stops when the call is answered or turned down, or after
 * a minute.
 */
class CallRingService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      finishRinging()
      return START_NOT_STICKY
    }
    val call = intent ?: return START_NOT_STICKY
    createChannels()
    // A foreground service must show some notification to keep ringing alive. That one
    // is quiet and hidden; the call itself is posted separately, as a normal notification.
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(NOTIFICATION_ID, buildPlaceholder(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
      } else {
        startForeground(NOTIFICATION_ID, buildPlaceholder())
      }
    } catch (e: Exception) {
      // Not allowed to run in front here: the call still shows and rings below.
      Log.w("ApnajodaRing", "startForeground refused: $e")
    }
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
      .notify(CALL_NOTIFICATION_ID, buildCallNotification(call))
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
    cancelCallNotifications(this)
    if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    stopSelf()
  }

  private fun createChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    // Silent: Ringer plays the phone's ringtone (at the phone's ring volume).
    val channel = NotificationChannel(CHANNEL, "Incoming call screen", NotificationManager.IMPORTANCE_HIGH)
    channel.setSound(null, null)
    channel.enableVibration(false)
    channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    manager.createNotificationChannel(channel)
    val quiet = NotificationChannel(SERVICE_CHANNEL, "Calls in progress", NotificationManager.IMPORTANCE_MIN)
    quiet.setShowBadge(false)
    manager.createNotificationChannel(quiet)
  }

  /** The hidden notification the foreground service needs; it never pops up. */
  private fun buildPlaceholder(): Notification =
    NotificationCompat.Builder(this, SERVICE_CHANNEL)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle("Incoming call")
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setOngoing(true)
      .build()

  private fun buildCallNotification(call: Intent): Notification {
    val callerName = call.getStringExtra(EXTRA_CALLER_NAME) ?: "Apnajoda"
    val video = call.getStringExtra(EXTRA_MODE) == "video"
    val screen = callScreen(call, "ring", 0)
    return NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(callerName)
      .setContentText(if (video) "Incoming video call" else "Incoming audio call")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setFullScreenIntent(screen, true)
      .setContentIntent(screen)
      .addAction(0, "Decline", callScreen(call, "decline", 1))
      .addAction(0, "Accept", callScreen(call, "accept", 2))
      .setTimeoutAfter(60_000)
      .build()
  }

  /** The app, opened on its own call screen (ring), or with Accept or Decline already chosen. */
  private fun callScreen(call: Intent, action: String, requestCode: Int): PendingIntent? {
    val fields = listOf(EXTRA_CALL_ID, EXTRA_CALLER_ID, EXTRA_CALLER_NAME, EXTRA_MODE).associateWith { call.getStringExtra(it) }
    return CallScreenLock.openApp(this, fields, action, requestCode)
  }

  companion object {
    const val CHANNEL = "incoming_call_screen"
    const val SERVICE_CHANNEL = "incoming_call_service"
    const val NOTIFICATION_ID = 4242
    const val CALL_NOTIFICATION_ID = 4243
    const val ACTION_STOP = "expo.modules.callringer.STOP"
    const val EXTRA_CALL_ID = "callId"
    const val EXTRA_CALLER_ID = "callerId"
    const val EXTRA_CALLER_NAME = "callerName"
    const val EXTRA_MODE = "mode"
    const val EXTRA_RINGTONE = "ringtone"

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
      cancelCallNotifications(context)
      try {
        context.startService(Intent(context, CallRingService::class.java).setAction(ACTION_STOP))
      } catch (e: Exception) {
        // Not running: nothing to stop.
      }
    }

    private fun cancelCallNotifications(context: Context) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.cancel(NOTIFICATION_ID)
      manager.cancel(CALL_NOTIFICATION_ID)
    }
  }
}
