package com.finshield.mobile.platform.notifications

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.finshield.mobile.domain.model.FraudAlertRecord
import com.finshield.mobile.domain.model.RiskClassification

object FraudAlertNotifier {
    private const val CHANNEL_ID = "finshield_threat_alerts"

    fun ensureChannel(context: Context) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "FinShield Fraud Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Instant security alerts for Suspicious and High Risk messages or transactions."
            }
            manager.createNotificationChannel(channel)
        }
    }

    fun showThreatNotification(context: Context, alert: FraudAlertRecord) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        ensureChannel(context)

        val prefix = if (alert.classification == RiskClassification.HIGH_RISK) "HIGH RISK" else "SUSPICIOUS"
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("$prefix · ${alert.channel.label} (${alert.riskScore}/100)")
            .setContentText("${alert.source}: ${alert.explanation}")
            .setStyle(NotificationCompat.BigTextStyle().bigText("${alert.explanation}\n\nAction: ${alert.recommendedAction}"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(context).notify(alert.id.hashCode(), notification)
    }
}
