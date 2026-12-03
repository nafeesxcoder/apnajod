package __PACKAGE__

import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import expo.modules.callringer.CallRingService

/**
 * The full-screen call screen: who is calling, Accept and Decline. The phone's
 * own ringtone (played by CallRingService) rings until the call is answered or
 * turned down. Either choice opens the app, which shows the call or turns it down.
 */
class IncomingCallActivity : Activity() {
  private var callId = ""
  private var callerId = ""
  private var callerName = "Someone"
  private var mode = "audio"

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    callId = intent.getStringExtra(EXTRA_CALL_ID) ?: ""
    callerId = intent.getStringExtra(EXTRA_CALLER_ID) ?: ""
    callerName = intent.getStringExtra(EXTRA_CALLER_NAME) ?: "Someone"
    mode = intent.getStringExtra(EXTRA_MODE) ?: "audio"
    // Accept or Decline pressed on the notification: no screen, straight to the app.
    val chosen = intent.getStringExtra(CallRingService.EXTRA_ACTION)
    if (chosen == "accept" || chosen == "decline") {
      finishCall(chosen)
      return
    }
    setContentView(buildView())
  }

  private fun buildView(): LinearLayout {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#1E1B4B"))
      setPadding(48, 96, 48, 96)
    }
    root.addView(TextView(this).apply {
      text = callerName
      textSize = 30f
      setTextColor(Color.WHITE)
      gravity = Gravity.CENTER
    })
    root.addView(TextView(this).apply {
      text = if (mode == "video") "Incoming video call" else "Incoming audio call"
      textSize = 16f
      setTextColor(Color.parseColor("#FFB3D1"))
      gravity = Gravity.CENTER
      setPadding(0, 16, 0, 96)
    })
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
    }
    row.addView(
      Button(this).apply {
        text = "Decline"
        setBackgroundColor(Color.parseColor("#B3261E"))
        setTextColor(Color.WHITE)
        setOnClickListener { finishCall("decline") }
      },
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
    )
    row.addView(
      Button(this).apply {
        text = "Accept"
        setBackgroundColor(Color.parseColor("#1E8E3E"))
        setTextColor(Color.WHITE)
        setOnClickListener { finishCall("accept") }
      },
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
    )
    root.addView(row)
    return root
  }

  private fun finishCall(action: String) {
    // Stops the phone's ringtone, the ringing service and the call notification.
    CallRingService.stop(this)
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(CallMessagingService.NOTIFICATION_ID)
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    if (launch != null) {
      val uri = Uri.Builder()
        .scheme("apnajoda")
        .authority("incoming-call")
        .appendQueryParameter("action", action)
        .appendQueryParameter("callId", callId)
        .appendQueryParameter("callerId", callerId)
        .appendQueryParameter("callerName", callerName)
        .appendQueryParameter("mode", mode)
        .build()
      launch.action = Intent.ACTION_VIEW
      launch.data = uri
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      startActivity(launch)
    }
    finish()
  }

  companion object {
    const val EXTRA_CALL_ID = "callId"
    const val EXTRA_CALLER_ID = "callerId"
    const val EXTRA_CALLER_NAME = "callerName"
    const val EXTRA_MODE = "mode"
    const val EXTRA_RINGTONE = "ringtone"
  }
}
