package edu.campus.infoassistant

import android.webkit.WebView
import android.view.ViewGroup
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ProviderBoundaryTest {
    @Test fun fixedDestinationsReceiveOnlyTheirOwnCredential() {
        val inst=InstrumentationRegistry.getInstrumentation()
        val vault=Vault(inst.targetContext,"provider-test")
        val received=LinkedBlockingQueue<Pair<String,String?>>()
        val names=listOf("openai","gemini","cloud","custom")
        val scenario=ActivityScenario.launch(MainActivity::class.java)
        lateinit var view:WebView
        lateinit var bridge:AnalysisBridge
        try {
            for(name in names)vault.put(name,"fictional-"+name)
            vault.put("custom", """{"base":"https://fictional.example/v1","model":"demo","key":"fictional-custom"}""")
            scenario.onActivity { activity ->
                view=WebView(activity)
                activity.findViewById<ViewGroup>(android.R.id.content).addView(view,1,1)
                view.settings.javaScriptEnabled=true
                bridge=AnalysisBridge(view,vault){ url ->
                    object:HttpURLConnection(url) {
                        override fun connect(){}
                        override fun disconnect(){}
                        override fun usingProxy()=false
                        override fun getOutputStream()=ByteArrayOutputStream()
                        override fun getResponseCode():Int {
                            received.offer(url.toString() to getRequestProperty("Authorization"))
                            return 200
                        }
                        override fun getInputStream()=ByteArrayInputStream("{}".toByteArray())
                    }
                }
                bridge.attach()
                val script = """<script>
                    let names=['openai','gemini','cloud','custom'];
                    function next(){let p=names.shift();if(p)campusAnalysis.postMessage(JSON.stringify({id:p,provider:p,payload:{}}));}
                    campusAnalysis.onmessage=next;next();
                    </script>"""
                view.loadDataWithBaseURL("https://appassets.androidplatform.net/assets/index.html",script,"text/html","UTF-8",null)
            }
            val destinations=listOf("https://api.openai.com/v1/chat/completions",
                "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                BuildConfig.ANALYSIS_ORIGIN+"/api/v1/analyses","https://fictional.example/v1/chat/completions")
            for(i in names.indices){
                val seen=received.poll(15,TimeUnit.SECONDS)
                assertEquals(destinations[i] to "Bearer fictional-"+names[i],seen)
            }
        }finally{
            vault.clear()
            inst.runOnMainSync{bridge.close();(view.parent as? ViewGroup)?.removeView(view);view.destroy()}
            scenario.close()
        }
    }
}
