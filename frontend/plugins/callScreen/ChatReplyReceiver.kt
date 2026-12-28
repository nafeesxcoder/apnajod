package __PACKAGE__

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.model.TextInputNotificationResponse
import expo.modules.notifications.service.NotificationsService
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * The Reply box on a chat notification, like WhatsApp: the text goes straight to the
 * server with the key the push carried, so it is sent even with the app closed. Expo
 * alone hands the reply to the app's JavaScript, which is not running then. Everything
 * else (taps, call buttons, a push without the key) goes to Expo as before.
 */
class ChatReplyReceiver : NotificationsService() {
  /** Already off the main thread: Expo's receiver runs its work on its own thread. */
  override fun onReceiveNotificationResponse(context: Context, intent: Intent) {
    val response = NotificationsService.getNotificationResponseFromBroadcastIntent(intent)
    val notification = response.notification
    val content = notification.notificationRequest.content
    val url = content.body?.optString("replyUrl").orEmpty()
    val key = content.body?.optString("replyKey").orEmpty()
    if (response !is TextInputNotificationResponse || url.isEmpty() || key.isEmpty()) {
      super.onReceiveNotificationResponse(context, intent)
      return
    }
    val identifier = notification.notificationRequest.identifier
    val text = response.userText.orEmpty().trim()
    if (text.isEmpty()) {
      showAgain(context, notification)
      return
    }
    // The same reply to the same notification keeps its id, so a second try is never a second message.
    val id = UUID.nameUUIDFromBytes("$identifier:$text".toByteArray(Charsets.UTF_8)).toString()
    // Looked up before sending, so a message that comes in meanwhile keeps its notification.
    val sameChat = othersOfChat(context, identifier, content.body?.optString("conversationId").orEmpty())
    if (send(url, key, id, text)) {
      // Answering reads the whole chat, so its other messages close too, like WhatsApp.
      sameChat.forEach { NotificationManagerCompat.from(context).cancel(it, EXPO_ID) }
      NotificationManagerCompat.from(context).cancel(identifier, FAILED_ID)
      closeAnswered(context, identifier, content.title, content.text, text)
    } else {
      showAgain(context, notification)
      showNotSent(context, identifier, content.title, text)
    }
  }

  /**
   * Sends the reply; true when the server has it. When no answer comes it asks again: the
   * server knows the id, so a reply that did get there is not sent twice or called unsent.
   * Android gives a receiver about ten seconds, so all of it ends before that.
   */
  private fun send(url: String, key: String, id: String, text: String): Boolean {
    val deadline = SystemClock.elapsedRealtime() + SEND_MS
    while (true) {
      val left = deadline - SystemClock.elapsedRealtime()
      if (left < 500) return false
      val status = post(url, key, id, text, minOf(left, TRY_MS).toInt())
      if (status in 200..299) return true
      // A clear no (signed out, blocked): asking again changes nothing.
      if (status in 400..499) return false
      Thread.sleep(300)
    }
  }

  /** The server's answer code, or 0 when there was none in time. */
  private fun post(url: String, key: String, id: String, text: String, timeoutMs: Int): Int {
    return try {
      val connection = URL(url).openConnection() as HttpURLConnection
      connection.requestMethod = "POST"
      connection.connectTimeout = timeoutMs / 2
      connection.readTimeout = timeoutMs / 2
      connection.doOutput = true
      connection.setRequestProperty("Content-Type", "application/json")
      val body = JSONObject().put("key", key).put("id", id).put("text", text).toString()
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
      val status = connection.responseCode
      connection.disconnect()
      status
    } catch (e: Exception) {
      0
    }
  }

  /** The other notifications on show for the same chat (their identifiers). */
  private fun othersOfChat(context: Context, identifier: String, peerId: String): List<String> {
    if (peerId.isEmpty()) return emptyList()
    return getPresentationDelegate(context).getAllPresentedNotifications()
      .map { it.notificationRequest }
      .filter { it.identifier != identifier && it.content.body?.optString("conversationId") == peerId }
      .map { it.identifier }
  }

  /**
   * Closes the answered notification. Android 15 and later ignore a plain cancel after a
   * reply (the box would spin on) until the notification is posted anew, so it is first
   * shown once more, quietly, with the reply under it.
   */
  private fun closeAnswered(context: Context, identifier: String, name: String?, message: String?, reply: String) {
    val answered = builder(context)
      .setContentTitle(name)
      .setContentText(message)
      .setRemoteInputHistory(arrayOf(reply))
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setAutoCancel(true)
      .build()
    try {
      NotificationManagerCompat.from(context).notify(identifier, EXPO_ID, answered)
      Thread.sleep(700)
    } catch (e: SecurityException) {
      // Notifications were turned off meanwhile: there is nothing left to close.
    }
    NotificationManagerCompat.from(context).cancel(identifier, EXPO_ID)
  }

  /** A notification with the app's own icon and colour, the ones Expo uses for all the others. */
  private fun builder(context: Context): NotificationCompat.Builder {
    val meta = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData
    val icon = meta?.getInt("expo.modules.notifications.default_notification_icon") ?: 0
    val color = meta?.getInt("expo.modules.notifications.default_notification_color") ?: 0
    val builder = NotificationCompat.Builder(context, "default")
      .setSmallIcon(if (icon != 0) icon else context.applicationInfo.icon)
    if (color != 0) builder.setColor(ContextCompat.getColor(context, color))
    return builder
  }

  /** The message again, quietly: Android keeps the Reply box spinning until it is shown anew. */
  private fun showAgain(context: Context, notification: Notification) {
    NotificationsService.present(context, notification, NotificationBehaviorRecord(shouldShowBanner = true, shouldShowList = true))
  }

  /** The reply did not go out: say so and keep its text, rather than lose it silently. */
  private fun showNotSent(context: Context, identifier: String, name: String?, text: String) {
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val note = builder(context)
      .setContentTitle(if (name.isNullOrEmpty()) "Reply not sent" else "Reply to $name not sent")
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    try {
      NotificationManagerCompat.from(context).notify(identifier, FAILED_ID, note)
    } catch (e: SecurityException) {
      // Notifications were turned off meanwhile.
    }
  }

  companion object {
    private const val FAILED_ID = 4244
    /** The id Expo shows every notification under (its identifier is the tag). */
    private const val EXPO_ID = 0
    private const val SEND_MS = 8500L
    private const val TRY_MS = 6000L
  }
}
