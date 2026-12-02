package edu.campus.infoassistant

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.*

class GuardSettings : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        Guard.channel(this)
    }
    private fun sources(): Map<String,String> {
        val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:"))
        return packageManager.queryIntentActivities(intent,0).associate {
            it.activityInfo.packageName to it.loadLabel(packageManager).toString()
        }
    }
    override fun onResume() {
        super.onResume()
        showControls()
    }
    private fun showControls() {
        val root=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            val pad=(20*resources.displayMetrics.density).toInt()
            setPadding(pad,pad,pad,pad)
        }
        setContentView(ScrollView(this).apply { addView(root) })
        fun label(value:String){ root.addView(TextView(this).apply { text=value;textSize=17f }) }
        fun button(value:Int, click:()->Unit){root.addView(Button(this).apply {setText(value);setOnClickListener{click()}})}
        val access=Guard.access(this)
        val source=Guard.prefs(this).getString("source",null)
        val names=sources()
        label(getString(R.string.guard_name))
        label(getString(R.string.guard_disclosure))
        label(getString(if(access) R.string.guard_access_on else R.string.guard_access_off))
        button(R.string.guard_system){startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))}
        label(getString(if(Guard.canNotify(this)) R.string.guard_notify_on else R.string.guard_notify_off))
        button(R.string.guard_allow){
            if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED &&
                (!Guard.prefs(this).getBoolean("asked",false)||shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))){
                Guard.prefs(this).edit().putBoolean("asked",true).apply()
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),32)
            }else startActivity(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE,packageName).putExtra(Settings.EXTRA_CHANNEL_ID,Guard.CHANNEL))
        }
        label(getString(if(source==null) R.string.guard_off else if(access&&Guard.canNotify(this)) R.string.guard_active else R.string.guard_paused)+
            (source?.let{" · "+(names[it]?:it)}?:""))
        if(source!=null)label(getString(Guard.lastStatus))
        button(R.string.guard_choose){
            val items=names.entries.sortedBy{it.value}
            if(items.isEmpty())Toast.makeText(this,R.string.guard_no_source,Toast.LENGTH_LONG).show()
            else AlertDialog.Builder(this).setTitle(R.string.guard_choose).setItems(items.map{it.value+" ("+it.key+")"}.toTypedArray()){_,index->
                GuardAi.disable(this)
                Guard.clearAlerts(this)
                Guard.prefs(this).edit().putString("source",items[index].key).apply()
                showControls()
            }.setNegativeButton(android.R.string.cancel,null).show()
        }
        if(source!=null){
            val p=Guard.prefs(this)
            val cfg=runCatching{CustomProvider.read(Vault(this))}.getOrNull()
            val enabled=p.getString("aiSource",null)==source
            label(getString(R.string.guard_ai_count,if(p.getString("aiDay","")==java.time.LocalDate.now().toString())p.getInt("aiUsed",0) else 0,p.getInt("aiLimit",5)))
            if(enabled)label(GuardAi.statusLabel(this))
            if(enabled)button(R.string.guard_ai_pause){GuardAi.disable(this);showControls()}
            else button(R.string.guard_ai_enable){
                if(cfg==null||!access||!Guard.canNotify(this))Toast.makeText(this,R.string.guard_ai_setup,Toast.LENGTH_LONG).show()
                else AlertDialog.Builder(this).setTitle(R.string.guard_ai_enable)
                    .setMessage(getString(R.string.guard_ai_consent,names[source]?:source,cfg.base,cfg.model,p.getInt("aiLimit",5)))
                    .setNegativeButton(android.R.string.cancel,null)
                    .setPositiveButton(android.R.string.ok){_,_->
                        p.edit().putString("aiSource",source).putString("aiBase",cfg.base).putString("aiModel",cfg.model).apply()
                        showControls()
                    }.show()
            }
            button(R.string.guard_ai_cap){
                val limits=listOf(1,5,10,20)
                AlertDialog.Builder(this).setTitle(R.string.guard_ai_cap).setItems(limits.map{it.toString()}.toTypedArray()){_,i->
                    p.edit().putInt("aiLimit",limits[i]).apply();showControls()
                }.show()
            }
        }
        button(R.string.guard_stop){Guard.stop(this);showControls()}
    }
    override fun onRequestPermissionsResult(code:Int, perms:Array<out String>, results:IntArray){
        super.onRequestPermissionsResult(code,perms,results)
        showControls()
    }
}
