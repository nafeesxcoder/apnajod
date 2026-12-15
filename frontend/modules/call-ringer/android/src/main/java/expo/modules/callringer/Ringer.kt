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
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log

/**
 * Rings an incoming call like WhatsApp: the phone's own ringtone, at the phone's
 * own ring volume. On silent it stays silent; on vibrate it only vibrates. Used by
 * the app while it is open and by CallRingService when it is closed.
 */
object Ringer {
  private const val TAG = "ApnajodaRing"
  private const val VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"
  // Extras of the volume-changed broadcast. The SDK hides these names, so they are spelled out.
  private const val EXTRA_VOLUME_STREAM_TYPE = "android.media.EXTRA_VOLUME_STREAM_TYPE"
  private const val EXTRA_VOLUME_STREAM_VALUE = "android.media.EXTRA_VOLUME_STREAM_VALUE"
  private const val EXTRA_PREV_VOLUME_STREAM_VALUE = "android.media.EXTRA_PREV_VOLUME_STREAM_VALUE"
  private const val MAX_RING_MS = 60_000L
  // Before Android 9 a ringtone plays once: it is started again this often while the call rings.
  private const val REPLAY_MS = 4_000L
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
    Log.i(TAG, "start: ringerMode=${audio.ringerMode} ringVolume=${audio.getStreamVolume(AudioManager.STREAM_RING)}")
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
          VOLUME_CHANGED -> if (ringVolumeChanged(intent)) silence("volume key")
          Intent.ACTION_SCREEN_OFF -> silence("screen off")
          Intent.ACTION_SCREEN_ON -> if (SystemClock.elapsedRealtime() - ringingSince > SCREEN_ON_GRACE_MS) silence("screen on")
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

  /**
   * Only the ring volume itself changing (the volume keys while the phone rings). A media or
   * notification volume change, which other apps cause at any time, must not silence a call.
   */
  private fun ringVolumeChanged(intent: Intent): Boolean {
    if (intent.getIntExtra(EXTRA_VOLUME_STREAM_TYPE, -1) != AudioManager.STREAM_RING) return false
    return intent.getIntExtra(EXTRA_VOLUME_STREAM_VALUE, -1) != intent.getIntExtra(EXTRA_PREV_VOLUME_STREAM_VALUE, -1)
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
  fun silence(reason: String) {
    Log.i(TAG, "silence: $reason")
    stop()
  }

  /**
   * The phone's ringtone as the user set it in the phone's sound settings: the system
   * default, or their own (custom) file. The actual one, not the settings alias, which
   * some phones cannot play for a call.
   */
  private fun phoneRingtoneUri(context: Context): Uri? =
    RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_RINGTONE)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

  private fun playRingtone(context: Context) {
    val uri = phoneRingtoneUri(context) ?: return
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
      Log.i(TAG, "ringing with $uri")
    } catch (e: Exception) {
      Log.w(TAG, "player failed, using the phone's ringtone player: $e")
      mp.release()
      playWithSystem(context, uri)
    }
  }

  /** The phone's own ringtone player: the fallback, looping while the call rings. */
  private fun playWithSystem(context: Context, uri: Uri) {
    try {
      val ringtone = RingtoneManager.getRingtone(context, uri) ?: return
      if (Build.VERSION.SDK_INT >= 28) {
        ringtone.isLooping = true
      } else {
        // Before Android 9 a ringtone plays once: start it again now and then while the call rings.
        handler.removeCallbacks(replaySystem)
        handler.post(replaySystem)
      }
      ringtone.play()
      fallback = ringtone
      Log.i(TAG, "ringing with the phone's ringtone player: $uri")
    } catch (ignored: Exception) {
      Log.w(TAG, "system ringtone failed too: $ignored")
    }
  }

  private val replaySystem = object : Runnable {
    override fun run() {
      fallback?.play()
      handler.postDelayed(this, REPLAY_MS)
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
    handler.removeCallbacks(replaySystem)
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
