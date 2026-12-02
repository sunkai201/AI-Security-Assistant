package edu.campus.infoassistant

import android.app.Activity
import android.app.AlertDialog
import android.text.InputType
import android.view.WindowManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Toast
import org.json.JSONObject
import java.net.URI

internal data class CustomProvider(val base: String, val model: String, val key: String) {
    fun info(): JSONObject = JSONObject().put("base", base).put("model", model)

    companion object {
        fun read(vault: Vault): CustomProvider? {
            val json = vault.get("custom")?.let { JSONObject(it) } ?: return null
            return CustomProvider(json.getString("base"), json.getString("model"), json.getString("key"))
        }
        fun validBase(value: String): Boolean = runCatching {
            val uri = URI(value)
            uri.scheme == "https" && !uri.host.isNullOrEmpty() && uri.rawUserInfo == null &&
                uri.rawQuery == null && uri.rawFragment == null && uri.port in -1..65535 &&
                !uri.path.endsWith("/chat/completions") && uri.normalize() == uri
        }.getOrDefault(false)
    }
}

internal fun editCustomProvider(activity: Activity, vault: Vault, english: Boolean, changed: () -> Unit) {
    val old = CustomProvider.read(vault)
    val form = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        val pad = (20 * resources.displayMetrics.density).toInt()
        setPadding(pad, 0, pad, 0)
    }
    fun field(label: String, value: String, secret: Boolean = false) = EditText(activity).apply {
        hint = label
        contentDescription = label
        setSingleLine()
        inputType = InputType.TYPE_CLASS_TEXT or (if (secret) InputType.TYPE_TEXT_VARIATION_PASSWORD else InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
        importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        setText(value)
        form.addView(this)
    }
    val base = field(if (english) "HTTPS API URL or base URL" else "HTTPS API 地址（支持完整对话接口链接）", old?.base.orEmpty())
    val model = field(if (english) "Model ID" else "模型 ID", old?.model.orEmpty())
    val key = field("API Key", "", true)
    val dialog = AlertDialog.Builder(activity)
        .setTitle(if (english) "Custom API" else "自定义 API")
        .setMessage(if (english) "Your key and submitted text go to this service. Enter a key each time you change the configuration." else "密钥和提交的文本会发送到此服务。修改配置时请重新输入密钥。")
        .setView(ScrollView(activity).apply { addView(form) })
        .setNegativeButton(android.R.string.cancel, null)
        .setPositiveButton(android.R.string.ok, null).create()
    dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    dialog.show()
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
        val address = base.text.toString().trim().trimEnd('/').removeSuffix("/chat/completions")
        val name = model.text.toString().trim()
        val token = key.text.toString().trim()
        when {
            !CustomProvider.validBase(address) -> base.error = if (english) "Enter an HTTPS base URL without credentials, query or fragment" else "请输入 HTTPS 基础地址，去掉登录信息、查询参数和片段"
            name.isBlank() -> model.error = model.hint
            token.isBlank() || token.any { it.code < 33 || it.code > 126 } -> key.error = "API Key"
            else -> {
                val record = CustomProvider(address, name, token)
                if (runCatching { vault.put("custom", record.info().put("key", token).toString()) }.isSuccess) {
                    key.text.clear()
                    dialog.dismiss()
                    changed()
                } else Toast.makeText(activity, if (english) "Save failed" else "保存失败", Toast.LENGTH_SHORT).show()
            }
        }
    }
}
