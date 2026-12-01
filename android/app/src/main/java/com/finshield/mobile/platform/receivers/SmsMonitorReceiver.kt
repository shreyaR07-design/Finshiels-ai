package com.finshield.mobile.platform.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.finshield.mobile.FinShieldApplication
import com.finshield.mobile.domain.model.ThreatChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Opt-in SMS receiver that screens incoming SMS messages using Android-supported APIs
 * only when the user has granted RECEIVE_SMS and enabled SMS monitoring.
 */
class SmsMonitorReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val app = context.applicationContext as? FinShieldApplication ?: return
        val repo = app.securityRepository
        val prefs = repo.preferences.value
        val perms = repo.permissions.value

        if (!prefs.masterProtectionEnabled || !prefs.smsAutoMonitorEnabled || !perms.smsReceiveGranted) {
            return
        }

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        val sender = messages.firstOrNull()?.displayOriginatingAddress ?: "SMS Sender"
        val body = messages.joinToString(separator = "") { it.displayMessageBody.orEmpty() }.trim()
        if (body.isBlank()) return

        val pendingResult = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                repo.evaluateAndRecordMessage(
                    sender = sender,
                    messageText = body,
                    channel = ThreatChannel.SMS,
                    notifyIfThreat = true
                )
            } finally {
                pendingResult.finish()
            }
        }
    }
}
