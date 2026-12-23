package com.rockport.mostwanted

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.Surface
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.IOException
import kotlin.math.max
import kotlin.math.min

class MainActivity : Activity(), SensorEventListener {

    private lateinit var webView: WebView
    private var sensorManager: SensorManager? = null
    private var accelerometer: Sensor? = null
    private var tiltEnabled: Boolean = false
    private var lastTiltDispatchMs: Long = 0L

    companion object {
        private const val VIRTUAL_HOST = "appassets.rockport.local"
        private const val START_URL = "https://$VIRTUAL_HOST/index.html"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = true
                mediaPlaybackRequiresUserGesture = false
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.host != VIRTUAL_HOST) return null
                    val rawPath = (uri.path ?: "/index.html").trimStart('/')
                    val assetPath = if (rawPath.isEmpty()) "www/index.html" else "www/$rawPath"
                    return try {
                        val stream = assets.open(assetPath)
                        val mime = guessMimeType(assetPath)
                        val headers = mapOf(
                            "Access-Control-Allow-Origin" to "*",
                            "Cache-Control" to "public, max-age=86400"
                        )
                        WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
                    } catch (_: IOException) {
                        WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean = true
            }

            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
        }

        setContentView(webView)
        enterImmersiveMode()
        webView.loadUrl(START_URL)
    }

    private fun guessMimeType(path: String): String {
        val lower = path.lowercase()
        return when {
            lower.endsWith(".html") -> "text/html"
            lower.endsWith(".css") -> "text/css"
            lower.endsWith(".js") -> "application/javascript"
            lower.endsWith(".json") -> "application/json"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".wav") -> "audio/wav"
            lower.endsWith(".ogg") -> "audio/ogg"
            lower.endsWith(".mp3") -> "audio/mpeg"
            else -> "application/octet-stream"
        }
    }

    private fun enterImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                )
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enterImmersiveMode()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        registerTiltListenerIfNeeded()
        enterImmersiveMode()
    }

    override fun onPause() {
        super.onPause()
        sensorManager?.unregisterListener(this)
        webView.onPause()
        webView.evaluateJavascript("if (window.MW_ON_PAUSE) window.MW_ON_PAUSE();", null)
    }

    override fun onDestroy() {
        sensorManager?.unregisterListener(this)
        webView.destroy()
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        webView.evaluateJavascript(
            "(function(){ return window.MW_ON_BACK ? window.MW_ON_BACK() : false; })()"
        ) { result ->
            if (result != "true") {
                runOnUiThread { finish() }
            }
        }
    }

    private fun registerTiltListenerIfNeeded() {
        if (tiltEnabled && accelerometer != null) {
            sensorManager?.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_GAME)
        }
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (!tiltEnabled || event == null || event.sensor.type != Sensor.TYPE_ACCELEROMETER) return
        val now = System.currentTimeMillis()
        if (now - lastTiltDispatchMs < 16L) return
        lastTiltDispatchMs = now

        val rotation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display?.rotation ?: Surface.ROTATION_90
        } else {
            @Suppress("DEPRECATION")
            windowManager.defaultDisplay.rotation
        }

        val rawTilt = when (rotation) {
            Surface.ROTATION_270 -> -event.values[1]
            else -> event.values[1]
        }
        val normalized = max(-1f, min(1f, rawTilt / 4.6f))
        val js = "if (window.MW_ON_TILT) window.MW_ON_TILT($normalized);"
        runOnUiThread {
            webView.evaluateJavascript(js, null)
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    private fun triggerHaptic(durationMs: Int, amplitude: Int) {
        val safeDuration = max(8, min(500, durationMs)).toLong()
        val safeAmp = max(1, min(255, amplitude))
        try {
            val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (vibrator?.hasVibrator() == true) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(safeDuration, safeAmp))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(safeDuration)
                }
            }
        } catch (_: Throwable) {}
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun isAndroid(): Boolean = true

        @JavascriptInterface
        fun hasHighResPacks(): Boolean {
            return try {
                assets.list("www/packs")?.isNotEmpty() == true
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun vibrate(durationMs: Int, amplitude: Int) {
            triggerHaptic(durationMs, amplitude)
        }

        @JavascriptInterface
        fun setTiltEnabled(enabled: Boolean) {
            runOnUiThread {
                tiltEnabled = enabled
                sensorManager?.unregisterListener(this@MainActivity)
                if (enabled) registerTiltListenerIfNeeded()
            }
        }

        @JavascriptInterface
        fun saveData(key: String, value: String) {
            val prefs = getSharedPreferences("mw_rockport_save", Context.MODE_PRIVATE)
            prefs.edit().putString(key, value).apply()
        }

        @JavascriptInterface
        fun loadData(key: String): String {
            val prefs = getSharedPreferences("mw_rockport_save", Context.MODE_PRIVATE)
            return prefs.getString(key, "") ?: ""
        }
    }
}
