package com.finshield.mobile.platform.permissions

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.finshield.mobile.domain.model.PermissionSnapshot
import com.finshield.mobile.platform.notifications.FinShieldNotificationListenerService

object PermissionManager {

    fun readSnapshot(context: Context): PermissionSnapshot {
        val cameraGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED

        val smsGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECEIVE_SMS
        ) == PackageManager.PERMISSION_GRANTED

        val notificationsGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }

        val listenerEnabled = isNotificationListenerEnabled(context)

        return PermissionSnapshot(
            cameraGranted = cameraGranted,
            smsReceiveGranted = smsGranted,
            notificationsGranted = notificationsGranted,
            notificationListenerEnabled = listenerEnabled
        )
    }

    fun isNotificationListenerEnabled(context: Context): Boolean {
        val flat = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners"
        ) ?: return false

        val expectedComponent = ComponentName(
            context,
            FinShieldNotificationListenerService::class.java
        ).flattenToString()

        return flat.split(':').any { it.equals(expectedComponent, ignoreCase = true) }
    }

    fun createNotificationListenerSettingsIntent(): Intent {
        return Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
}
