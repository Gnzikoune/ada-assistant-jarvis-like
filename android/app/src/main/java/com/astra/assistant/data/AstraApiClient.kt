package com.astra.assistant.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.SocketTimeoutException
import java.util.UUID
import java.util.concurrent.TimeUnit

class AstraApiException(
    message: String,
    val statusCode: Int = 0,
    val code: String = "UNKNOWN",
) : Exception(message)

/**
 * Client HTTP/WebSocket sécurisé pour communiquer avec le serveur Astra existant.
 * Le jeton Bearer reste uniquement en mémoire vive.
 */
class AstraApiClient(
    @Volatile var baseUrl: String,
    var onUnauthorized: (() -> Unit)? = null,
) {
    @Volatile
    private var bearerToken: String = ""

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .pingInterval(25, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun clearToken() {
        bearerToken = ""
    }

    fun buildLiveWebSocketUrl(ticket: String): String {
        val clean = baseUrl.trim().trimEnd('/')
        val wsBase = when {
            clean.startsWith("https://") -> "wss://" + clean.removePrefix("https://")
            clean.startsWith("http://") -> "ws://" + clean.removePrefix("http://")
            else -> "wss://$clean"
        }
        return "$wsBase/api/live?token=${java.net.URLEncoder.encode(ticket, "UTF-8")}"
    }

    suspend fun getAuthStatus(): AuthStatusResponse {
        val json = executeJson("GET", "/api/auth/status", null, notifyUnauthorized = false)
        return AuthStatusResponse(
            needsSetup = json.optBoolean("needsSetup", false),
            envManaged = json.optBoolean("envManaged", false),
            authenticated = json.optBoolean("authenticated", false),
            quota = json.optJSONObject("quota")?.toQuota(),
        )
    }

    suspend fun setupPasscode(passcode: String): AuthSessionResponse {
        val body = JSONObject().put("passcode", passcode)
        val json = executeJson("POST", "/api/auth/setup", body, notifyUnauthorized = false)
        val token = json.optString("token")
        bearerToken = token
        return AuthSessionResponse(
            token = token,
            expiresAt = json.optString("expiresAt"),
            envManaged = json.optBoolean("envManaged", false),
            quota = json.optJSONObject("quota")?.toQuota(),
        )
    }

    suspend fun loginPasscode(passcode: String): AuthSessionResponse {
        val body = JSONObject().put("passcode", passcode)
        val json = executeJson("POST", "/api/auth/login", body, notifyUnauthorized = false)
        val token = json.optString("token")
        bearerToken = token
        return AuthSessionResponse(
            token = token,
            expiresAt = json.optString("expiresAt"),
            envManaged = json.optBoolean("envManaged", false),
            quota = json.optJSONObject("quota")?.toQuota(),
        )
    }

    suspend fun logout() {
        try {
            executeJson("POST", "/api/auth/logout", JSONObject(), notifyUnauthorized = false)
        } catch (_: Exception) {
            // Nettoyage local même si le serveur ne répond pas
        } finally {
            clearToken()
        }
    }

    suspend fun requestLiveToken(): LiveTokenResponse {
        val json = executeJson("POST", "/api/live/token", JSONObject())
        return LiveTokenResponse(
            token = json.optString("token"),
            expiresInMs = json.optLong("expiresInMs", 90_000L),
            quota = json.optJSONObject("quota")?.toQuota(),
        )
    }

    suspend fun clarifyProject(idea: String): ClarifyResponse {
        val json = executeJson("POST", "/api/project/clarify", JSONObject().put("idea", idea))
        val qArr = json.optJSONArray("questions") ?: JSONArray()
        val questions = buildList {
            for (i in 0 until qArr.length()) {
                val qo = qArr.optJSONObject(i) ?: continue
                add(
                    ClarificationItem(
                        question = qo.optString("question"),
                        suggestion = qo.optString("suggestion"),
                    ),
                )
            }
        }
        return ClarifyResponse(
            needsClarification = json.optBoolean("needsClarification", false),
            reason = json.optString("reason"),
            questions = questions,
        )
    }

    suspend fun generateProjectPlan(
        idea: String,
        clarifications: List<ClarificationItem>,
    ): ProjectRecord {
        val cArr = JSONArray()
        clarifications.forEach { c ->
            cArr.put(
                JSONObject()
                    .put("question", c.question)
                    .put("answer", c.answer),
            )
        }
        val body = JSONObject()
            .put("idea", idea)
            .put("clarifications", cArr)
        val json = executeJson("POST", "/api/project/plan", body)

        val phasesArr = json.optJSONArray("phases") ?: JSONArray()
        val phases = buildList {
            for (i in 0 until phasesArr.length()) {
                val po = phasesArr.optJSONObject(i) ?: continue
                val tArr = po.optJSONArray("tasks") ?: JSONArray()
                val tasks = buildList {
                    for (t in 0 until tArr.length()) {
                        val txt = tArr.optString(t).trim()
                        if (txt.isNotEmpty()) {
                            add(ProjectTaskItem(id = UUID.randomUUID().toString(), text = txt))
                        }
                    }
                }
                add(
                    ProjectPhaseItem(
                        title = po.optString("title"),
                        objective = po.optString("objective"),
                        estimatedDuration = po.optString("estimatedDuration"),
                        tasks = tasks,
                    ),
                )
            }
        }

        val partsArr = json.optJSONArray("parts") ?: JSONArray()
        val parts = buildList {
            for (i in 0 until partsArr.length()) {
                val po = partsArr.optJSONObject(i) ?: continue
                add(
                    ProjectPartItem(
                        name = po.optString("name"),
                        quantity = po.optInt("quantity", 1),
                        role = po.optString("role"),
                        category = po.optString("category", "Autre"),
                    ),
                )
            }
        }

        return ProjectRecord(
            id = UUID.randomUUID().toString(),
            title = json.optString("title", "Nouveau projet"),
            description = idea,
            summary = json.optString("summary"),
            phases = phases,
            parts = parts,
            createdAt = System.currentTimeMillis(),
        )
    }

    suspend fun scanInventoryImage(
        imageBase64: String,
        mimeType: String = "image/jpeg",
        userHint: String = "",
    ): ScanInventoryResponse {
        val body = JSONObject()
            .put("imageBase64", imageBase64)
            .put("mimeType", mimeType)
        if (userHint.isNotBlank()) {
            body.put("userHint", userHint.trim())
        }
        val json = executeJson("POST", "/api/inventory/scan", body)
        val arr = json.optJSONArray("items") ?: JSONArray()
        val items = buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                add(
                    ScannedCandidate(
                        id = UUID.randomUUID().toString(),
                        name = o.optString("name"),
                        category = o.optString("category", "Autre"),
                        quantity = o.optInt("quantity", 1).coerceAtLeast(1),
                        confidence = o.optInt("confidence", 75).coerceIn(0, 100),
                        note = o.optString("note"),
                    ),
                )
            }
        }
        return ScanInventoryResponse(
            sceneNote = json.optString("sceneNote"),
            items = items,
        )
    }

    private suspend fun executeJson(
        method: String,
        path: String,
        body: JSONObject?,
        notifyUnauthorized: Boolean = true,
    ): JSONObject = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/')
        if (cleanBase.isEmpty()) {
            throw AstraApiException("URL du serveur non configurée.", code = "INVALID_INPUT")
        }

        val builder = Request.Builder()
            .url("$cleanBase$path")
            .header("Accept", "application/json")

        val tokenSnapshot = bearerToken
        if (tokenSnapshot.isNotBlank()) {
            builder.header("Authorization", "Bearer $tokenSnapshot")
        }

        if (method == "GET") {
            builder.get()
        } else {
            val payload = (body ?: JSONObject()).toString().toRequestBody(jsonMediaType)
            builder.post(payload)
        }

        val response = try {
            httpClient.newCall(builder.build()).execute()
        } catch (_: SocketTimeoutException) {
            throw AstraApiException(
                "Le serveur a mis trop de temps à répondre sur le réseau mobile. Vérifiez votre signal et réessayez.",
                code = "NETWORK_ERROR",
            )
        } catch (_: IOException) {
            throw AstraApiException(
                "Impossible de joindre le serveur Astra. S’il est sur l’offre gratuite Render, il peut prendre jusqu’à 45 s à se réveiller.",
                code = "NETWORK_ERROR",
            )
        }

        response.use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = try {
                if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
            } catch (_: Exception) {
                JSONObject()
            }

            if (!resp.isSuccessful) {
                if (resp.code == 401 && notifyUnauthorized) {
                    clearToken()
                    onUnauthorized?.invoke()
                }
                val message = json.optString(
                    "error",
                    "Erreur serveur (${resp.code}). Vérifiez l’adresse configurée.",
                )
                throw AstraApiException(
                    message = message,
                    statusCode = resp.code,
                    code = json.optString("code", "UNKNOWN"),
                )
            }
            json
        }
    }

    private fun JSONObject.toQuota(): QuotaStatus = QuotaStatus(
        date = optString("date"),
        dailyUsed = optInt("dailyUsed", 0),
        dailyLimit = optInt("dailyLimit", 150),
        remaining = optInt("remaining", 0),
        liveSessionsToday = optInt("liveSessionsToday", 0),
        errorsToday = optInt("errorsToday", 0),
        warning = optBoolean("warning", false),
    )
}
