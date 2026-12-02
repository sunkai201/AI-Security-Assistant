package edu.campus.infoassistant

import android.content.Intent
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class ShareFlowTest {
    private fun evaluate(scenario: ActivityScenario<MainActivity>, js:String):String {
        val values=ArrayBlockingQueue<String>(1)
        scenario.onActivity {
            val root=it.findViewById<ViewGroup>(android.R.id.content)
            (root.getChildAt(0) as WebView).evaluateJavascript(js){v->values.offer(v)}
        }
        return values.poll(5,TimeUnit.SECONDS) ?: error("WebView did not respond")
    }
    @Test fun sharedTextIsEditableAndDoesNotAutomaticallyAnalyse() {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val intent=Intent(context,MainActivity::class.java).apply{
            action=Intent.ACTION_SEND
            type="text/plain"
            putExtra(Intent.EXTRA_TEXT,"Fictional reading event at 17:00.")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        ActivityScenario.launch<MainActivity>(intent).use{scenario ->
            val end=System.currentTimeMillis()+15000
            var imported=false
            while(!imported && System.currentTimeMillis()<end){
                imported=evaluate(scenario,"document.getElementById('text')?.value === 'Fictional reading event at 17:00.'")=="true"
                if(!imported)Thread.sleep(150)
            }
            assertTrue("Shared selection should populate the draft",imported)
            assertEquals("false",evaluate(scenario,"!!document.querySelector('[data-facts]')"))
            evaluate(scenario,"document.querySelector('[data-action=analyse]').click()")
            assertEquals("true",evaluate(scenario,"document.querySelector('[data-facts]').innerText.includes('17:00')"))
        }
    }
    @Test fun usbGatewayAnalysesFictionalNotice() {
        org.junit.Assume.assumeTrue(InstrumentationRegistry.getArguments().getString("gatewayFixture")=="true")
        val ctx=InstrumentationRegistry.getInstrumentation().targetContext
        ActivityScenario.launch<MainActivity>(Intent(ctx,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)).use{scenario ->
            fun awaitNode(js:String){
                val end=System.currentTimeMillis()+15000
                while(System.currentTimeMillis()<end){if(evaluate(scenario,js)=="true")return;Thread.sleep(100)}
                error("Expected screen did not appear")
            }
            awaitNode("!!document.querySelector('[data-i]')")
            evaluate(scenario,"document.querySelector('[data-i=\"1\"]').click()")
            evaluate(scenario,"document.querySelector('[data-action=onlineMode]').click()")
            evaluate(scenario,"document.querySelector('[data-action=analyse]').click()")
            awaitNode("!!document.querySelector('.verdict .noClear')")
            assertEquals("true",evaluate(scenario,"document.querySelector('main').innerText.includes('17:00')"))
        }
    }
}
