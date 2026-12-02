package com.finshield.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Telephony
import androidx.core.app.NotificationCompat

class SmsReceiver : BroadcastReceiver() {

    private val channelId = "finshield_alerts"

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        val sender = messages[0].displayOriginatingAddress ?: "SMS"
        val messageText = buildString {
            messages.forEach { append(it.displayMessageBody ?: "") }
        }.trim()

        if (messageText.isBlank()) return

        val analysis = ScamAnalyzer.analyze(messageText, MessageCategory.SMS)

        if (analysis.isSuspicious) {
            val alert = ScamAlert(
                sender = sender,
                sourceApp = "SMS",
                category = MessageCategory.SMS,
                messageText = messageText,
                riskScore = analysis.riskScore,
                riskLevel = analysis.riskLevel,
                threatCategory = analysis.threatCategory,
                reason = analysis.reason,
                recommendedAction = analysis.recommendedAction
            )

            val added = AlertRepository.addAlert(context, alert)
            if (added) {
                postSystemAlert(context, sender, messageText, analysis)
            }
        } else {
            AlertRepository.recordSafeMessage(context)
        }
    }

    private fun postSystemAlert(context: Context, sender: String, messageText: String, analysis: ScamAnalysisResult) {
        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "FinShield Security Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "High priority FinShield scam alerts"
                enableVibration(true)
            }
            notificationManager.createNotificationChannel(channel)
        }

        val alertTitle = "⚠️ FinShield SMS Alert: ${analysis.riskScore}% ${analysis.riskLevel.name}"
        val alertText = "From: $sender\n$messageText\n\nReason: ${analysis.reason}\n💡 Action: ${analysis.recommendedAction}"

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(alertTitle)
            .setContentText("From $sender: ${analysis.reason}")
            .setStyle(NotificationCompat.BigTextStyle().bigText(alertText))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(System.currentTimeMillis().toInt(), notification)
    }
}
