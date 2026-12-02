package edu.campus.infoassistant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Executors

internal class MailError(val kind:String):Exception()
internal typealias MailTransport = (String,Map<String,String>?,String?)->JSONObject
internal object Outlook {
    const val LOGIN="https://login.microsoftonline.com/common/oauth2/v2.0/"
    const val SCOPE="https://graph.microsoft.com/Mail.Read offline_access"
    private const val JOB=13001
    private const val SLOT="outlook-v1"
    const val CHANNEL="outlook-review"
    val executor=Executors.newSingleThreadExecutor()
    @Volatile var status="idle"
    private fun enc(s:String)=URLEncoder.encode(s,"UTF-8")
    fun graphUrl(link:String):String {
        val u=URI(link)
        require(u.scheme=="https" && u.host=="graph.microsoft.com" && u.port in listOf(-1,443) &&
            u.rawUserInfo==null && u.rawFragment==null && u.path.startsWith("/v1.0/"))
        return link
    }
    fun request(url:String, form:Map<String,String>?, bearer:String?):JSONObject {
        if(form!=null)require(url==LOGIN+"devicecode"||url==LOGIN+"token") else graphUrl(url)
        val conn=URL(url).openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects=false;conn.useCaches=false;conn.connectTimeout=10000;conn.readTimeout=20000
            if(form!=null){
                conn.requestMethod="POST";conn.doOutput=true
                conn.setRequestProperty("Content-Type","application/x-www-form-urlencoded")
                conn.outputStream.use{it.write(form.entries.joinToString("&"){enc(it.key)+"="+enc(it.value)}.toByteArray())}
            }else conn.setRequestProperty("Authorization","Bearer "+requireNotNull(bearer))
            val code=conn.responseCode
            val stream=if(code in 200..299)conn.inputStream else conn.errorStream
            val body=StringBuilder()
            stream?.bufferedReader()?.use{r->
                val buf=CharArray(4096)
                while(true){val n=r.read(buf);if(n<0)break;require(body.length+n<=1024*1024);body.append(buf,0,n)}
            }
            val data=runCatching{JSONObject(body.toString())}.getOrNull()
            if(code !in 200..299){
                val oauth=data?.optString("error")
                throw MailError(when {
                    oauth in listOf("authorization_pending","slow_down","invalid_grant","expired_token","authorization_declined")->oauth!!
                    code==410->"cursor"
                    code==401||code==403->"permission"
                    code==429->"limited"
                    else->"service"
                })
            }
            return data?:throw MailError("service")
        }finally{conn.disconnect()}
    }
    fun authorize(client:String, current:()->Boolean, display:(String)->Unit,
                  http:MailTransport=::request, wait:(Long)->Unit={Thread.sleep(it)}):String? {
        if(!current())return null
        val code=http(LOGIN+"devicecode",mapOf("client_id" to client,"scope" to SCOPE),null)
        if(!current())return null
        val expires=android.os.SystemClock.elapsedRealtime()+code.getLong("expires_in")*1000
        val secret=code.getString("device_code")
        var interval=code.optLong("interval",5).coerceAtLeast(5)
        display(code.getString("user_code"))
        while(current()){
            wait(interval*1000)
            if(!current())return null
            if(android.os.SystemClock.elapsedRealtime()>=expires)throw MailError("expired_token")
            try{
                val grant=http(LOGIN+"token",mapOf("grant_type" to "urn:ietf:params:oauth:grant-type:device_code",
                    "client_id" to client,"device_code" to secret),null)
                require(grant.getString("scope").split(" ").any{it.substringAfterLast('/').equals("Mail.Read",true)})
                return grant.getString("refresh_token").takeIf{current()}
            }catch(e:MailError){
                when(e.kind){"authorization_pending"->Unit;"slow_down"->interval+=5;else->throw e}
            }
        }
        return null
    }
    private fun state(c:Context)=Vault(c).get(SLOT)?.let{JSONObject(it)}
    @Synchronized fun connected(c:Context)=state(c)!=null
    private fun channel(c:Context){
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL,"Outlook",NotificationManager.IMPORTANCE_DEFAULT))
    }
    fun alertsAllowed(c:Context):Boolean {
        channel(c)
        val m=c.getSystemService(NotificationManager::class.java)
        return m.areNotificationsEnabled() && m.getNotificationChannel(CHANNEL).importance!=NotificationManager.IMPORTANCE_NONE
    }
    @Synchronized fun attach(c:Context, client:String, refresh:String, start:Instant=Instant.now(), schedule:(Context)->Unit=::scheduleJob){
        require(refresh.isNotBlank())
        val s=JSONObject().put("session",UUID.randomUUID().toString()).put("client",client)
            .put("refresh",refresh).put("since",start.toString())
        Vault(c).put(SLOT,s.toString())
        try{
            channel(c)
            schedule(c)
            status="ready"
        }catch(e:Exception){disconnect(c);throw e}
    }
    private fun scheduleJob(c:Context){
            val job=JobInfo.Builder(JOB,ComponentName(c,MailJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60_000L).setPersisted(true).build()
            check(c.getSystemService(JobScheduler::class.java).schedule(job)==JobScheduler.RESULT_SUCCESS)
    }
    @Synchronized fun disconnect(c:Context){
        Vault(c).remove(SLOT)
        c.getSystemService(JobScheduler::class.java).cancel(JOB)
        val nm=c.getSystemService(NotificationManager::class.java)
        nm.activeNotifications.filter{it.notification.channelId==CHANNEL}.forEach{nm.cancel(it.tag,it.id)}
        details.clear();status="idle"
    }
    private val details=LinkedHashMap<String,Pair<Long,String>>()
    @Synchronized fun detail(tag:String?)=details[tag]?.takeIf{android.os.SystemClock.elapsedRealtime()-it.first<30*60_000L}?.second
    private fun tagFor(id:String)=android.util.Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(id.toByteArray()),android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP)
    private fun alert(c:Context,tag:String,excerpt:String){
        details[tag]=android.os.SystemClock.elapsedRealtime() to GuardAi.mask(excerpt)
        val created=details.getValue(tag).first
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
            synchronized(this){if(details[tag]?.first==created)details.remove(tag)}
        },30*60_000L)
        if(details.size>128)details.remove(details.keys.first())
        val intent=Intent(c,MailSettings::class.java).setData(Uri.fromParts("mail-review",tag,null))
        val open=PendingIntent.getActivity(c,0,intent,PendingIntent.FLAG_IMMUTABLE)
        val n=Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.guard_icon).setContentTitle(c.getString(R.string.mail_alert))
            .setContentText(c.getString(R.string.guard_open)).setContentIntent(open).setOnlyAlertOnce(true)
            .setTimeoutAfter(30*60_000L).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build()
        c.getSystemService(NotificationManager::class.java).notify(tag,1,n)
    }
    fun sync(c:Context,http:MailTransport=::request,stopped:()->Boolean={false}){
        val s=try{synchronized(this){state(c)}}catch(e:Exception){status="service";return}?:return
        val session=s.getString("session")
        fun active()=!stopped() && state(c)?.optString("session")==session
        try{
            if(!alertsAllowed(c))throw MailError("alerts")
            synchronized(this){if(!active())return;status="syncing"}
            val token=http(LOGIN+"token",mapOf("client_id" to s.getString("client"),"refresh_token" to s.getString("refresh"),"grant_type" to "refresh_token"),null)
            val access=token.getString("access_token")
            synchronized(this){
                if(!active())return
                if(token.has("refresh_token")){s.put("refresh",token.getString("refresh_token"));Vault(c).put(SLOT,s.toString())}
            }
            val since=Instant.parse(s.getString("since"))
            val initial="https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?%24select=id,receivedDateTime,subject,bodyPreview&%24filter="+enc("receivedDateTime ge "+since)+"&changeType=created"
            repeat(12){
                val url=synchronized(this){if(!active())return;graphUrl(s.optString("cursor",initial))}
                val page=http(url,null,access)
                val next=page.optString("@odata.nextLink")
                val cursor=graphUrl(next.ifEmpty{page.getString("@odata.deltaLink")})
                synchronized(this){
                    if(!active())return
                    val seen=LinkedHashSet<String>()
                    s.optJSONArray("seen")?.let{saved->for(i in 0 until saved.length())seen.add(saved.getString(i))}
                    val rows=page.getJSONArray("value")
                    for(i in 0 until rows.length()){
                        val row=rows.getJSONObject(i)
                        if(row.has("@removed")||Instant.parse(row.getString("receivedDateTime")).isBefore(since))continue
                        val hit=Guard.inspect(row.optString("subject")+"\n"+row.optString("bodyPreview"))?:continue
                        val tag=tagFor(session+":"+row.getString("id"))
                        if(seen.add(tag))alert(c,tag,hit.first)
                        if(seen.size>1024)seen.remove(seen.first())
                    }
                    s.put("seen",org.json.JSONArray(seen.toList()));s.put("cursor",cursor);Vault(c).put(SLOT,s.toString())
                    if(next.isEmpty()){status="done";return}
                }
            }
            synchronized(this){if(active())status="more"}
        }catch(e:Exception){synchronized(this){if(active())status=(e as? MailError)?.kind?:"service"}}
    }
}

class MailJob:JobService(){
    private var generation=java.util.concurrent.atomic.AtomicInteger()
    override fun onStartJob(params:JobParameters):Boolean{
        val ticket=generation.incrementAndGet()
        Outlook.executor.execute{
            Outlook.sync(applicationContext,stopped={ticket!=generation.get()})
            android.os.Handler(mainLooper).post{if(ticket==generation.get())jobFinished(params,false)}
        }
        return true
    }
    override fun onStopJob(params:JobParameters):Boolean{generation.incrementAndGet();return true}
}
