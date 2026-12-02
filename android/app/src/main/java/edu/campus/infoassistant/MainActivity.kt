package edu.campus.infoassistant

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.webkit.JavascriptInterface
import android.view.WindowManager
import android.widget.EditText
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

class MainActivity : Activity() {
    private lateinit var browser: WebView
    private lateinit var analysis: AnalysisBridge
    private lateinit var vault: Vault
    @Volatile private var shared: String? = null

    @Volatile private var reviewPreview: String? = null
    inner class Device {
        @JavascriptInterface fun takeReviewPreview():String? = synchronized(this@MainActivity){
            val text=reviewPreview
            reviewPreview=null
            text
        }
        @JavascriptInterface fun guardStatus(english:Boolean):String {
            val config=android.content.res.Configuration(resources.configuration)
            config.setLocale(if(english)java.util.Locale.ENGLISH else java.util.Locale.SIMPLIFIED_CHINESE)
            val ui=createConfigurationContext(config)
            val prefs=Guard.prefs(this@MainActivity)
            val source=prefs.getString("source",null) ?: return ui.getString(R.string.guard_off)
            val name=runCatching{packageManager.getApplicationLabel(packageManager.getApplicationInfo(source,0)).toString()}.getOrDefault(source)
            val active=Guard.access(this@MainActivity)&&Guard.canNotify(this@MainActivity)
            val state=ui.getString(if(active)R.string.guard_active else R.string.guard_paused)
            val ai=if(active && prefs.getString("aiSource",null)==source) GuardAi.statusLabel(ui) else ""
            return listOf(state+" · "+name,ui.getString(Guard.lastStatus),ai).filter{it.isNotEmpty()}.joinToString(" · ")
        }

        @JavascriptInterface fun customInfo(): String? = CustomProvider.read(vault)?.info()?.toString()
        @JavascriptInterface fun hasGateway(): Boolean = BuildConfig.ANALYSIS_ORIGIN.isNotEmpty()

        @JavascriptInterface fun takeShared(): String? = synchronized(this@MainActivity) {
            val value = shared
            shared = null
            value
        }
        @JavascriptInterface fun readHistory(): String? = vault.get("history")
        @JavascriptInterface fun writeHistory(value: String) = vault.put("history",value)
        @JavascriptInterface fun openMail(english:Boolean) = runOnUiThread { startActivity(Intent(this@MainActivity,MailSettings::class.java).putExtra("english",english)) }
        @JavascriptInterface fun mailConnected():Boolean = Outlook.connected(this@MainActivity)
        @JavascriptInterface fun openGuard() = runOnUiThread { startActivity(Intent(this@MainActivity,GuardSettings::class.java)) }
        @JavascriptInterface fun clearLocal() { Outlook.disconnect(this@MainActivity);getSharedPreferences("mail-ui",0).edit().clear().apply();vault.clear(); runOnUiThread { Guard.stop(this@MainActivity);Guard.prefs(this@MainActivity).edit().clear().apply() } }
        @JavascriptInterface fun removeCredential(provider: String) {
            if (provider in listOf("openai","gemini","cloud","custom")) {
                vault.remove(provider)
                if(provider=="custom")runOnUiThread {GuardAi.disable(this@MainActivity)}
                runOnUiThread { browser.evaluateJavascript("window.dispatchEvent(new Event('providerChanged'))", null) }
            }
        }
        @JavascriptInterface fun editCredential(provider: String, english: Boolean) {
            if (provider == "custom") {
                runOnUiThread { editCustomProvider(this@MainActivity, vault, english) {
                    GuardAi.disable(this@MainActivity)
                    browser.evaluateJavascript("window.dispatchEvent(new Event('providerChanged'))", null)
                } }
                return
            }
            if (provider !in listOf("openai","gemini","cloud")) return
            runOnUiThread {
                val field = EditText(this@MainActivity).apply {
                    inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
                    importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
                }
                val dialog = AlertDialog.Builder(this@MainActivity)
                    .setTitle(if (english) "Credential · $provider" else "凭据 · $provider")
                    .setView(field).setNegativeButton(android.R.string.cancel,null)
                    .setPositiveButton(android.R.string.ok) { _,_ ->
                        val key = field.text.toString().trim()
                        if(key.isNotEmpty() && runCatching { vault.put(provider,key) }.isFailure)
                            android.widget.Toast.makeText(this@MainActivity,if(english) "Save failed" else "保存失败",0).show()
                        field.text.clear()
                    }.create()
                dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                dialog.show()
            }
        }
    }
    private fun receiveShare(incoming: Intent?) {
        if(incoming?.action=="review-preview"){
            Guard.expire(this)
            val preview=Guard.alerts[incoming.data?.schemeSpecificPart]?.preview
            if(preview!=null && Guard.access(this) && Guard.prefs(this).contains("source")){
                reviewPreview=preview
                if(::browser.isInitialized)browser.evaluateJavascript("window.dispatchEvent(new Event('incomingShare'))",null)
            }
            incoming.data=null
            return
        }
        if(incoming?.action != Intent.ACTION_SEND || incoming.type != "text/plain") return
        shared = incoming.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
        incoming.removeExtra(Intent.EXTRA_TEXT)
        if(::browser.isInitialized) browser.evaluateJavascript("window.dispatchEvent(new Event('incomingShare'))", null)
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receiveShare(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        vault = Vault(this)
        receiveShare(intent)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        browser = WebView(this)
        WebView.setWebContentsDebuggingEnabled(false)
        browser.webChromeClient = object : android.webkit.WebChromeClient() {
            override fun onConsoleMessage(message: android.webkit.ConsoleMessage): Boolean = true
        }
        browser.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
        browser.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val response = loader.shouldInterceptRequest(request.url)
                    ?: return WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
                // Older platform MIME tables do not recognise ES modules.
                if (request.url.path?.endsWith(".mjs") == true) response.mimeType = "text/javascript"
                return response
            }
        }
        browser.addJavascriptInterface(Device(),"CampusDevice")
        analysis = AnalysisBridge(browser,vault)
        analysis.attach()
        setContentView(browser)
        browser.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }

    override fun onDestroy() {
        analysis.close()
        super.onDestroy()
    }

    @Deprecated("Handles the back button for the WebView")
    override fun onBackPressed() {
        browser.evaluateJavascript(
            "(() => { const b = document.querySelector('dialog[open] [data-action=dismiss]'); if (b) b.click(); return !!b; })()"
        ) { handled ->
            if (handled != "true") {
                if (browser.canGoBack()) browser.goBack() else finish()
            }
        }
    }
}
