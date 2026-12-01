package com.finshield.mobile.ui.screens

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.CloudQueue
import androidx.compose.material.icons.filled.PrivacyTip
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.platform.permissions.PermissionManager
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.BackendStatusChip
import com.finshield.mobile.ui.components.PermissionStatusRow
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.HighRiskRose
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.ShieldBlue
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.SuspiciousAmber
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary

@Composable
fun SettingsPermissionsScreen(viewModel: FinShieldViewModel) {
    val context = LocalContext.current
    val prefs by viewModel.preferences.collectAsState()
    val perms by viewModel.permissions.collectAsState()
    val busy by viewModel.busy.collectAsState()
    val statusFeedback by viewModel.statusFeedback.collectAsState()

    var backendUrlInput by remember(prefs.backendBaseUrl) {
        mutableStateOf(prefs.backendBaseUrl)
    }
    var pairingCodeInput by remember { mutableStateOf("") }

    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) {
        viewModel.refreshPermissions()
    }

    val smsLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) {
        viewModel.refreshPermissions()
    }

    val notificationLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) {
        viewModel.refreshPermissions()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(text = "Settings & Permissions", style = MaterialTheme.typography.headlineSmall)
            Text(
                text = "Transparent Android permission controls, opt-in monitoring toggles, and optional backend companion pairing.",
                color = TextSecondary,
                fontSize = 13.sp
            )
        }

        // 1. Master Protection Toggle
        item {
            SecurityCard(
                borderColor = if (prefs.masterProtectionEnabled) {
                    SafeEmerald.copy(alpha = 0.45f)
                } else {
                    SuspiciousAmber.copy(alpha = 0.45f)
                }
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (prefs.masterProtectionEnabled) {
                                "Real-Time Protection: Active"
                            } else {
                                "Real-Time Protection: Paused"
                            },
                            style = MaterialTheme.typography.titleMedium
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "When paused, automatic SMS and notification screening are suspended while manual tools remain available.",
                            color = TextSecondary,
                            fontSize = 12.sp
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Switch(
                        checked = prefs.masterProtectionEnabled,
                        onCheckedChange = { viewModel.toggleMasterProtection(it) },
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = NavyBackground,
                            checkedTrackColor = SafeEmerald
                        )
                    )
                }
            }
        }

        // 2. Android Runtime & Special Permissions
        item {
            Text(
                text = "ANDROID PERMISSIONS",
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            PermissionStatusRow(
                title = "Camera (CAMERA)",
                description = "Used exclusively inside FinShield to scan UPI and web QR codes locally with ML Kit.",
                granted = perms.cameraGranted,
                actionLabel = "Allow",
                onAction = { cameraLauncher.launch(Manifest.permission.CAMERA) }
            )
        }

        item {
            PermissionStatusRow(
                title = "SMS Screening (RECEIVE_SMS)",
                description = "Optional permission to evaluate incoming SMS texts in real time. OTPs and PINs are never stored.",
                granted = perms.smsReceiveGranted,
                actionLabel = "Allow",
                onAction = { smsLauncher.launch(Manifest.permission.RECEIVE_SMS) }
            )
        }

        item {
            PermissionStatusRow(
                title = "Security Alerts (POST_NOTIFICATIONS)",
                description = "Displays immediate system warnings when a high-risk or suspicious message is detected.",
                granted = perms.notificationsGranted,
                actionLabel = "Allow",
                onAction = {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        viewModel.refreshPermissions()
                    }
                }
            )
        }

        item {
            PermissionStatusRow(
                title = "Notification Listener Access",
                description = "Explicit Android setting required to inspect incoming WhatsApp or UPI payment notification previews. Never accesses private chat databases.",
                granted = perms.notificationListenerEnabled,
                actionLabel = "Open Settings",
                onAction = {
                    context.startActivity(PermissionManager.createNotificationListenerSettingsIntent())
                }
            )
        }

        // 3. Opt-In Background Monitoring Toggles
        item {
            Text(
                text = "OPT-IN MONITORING CHANNELS",
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            SecurityCard {
                MonitoringToggleRow(
                    title = "Automatic SMS Threat Screening",
                    subtitle = "Requires RECEIVE_SMS permission. Scans incoming SMS alerts using on-device heuristics (and backend when connected).",
                    checked = prefs.smsAutoMonitorEnabled,
                    enabled = perms.smsReceiveGranted && prefs.masterProtectionEnabled,
                    onCheckedChange = { viewModel.toggleSmsAutoMonitor(it) }
                )

                Spacer(modifier = Modifier.height(12.dp))

                MonitoringToggleRow(
                    title = "WhatsApp Notification Preview Analysis",
                    subtitle = "Requires Notification Access. Evaluates notification preview text only; never reads private WhatsApp chat history.",
                    checked = prefs.whatsappNotificationMonitorEnabled,
                    enabled = perms.notificationListenerEnabled && prefs.masterProtectionEnabled,
                    onCheckedChange = { viewModel.toggleWhatsappNotificationMonitor(it) }
                )

                Spacer(modifier = Modifier.height(12.dp))

                MonitoringToggleRow(
                    title = "UPI Collect Notification Alerts",
                    subtitle = "Requires Notification Access. Flags high-risk collect or refund scam prompts shown in payment notifications.",
                    checked = prefs.upiNotificationMonitorEnabled,
                    enabled = perms.notificationListenerEnabled && prefs.masterProtectionEnabled,
                    onCheckedChange = { viewModel.toggleUpiNotificationMonitor(it) }
                )
            }
        }

        // 4. Privacy Guarantee Banner
        item {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = NavySurfaceElevated,
                border = BorderStroke(1.dp, ShieldBlue.copy(alpha = 0.35f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.PrivacyTip,
                        contentDescription = null,
                        tint = ShieldBlue,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = "Privacy Commitment: FinShield never requests or stores bank passwords, UPI PINs, or OTPs. WhatsApp screening inspects only Android notification previews you explicitly allow.",
                        color = TextPrimary,
                        fontSize = 12.sp
                    )
                }
            }
        }

        // 5. Optional Backend Sync Section (FinShield /api/android or Python FastAPI)
        item {
            Text(
                text = "BACKEND COMPANION SYNC (OPTIONAL)",
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            SecurityCard(
                borderColor = if (prefs.backendConnected) {
                    SafeEmerald.copy(alpha = 0.45f)
                } else {
                    ShieldCyan.copy(alpha = 0.3f)
                }
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Connection Status", style = MaterialTheme.typography.titleMedium)
                    BackendStatusChip(state = viewModel.getBackendState())
                }

                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = if (prefs.backendConnected) {
                        "Device ID: ${prefs.deviceId} · Synced with ${prefs.backendBaseUrl}"
                    } else {
                        "Not connected. On-device fraud detection runs locally until you pair with your FinShield /api/android or Python FastAPI server."
                    },
                    color = TextSecondary,
                    fontSize = 12.sp
                )

                Spacer(modifier = Modifier.height(10.dp))
                OutlinedTextField(
                    value = backendUrlInput,
                    onValueChange = { backendUrlInput = it },
                    label = { Text("Server Base URL") },
                    placeholder = { Text("https://your-finshield-host") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                if (!prefs.backendConnected) {
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = pairingCodeInput,
                        onValueChange = { pairingCodeInput = it },
                        label = { Text("Device Pairing Code") },
                        placeholder = { Text("6-character code from Real-Time Protection web dashboard") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                statusFeedback?.let { feedback ->
                    Spacer(modifier = Modifier.height(10.dp))
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = NavySurfaceElevated
                    ) {
                        Text(
                            text = feedback,
                            color = ShieldCyan,
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(10.dp)
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                if (!prefs.backendConnected) {
                    Button(
                        onClick = {
                            viewModel.connectBackendCompanion(backendUrlInput, pairingCodeInput)
                        },
                        enabled = !busy && backendUrlInput.isNotBlank() && pairingCodeInput.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ShieldCyan,
                            contentColor = NavyBackground
                        ),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        if (busy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = NavyBackground
                            )
                        } else {
                            Icon(Icons.Default.CloudQueue, contentDescription = null)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Connect & Pair Device", fontWeight = FontWeight.Bold)
                        }
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedButton(
                            onClick = { viewModel.syncBackendPermissions() },
                            enabled = !busy,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Sync, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Sync Permissions", fontSize = 12.sp)
                        }

                        OutlinedButton(
                            onClick = { viewModel.disconnectBackendCompanion() },
                            enabled = !busy,
                            border = BorderStroke(1.dp, HighRiskRose.copy(alpha = 0.55f)),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Default.CloudOff,
                                contentDescription = null,
                                tint = HighRiskRose,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Disconnect", color = HighRiskRose, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MonitoringToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    enabled: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                color = if (enabled) TextPrimary else TextSecondary,
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp
            )
            Spacer(modifier = Modifier.height(3.dp))
            Text(text = subtitle, color = TextSecondary, fontSize = 12.sp)
        }
        Spacer(modifier = Modifier.width(10.dp))
        Switch(
            checked = checked,
            enabled = enabled,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = NavyBackground,
                checkedTrackColor = ShieldCyan
            )
        )
    }
}
