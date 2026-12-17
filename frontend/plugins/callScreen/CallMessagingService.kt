package __PACKAGE__

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import expo.modules.callringer.CallNotification
import expo.modules.callringer.CallRingService
import expo.modules.callringer.Ringer
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/**
 * An incoming call push, with the app closed: rings the phone's own ringtone and
 * shows the call; tapping it (or the full screen, when the phone allows it) opens
 * the app on its own call screen, like WhatsApp. Every other
 * message is handed to Expo as before.
 */
class CallMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    // The caller hung up, or the call was missed: stop ringing and take the call down,
    // even with the app closed (the socket cannot reach a closed app).
    if (fields(remoteMessage.data)["type"] == "call_ended") {
      CallRingService.stop(this)
      Ringer.stop()
      return
    }
    val call = callData(remoteMessage.data)
    if (call == null) {
      super.onMessageReceived(remoteMessage)
      return
    }
    // The app is open: it shows the call and rings itself (the call came by socket too).
    if (appInFront()) return
    // Closed: ring the phone's ringtone and show the call, like WhatsApp.
    if (!CallRingService.start(this, call)) {
      showCallScreen(call)
      Ringer.start(this)
    }
  }

  private fun appInFront(): Boolean {
    val state = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(state)
    return state.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  /**
   * The call's fields, or null when this is not a call. Expo's push service sends our
   * data as a JSON string under "body", so the fields are read from there (and from the
   * top level, for a sender that puts them there).
   */
  private fun callData(data: Map<String, String>): Map<String, String>? {
    val fields = fields(data)
    return if (fields["type"] == "incoming_call") fields else null
  }

  /** Every field of the push, including those inside the JSON "body" (see callData). */
  private fun fields(data: Map<String, String>): Map<String, String> {
    val fields = HashMap<String, String>(data)
    data["body"]?.let { raw ->
      try {
        val json = JSONObject(raw)
        val keys = json.keys()
        while (keys.hasNext()) {
          val key = keys.next()
          fields[key] = json.optString(key)
        }
      } catch (e: Exception) {
        // Not JSON: a plain body, so not one of our calls.
      }
    }
    return fields
  }

  private fun showCallScreen(data: Map<String, String>) {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      // Silent: the call screen rings the ringtone itself, so the notification must not.
      val channel = NotificationChannel(CHANNEL, "Incoming call screen", NotificationManager.IMPORTANCE_HIGH)
      channel.setSound(null, null)
      channel.enableVibration(false)
      channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      manager.createNotificationChannel(channel)
    }

    // The same card as the call service: Decline and Accept on it, and tapping it opens the call.
    manager.notify(NOTIFICATION_ID, CallNotification.build(this, data))
  }

  companion object {
    const val CHANNEL = "incoming_call_screen"
    const val NOTIFICATION_ID = 4242
  }
}
