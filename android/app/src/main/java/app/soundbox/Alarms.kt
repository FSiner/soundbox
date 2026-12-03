package app.soundbox

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * 기상 알람: 알람 목록과 다음 시각은 화면(sleep.tsx)이 정하고, 앱은 「가장 먼저 울릴 시각」 하나만 휴대폰 알람 시계에 맡긴다.
 * 시각이 되면 AlarmReceiver 가 잠금화면 위로 앱을 열고(전체 화면 알림), 화면이 그 시각을 보고 알람을 울린다.
 * 휴대폰을 껐다 켜면 맡겨 둔 시각이 지워지므로 다시 맡긴다.
 */
object Alarms {
    private const val TAG = "SoundboxAlarm"
    private const val PREFS = "alarm"
    const val CHANNEL = "alarm"
    const val NOTE_ID = 7
    const val ACTION_FIRE = "app.soundbox.ALARM_FIRE"

    fun set(ctx: Context, at: Long, label: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("at", at).putString("label", label).apply()
        schedule(ctx)
    }

    fun schedule(ctx: Context) {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val at = p.getLong("at", 0)
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val fire = fireIntent(ctx)
        am.cancel(fire)
        if (at <= System.currentTimeMillis()) return
        runCatching {
            val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
            if (exact) {
                // 상태 표시줄에 알람 표시가 뜨고, 절전 중에도 제시각에 깨운다.
                am.setAlarmClock(AlarmManager.AlarmClockInfo(at, openIntent(ctx, 41)), fire)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire)
            }
        }.onFailure { Log.w(TAG, "알람을 맡기지 못했어요", it) }
    }

    private fun fireIntent(ctx: Context): PendingIntent =
        PendingIntent.getBroadcast(
            ctx, 40, Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_FIRE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    fun openIntent(ctx: Context, code: Int): PendingIntent =
        PendingIntent.getActivity(
            ctx, code,
            Intent(ctx, MainActivity::class.java).setAction(MainActivity.ACTION_ALARM)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    @SuppressLint("MissingPermission")
    fun ring(ctx: Context) {
        val label = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("label", "").orEmpty().ifEmpty { "기상 알람" }
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // 소리는 앱 화면이 낸다(노래·알람음). 알림 자체는 조용히 화면만 켠다.
            val ch = NotificationChannel(CHANNEL, ctx.getString(R.string.channel_alarm), NotificationManager.IMPORTANCE_HIGH)
            ch.setSound(null, null)
            ch.setBypassDnd(true)
            nm.createNotificationChannel(ch)
        }
        val open = openIntent(ctx, 42)
        val note = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_note)
            .setContentTitle(label)
            .setContentText("눌러서 알람 끄기")
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(open)
            .setFullScreenIntent(open, true)
            .setOngoing(true)
            .setTimeoutAfter(30 * 60_000L)
            .setColor(0xFF1D2B36.toInt())
            .build()
        runCatching { NotificationManagerCompat.from(ctx).notify(NOTE_ID, note) }
        // 앱이 앞에 있거나 허용된 휴대폰이면 바로 연다. 막히면 위 전체 화면 알림이 연다.
        runCatching {
            ctx.startActivity(
                Intent(ctx, MainActivity::class.java).setAction(MainActivity.ACTION_ALARM)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            )
        }
    }

    fun clearNotice(ctx: Context) {
        runCatching { NotificationManagerCompat.from(ctx).cancel(NOTE_ID) }
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            Alarms.ACTION_FIRE -> Alarms.ring(ctx)
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED ->
                Alarms.schedule(ctx)
        }
    }
}
