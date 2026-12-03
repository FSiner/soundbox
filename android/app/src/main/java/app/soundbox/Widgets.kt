package app.soundbox

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.util.Log
import android.view.View
import android.widget.RemoteViews

/** 홈 화면 위젯 두 가지: 판이 도는 턴테이블과 무난한 한 줄짜리. 모양은 사용자가 위젯 목록에서 고른다. */
class TurntableWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = Widgets.update(ctx, force = true)
}

class ClassicWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = Widgets.update(ctx, force = true)
}

object Widgets {
    private const val TAG = "SoundboxWidget"

    // 같은 그림을 매번 다시 깎지 않는다.
    private var roundFor: Bitmap? = null
    private var round: Bitmap? = null
    private var circle: Bitmap? = null
    private var lastKey = ""

    /** 지금 곡·재생 상태·표지로 모든 위젯을 다시 그린다. 재생 상태는 EngineService 가 들고 있다. */
    fun update(ctx: Context, force: Boolean = false) {
        val art = EngineService.currentArt
        runCatching {
            val mgr = AppWidgetManager.getInstance(ctx)
            val tt = mgr.getAppWidgetIds(ComponentName(ctx, TurntableWidget::class.java))
            val cl = mgr.getAppWidgetIds(ComponentName(ctx, ClassicWidget::class.java))
            if (tt.isEmpty() && cl.isEmpty()) return
            val m = EngineService.media
            val hasTrack = m.state != "none" && m.title.isNotEmpty()
            val playing = m.state == "playing"
            val live = EngineService.actionSink != null
            // 재생 위치만 바뀐 알림으로는 다시 그리지 않는다.
            val key = "${m.title}|${m.artist}|$playing|$hasTrack|$live|${System.identityHashCode(art)}"
            if (!force && key == lastKey) return
            lastKey = key
            if (art !== roundFor) {
                roundFor = art
                round = art?.let { shape(it, 160, false) }
                circle = art?.let { shape(it, 120, true) }
            }
            // 앱이 떠 있으면 단추가 바로 재생기를 움직이고, 닫혀 있으면 앱을 열면서 그 동작을 한다.
            for (id in tt) mgr.updateAppWidget(id, build(ctx, R.layout.widget_turntable, m, hasTrack, playing, live, true))
            for (id in cl) mgr.updateAppWidget(id, build(ctx, R.layout.widget_classic, m, hasTrack, playing, live, false))
        }.onFailure { Log.w(TAG, "위젯을 그리지 못했어요", it) }
    }

    private fun build(ctx: Context, layout: Int, m: EngineService.Media, hasTrack: Boolean, playing: Boolean, live: Boolean, turntable: Boolean): RemoteViews {
        val v = RemoteViews(ctx.packageName, layout)
        v.setTextViewText(R.id.w_title, if (hasTrack) m.title else ctx.getString(R.string.widget_idle))
        v.setTextViewText(R.id.w_artist, if (hasTrack) m.artist.ifEmpty { m.album } else ctx.getString(R.string.widget_idle_sub))
        v.setImageViewResource(R.id.w_play, if (playing) R.drawable.ic_pause_dark else R.drawable.ic_play_dark)
        v.setContentDescription(R.id.w_play, if (playing) "일시정지" else "재생")
        if (turntable) {
            v.setViewVisibility(R.id.tt_spin, if (playing) View.VISIBLE else View.GONE)
            v.setViewVisibility(R.id.tt_still, if (playing) View.GONE else View.VISIBLE)
            v.setImageViewResource(R.id.tt_arm, if (playing) R.drawable.tonearm_down else R.drawable.tonearm_up)
            val c = circle
            if (hasTrack && c != null) v.setImageViewBitmap(R.id.tt_label, c) else v.setImageViewResource(R.id.tt_label, R.drawable.tt_label_blank)
            v.setOnClickPendingIntent(R.id.w_deck, act(ctx, if (playing) "pause" else "play", live, 13))
        } else {
            val r = round
            if (hasTrack && r != null) {
                v.setImageViewBitmap(R.id.w_cover, r)
                v.setViewPadding(R.id.w_cover, 0, 0, 0, 0)
            } else {
                v.setImageViewResource(R.id.w_cover, R.drawable.ic_note)
                val p = (14 * ctx.resources.displayMetrics.density).toInt()
                v.setViewPadding(R.id.w_cover, p, p, p, p)
            }
        }
        v.setOnClickPendingIntent(R.id.w_root, openApp(ctx))
        v.setOnClickPendingIntent(R.id.w_prev, act(ctx, "previoustrack", live, 10))
        v.setOnClickPendingIntent(R.id.w_play, act(ctx, if (playing) "pause" else "play", live, 11))
        v.setOnClickPendingIntent(R.id.w_next, act(ctx, "nexttrack", live, 12))
        return v
    }

    private fun act(ctx: Context, name: String, live: Boolean, code: Int): PendingIntent =
        if (live) {
            PendingIntent.getService(
                ctx, code, Intent(ctx, EngineService::class.java).setAction(name),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        } else {
            PendingIntent.getActivity(
                ctx, code + 20,
                Intent(ctx, MainActivity::class.java).setAction(MainActivity.ACTION_MEDIA).putExtra("media", name)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        }

    private fun openApp(ctx: Context): PendingIntent =
        PendingIntent.getActivity(
            ctx, 30, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    /** 표지를 가운데에서 정사각형으로 잘라 둥근 모서리(또는 동그라미)로 깎는다. */
    private fun shape(src: Bitmap, size: Int, oval: Boolean): Bitmap {
        val side = minOf(src.width, src.height)
        val sq = Bitmap.createBitmap(src, (src.width - side) / 2, (src.height - side) / 2, side, side)
        val scaled = Bitmap.createScaledBitmap(sq, size, size, true)
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP) }
        val c = Canvas(out)
        val r = RectF(0f, 0f, size.toFloat(), size.toFloat())
        if (oval) c.drawOval(r, p) else c.drawRoundRect(r, size * 0.16f, size * 0.16f, p)
        return out
    }
}
