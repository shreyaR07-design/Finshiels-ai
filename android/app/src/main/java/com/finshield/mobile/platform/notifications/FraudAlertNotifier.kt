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
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.FraudAlertRecord
import com.finshield.mobile.domain.model.RiskClassification
import com.finshield.mobile.platform.locale.AppLanguageManager

object FraudAlertNotifier {
    private const val CHANNEL_ID = "finshield_threat_alerts"

    fun ensureChannel(context: Context) {
        val localized = AppLanguageManager.wrapContext(context)
        val manager = localized.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            localized.getString(R.string.notif_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = localized.getString(R.string.notif_channel_description)
        }
        manager.createNotificationChannel(channel)
    }

    fun showThreatNotification(context: Context, alert: FraudAlertRecord) {
        val localized = AppLanguageManager.wrapContext(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                localized,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        ensureChannel(localized)

        val prefix = if (alert.classification == RiskClassification.HIGH_RISK) {
            localized.getString(R.string.notif_prefix_high_risk)
        } else {
            localized.getString(R.string.notif_prefix_suspicious)
        }
        val channelLabel = localized.getString(alert.channel.labelRes)
        val title = localized.getString(
            R.string.notif_title_format,
            prefix,
            channelLabel,
            alert.riskScore
        )
        val bigText = localized.getString(
            R.string.notif_action_format,
            alert.explanation,
            alert.recommendedAction
        )

        val notification = NotificationCompat.Builder(localized, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText("${alert.source}: ${alert.explanation}")
            .setStyle(NotificationCompat.BigTextStyle().bigText(bigText))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(localized).notify(alert.id.hashCode(), notification)
    }
}
