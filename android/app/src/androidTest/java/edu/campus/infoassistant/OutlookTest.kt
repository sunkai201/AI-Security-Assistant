package edu.campus.infoassistant

import android.app.NotificationManager
import android.content.Context
import android.os.ParcelFileDescriptor
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.Instant
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class OutlookTest {
    private val inst=InstrumentationRegistry.getInstrumentation()
    private val app:Context get()=inst.targetContext
    private val since=Instant.parse("2026-12-02T02:00:00Z")
    private val next="https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?next=fixture"
    private val cursor=next.replace("next","delta")
    private fun connect(){
        Outlook.disconnect(app)
        ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(
            "pm grant "+app.packageName+" android.permission.POST_NOTIFICATIONS")).use{it.readBytes()}
        Outlook.attach(app,"fictional-client","test-refresh",since,schedule={})
    }
    private fun row(id:String,time:String,preview:String)=JSONObject().put("id",id).put("receivedDateTime",time)
        .put("subject","校园通知").put("bodyPreview",preview)
    private fun page(rows:List<JSONObject>,more:Boolean)=JSONObject().put("value",JSONArray(rows))
        .put(if(more)"@odata.nextLink" else "@odata.deltaLink",if(more)next else cursor)
    private fun alerts()=app.getSystemService(NotificationManager::class.java).activeNotifications.filter{it.notification.channelId==Outlook.CHANNEL}
    @Test fun newOnlyPagingRotationDedupAndDisconnect(){
        connect()
        var count=0
        val urls=mutableListOf<String>()
        val risk=row("new","2026-12-02T03:00:00Z","请提供验证码")
        val http:MailTransport={url,form,bearer->
            if(form!=null){
                assertEquals(Outlook.LOGIN+"token",url)
                assertEquals(if(count==0)"test-refresh" else "rotated",form["refresh_token"])
                JSONObject().put("access_token","test").put("refresh_token","rotated")
            }else{
                count++;urls.add(url);assertEquals("test",bearer)
                when(count){
                    1->page(listOf(row("old","2026-12-01T03:00:00Z","请提供验证码"),
                        row("normal","2026-12-02T03:00:00Z","学生读书会")),true)
                    else->page(listOf(risk,JSONObject().put("@removed",JSONObject())),false)
                }
            }
        }
        try{
            Outlook.sync(app,http)
            assertEquals("done",Outlook.status)
            assertTrue(urls[0].contains("receivedDateTime"));assertEquals(next,urls[1])
            val hit=alerts().single();assertEquals("请提供验证码",Outlook.detail(hit.tag))
            app.getSystemService(NotificationManager::class.java).cancel(hit.tag,1)
            Outlook.sync(app,http);assertEquals(cursor,urls.last());assertTrue(alerts().isEmpty())
            Outlook.disconnect(app);assertFalse(Outlook.connected(app));assertNull(Outlook.detail(hit.tag))
            Outlook.sync(app,{_,_,_->error("request after disconnect")})
        }finally{Outlook.disconnect(app)}
    }
    @Test fun deviceAuthorizationPollingAndCancellation(){
        val waits=mutableListOf<Long>()
        var calls=0
        val http:MailTransport={url,form,bearer->
            assertNull(bearer)
            if(url.endsWith("/devicecode")){
                assertEquals(Outlook.SCOPE,form?.get("scope"))
                JSONObject().put("device_code","fixture-private").put("user_code","TEST").put("expires_in",300)
            }else{
                assertEquals("fixture-private",form?.get("device_code"))
                when(++calls){
                    1->throw MailError("authorization_pending")
                    2->throw MailError("slow_down")
                    else->JSONObject().put("scope","Mail.Read").put("refresh_token","fixture-refresh")
                }
            }
        }
        val token=Outlook.authorize("fixture",{true},{assertEquals("TEST",it)},http,{waits.add(it)})
        assertEquals("fixture-refresh",token);assertEquals(listOf(5000L,5000L,10000L),waits)
        var active=true
        assertNull(Outlook.authorize("fixture",{active},{},http,{active=false}))
        assertEquals(3,calls)
    }
    @Test fun failureAndLateResponse(){
        connect()
        try{
            Outlook.sync(app,{_,_,_->throw MailError("permission")});assertEquals("permission",Outlook.status)
            Outlook.sync(app,{_,form,_->
                if(form!=null)JSONObject().put("access_token","test") else {
                    Outlook.disconnect(app)
                    page(listOf(row("late","2026-12-02T03:00:00Z","请提供验证码")),false)
                }
            })
            assertFalse(Outlook.connected(app));assertTrue(alerts().isEmpty())
            for(url in listOf("https://graph.microsoft.com@untrusted.example/v1.0/mail","http://graph.microsoft.com/v1.0/mail","https://untrusted.example/v1.0/mail")){
                assertTrue(runCatching{Outlook.graphUrl(url)}.isFailure)
            }
        }finally{Outlook.disconnect(app)}
    }
}
