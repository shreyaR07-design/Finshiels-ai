package com.finshield.mobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Sms
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.RiskClassification
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.AlertHistoryCard
import com.finshield.mobile.ui.components.BackendStatusChip
import com.finshield.mobile.ui.components.MetricTile
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.navigation.FinShieldRoute
import com.finshield.mobile.ui.theme.HighRiskRose
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavyBorder
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.ShieldBlue
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.SuspiciousAmber
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary

@Composable
fun DashboardScreen(
    viewModel: FinShieldViewModel,
    onNavigate: (String) -> Unit
) {
    val prefs by viewModel.preferences.collectAsState()
    val perms by viewModel.permissions.collectAsState()
    val alerts by viewModel.alerts.collectAsState()

    val isActive = prefs.masterProtectionEnabled
    val backendState = viewModel.getBackendState()
    val highRiskCount = alerts.count { it.classification == RiskClassification.HIGH_RISK }
    val unreadCount = alerts.count { !it.acknowledged }
    val grantedPermissionsCount = listOf(
        perms.cameraGranted,
        perms.smsReceiveGranted,
        perms.notificationsGranted,
        perms.notificationListenerEnabled
    ).count { it }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Security Status Hero Card
        item {
            SecurityCard(
                borderColor = if (isActive) SafeEmerald.copy(alpha = 0.45f) else SuspiciousAmber.copy(alpha = 0.5f)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = if (isActive) SafeEmerald else SuspiciousAmber,
                            modifier = Modifier.size(34.dp)
                        )
                        Column {
                            Text(
                                text = stringResource(
                                    if (isActive) R.string.dash_guard_active else R.string.dash_guard_paused
                                ),
                                style = MaterialTheme.typography.titleMedium
                            )
                            Text(
                                text = stringResource(
                                    if (isActive) R.string.dash_guard_active_desc else R.string.dash_guard_paused_desc
                                ),
                                color = TextSecondary,
                                fontSize = 12.sp,
                                lineHeight = 18.sp
                            )
                        }
                    }

                    Button(
                        onClick = { viewModel.toggleMasterProtection(!isActive) },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (isActive) NavySurfaceElevated else ShieldCyan,
                            contentColor = if (isActive) SuspiciousAmber else NavyBackground
                        ),
                        border = if (isActive) BorderStroke(1.dp, SuspiciousAmber.copy(alpha = 0.5f)) else null
                    ) {
                        Icon(
                            imageVector = if (isActive) Icons.Default.Pause else Icons.Default.PlayArrow,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(if (isActive) R.string.dash_pause else R.string.dash_resume),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    BackendStatusChip(state = backendState)
                    TextButton(onClick = { onNavigate(FinShieldRoute.Settings.route) }) {
                        Text(stringResource(R.string.dash_manage_connection), color = ShieldCyan, fontSize = 12.sp)
                    }
                }
            }
        }

        // Key Telemetry Tiles
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                MetricTile(
                    label = stringResource(R.string.dash_metric_total_scans),
                    value = alerts.size.toString(),
                    accent = ShieldCyan,
                    modifier = Modifier.weight(1f)
                )
                MetricTile(
                    label = stringResource(R.string.dash_metric_high_risk),
                    value = highRiskCount.toString(),
                    accent = HighRiskRose,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                MetricTile(
                    label = stringResource(R.string.dash_metric_permissions),
                    value = "$grantedPermissionsCount / 4",
                    accent = ShieldBlue,
                    modifier = Modifier.weight(1f)
                )
                MetricTile(
                    label = stringResource(R.string.dash_metric_unread_alerts),
                    value = unreadCount.toString(),
                    accent = SuspiciousAmber,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        // Security Modules Quick Access
        item {
            Text(
                text = stringResource(R.string.dash_security_tools),
                color = ShieldBlue,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(modifier = Modifier.height(8.dp))

            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickToolTile(
                        title = stringResource(R.string.dash_tool_sms_title),
                        subtitle = stringResource(
                            if (perms.smsReceiveGranted && prefs.smsAutoMonitorEnabled) {
                                R.string.dash_tool_sms_live
                            } else {
                                R.string.dash_tool_sms_manual
                            }
                        ),
                        icon = Icons.Default.Sms,
                        accent = ShieldCyan,
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(FinShieldRoute.SmsFraud.route) }
                    )
                    QuickToolTile(
                        title = stringResource(R.string.dash_tool_links_title),
                        subtitle = stringResource(R.string.dash_tool_links_sub),
                        icon = Icons.Default.Link,
                        accent = ShieldBlue,
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(FinShieldRoute.LinkScanner.route) }
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickToolTile(
                        title = stringResource(R.string.dash_tool_qr_title),
                        subtitle = stringResource(R.string.dash_tool_qr_sub),
                        icon = Icons.Default.QrCodeScanner,
                        accent = SafeEmerald,
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(FinShieldRoute.QrScanner.route) }
                    )
                    QuickToolTile(
                        title = stringResource(R.string.dash_tool_upi_title),
                        subtitle = stringResource(R.string.dash_tool_upi_sub),
                        icon = Icons.Default.AccountBalanceWallet,
                        accent = SuspiciousAmber,
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(FinShieldRoute.UpiSafety.route) }
                    )
                }

                QuickToolTile(
                    title = stringResource(R.string.dash_tool_videos_title),
                    subtitle = stringResource(R.string.dash_tool_videos_sub),
                    icon = Icons.Default.PlayCircle,
                    accent = ShieldCyan,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { onNavigate(FinShieldRoute.VideoLibrary.route) }
                )
            }
        }

        // Transparent Monitoring Coverage Note
        item {
            SecurityCard {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(Icons.Default.Security, contentDescription = null, tint = ShieldCyan)
                    Text(
                        text = stringResource(R.string.dash_readiness_title),
                        style = MaterialTheme.typography.titleMedium
                    )
                }
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = stringResource(
                        if (perms.smsReceiveGranted && prefs.smsAutoMonitorEnabled) {
                            R.string.dash_readiness_sms_active
                        } else {
                            R.string.dash_readiness_sms_inactive
                        }
                    ),
                    color = TextSecondary,
                    fontSize = 12.sp,
                    lineHeight = 18.sp
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = stringResource(
                        if (perms.notificationListenerEnabled) {
                            R.string.dash_readiness_notif_active
                        } else {
                            R.string.dash_readiness_notif_inactive
                        }
                    ),
                    color = TextSecondary,
                    fontSize = 12.sp,
                    lineHeight = 18.sp
                )
                Spacer(modifier = Modifier.height(8.dp))
                TextButton(onClick = { onNavigate(FinShieldRoute.Settings.route) }) {
                    Icon(Icons.Default.Settings, contentDescription = null, tint = ShieldCyan, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(stringResource(R.string.dash_configure_sync), color = ShieldCyan, fontSize = 12.sp)
                }
            }
        }

        // Recent Alerts Section
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = stringResource(R.string.dash_recent_alerts),
                    color = ShieldBlue,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold
                )
                if (alerts.isNotEmpty()) {
                    TextButton(onClick = { onNavigate(FinShieldRoute.AlertHistory.route) }) {
                        Text(stringResource(R.string.dash_view_all, alerts.size), color = ShieldCyan, fontSize = 12.sp)
                    }
                }
            }
        }

        if (alerts.isEmpty()) {
            item {
                SecurityCard {
                    Text(
                        text = stringResource(R.string.dash_empty_alerts_title),
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                        lineHeight = 20.sp
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = stringResource(R.string.dash_empty_alerts_desc),
                        color = TextSecondary,
                        fontSize = 12.sp,
                        lineHeight = 18.sp
                    )
                }
            }
        } else {
            items(alerts.take(4), key = { it.id }) { alert ->
                AlertHistoryCard(
                    alert = alert,
                    onAcknowledge = { viewModel.acknowledgeAlert(alert.id) }
                )
            }
        }
    }
}

@Composable
private fun QuickToolTile(
    title: String,
    subtitle: String,
    icon: ImageVector,
    accent: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = NavySurfaceElevated),
        border = BorderStroke(1.dp, NavyBorder)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Icon(imageVector = icon, contentDescription = title, tint = accent, modifier = Modifier.size(24.dp))
            Spacer(modifier = Modifier.height(10.dp))
            Text(text = title, color = TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 20.sp)
            Spacer(modifier = Modifier.height(2.dp))
            Text(text = subtitle, color = TextSecondary, fontSize = 11.sp, lineHeight = 16.sp)
        }
    }
}
