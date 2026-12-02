package app.soundbox

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject

/**
 * 앱 화면: 엔진이 내주는 사운드박스 화면을 WebView 하나로 꽉 채운다.
 * 위·아래 시스템 바 자리는 화면 색(바탕·재생 바)으로 칠한 띠를 깔고, 그 사이에 WebView 를 둔다.
 * 유튜브 앱에서 「공유」로 들어온 링크는 들고 있다가 화면이 꺼내 가게 한다(ShareSheet).
 */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private lateinit var topBar: View
    private lateinit var bottomBar: View
    private lateinit var cover: LinearLayout
    private lateinit var coverText: TextView
    private lateinit var coverSpin: ProgressBar
    private lateinit var retry: Button

    private var loadedPort = 0
    private var pageReady = false

    @Volatile
    private var pendingShare = ""

    private val engineListener: () -> Unit = { runOnUiThread { onEngine() } }

    private val askStorage = registerForActivityResult(ActivityResultContracts.RequestPermission()) { startEngine() }
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        buildViews()
        takeShare(intent)

        EngineService.actionSink = { action, arg ->
            val js = if (action == "seekto") "window.nsMediaAction&&nsMediaAction('seekto',$arg)" else "window.nsMediaAction&&nsMediaAction('$action')"
            if (::web.isInitialized) web.evaluateJavascript(js, null)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // 열린 창(대화상자)이 있으면 화면이 먼저 닫는다. 없으면 이전 페이지, 맨 처음이면 앱을 뒤로 보낸다(소리는 계속).
                web.evaluateJavascript("(function(){var e=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});var d=document.querySelector('[role=dialog]');if(d){(document.activeElement||document.body).dispatchEvent(e);return true}return false})()") { closed ->
                    if (closed == "true") return@evaluateJavascript
                    if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
                }
            }
        })

        Engine.addListener(engineListener)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        // Android 10 이하는 음악 폴더에 쓰려면 저장 권한이 필요하다. 노래 폴더를 정하기 전에 먼저 묻는다.
        if (Build.VERSION.SDK_INT <= 29 && !Prefs.songsDirChosen(this) &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED
        ) {
            askStorage.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        } else {
            startEngine()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (takeShare(intent) && pageReady) {
            web.evaluateJavascript("window.dispatchEvent(new Event('ns:shared'))", null)
        }
    }

    override fun onDestroy() {
        Engine.removeListener(engineListener)
        if (EngineService.actionSink != null) EngineService.actionSink = null
        if (::web.isInitialized) {
            (web.parent as? ViewGroup)?.removeView(web)
            web.destroy()
        }
        super.onDestroy()
    }

    private fun startEngine() {
        EngineService.start(this)
        Engine.start(this)
        onEngine()
    }

    private fun takeShare(i: Intent?): Boolean {
        if (i?.action != Intent.ACTION_SEND) return false
        val text = listOfNotNull(i.getStringExtra(Intent.EXTRA_TEXT), i.getStringExtra(Intent.EXTRA_SUBJECT)).joinToString(" ")
        val link = Regex("https?://\\S+").find(text)?.value ?: text.trim()
        if (link.isEmpty()) return false
        pendingShare = link
        i.action = Intent.ACTION_MAIN
        return true
    }

    private fun onEngine() {
        when (val s = Engine.state) {
            is Engine.State.Starting -> showCover("사운드박스를 준비하고 있어요…", spinning = true)
            is Engine.State.Failed -> showCover("시작하지 못했어요.\n${s.message}", spinning = false)
            is Engine.State.Ready -> if (loadedPort != s.port) load(s.port) else hideCover()
        }
    }

    private fun load(port: Int) {
        loadedPort = port
        pageReady = false
        val origin = "http://127.0.0.1:$port"
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setCookie(origin, "ns_token=${Engine.token}; Path=/; SameSite=Strict")
            flush()
        }
        web.loadUrl("$origin/")
    }

    // ---- 화면 짜기 ----

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildViews() {
        val deck = Color.parseColor("#1D2B36")
        val root = FrameLayout(this).apply { setBackgroundColor(deck) }
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        topBar = View(this).apply { setBackgroundColor(Color.parseColor("#E9EDF0")) }
        bottomBar = View(this).apply { setBackgroundColor(deck) }
        web = WebView(this)
        column.addView(topBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
        column.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        column.addView(bottomBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
        root.addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        cover = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(deck)
            isClickable = true
            val pad = dp(32)
            setPadding(pad, pad, pad, pad)
        }
        coverSpin = ProgressBar(this).apply { isIndeterminate = true }
        coverText = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 16f
            gravity = Gravity.CENTER
            setLineSpacing(0f, 1.4f)
            setPadding(0, dp(16), 0, dp(16))
        }
        retry = Button(this).apply {
            text = "다시 시도"
            setTextColor(Color.parseColor("#1D2B36"))
            typeface = Typeface.DEFAULT_BOLD
            setBackgroundColor(Color.parseColor("#E2B65A"))
            setOnClickListener { Engine.start(this@MainActivity, manual = true) }
        }
        cover.addView(coverSpin)
        cover.addView(coverText)
        cover.addView(retry, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(48)))
        root.addView(cover, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            topBar.layoutParams = topBar.layoutParams.apply { height = bars.top }
            bottomBar.layoutParams = bottomBar.layoutParams.apply { height = maxOf(bars.bottom, ime.bottom) }
            column.setPadding(bars.left, 0, bars.right, 0)
            insets
        }
        setBars(Color.parseColor("#E9EDF0"), deck, true)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            textZoom = 100
        }
        web.setBackgroundColor(Color.parseColor("#E9EDF0"))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // 화면이 꺼지거나 다른 앱을 볼 때도 재생기가 멈추지 않게, 화면 부분을 중요하게 둔다.
            web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }
        web.addJavascriptInterface(Bridge(), "SoundboxAndroid")
        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                Log.i("SoundboxWeb", "${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                return true
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val u = req.url
                if (u.host == "127.0.0.1" && u.port == loadedPort) return false
                openOutside(u.toString())
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageReady = true
                hideCover()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // 화면 부분이 메모리 부족 등으로 꺼졌다. 앱 전체가 죽지 않게 화면만 새로 연다.
                Log.w("SoundboxWeb", "렌더러 종료 (crash=${detail.didCrash()})")
                recreate()
                return true
            }
        }
    }

    private fun showCover(text: String, spinning: Boolean) {
        cover.visibility = View.VISIBLE
        coverText.text = text
        coverSpin.visibility = if (spinning) View.VISIBLE else View.GONE
        retry.visibility = if (spinning) View.GONE else View.VISIBLE
    }

    private fun hideCover() {
        if (cover.visibility == View.GONE) return
        cover.animate().alpha(0f).setDuration(180).withEndAction {
            cover.visibility = View.GONE
            cover.alpha = 1f
        }.start()
    }

    private fun setBars(top: Int, bottom: Int, topLight: Boolean) {
        topBar.setBackgroundColor(top)
        bottomBar.setBackgroundColor(bottom)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = topLight
            isAppearanceLightNavigationBars = false
        }
    }

    private fun openOutside(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            Log.w("Soundbox", "열 앱이 없어요: $url")
        }
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    /** 화면 쪽 window.SoundboxAndroid. 자바스크립트 스레드에서 불리므로 화면 작업은 메인 스레드로 넘긴다. */
    inner class Bridge {
        @JavascriptInterface
        fun media(json: String) = EngineService.onMedia(applicationContext, json)

        @JavascriptInterface
        fun takeShared(): String {
            val s = pendingShare
            pendingShare = ""
            return s
        }

        @JavascriptInterface
        fun setBars(top: String, bottom: String, topLight: Boolean) {
            val t = runCatching { Color.parseColor(top) }.getOrNull() ?: return
            val b = runCatching { Color.parseColor(bottom) }.getOrNull() ?: return
            runOnUiThread { this@MainActivity.setBars(t, b, topLight) }
        }

        @JavascriptInterface
        fun openExternal(url: String) {
            if (url.startsWith("https://") || url.startsWith("http://")) runOnUiThread { openOutside(url) }
        }

        @JavascriptInterface
        fun info(): String = JSONObject().put("sdk", Build.VERSION.SDK_INT).put("model", Build.MODEL).toString()
    }
}
