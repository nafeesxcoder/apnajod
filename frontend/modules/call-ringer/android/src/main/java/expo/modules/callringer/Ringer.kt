package expo.modules.callringer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Rings an incoming call like WhatsApp: the phone's own ringtone, at the phone's
 * own ring volume. On silent it stays silent; on vibrate it only vibrates. Used by
 * the app while it is open and by CallRingService when it is closed.
 */
object Ringer {
  private const val VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"
  private const val MAX_RING_MS = 60_000L
  // The call itself lights the screen when it comes in, so a screen-on counts only after this.
  private const val SCREEN_ON_GRACE_MS = 3_000L
  private val VIBRATION = longArrayOf(0, 1000, 1000)

  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var fallback: android.media.Ringtone? = null
  private val handler = Handler(Looper.getMainLooper())
  private val stopLater = Runnable { stop() }
  private var buttonWatch: BroadcastReceiver? = null
  private var watchedContext: Context? = null
  private var ringingSince = 0L

  @Synchronized
  fun start(context: Context, maxMs: Long = MAX_RING_MS) {
    stop()
    val app = context.applicationContext
    val audio = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    when (audio.ringerMode) {
      AudioManager.RINGER_MODE_SILENT -> return
      AudioManager.RINGER_MODE_VIBRATE -> vibrate(app)
      else -> {
        playRingtone(app)
        // Vibrate too when the phone is set to vibrate while ringing.
        if (vibrateWhenRinging(app)) vibrate(app)
      }
    }
    ringingSince = SystemClock.elapsedRealtime()
    watchButtons(app)
    handler.postDelayed(stopLater, maxMs)
  }

  /**
   * A volume key or the power (lock) key pressed while the phone rings silences the
   * ringtone, as on a normal call: only the call notification stays, until it is answered
   * or turned down. The power key turns the screen off; on a locked phone it turns the
   * screen on, which counts only after the call has had time to light the screen itself.
   */
  private fun watchButtons(context: Context) {
    if (buttonWatch != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        when (intent.action) {
          VOLUME_CHANGED, Intent.ACTION_SCREEN_OFF -> silence()
          Intent.ACTION_SCREEN_ON -> if (SystemClock.elapsedRealtime() - ringingSince > SCREEN_ON_GRACE_MS) silence()
        }
      }
    }
    buttonWatch = receiver
    watchedContext = context
    val keys = IntentFilter().apply {
      addAction(VOLUME_CHANGED)
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_SCREEN_ON)
    }
    ContextCompat.registerReceiver(context, receiver, keys, ContextCompat.RECEIVER_EXPORTED)
  }

  private fun unwatchButtons() {
    val receiver = buttonWatch ?: return
    buttonWatch = null
    try {
      watchedContext?.unregisterReceiver(receiver)
    } catch (e: Exception) {
      // Already gone.
    }
    watchedContext = null
  }

  /** Stops the sound and the buzz now. The call notification itself is left alone. */
  @Synchronized
  fun silence() {
    stop()
  }

  private fun playRingtone(context: Context) {
    // The settings address of the phone's ringtone: always readable, no storage permission.
    val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE) ?: return
    val mp = MediaPlayer()
    try {
      mp.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      mp.setDataSource(context, uri)
      mp.isLooping = true
      mp.prepare()
      mp.start()
      player = mp
    } catch (e: Exception) {
      mp.release()
      // The phone's file could not be read: its default ringtone instead.
      try {
        fallback = RingtoneManager.getRingtone(context, uri)?.also { it.play() }
      } catch (ignored: Exception) {
      }
    }
  }

  private fun vibrateWhenRinging(context: Context): Boolean =
    try {
      android.provider.Settings.System.getInt(context.contentResolver, "vibrate_when_ringing", 0) == 1
    } catch (e: Exception) {
      false
    }

  private fun vibrate(context: Context) {
    val v = if (Build.VERSION.SDK_INT >= 31) {
      (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
    try {
      if (Build.VERSION.SDK_INT >= 26) {
        v.vibrate(VibrationEffect.createWaveform(VIBRATION, 0))
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(VIBRATION, 0)
      }
      vibrator = v
    } catch (e: Exception) {
      vibrator = null
    }
  }

  @Synchronized
  fun stop() {
    unwatchButtons()
    handler.removeCallbacks(stopLater)
    player?.let {
      try {
        it.stop()
      } catch (e: Exception) {
        // Already stopped.
      }
      it.release()
    }
    player = null
    try {
      fallback?.stop()
    } catch (e: Exception) {
      // Already stopped.
    }
    fallback = null
    try {
      vibrator?.cancel()
    } catch (e: Exception) {
      // Already stopped.
    }
    vibrator = null
  }

  fun isRinging(): Boolean = player != null || fallback != null || vibrator != null
}
