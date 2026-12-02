package com.finshield.mobile

import android.content.Context
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class ScamAlert(
    val id: String = UUID.randomUUID().toString(),
    val sender: String,
    val sourceApp: String,
    val category: MessageCategory,
    val messageText: String,
    val riskScore: Int,
    val riskLevel: RiskLevel,
    val threatCategory: ThreatCategory,
    val reason: String,
    val recommendedAction: String = "",
    val timestamp: Long = System.currentTimeMillis()
)

object AlertRepository {
    private const val PREFS_NAME = "finshield_alerts_prefs"
    private const val KEY_ALERTS_JSON = "alerts_json"
    private const val KEY_SAFE_COUNT = "safe_count"
    private const val KEY_SUSPICIOUS_COUNT = "suspicious_count"

    val alerts = mutableStateListOf<ScamAlert>()
    var safeMessageCount = mutableStateOf(0)
    var suspiciousMessageCount = mutableStateOf(0)

    private val dedupeMap = mutableMapOf<String, Long>()
    private var isInitialized = false

    fun init(context: Context) {
        if (isInitialized) return
        isInitialized = true

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        safeMessageCount.value = prefs.getInt(KEY_SAFE_COUNT, 0)
        suspiciousMessageCount.value = prefs.getInt(KEY_SUSPICIOUS_COUNT, 0)

        val jsonStr = prefs.getString(KEY_ALERTS_JSON, null)
        if (!jsonStr.isNullOrBlank()) {
            try {
                val array = JSONArray(jsonStr)
                val loaded = mutableListOf<ScamAlert>()
                for (i in 0 until array.length()) {
                    val obj = array.getJSONObject(i)
                    loaded.add(
                        ScamAlert(
                            id = obj.optString("id", UUID.randomUUID().toString()),
                            sender = obj.optString("sender", "Unknown"),
                            sourceApp = obj.optString("sourceApp", "App"),
                            category = MessageCategory.valueOf(obj.optString("category", MessageCategory.OTHER.name)),
                            messageText = obj.optString("messageText", ""),
                            riskScore = obj.optInt("riskScore", 0),
                            riskLevel = RiskLevel.valueOf(obj.optString("riskLevel", RiskLevel.SAFE.name)),
                            threatCategory = ThreatCategory.valueOf(obj.optString("threatCategory", ThreatCategory.UNSAFE.name)),
                            reason = obj.optString("reason", ""),
                            recommendedAction = obj.optString("recommendedAction", ""),
                            timestamp = obj.optLong("timestamp", System.currentTimeMillis())
                        )
                    )
                }
                alerts.clear()
                alerts.addAll(loaded.sortedByDescending { it.timestamp })
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    fun isDuplicate(sender: String, messageText: String): Boolean {
        val key = "${sender.trim().lowercase()}_${messageText.trim().lowercase()}"
        val now = System.currentTimeMillis()
        val lastSeen = dedupeMap[key]
        if (lastSeen != null && (now - lastSeen) < 120_000) { // 2 minute deduplication window
            return true
        }
        dedupeMap[key] = now
        return false
    }

    fun addAlert(context: Context, alert: ScamAlert): Boolean {
        init(context)
        if (isDuplicate(alert.sender, alert.messageText)) {
            return false
        }

        alerts.add(0, alert)
        suspiciousMessageCount.value += 1
        saveToPrefs(context)
        return true
    }

    fun recordSafeMessage(context: Context) {
        init(context)
        safeMessageCount.value += 1
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putInt(KEY_SAFE_COUNT, safeMessageCount.value).apply()
    }

    fun clearAlerts(context: Context) {
        init(context)
        alerts.clear()
        saveToPrefs(context)
    }

    private fun saveToPrefs(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val array = JSONArray()
        // Save latest 50 alerts
        alerts.take(50).forEach { alert ->
            val obj = JSONObject()
            obj.put("id", alert.id)
            obj.put("sender", alert.sender)
            obj.put("sourceApp", alert.sourceApp)
            obj.put("category", alert.category.name)
            obj.put("messageText", alert.messageText)
            obj.put("riskScore", alert.riskScore)
            obj.put("riskLevel", alert.riskLevel.name)
            obj.put("threatCategory", alert.threatCategory.name)
            obj.put("reason", alert.reason)
            obj.put("recommendedAction", alert.recommendedAction)
            obj.put("timestamp", alert.timestamp)
            array.put(obj)
        }

        prefs.edit()
            .putString(KEY_ALERTS_JSON, array.toString())
            .putInt(KEY_SUSPICIOUS_COUNT, suspiciousMessageCount.value)
            .putInt(KEY_SAFE_COUNT, safeMessageCount.value)
            .apply()
    }
}
