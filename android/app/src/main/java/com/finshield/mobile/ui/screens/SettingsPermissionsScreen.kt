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
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Person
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.platform.locale.LocalUserProfile
import com.finshield.mobile.platform.permissions.PermissionManager
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.BackendStatusChip
import com.finshield.mobile.ui.components.LanguageSelectionList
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
    val selectedLanguage by viewModel.selectedLanguage.collectAsState()
    val userProfile by viewModel.userProfile.collectAsState()

    var nameInput by remember(userProfile.fullName) { mutableStateOf(userProfile.fullName) }
    var emailInput by remember(userProfile.email) { mutableStateOf(userProfile.email) }
    var phoneInput by remember(userProfile.phoneHint) { mutableStateOf(userProfile.phoneHint) }
    var profileSavedNotice by remember { mutableStateOf(false) }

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
            Text(text = stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineSmall)
            Text(
                text = stringResource(R.string.settings_subtitle),
                color = TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.sp
            )
        }

        // 0A. App Language Selection Card (English, Kannada, Hindi)
        item {
            Text(
                text = stringResource(R.string.lang_section_title),
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            SecurityCard(borderColor = ShieldCyan.copy(alpha = 0.45f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Language,
                        contentDescription = null,
                        tint = ShieldCyan,
                        modifier = Modifier.size(22.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.lang_card_title),
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = stringResource(R.string.lang_card_subtitle),
                            color = TextSecondary,
                            fontSize = 12.sp,
                            lineHeight = 18.sp
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                LanguageSelectionList(
                    selectedLanguage = selectedLanguage,
                    onSelectLanguage = { lang ->
                        viewModel.selectLanguage(lang, completeOnboarding = true)
                    }
                )
            }
        }

        // 0B. User Profile Card
        item {
            Text(
                text = stringResource(R.string.profile_section_title),
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            SecurityCard {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Person,
                        contentDescription = null,
                        tint = ShieldCyan,
                        modifier = Modifier.size(22.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = userProfile.fullName.ifBlank { stringResource(R.string.profile_guest_name) },
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = stringResource(R.string.lang_current_badge, selectedLanguage.nativeLabel),
                            color = ShieldCyan,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = nameInput,
                    onValueChange = { nameInput = it; profileSavedNotice = false },
                    label = { Text(stringResource(R.string.profile_name_label)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = emailInput,
                    onValueChange = { emailInput = it; profileSavedNotice = false },
                    label = { Text(stringResource(R.string.profile_email_label)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = phoneInput,
                    onValueChange = { phoneInput = it; profileSavedNotice = false },
                    label = { Text(stringResource(R.string.profile_phone_label)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                if (profileSavedNotice) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = stringResource(R.string.profile_saved_msg),
                        color = SafeEmerald,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
                Spacer(modifier = Modifier.height(10.dp))
                Button(
                    onClick = {
                        viewModel.saveUserProfile(
                            LocalUserProfile(
                                fullName = nameInput,
                                email = emailInput,
                                phoneHint = phoneInput
                            )
                        )
                        profileSavedNotice = true
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = ShieldCyan,
                        contentColor = NavyBackground
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(stringResource(R.string.profile_save_button), fontWeight = FontWeight.Bold)
                }
            }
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
                            text = stringResource(
                                if (prefs.masterProtectionEnabled) {
                                    R.string.settings_rt_active
                                } else {
                                    R.string.settings_rt_paused
                                }
                            ),
                            style = MaterialTheme.typography.titleMedium
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = stringResource(R.string.settings_rt_desc),
                            color = TextSecondary,
                            fontSize = 12.sp,
                            lineHeight = 18.sp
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
                text = stringResource(R.string.settings_android_perms_heading),
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            PermissionStatusRow(
                title = stringResource(R.string.settings_perm_camera_title),
                description = stringResource(R.string.settings_perm_camera_desc),
                granted = perms.cameraGranted,
                actionLabel = stringResource(R.string.settings_allow_btn),
                onAction = { cameraLauncher.launch(Manifest.permission.CAMERA) }
            )
        }

        item {
            PermissionStatusRow(
                title = stringResource(R.string.settings_perm_sms_title),
                description = stringResource(R.string.settings_perm_sms_desc),
                granted = perms.smsReceiveGranted,
                actionLabel = stringResource(R.string.settings_allow_btn),
                onAction = { smsLauncher.launch(Manifest.permission.RECEIVE_SMS) }
            )
        }

        item {
            PermissionStatusRow(
                title = stringResource(R.string.settings_perm_notif_title),
                description = stringResource(R.string.settings_perm_notif_desc),
                granted = perms.notificationsGranted,
                actionLabel = stringResource(R.string.settings_allow_btn),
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
                title = stringResource(R.string.settings_perm_listener_title),
                description = stringResource(R.string.settings_perm_listener_desc),
                granted = perms.notificationListenerEnabled,
                actionLabel = stringResource(R.string.settings_open_settings_btn),
                onAction = {
                    context.startActivity(PermissionManager.createNotificationListenerSettingsIntent())
                }
            )
        }

        // 3. Opt-In Background Monitoring Toggles
        item {
            Text(
                text = stringResource(R.string.settings_channels_heading),
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }

        item {
            SecurityCard {
                MonitoringToggleRow(
                    title = stringResource(R.string.settings_chan_sms_title),
                    subtitle = stringResource(R.string.settings_chan_sms_sub),
                    checked = prefs.smsAutoMonitorEnabled,
                    enabled = perms.smsReceiveGranted && prefs.masterProtectionEnabled,
                    onCheckedChange = { viewModel.toggleSmsAutoMonitor(it) }
                )

                Spacer(modifier = Modifier.height(12.dp))

                MonitoringToggleRow(
                    title = stringResource(R.string.settings_chan_wa_title),
                    subtitle = stringResource(R.string.settings_chan_wa_sub),
                    checked = prefs.whatsappNotificationMonitorEnabled,
                    enabled = perms.notificationListenerEnabled && prefs.masterProtectionEnabled,
                    onCheckedChange = { viewModel.toggleWhatsappNotificationMonitor(it) }
                )

                Spacer(modifier = Modifier.height(12.dp))

                MonitoringToggleRow(
                    title = stringResource(R.string.settings_chan_upi_title),
                    subtitle = stringResource(R.string.settings_chan_upi_sub),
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
                        text = stringResource(R.string.settings_privacy_banner),
                        color = TextPrimary,
                        fontSize = 12.sp,
                        lineHeight = 18.sp
                    )
                }
            }
        }

        // 5. Optional Backend Sync Section
        item {
            Text(
                text = stringResource(R.string.settings_backend_heading),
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
                    Text(stringResource(R.string.settings_backend_status_title), style = MaterialTheme.typography.titleMedium)
                    BackendStatusChip(state = viewModel.getBackendState())
                }

                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = if (prefs.backendConnected) {
                        stringResource(R.string.settings_backend_connected_info, prefs.deviceId, prefs.backendBaseUrl)
                    } else {
                        stringResource(R.string.settings_backend_disconnected_info)
                    },
                    color = TextSecondary,
                    fontSize = 12.sp,
                    lineHeight = 18.sp
                )

                Spacer(modifier = Modifier.height(10.dp))
                OutlinedTextField(
                    value = backendUrlInput,
                    onValueChange = { backendUrlInput = it },
                    label = { Text(stringResource(R.string.settings_backend_url_label)) },
                    placeholder = { Text(stringResource(R.string.settings_backend_url_placeholder)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                if (!prefs.backendConnected) {
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = pairingCodeInput,
                        onValueChange = { pairingCodeInput = it },
                        label = { Text(stringResource(R.string.settings_backend_code_label)) },
                        placeholder = { Text(stringResource(R.string.settings_backend_code_placeholder)) },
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
                            Text(stringResource(R.string.settings_backend_connect_btn), fontWeight = FontWeight.Bold)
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
                            Text(stringResource(R.string.settings_backend_sync_btn), fontSize = 12.sp)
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
                            Text(stringResource(R.string.settings_backend_disconnect_btn), color = HighRiskRose, fontSize = 12.sp)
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
                fontSize = 14.sp,
                lineHeight = 20.sp
            )
            Spacer(modifier = Modifier.height(3.dp))
            Text(text = subtitle, color = TextSecondary, fontSize = 12.sp, lineHeight = 18.sp)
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
