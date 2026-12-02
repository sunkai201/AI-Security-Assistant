package edu.campus.infoassistant

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.*

class MailSettings:Activity(){
    @Volatile private var attempt=0
    private var waiting=false
    private var code=""
    private var note=""
    private val handler=android.os.Handler(android.os.Looper.getMainLooper())
    private lateinit var progress:TextView
    private fun t(zh:String,en:String)=if(intent.getBooleanExtra("english",resources.configuration.locales[0].language!="zh"))en else zh
    private val refreshUi=object:Runnable{
        override fun run(){if(::progress.isInitialized)progress.text=statusText();handler.postDelayed(this,2000)}
    }
    private fun statusText():String {
        if(waiting)return note
        if(!Outlook.connected(this))return note.ifEmpty{t("邮箱尚未连接","Mailbox disconnected")}
        if(!Outlook.alertsAllowed(this))return t("提醒权限未开启，同步暂停。","Alerts are disabled. Sync is paused.")
        return when(Outlook.status){
            "syncing"->t("正在检查新邮件…","Checking new messages…")
            "done"->t("本轮收件箱变更已检查。","Inbox changes checked.")
            "more"->t("还有分页待处理，下次继续。","More pages remain for the next sync.")
            "permission","invalid_grant","cursor"->t("授权或同步位置已失效，请断开后重新连接。","Consent or sync position expired. Disconnect and reconnect.")
            "limited"->t("服务限制频率，请稍后再试。","The service is rate limiting. Try later.")
            "service"->t("未完成同步，请检查网络或账户授权。","Sync incomplete. Check the network and account access.")
            else->t("已连接，等待检查新邮件。","Connected. Waiting for new mail checks.")
        }
    }
    override fun onCreate(saved:Bundle?){
        super.onCreate(saved);window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        show()
        if(intent.data?.scheme=="mail-review"){
            val quote=Outlook.detail(intent.data?.schemeSpecificPart)
            AlertDialog.Builder(this).setTitle(R.string.mail_alert).setMessage(
                if(quote==null)getString(R.string.guard_expired).replace("短信应用","Outlook").replace("SMS app","Outlook")
                else getString(R.string.guard_excerpt,quote)+"\n\n"+getString(R.string.guard_verify))
                .setPositiveButton(android.R.string.ok,null).show()
        }
    }
    override fun onResume(){super.onResume();handler.post(refreshUi)}
    override fun onPause(){handler.removeCallbacks(refreshUi);super.onPause()}
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        if(requestCode==1){show();if(Outlook.alertsAllowed(this)&&Outlook.connected(this))queueSync()}
    }
    override fun onDestroy(){attempt++;super.onDestroy()}
    private fun show(){
        val root=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;val pad=(20*resources.displayMetrics.density).toInt();setPadding(pad,pad,pad,pad)}
        setContentView(ScrollView(this).apply{addView(root)})
        fun label(value:String)=TextView(this).apply{text=value;textSize=17f;root.addView(this)}
        fun button(value:String,action:()->Unit){root.addView(Button(this).apply{text=value;setOnClickListener{action()}})}
        label("Outlook / Microsoft 365")
        label(t("授权后从连接时刻开始，只读检查收件箱的新邮件主题和正文预览。本机规则命中时提醒；邮件不会自动发给 AI，也不会打开附件或链接。后台检查由系统调度，可能延迟。",
            "From connection onward, screen new Inbox subjects and body previews locally. Matching rules trigger alerts. No automatic AI uploads, attachments or link opening. Background checks can be delayed."))
        progress=label(statusText())
        if(Outlook.connected(this)){
            if(!Outlook.alertsAllowed(this))button(t("开启提醒权限","Enable alerts")){
                if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                    requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),1)
                else startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,packageName))
            }
            button(t("立即同步","Sync now")){queueSync()}
            button(t("断开邮箱并清除本机授权","Disconnect and clear local authorization")){
                Outlook.disconnect(this);note="";show()
            }
        }else if(waiting){
            if(code.isNotEmpty()){
                label(t("仅在你发起的 Microsoft 官方登录页面输入此代码：","Enter this code only on Microsoft's sign-in page for this request:")+"\n"+code)
                button(t("打开 Microsoft 登录","Open Microsoft sign-in")){
                    runCatching{startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://microsoft.com/devicelogin")))}
                        .onFailure{Toast.makeText(this,"microsoft.com/devicelogin",Toast.LENGTH_LONG).show()}
                }
            }
            button(t("取消连接","Cancel connection")){attempt++;waiting=false;code="";note="";show()}
        }else{
            if(BuildConfig.OUTLOOK_CLIENT_ID.isNotEmpty()){
                button(t("连接只读邮箱","Connect read-only mailbox")){begin(BuildConfig.OUTLOOK_CLIENT_ID)}
                return
            }
            label(t("项目的 Microsoft Entra 应用 ID（公开 UUID）","Project Microsoft Entra Application ID (public UUID)"))
            val field=EditText(this).apply{setSingleLine();hint="Application (client) ID";setText(getSharedPreferences("mail-ui",0).getString("id",""));root.addView(this)}
            button(t("连接只读邮箱","Connect read-only mailbox")){
                val id=field.text.toString().trim()
                if(!id.matches(Regex("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"))){field.error=t("请先填写已注册的应用 ID","Enter a registered Application ID");return@button}
                getSharedPreferences("mail-ui",0).edit().putString("id",id).apply()
                begin(id)
            }
        }
    }
    private var queued=false
    private fun queueSync(){
        if(queued)return
        queued=true
        val c=applicationContext
        Outlook.executor.execute{try{Outlook.sync(c)}finally{runOnUiThread{queued=false;if(!isDestroyed)progress.text=statusText()}}}
    }
    private fun begin(client:String){
        val ticket=++attempt;waiting=true;code="";note=t("正在请求登录代码…","Requesting sign-in code…");show()
        Thread{
            try{
                val token=Outlook.authorize(client,{ticket==attempt},{display->
                    runOnUiThread{if(ticket==attempt){code=display;note=t("等待你在 Microsoft 完成授权。","Waiting for Microsoft consent.");show()}}
                })?:return@Thread
                runOnUiThread{if(ticket==attempt){
                    waiting=false;code=""
                    runCatching{Outlook.attach(this,client,token)}.onFailure{note=t("未能保存授权。","Could not save authorization.")}
                    show();if(Outlook.connected(this))queueSync()
                }}
            }catch(e:Exception){runOnUiThread{if(ticket==attempt){
                waiting=false;code="";note=t("连接未完成，请检查应用注册、组织授权策略、登录代码有效期和网络后重试。","Connection incomplete. Check app registration, organisation policy, code expiry and connectivity.");show()
            }}}
        }.start()
    }
}
