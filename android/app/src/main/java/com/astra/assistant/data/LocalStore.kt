package com.astra.assistant.data

import android.content.Context
import com.astra.assistant.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Stockage local privé sur l'appareil (SharedPreferences).
 * Le jeton de session d'authentification n'est JAMAIS persisté sur disque.
 */
class LocalStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun loadServerUrl(): String {
        val raw = prefs.getString(KEY_SERVER_URL, BuildConfig.DEFAULT_SERVER_URL).orEmpty().trim()
        return if (raw.startsWith("https://") || raw.startsWith("http://")) {
            raw.trimEnd('/')
        } else {
            BuildConfig.DEFAULT_SERVER_URL.trimEnd('/')
        }
    }

    fun saveServerUrl(url: String) {
        val cleaned = url.trim().trimEnd('/')
        prefs.edit().putString(KEY_SERVER_URL, cleaned).apply()
    }

    fun loadProjects(): List<ProjectRecord> {
        val raw = prefs.getString(KEY_PROJECTS, "[]").orEmpty()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val phasesArr = o.optJSONArray("phases") ?: JSONArray()
                    val phases = buildList {
                        for (p in 0 until phasesArr.length()) {
                            val po = phasesArr.optJSONObject(p) ?: continue
                            val tasksArr = po.optJSONArray("tasks") ?: JSONArray()
                            val tasks = buildList {
                                for (t in 0 until tasksArr.length()) {
                                    val to = tasksArr.optJSONObject(t) ?: continue
                                    add(
                                        ProjectTaskItem(
                                            id = to.optString("id", UUID.randomUUID().toString()),
                                            text = to.optString("text"),
                                            done = to.optBoolean("done", false),
                                        ),
                                    )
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
                    val partsArr = o.optJSONArray("parts") ?: JSONArray()
                    val parts = buildList {
                        for (k in 0 until partsArr.length()) {
                            val ko = partsArr.optJSONObject(k) ?: continue
                            add(
                                ProjectPartItem(
                                    name = ko.optString("name"),
                                    quantity = ko.optInt("quantity", 1),
                                    role = ko.optString("role"),
                                    category = ko.optString("category", "Autre"),
                                ),
                            )
                        }
                    }
                    add(
                        ProjectRecord(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            title = o.optString("title"),
                            description = o.optString("description"),
                            summary = o.optString("summary"),
                            phases = phases,
                            parts = parts,
                            createdAt = o.optLong("createdAt", System.currentTimeMillis()),
                        ),
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveProjects(projects: List<ProjectRecord>) {
        val arr = JSONArray()
        projects.forEach { proj ->
            val phasesArr = JSONArray()
            proj.phases.forEach { ph ->
                val tasksArr = JSONArray()
                ph.tasks.forEach { tk ->
                    tasksArr.put(
                        JSONObject()
                            .put("id", tk.id)
                            .put("text", tk.text)
                            .put("done", tk.done),
                    )
                }
                phasesArr.put(
                    JSONObject()
                        .put("title", ph.title)
                        .put("objective", ph.objective)
                        .put("estimatedDuration", ph.estimatedDuration)
                        .put("tasks", tasksArr),
                )
            }
            val partsArr = JSONArray()
            proj.parts.forEach { pt ->
                partsArr.put(
                    JSONObject()
                        .put("name", pt.name)
                        .put("quantity", pt.quantity)
                        .put("role", pt.role)
                        .put("category", pt.category),
                )
            }
            arr.put(
                JSONObject()
                    .put("id", proj.id)
                    .put("title", proj.title)
                    .put("description", proj.description)
                    .put("summary", proj.summary)
                    .put("phases", phasesArr)
                    .put("parts", partsArr)
                    .put("createdAt", proj.createdAt),
            )
        }
        prefs.edit().putString(KEY_PROJECTS, arr.toString()).apply()
    }

    fun loadInventory(): List<InventoryItem> {
        val raw = prefs.getString(KEY_INVENTORY, "[]").orEmpty()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    add(
                        InventoryItem(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            name = o.optString("name"),
                            category = o.optString("category", "Autre"),
                            quantity = o.optInt("quantity", 1),
                            location = o.optString("location"),
                            note = o.optString("note"),
                            confidence = if (o.has("confidence")) o.optInt("confidence") else null,
                            addedAt = o.optLong("addedAt", System.currentTimeMillis()),
                        ),
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveInventory(items: List<InventoryItem>) {
        val arr = JSONArray()
        items.forEach { item ->
            val obj = JSONObject()
                .put("id", item.id)
                .put("name", item.name)
                .put("category", item.category)
                .put("quantity", item.quantity)
                .put("location", item.location)
                .put("note", item.note)
                .put("addedAt", item.addedAt)
            if (item.confidence != null) {
                obj.put("confidence", item.confidence)
            }
            arr.put(obj)
        }
        prefs.edit().putString(KEY_INVENTORY, arr.toString()).apply()
    }

    companion object {
        private const val PREFS_NAME = "astra_atelier_native"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_PROJECTS = "projects_json"
        private const val KEY_INVENTORY = "inventory_json"
    }
}
