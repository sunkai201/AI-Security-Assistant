package edu.campus.infoassistant

import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

// Only packaged pages on this origin can submit a message. The destination
// comes from the build configuration and cannot be supplied by JavaScript.
class AnalysisBridge(private val view: WebView, private val vault: Vault,
                     private val connect: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection }) {
    private class Job(val id: String) {
        @Volatile var cancelled = false
        @Volatile var connection: HttpURLConnection? = null
        fun cancel() {
            cancelled = true
            connection?.disconnect()
        }
    }
    private val executor = Executors.newSingleThreadExecutor()
    private var active: Job? = null

    fun attach() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(view, "campusAnalysis", setOf("https://appassets.androidplatform.net")) {
            _, message, _, mainFrame, reply ->
            if (!mainFrame) return@addWebMessageListener
            val input = runCatching { JSONObject(message.data ?: "") }.getOrNull() ?: return@addWebMessageListener
            val id = input.optString("id")
            if (input.optBoolean("cancel")) {
                if (active?.id == id) active?.cancel()
                return@addWebMessageListener
            }
            val payload = input.optJSONObject("payload") ?: return@addWebMessageListener
            val provider = input.optString("provider","cloud")
            val custom = if (provider == "custom") CustomProvider.read(vault) else null
            if (provider == "custom" && custom == null) {
                reply.postMessage(errorResult("KEY_REQUIRED").put("id", id).toString())
                return@addWebMessageListener
            }
            val base = when(provider) {
                "custom" -> custom!!.base
                "cloud" -> BuildConfig.ANALYSIS_ORIGIN
                "openai" -> "https://api.openai.com/v1"
                "gemini" -> "https://generativelanguage.googleapis.com/v1beta/openai"
                else -> return@addWebMessageListener
            }
            val verify = provider != "cloud" && input.optBoolean("verify")
            active?.cancel()
            val job = Job(id)
            active = job
            executor.execute {
                val output = try {
                    val path = if (verify) "/models" else if (provider=="cloud") "/api/v1/analyses" else "/chat/completions"
                    val connection = connect(URL(base + path))
                    job.connection = connection
                    if (job.cancelled) return@execute
                    connection.apply {
                        requestMethod = if (verify) "GET" else "POST"
                        connectTimeout = 10000
                        readTimeout = 35000
                        doOutput = !verify
                        instanceFollowRedirects = false
                        useCaches = false
                        setRequestProperty("Content-Type", "application/json")
                        val credential = custom?.key ?: vault.get(provider)
                        if (credential != null) setRequestProperty("Authorization","Bearer " + credential)
                        else if (provider != "cloud") throw MissingCredential()
                    }
                    if (!verify) connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    val status = connection.responseCode
                    val success = status in 200..299
                    val stream = if (success) connection.inputStream else connection.errorStream
                    val data = stream?.bufferedReader()?.use { reader ->
                        val buffer = CharArray(4096)
                        val body = StringBuilder()
                        while (true) {
                            val count = reader.read(buffer)
                            if (count < 0) break
                            require(body.length + count <= 262144)
                            body.append(buffer, 0, count)
                        }
                        if (success) JSONObject(body.toString()) else runCatching { JSONObject(body.toString()) }.getOrDefault(JSONObject())
                    } ?: JSONObject()
                    if (!success) {
                        if (provider=="cloud" && data.has("error")) data else providerError(status, data)
                    } else if (verify) {
                        if (data.optJSONArray("data") != null) JSONObject().put("verified", true)
                        else errorResult("INVALID_CATALOG")
                    } else data
                } catch (_: MissingCredential) {
                    errorResult("KEY_REQUIRED")
                } catch (_: org.json.JSONException) {
                    errorResult("INVALID_MODEL_RESULT")
                } catch (_: java.net.SocketTimeoutException) {
                    errorResult("MODEL_TIMEOUT")
                } catch (_: Exception) {
                    errorResult("NETWORK")
                } finally {
                    job.connection?.disconnect()
                }
                view.post {
                    if (!job.cancelled && active === job) {
                        active = null
                        reply.postMessage(output.put("id", id).toString())
                    }
                }
            }
        }
    }
    private fun providerError(status: Int, data: JSONObject): JSONObject {
        val error = data.optJSONObject("error")
        val codes = listOf(error?.optString("code"), error?.optString("type"))
        val reason = when {
            status == 401 -> "KEY_REQUIRED"
            status == 402 || "insufficient_quota" in codes || "insufficient_balance" in codes -> "BILLING"
            status == 403 -> "FORBIDDEN"
            status == 404 || status == 405 || "model_not_found" in codes -> "ENDPOINT_MODEL"
            status == 429 -> "RATE_LIMITED"
            status == 408 || status == 504 -> "MODEL_TIMEOUT"
            status in 500..599 -> "MODEL_UNAVAILABLE"
            status in 300..399 -> "REDIRECT"
            status == 400 || status == 422 -> "INVALID_REQUEST"
            else -> "MODEL_ERROR"
        }
        return errorResult(reason)
    }
    private fun errorResult(code: String) = JSONObject().put("error", JSONObject().put("code", code))
    private class MissingCredential : Exception()

    fun close() {
        active?.cancel()
        executor.shutdownNow()
    }
}
