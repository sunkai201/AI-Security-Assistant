package edu.campus.infoassistant

import android.app.*
import android.content.*
import android.os.Build
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.provider.Settings
import android.view.WindowManager
import android.os.Bundle
import java.util.UUID

internal object Guard {
    const val CHANNEL = "local-review"
    fun prefs(c: Context) = c.getSharedPreferences("notification-guard", Context.MODE_PRIVATE)
    fun manager(c: Context) = c.getSystemService(NotificationManager::class.java)
    fun access(c: Context): Boolean {
        val name = ComponentName(c, GuardListener::class.java)
        if (Build.VERSION.SDK_INT>=27) return manager(c).isNotificationListenerAccessGranted(name)
        return Settings.Secure.getString(c.contentResolver, "enabled_notification_listeners")
            .orEmpty().split(':').any { ComponentName.unflattenFromString(it) == name }
    }
    fun channel(c: Context) {
        val ch = NotificationChannel(CHANNEL, c.getString(R.string.guard_name), NotificationManager.IMPORTANCE_DEFAULT)
        ch.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        manager(c).createNotificationChannel(ch)
    }
    fun canNotify(c: Context) = manager(c).areNotificationsEnabled() &&
        manager(c).getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE
    fun stop(c: Context) {
        GuardAi.disable(c)
        prefs(c).edit().remove("source").apply()
        clearAlerts(c)
    }
    fun clearAlerts(c: Context) {
        lastStatus = R.string.guard_waiting
        alerts.clear()
        manager(c).activeNotifications.filter { it.notification.channelId == CHANNEL }.forEach {
            manager(c).cancel(it.tag, it.id)
        }
    }
    data class Alert(val key: String, val digest: String, val excerpt: String, val reason: Int, val time: Long, val preview: String)
    // Main-thread only. No notification text or Android notification key goes to disk.
    @Volatile var lastStatus = R.string.guard_waiting
    val alerts = LinkedHashMap<String, Alert>()
    fun expire(c: Context) {
        val now = SystemClock.elapsedRealtime()
        val expired = alerts.filterValues { now - it.time >= 30 * 60_000L }.keys
        for (id in expired) { alerts.remove(id); manager(c).cancel(id, 1) }
    }
    private val action = Regex("""(?:请|立即|需要)?(?:提交|提供|告知|发送|输入|转发)\s*(?:您的?|你的?)?\s*(?:短信)?(?:验证码|密码)|(?:缴纳|支付)\s*(?:解冻费|手续费)|(?:send|provide|submit) (?:your |the )?(?:password|verification code)""", RegexOption.IGNORE_CASE)
    private val link = Regex("""(?:https?://|\b[a-z0-9-]+(?:\.[a-z0-9-]+)+/)[^\s，。；]{1,256}""", RegexOption.IGNORE_CASE)
    private val redeem = Regex("""(?:领取|兑换|激活|申领|到账|claim|redeem)""", RegexOption.IGNORE_CASE)
    private val warning = Regex("""(?:不要|切勿|请勿|不得|无需|避免|勿|do not|never)\s*(?:直接|轻易|随意)?\s*$""",RegexOption.IGNORE_CASE)
    fun inspect(text: String): Pair<String,Int>? {
        for (clause in text.take(8192).split(Regex("[。；;！!？\\n]|但是|然后"))) {
            for (m in action.findAll(clause)) {
                if (!warning.containsMatchIn(clause.take(m.range.first)))
                    return m.value to R.string.guard_sensitive
            }
            if (!link.containsMatchIn(clause)) continue
            val verb = redeem.findAll(clause).firstOrNull { !warning.containsMatchIn(clause.take(it.range.first)) } ?: continue
            if (Regex("不要点击|切勿点击|请勿点击|勿点|do not click", RegexOption.IGNORE_CASE).containsMatchIn(clause)) continue
            // Quote the action itself, avoiding URL parameters and one-time codes.
            return verb.value to R.string.guard_offer
        }
        return null
    }
}

class GuardListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val source = Guard.prefs(this).getString("source", null) ?: return
        if (sbn.packageName != source || sbn.packageName == packageName || !Guard.canNotify(this)) return
        val n = sbn.notification
        if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        val latest = n.extras.getParcelableArray(Notification.EXTRA_MESSAGES)?.lastOrNull() as? Bundle
        val text = (latest?.getCharSequence("text") ?: n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: n.extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
        val hiddenId = resources.getIdentifier("redacted_notification_message","string","android")
        if (text.isBlank() || hiddenId != 0 && text == getString(hiddenId)) {
            Guard.lastStatus = R.string.guard_hidden
            return
        }
        Guard.lastStatus = R.string.guard_screened
        val signal = Guard.inspect(text)
        val digest = android.util.Base64.encodeToString(java.security.MessageDigest.getInstance("SHA-256")
            .digest(text.take(8192).toByteArray(Charsets.UTF_8)),android.util.Base64.NO_WRAP)
        Guard.expire(this)
        if (Guard.alerts.values.any { it.key == sbn.key && it.digest == digest }) { Guard.lastStatus=R.string.guard_alerted; return }
        val masked=GuardAi.mask(text)
        if(signal!=null) {
            postAlert(sbn.key,digest,signal.first,signal.second,masked)
        } else {
            val key=sbn.key
            GuardAi.submit(applicationContext,source,key+digest,text){ quote ->
                postAlert(key,digest,quote,R.string.guard_ai_reason,masked)
            }
        }
    }
    private fun postAlert(key:String,digest:String,excerpt:String,reason:Int,preview:String){
        if (Guard.alerts.size >= 128) {
            val oldest = Guard.alerts.keys.first()
            Guard.alerts.remove(oldest)
            Guard.manager(this).cancel(oldest, 1)
        }
        val id = UUID.randomUUID().toString()
        Guard.alerts[id] = Guard.Alert(key,digest,excerpt,reason,SystemClock.elapsedRealtime(),preview.take(8192))
        android.os.Handler(mainLooper).postDelayed({Guard.alerts.remove(id)},30 * 60_000L)
        val intent = Intent(this, GuardDetail::class.java).setData(android.net.Uri.fromParts("review",id,null))
        val open = PendingIntent.getActivity(this,0,intent,PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(this,Guard.CHANNEL)
            .setSmallIcon(R.drawable.guard_icon).setContentTitle(getString(R.string.guard_alert))
            .setContentText(getString(R.string.guard_open)).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setTimeoutAfter(30 * 60_000L).setContentIntent(open).setAutoCancel(true).build()
        Guard.manager(this).notify(id,1,notification)
        Guard.lastStatus = R.string.guard_alerted
    }
    override fun onListenerDisconnected() { GuardAi.cancel(); Guard.clearAlerts(this); super.onListenerDisconnected() }
}

class GuardDetail : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
    override fun onResume() {
        super.onResume()
        Guard.expire(this)
        val item = if (Guard.access(this) && Guard.prefs(this).contains("source")) Guard.alerts[intent.data?.schemeSpecificPart] else null
        val detail = item?.let { getString(R.string.guard_excerpt,it.excerpt) + "\n\n" + getString(it.reason) + "\n\n" + getString(R.string.guard_verify) } ?: getString(R.string.guard_expired)
        val dialog=AlertDialog.Builder(this).setTitle(R.string.guard_name).setMessage(detail)
            .setPositiveButton(android.R.string.ok) { _,_ -> finish() }.setOnCancelListener { finish() }
        if(item!=null) dialog.setNeutralButton(R.string.guard_ai_review){_,_->
            startActivity(Intent(this,MainActivity::class.java).setAction("review-preview").setData(intent.data)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
            finish()
        }
        dialog.show()
    }
}
