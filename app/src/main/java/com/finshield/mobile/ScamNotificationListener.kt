package com.finshield.mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat

class ScamNotificationListener : NotificationListenerService() {

    private val channelId = "finshield_alerts"

    override fun onCreate() {
        super.onCreate()
        createAlertChannel()
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        createAlertChannel()
    }

    private fun createAlertChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "FinShield Security Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "High priority FinShield scam alerts"
                enableVibration(true)
            }
            getSystemService(NotificationManager::class.java)
                ?.createNotificationChannel(channel)
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val packageName = sbn.packageName

        // Prevent app from analyzing its own warning notifications
        if (packageName == applicationContext.packageName) return

        val category = ScamAnalyzer.categoryFromPackageName(packageName)
        val supportedApps = setOf(
            "com.whatsapp",
            "com.whatsapp.w4b",
            "com.google.android.gm",
            "com.microsoft.office.outlook",
            "com.yahoo.mobile.client.android.mail",
            "com.google.android.apps.messaging",
            "com.android.messaging",
            "com.samsung.android.messaging",
            "com.phonepe.app",
            "com.google.android.apps.nbu.paisa.user",
            "net.one97.paytm",
            "in.org.npci.upiapp",
            "com.sbi.upi",
            "org.telegram.messenger",
            "com.truecaller"
        )

        if (packageName !in supportedApps) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
            ?: extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString()
            ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString() ?: ""
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString() ?: ""

        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        val lineText = lines?.joinToString(" ") ?: ""

        val message = buildString {
            if (bigText.isNotBlank()) {
                append(bigText)
            } else if (text.isNotBlank()) {
                append(text)
            }
            if (lineText.isNotBlank() && !contains(lineText, ignoreCase = true)) {
                append(" ").append(lineText)
            }
            if (subText.isNotBlank() && !contains(subText, ignoreCase = true)) {
                append(" ").append(subText)
            }
        }.trim()

        if (title.isBlank() && message.isBlank()) return

        val sender = if (title.isNotBlank()) title else appName(packageName)
        val content = if (title.isNotBlank()) "$title: $message" else message

        val analysis = ScamAnalyzer.analyze(content, category)

        if (analysis.isSuspicious) {
            val alert = ScamAlert(
                sender = sender,
                sourceApp = appName(packageName),
                category = category,
                messageText = content,
                riskScore = analysis.riskScore,
                riskLevel = analysis.riskLevel,
                threatCategory = analysis.threatCategory,
                reason = analysis.reason,
                recommendedAction = analysis.recommendedAction
            )

            val added = AlertRepository.addAlert(applicationContext, alert)
            if (added) {
                val appDisplayName = appName(packageName)
                val alertTitle = "⚠️ FinShield Alert: ${analysis.riskScore}% ${analysis.riskLevel.name} ($appDisplayName)"
                val alertText = "From: $sender\n$content\n\nReason: ${analysis.reason}\n💡 Action: ${analysis.recommendedAction}"

                val notification = NotificationCompat.Builder(this, channelId)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(alertTitle)
                    .setContentText("From $sender: ${analysis.reason}")
                    .setStyle(NotificationCompat.BigTextStyle().bigText(alertText))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setAutoCancel(true)
                    .build()

                getSystemService(NotificationManager::class.java)
                    ?.notify(sbn.id + packageName.hashCode(), notification)
            }
        } else {
            AlertRepository.recordSafeMessage(applicationContext)
        }
    }

    private fun appName(packageName: String): String {
        return when (packageName) {
            "com.whatsapp", "com.whatsapp.w4b" -> "WhatsApp"
            "com.google.android.gm" -> "Gmail"
            "com.microsoft.office.outlook" -> "Outlook"
            "com.yahoo.mobile.client.android.mail" -> "Yahoo Mail"
            "com.google.android.apps.messaging",
            "com.android.messaging",
            "com.samsung.android.messaging" -> "SMS / Messages"
            "com.phonepe.app" -> "PhonePe"
            "com.google.android.apps.nbu.paisa.user" -> "Google Pay"
            "net.one97.paytm" -> "Paytm"
            "in.org.npci.upiapp" -> "BHIM UPI"
            "com.sbi.upi" -> "BHIM SBI"
            "org.telegram.messenger" -> "Telegram"
            "com.truecaller" -> "Truecaller"
            else -> "App"
        }
    }
}
