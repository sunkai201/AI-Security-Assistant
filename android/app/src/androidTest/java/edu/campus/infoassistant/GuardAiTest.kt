package edu.campus.infoassistant

import android.content.Context
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class GuardAiTest {
    private val inst=InstrumentationRegistry.getInstrumentation()
    private val app:Context get()=inst.targetContext
    private fun shell(cmd:String)=ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(cmd)).bufferedReader().use{it.readText()}
    @Test fun permissionMaskQuotaPauseAndFailure(){
        val source="com.android.shell"
        val component=app.packageName+"/edu.campus.infoassistant.GuardListener"
        shell("pm grant "+app.packageName+" android.permission.POST_NOTIFICATIONS")
        shell("cmd notification allow_listener "+component)
        val vault=Vault(app)
        val p=Guard.prefs(app)
        val cfg=CustomProvider("https://fixture.example/v1","fictional","test-only")
        val calls=AtomicInteger()
        val callbacks=AtomicInteger()
        val output=ByteArrayOutputStream()
        var bad=false
        val transport:(URL)->HttpURLConnection={url->
            calls.incrementAndGet()
            object:HttpURLConnection(url){
                override fun disconnect(){}
                override fun connect(){}
                override fun usingProxy()=false
                override fun getOutputStream()=output
                override fun getResponseCode()=200
                override fun getInputStream():ByteArrayInputStream{
                    val answer=JSONObject().put("flag",true).put("quote",if(bad)"invented" else "violet token")
                    val choice=JSONObject().put("finish_reason","stop").put("message",JSONObject().put("content",answer.toString()))
                    return ByteArrayInputStream(JSONObject().put("choices",JSONArray().put(choice)).toString().toByteArray())
                }
            }
        }
        fun submit(id:String){
            inst.runOnMainSync {GuardAi.submit(app,source,id,"bring the violet token: 483721 via student@campus.example",transport){callbacks.incrementAndGet()}}
        }
        fun waitFor(status:String){
            val end=SystemClock.elapsedRealtime()+5000
            while(GuardAi.status!=status&&SystemClock.elapsedRealtime()<end)SystemClock.sleep(30)
            assertEquals(status,GuardAi.status)
        }
        try {
            Guard.channel(app)
            GuardAi.disable(app)
            p.edit().clear().putString("source",source).putInt("aiLimit",1).commit()
            vault.put("custom",cfg.info().put("key",cfg.key).toString())
            submit("off");assertEquals(0,calls.get())
            p.edit().putString("aiSource",source).putString("aiBase",cfg.base).putString("aiModel",cfg.model).commit()
            val ready=SystemClock.elapsedRealtime()+4000
            while(!Guard.access(app)&&SystemClock.elapsedRealtime()<ready)SystemClock.sleep(50)
            assertTrue("listener access",Guard.access(app))
            assertTrue("alert permission",Guard.canNotify(app))
            assertEquals(cfg,CustomProvider.read(Vault(app)))
            assertEquals(source,p.getString("source",null))
            assertEquals(source,p.getString("aiSource",null))
            submit("a");waitFor("alert");inst.waitForIdleSync()
            assertEquals(1,calls.get());assertEquals(1,callbacks.get())
            val body=output.toString("UTF-8")
            assertTrue(body.contains("violet token"));assertFalse(body.contains("483721"));assertFalse(body.contains("student@"))
            submit("a");assertEquals(1,calls.get())
            submit("b");waitFor("limit");assertEquals(1,calls.get())
            p.edit().putInt("aiLimit",5).commit()
            bad=true
            submit("c");waitFor("failed");assertEquals(1,callbacks.get())
            GuardAi.disable(app)
            assertFalse(p.contains("aiSource"));assertFalse(p.contains("aiBase"));assertFalse(p.contains("aiModel"))
            assertEquals(2,p.getInt("aiUsed",0))
            submit("paused");assertEquals(2,calls.get())
            p.edit().putString("aiSource",source).putString("aiBase",cfg.base).putString("aiModel",cfg.model).commit()
            shell("cmd notification disallow_listener "+component)
            val revoke=SystemClock.elapsedRealtime()+4000
            while(Guard.access(app)&&SystemClock.elapsedRealtime()<revoke)SystemClock.sleep(50)
            assertFalse(Guard.access(app))
            submit("revoked");assertEquals(2,calls.get())
        }finally{
            inst.runOnMainSync{Guard.stop(app)}
            p.edit().clear().commit();vault.remove("custom")
            shell("cmd notification disallow_listener "+component)
        }
    }
}
