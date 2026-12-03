package app.soundbox

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.media.app.NotificationCompat.MediaStyle
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * 재생 알림·잠금화면 조작과 「받는 중」 유지.
 * 소리는 화면(WebView)의 <audio> 가 내고, 화면이 지금 상태를 media() 로 알려 준다. 이 서비스는 그 상태를
 * 미디어 세션·알림에 옮기고, 알림·잠금화면·이어폰 단추를 화면으로 돌려보낸다(actionSink).
 * 곡이 있거나 받는 중이면 포그라운드로 있어서 화면을 꺼도 앱이 멈추지 않는다.
 */
class EngineService : Service() {

    data class Media(
        val title: String = "",
        val artist: String = "",
        val album: String = "",
        val artwork: String = "",
        val state: String = "none",
        val duration: Double = 0.0,
        val position: Double = 0.0,
        val rate: Double = 1.0,
    )

    companion object {
        private const val TAG = "SoundboxService"
        private const val CHANNEL = "playback"
        private const val NOTE_ID = 1

        @Volatile
        var instance: EngineService? = null
            private set

        @Volatile
        var media = Media()
            private set

        /** 화면(MainActivity)이 단다: 알림·잠금화면에서 누른 동작을 화면의 재생기로 보낸다. */
        @Volatile
        var actionSink: ((String, Double) -> Unit)? = null

        /** 지금 곡의 표지(받아 왔으면). 위젯이 쓴다. */
        val currentArt: Bitmap?
            get() = instance?.let { if (it.artUrl == media.artwork) it.art else null }

        fun start(ctx: Context) {
            runCatching { ctx.startService(Intent(ctx, EngineService::class.java)) }
                .onFailure { Log.w(TAG, "서비스를 시작하지 못했어요", it) }
        }

        fun onMedia(ctx: Context, json: String) {
            val o = runCatching { JSONObject(json) }.getOrNull() ?: return
            media = Media(
                title = o.optString("title"),
                artist = o.optString("artist"),
                album = o.optString("album"),
                artwork = o.optString("artwork"),
                state = o.optString("state", "none"),
                duration = o.optDouble("duration", 0.0).takeIf { !it.isNaN() } ?: 0.0,
                position = o.optDouble("position", 0.0).takeIf { !it.isNaN() } ?: 0.0,
                rate = o.optDouble("rate", 1.0).takeIf { !it.isNaN() && it > 0 } ?: 1.0,
            )
            val s = instance
            if (s == null) {
                if (media.title.isNotEmpty()) start(ctx)
                Widgets.update(ctx)
            } else s.main.post { s.refresh() }
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var session: MediaSessionCompat
    private var foreground = false
    private var dismissed = false
    private var artUrl = ""
    private var art: Bitmap? = null
    private var wake: PowerManager.WakeLock? = null
    private var noisyRegistered = false

    private val noisy = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            if (i.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) send("pause")
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(CHANNEL, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW)
            ch.setShowBadge(false)
            nm.createNotificationChannel(ch)
        }
        session = MediaSessionCompat(this, "Soundbox").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() = send("play")
                override fun onPause() = send("pause")
                override fun onSkipToNext() = send("nexttrack")
                override fun onSkipToPrevious() = send("previoustrack")
                override fun onSeekTo(pos: Long) = send("seekto", pos / 1000.0)
                override fun onStop() = send("pause")
            })
            setSessionActivity(openApp())
        }
        Engine.onBusy = { n -> main.post { onBusy(n) } }
        Engine.start(this)
        refresh()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            "play", "pause", "nexttrack", "previoustrack" -> {
                if (intent.action == "play") dismissed = false
                if (actionSink == null) {
                    // 앱 화면이 닫혀 있다(위젯 단추). 앱을 열면서 그 동작을 한다.
                    runCatching {
                        startActivity(
                            Intent(this, MainActivity::class.java).setAction(MainActivity.ACTION_MEDIA).putExtra("media", intent.action)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                        )
                    }
                } else send(intent.action!!)
            }
            "close" -> {
                send("pause")
                dismissed = true
                refresh()
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // 앱을 최근 목록에서 밀어 닫으면 화면(소리)도 없어진다. 받는 중이 아니면 같이 끝낸다.
        if (Engine.busy == 0) {
            stopEverything()
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        instance = null
        Engine.onBusy = null
        releaseWake()
        if (noisyRegistered) runCatching { unregisterReceiver(noisy) }
        session.release()
        io.shutdownNow()
        super.onDestroy()
    }

    private fun stopEverything() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        foreground = false
        stopSelf()
    }

    private fun send(action: String, arg: Double = 0.0) {
        main.post { actionSink?.invoke(action, arg) }
    }

    private fun onBusy(n: Int) {
        if (n > 0) acquireWake() else releaseWake()
        refresh()
    }

    private fun acquireWake() {
        if (wake?.isHeld == true) return
        val pm = getSystemService(PowerManager::class.java)
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Soundbox:download").apply {
            setReferenceCounted(false)
            acquire(3 * 60 * 60 * 1000L)
        }
    }

    private fun releaseWake() {
        runCatching { if (wake?.isHeld == true) wake?.release() }
        wake = null
    }

    /** 지금 상태(곡·재생 여부·받는 중)를 미디어 세션과 알림에 옮긴다. */
    private fun refresh() {
        val m = media
        val hasTrack = m.state != "none" && m.title.isNotEmpty()
        val playing = m.state == "playing"
        if (playing) dismissed = false
        val busy = Engine.busy

        loadArtwork(m.artwork)
        val meta = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, m.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, m.artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, m.album)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, (m.duration * 1000).toLong())
        if (art != null && artUrl == m.artwork) meta.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art)
        session.setMetadata(meta.build())
        session.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(
                    PlaybackStateCompat.ACTION_PLAY or PlaybackStateCompat.ACTION_PAUSE or
                        PlaybackStateCompat.ACTION_PLAY_PAUSE or PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
                        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or PlaybackStateCompat.ACTION_SEEK_TO or
                        PlaybackStateCompat.ACTION_STOP,
                )
                .setState(
                    when {
                        playing -> PlaybackStateCompat.STATE_PLAYING
                        hasTrack -> PlaybackStateCompat.STATE_PAUSED
                        else -> PlaybackStateCompat.STATE_NONE
                    },
                    (m.position * 1000).toLong(),
                    if (playing) m.rate.toFloat() else 0f,
                    SystemClock.elapsedRealtime(),
                )
                .build(),
        )
        session.isActive = hasTrack && !dismissed

        if (playing && !noisyRegistered) {
            ContextCompat.registerReceiver(this, noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
            noisyRegistered = true
        } else if (!playing && noisyRegistered) {
            runCatching { unregisterReceiver(noisy) }
            noisyRegistered = false
        }

        Widgets.update(this)

        val showTrack = hasTrack && !dismissed
        if (!showTrack && busy == 0) {
            if (foreground) {
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
                foreground = false
            }
            NotificationManagerCompat.from(this).cancel(NOTE_ID)
            return
        }
        val note = buildNotification(m, showTrack, playing, busy)
        if (!foreground) {
            try {
                ServiceCompat.startForeground(
                    this, NOTE_ID, note,
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0,
                )
                foreground = true
            } catch (e: Exception) {
                // 앱이 뒤에 있을 때는 포그라운드로 바꾸지 못할 수 있다. 알림만 갱신한다.
                Log.w(TAG, "포그라운드로 바꾸지 못했어요", e)
                notifySafe(note)
            }
        } else {
            notifySafe(note)
        }
    }

    @SuppressLint("MissingPermission")
    private fun notifySafe(n: Notification) {
        runCatching { NotificationManagerCompat.from(this).notify(NOTE_ID, n) }
    }

    private fun buildNotification(m: Media, showTrack: Boolean, playing: Boolean, busy: Int): Notification {
        val b = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_note)
            .setContentIntent(openApp())
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setColor(0xFF1D2B36.toInt())
            .setOngoing(playing || busy > 0)
        val busyText = if (busy > 0) "노래 ${busy}곡 받는 중" else ""
        if (showTrack) {
            b.setContentTitle(m.title)
                .setContentText(listOf(m.artist, busyText).filter { it.isNotEmpty() }.joinToString(" · "))
                .setLargeIcon(if (artUrl == m.artwork) art else null)
                .addAction(R.drawable.ic_prev, "이전 곡", action("previoustrack", 1))
                .addAction(
                    if (playing) R.drawable.ic_pause else R.drawable.ic_play,
                    if (playing) "일시정지" else "재생",
                    action(if (playing) "pause" else "play", 2),
                )
                .addAction(R.drawable.ic_next, "다음 곡", action("nexttrack", 3))
                .setDeleteIntent(action("close", 4))
                .setStyle(
                    MediaStyle()
                        .setMediaSession(session.sessionToken)
                        .setShowActionsInCompactView(0, 1, 2)
                        .setShowCancelButton(true)
                        .setCancelButtonIntent(action("close", 4)),
                )
        } else {
            b.setContentTitle(getString(R.string.app_name))
                .setContentText(busyText)
                .setProgress(0, 0, true)
        }
        return b.build()
    }

    private fun action(name: String, code: Int): PendingIntent =
        PendingIntent.getService(
            this, code, Intent(this, EngineService::class.java).setAction(name),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun openApp(): PendingIntent =
        PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    /** 표지 그림은 엔진에서 열쇠를 붙여 받아 온다. 받으면 한 번 더 그린다. */
    private fun loadArtwork(url: String) {
        if (url == artUrl) return
        artUrl = url
        art = null
        if (url.isEmpty()) return
        io.execute {
            val bmp = runCatching {
                val c = URL(url).openConnection() as HttpURLConnection
                c.setRequestProperty("X-Soundbox-Token", Engine.token)
                c.connectTimeout = 3000
                c.readTimeout = 5000
                c.inputStream.use { BitmapFactory.decodeStream(it) }
            }.getOrNull() ?: return@execute
            val scaled = if (bmp.width > 512) Bitmap.createScaledBitmap(bmp, 512, 512 * bmp.height / bmp.width, true) else bmp
            main.post {
                if (artUrl == url) {
                    art = scaled
                    refresh()
                }
            }
        }
    }
}
