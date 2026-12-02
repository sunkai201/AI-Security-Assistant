package edu.campus.infoassistant

import android.app.Notification
import android.content.Context
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class GuardFlowTest {
    private val inst=InstrumentationRegistry.getInstrumentation()
    private val app:Context get()=inst.targetContext
    private fun shell(cmd:String)=android.os.ParcelFileDescriptor.AutoCloseInputStream(
        inst.uiAutomation.executeShellCommand(cmd)).bufferedReader().use{it.readText()}
    private fun alerts()=Guard.manager(app).activeNotifications.filter{it.notification.channelId==Guard.CHANNEL}
    private fun post(tag:String,text:String){shell("cmd notification post $tag $text")}
    @Test fun classification(){
        assertNull(Guard.inspect("明天下午读书会。"))
        assertNull(Guard.inspect("请勿提供验证码。"))
        assertNull(Guard.inspect("新生补贴通知"))
        assertEquals(R.string.guard_sensitive,Guard.inspect("请提供验证码")?.second)
        assertEquals(R.string.guard_offer,Guard.inspect("请访问 gift.example/r 领取权益")?.second)
    }
    @Test fun backgroundDelivery(){
        val component=app.packageName+"/edu.campus.infoassistant.GuardListener"
        shell("pm grant "+app.packageName+" android.permission.POST_NOTIFICATIONS")
        shell("cmd notification allow_listener "+component)
        try {
            Guard.channel(app)
            inst.runOnMainSync{ Guard.stop(app) }
            shell("input keyevent KEYCODE_HOME")
            post("guard-off","请提供验证码")
            SystemClock.sleep(350);assertTrue(alerts().isEmpty())
            Guard.prefs(app).edit().putString("source","other.example").commit()
            post("guard-other","请提供验证码")
            SystemClock.sleep(350);assertTrue(alerts().isEmpty())
            Guard.prefs(app).edit().putString("source","com.android.shell").commit()
            post("guard-notice","明天读书会")
            SystemClock.sleep(350);assertTrue(alerts().isEmpty())
            if(InstrumentationRegistry.getArguments().getString("powerFixture")=="true"){
                val power=app.getSystemService(android.os.PowerManager::class.java)
                assertFalse("screen should be off",power.isInteractive)
                assertTrue("battery saver should be enabled",power.isPowerSaveMode)
                assertTrue(shell("cmd connectivity airplane-mode").contains("enabled"))
            }
            post("guard-risk","请提供验证码")
            val deadline=SystemClock.elapsedRealtime()+8000
            while(alerts().isEmpty()&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(100)
            val alert=alerts().single()
            assertFalse(alert.notification.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("验证码"))
            post("guard-risk","请提供验证码")
            SystemClock.sleep(500);assertEquals(alert.tag,alerts().single().tag)
            if(InstrumentationRegistry.getArguments().getString("powerFixture")=="true"){
                shell("input keyevent KEYCODE_WAKEUP")
                shell("wm dismiss-keyguard")
            }
            val monitor=inst.addMonitor(GuardDetail::class.java.name,null,false)
            alert.notification.contentIntent.send()
            assertNotNull(inst.waitForMonitorWithTimeout(monitor,5000))
            inst.removeMonitor(monitor)
            inst.runOnMainSync { Guard.stop(app) }
            post("guard-stop","请提供验证码")
            SystemClock.sleep(400);assertTrue(alerts().isEmpty())
        }finally{
            inst.runOnMainSync{ Guard.stop(app) }
            shell("cmd notification disallow_listener "+component)
        }
    }
}

