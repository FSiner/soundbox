package app.soundbox

import android.content.Context
import android.media.MediaScannerConnection
import android.os.Environment
import android.os.SystemClock
import android.util.Log
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import java.io.File
import java.io.OutputStream
import java.security.SecureRandom
import java.util.concurrent.CopyOnWriteArrayList

/**
 * 엔진: PC 프로그램과 같은 Go 엔진(libsoundbox.so)을 자식 프로세스로 띄운다. 화면(WebView)은 이 엔진이 127.0.0.1 에서 내준다.
 * 받기 도구(파이썬·yt-dlp·ffmpeg·QuickJS)는 youtubedl-android 가 앱 안에 풀어 두고, 그 경로를 환경 변수로 넘긴다.
 * 엔진은 표준 출력으로 한 줄씩 알린다: NSREADY 포트, NSSCAN 파일(음악 목록에 반영), NSBUSY 받는 중인 곡 수.
 * 앱이 꺼지면 표준 입력이 닫혀 엔진도 스스로 끝난다.
 */
object Engine {
    private const val TAG = "SoundboxEngine"
    private const val PREFERRED_PORT = 47830

    sealed interface State {
        data object Starting : State
        data class Ready(val port: Int) : State
        data class Failed(val message: String) : State
    }

    @Volatile
    var state: State = State.Starting
        private set

    /** 같은 휴대폰의 다른 앱이 엔진을 열지 못하게 하는 열쇠. 앱을 켤 때마다 새로 만든다. */
    val token: String = ByteArray(24).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }

    @Volatile
    var busy = 0
        private set

    @Volatile
    var onBusy: ((Int) -> Unit)? = null

    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private var process: Process? = null
    private var stdin: OutputStream? = null
    private var restarts = 0
    private var startedAt = 0L
    private var starting = false

    fun addListener(l: () -> Unit) {
        listeners += l
    }

    fun removeListener(l: () -> Unit) {
        listeners -= l
    }

    private fun emit() = listeners.forEach { runCatching { it() } }

    /** 아직 안 켜져 있으면 켠다. manual 이면 「다시 시도」처럼 사람이 누른 것이라 다시 켜기 횟수를 새로 센다. */
    fun start(ctx: Context, manual: Boolean = false) {
        val app = ctx.applicationContext
        synchronized(this) {
            if (manual) restarts = 0
            if (starting || process != null) return
            starting = true
            state = State.Starting
        }
        emit()
        Thread({
            try {
                YoutubeDL.getInstance().init(app)
                FFmpeg.getInstance().init(app)
                launch(app)
            } catch (e: Throwable) {
                Log.e(TAG, "엔진 시작 실패", e)
                state = State.Failed(e.message ?: e.toString())
                emit()
            } finally {
                synchronized(this) { starting = false }
            }
        }, "engine-start").start()
    }

    fun stop() {
        synchronized(this) {
            restarts = Int.MAX_VALUE / 2
            runCatching { stdin?.close() }
            process?.destroy()
            process = null
            stdin = null
        }
    }

    private fun launch(ctx: Context) {
        val native = File(ctx.applicationInfo.nativeLibraryDir)
        val exe = File(native, "libsoundbox.so")
        if (!exe.exists()) throw IllegalStateException("앱 안에 엔진이 없어요. 앱을 다시 설치해 주세요.")
        val base = File(ctx.noBackupFilesDir, "youtubedl-android")
        val packages = File(base, "packages")
        val python = File(packages, "python")
        val ffmpeg = File(packages, "ffmpeg")
        val aria = File(packages, "aria2c")
        val data = File(ctx.filesDir, "library").apply { mkdirs() }
        val stateDir = File(ctx.filesDir, "state").apply { mkdirs() }
        val songs = songsDir(ctx)

        val pb = ProcessBuilder(
            exe.absolutePath, "-android",
            "-port", PREFERRED_PORT.toString(),
            "-data", data.absolutePath,
            "-songs", songs.absolutePath,
        )
        pb.environment().apply {
            put("LD_LIBRARY_PATH", "${python.absolutePath}/usr/lib:${ffmpeg.absolutePath}/usr/lib:${aria.absolutePath}/usr/lib")
            put("SSL_CERT_FILE", "${python.absolutePath}/usr/etc/tls/cert.pem")
            put("PYTHONHOME", "${python.absolutePath}/usr")
            put("HOME", "${python.absolutePath}/usr")
            put("TMPDIR", ctx.cacheDir.absolutePath)
            put("PATH", (System.getenv("PATH") ?: "/system/bin") + ":" + native.absolutePath)
            put("NS_PYTHON", File(native, "libpython.so").absolutePath)
            put("NS_YTDLP", File(File(base, "yt-dlp"), "yt-dlp").absolutePath)
            put("NS_FFMPEG", File(native, "libffmpeg.so").absolutePath)
            put("NS_QJS", File(native, "libqjs.so").absolutePath)
            put("NS_TOKEN", token)
            put("NS_STATE", stateDir.absolutePath)
        }
        val p = pb.start()
        synchronized(this) {
            process = p
            stdin = p.outputStream
            startedAt = SystemClock.elapsedRealtime()
        }
        Thread({ readOut(ctx.applicationContext, p) }, "engine-out").start()
        Thread({ runCatching { p.errorStream.bufferedReader().forEachLine { Log.w(TAG, it) } } }, "engine-err").start()
        Thread({ onExit(ctx.applicationContext, p, p.waitFor()) }, "engine-wait").start()
    }

    private fun readOut(ctx: Context, p: Process) {
        runCatching {
            p.inputStream.bufferedReader().forEachLine { line ->
                val sp = line.indexOf(' ')
                val kind = if (sp > 0) line.substring(0, sp) else line
                val value = if (sp > 0) line.substring(sp + 1).trim() else ""
                when (kind) {
                    "NSREADY" -> {
                        state = State.Ready(value.toIntOrNull() ?: PREFERRED_PORT)
                        emit()
                    }
                    "NSSCAN" -> MediaScannerConnection.scanFile(ctx, arrayOf(value), null, null)
                    "NSBUSY" -> {
                        busy = value.toIntOrNull() ?: 0
                        onBusy?.invoke(busy)
                    }
                    else -> Log.i(TAG, line)
                }
            }
        }
    }

    private fun onExit(ctx: Context, p: Process, code: Int) {
        val again: Boolean
        synchronized(this) {
            if (process !== p) return
            process = null
            stdin = null
            // 1분 넘게 잘 돌다 멈췄으면 횟수를 새로 센다.
            if (SystemClock.elapsedRealtime() - startedAt > 60_000) restarts = 0
            again = restarts < 3
            if (again) restarts++
        }
        Log.w(TAG, "엔진이 끝났어요: $code")
        busy = 0
        onBusy?.invoke(0)
        if (again) {
            start(ctx)
        } else {
            state = State.Failed("엔진이 멈췄어요 (코드 $code)")
            emit()
        }
    }

    /** 노래 폴더: 음악 > 사운드박스. 쓸 수 없는 휴대폰이면 앱 전용 음악 폴더. */
    fun songsDir(ctx: Context): File {
        Prefs.songsDir(ctx)?.let { saved -> return File(saved).apply { mkdirs() } }
        return chooseSongsDir(ctx).also { Prefs.setSongsDir(ctx, it.absolutePath) }
    }

    private fun chooseSongsDir(ctx: Context): File {
        @Suppress("DEPRECATION")
        val pub = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "사운드박스")
        if (writable(pub)) return pub
        val own = File(ctx.getExternalFilesDir(Environment.DIRECTORY_MUSIC) ?: ctx.filesDir, "사운드박스")
        own.mkdirs()
        return own
    }

    private fun writable(dir: File): Boolean = try {
        dir.mkdirs()
        val probe = File(dir, "soundbox-probe.mp3")
        val ok = probe.exists() || probe.createNewFile()
        probe.delete()
        ok
    } catch (e: Exception) {
        false
    }
}
