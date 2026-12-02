package app.soundbox

import android.content.Context

/** 앱이 기억해 두는 작은 값. 노래 폴더는 한 번 정하면 바꾸지 않는다(바뀌면 받아 둔 곡이 「파일 없음」이 된다). */
object Prefs {
    private const val FILE = "soundbox"
    private const val SONGS_DIR = "songsDir"

    fun songsDir(ctx: Context): String? = ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(SONGS_DIR, null)

    fun songsDirChosen(ctx: Context) = songsDir(ctx) != null

    fun setSongsDir(ctx: Context, path: String) {
        ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(SONGS_DIR, path).apply()
    }
}
