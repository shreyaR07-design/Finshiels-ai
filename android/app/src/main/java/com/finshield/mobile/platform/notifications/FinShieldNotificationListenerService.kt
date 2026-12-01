package com.finshield.mobile.platform.notifications

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.finshield.mobile.FinShieldApplication
import com.finshield.mobile.domain.model.ThreatChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Explicitly user-enabled NotificationListenerService.
 * Inspects public system notification previews (never private WhatsApp chat databases)
 * for WhatsApp and supported UPI notification alerts when enabled in Settings.
 */
class FinShieldNotificationListenerService : NotificationListenerService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    companion object {
        private val WHATSAPP_PACKAGES = setOf("com.whatsapp", "com.whatsapp.w4b")
        private val UPI_PACKAGES = setOf(
            "com.phonepe.app",
            "com.google.android.apps.nbu.paisa.user",
            "net.one97.paytm",
            "in.org.npci.upiapp"
        )
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val packageName = sbn?.packageName ?: return
        val app = applicationContext as? FinShieldApplication ?: return
        val repo = app.securityRepository
        val prefs = repo.preferences.value

        if (!prefs.masterProtectionEnabled) return

        val channel = when {
            packageName in WHATSAPP_PACKAGES && prefs.whatsappNotificationMonitorEnabled ->
                ThreatChannel.WHATSAPP_NOTIFICATION
            packageName in UPI_PACKAGES && prefs.upiNotificationMonitorEnabled ->
                ThreatChannel.UPI
            else -> return
        }

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()

        val combined = listOf(title, text).filter { it.isNotBlank() }.joinToString(" — ").trim()
        if (combined.length < 6) return

        scope.launch {
            repo.evaluateAndRecordMessage(
                sender = title.ifBlank { packageName },
                messageText = combined,
                channel = channel,
                notifyIfThreat = true
            )
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.cancel()
    }
}
