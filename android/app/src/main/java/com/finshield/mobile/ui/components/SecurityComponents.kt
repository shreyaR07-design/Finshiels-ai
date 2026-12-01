package com.finshield.mobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.BackendConnectionState
import com.finshield.mobile.domain.model.FraudAlertRecord
import com.finshield.mobile.domain.model.FraudAnalysisResult
import com.finshield.mobile.domain.model.RiskClassification
import com.finshield.mobile.platform.locale.AppLanguage
import com.finshield.mobile.ui.theme.HighRiskRose
import com.finshield.mobile.ui.theme.HighRiskRoseContainer
import com.finshield.mobile.ui.theme.NavyBorder
import com.finshield.mobile.ui.theme.NavySurface
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.SafeEmeraldContainer
import com.finshield.mobile.ui.theme.ShieldBlue
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.SuspiciousAmber
import com.finshield.mobile.ui.theme.SuspiciousAmberContainer
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun LanguageSelectionList(
    selectedLanguage: AppLanguage,
    onSelectLanguage: (AppLanguage) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        AppLanguage.entries.forEach { lang ->
            val selected = lang == selectedLanguage
            val displayText = when (lang) {
                AppLanguage.ENGLISH -> stringResource(R.string.lang_english_label)
                AppLanguage.KANNADA -> stringResource(R.string.lang_kannada_label)
                AppLanguage.HINDI -> stringResource(R.string.lang_hindi_label)
            }
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelectLanguage(lang) },
                shape = RoundedCornerShape(12.dp),
                color = if (selected) ShieldCyan.copy(alpha = 0.16f) else NavySurfaceElevated,
                border = BorderStroke(
                    width = if (selected) 1.5.dp else 1.dp,
                    color = if (selected) ShieldCyan else NavyBorder
                )
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = displayText,
                            color = if (selected) ShieldCyan else TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                            lineHeight = 20.sp
                        )
                    }
                    if (selected) {
                        Icon(
                            imageVector = Icons.Default.CheckCircle,
                            contentDescription = null,
                            tint = ShieldCyan,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun RiskBadge(
    classification: RiskClassification,
    score: Int? = null,
    modifier: Modifier = Modifier
) {
    val (fg, bg) = when (classification) {
        RiskClassification.SAFE -> SafeEmerald to SafeEmeraldContainer.copy(alpha = 0.45f)
        RiskClassification.SUSPICIOUS -> SuspiciousAmber to SuspiciousAmberContainer.copy(alpha = 0.45f)
        RiskClassification.HIGH_RISK -> HighRiskRose to HighRiskRoseContainer.copy(alpha = 0.45f)
    }
    val labelText = stringResource(classification.labelRes)

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(50),
        color = bg,
        border = BorderStroke(1.dp, fg.copy(alpha = 0.55f))
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(fg)
            )
            Text(
                text = if (score != null) "$labelText ($score)" else labelText,
                color = fg,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun BackendStatusChip(state: BackendConnectionState) {
    val (color, labelRes) = when (state) {
        BackendConnectionState.CONNECTED -> SafeEmerald to R.string.backend_chip_connected
        BackendConnectionState.PAUSED -> SuspiciousAmber to R.string.backend_chip_paused
        BackendConnectionState.NOT_CONNECTED -> TextSecondary to R.string.backend_chip_not_connected
    }

    Surface(
        shape = RoundedCornerShape(8.dp),
        color = NavySurfaceElevated,
        border = BorderStroke(1.dp, color.copy(alpha = 0.4f))
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(color)
            )
            Text(
                text = stringResource(labelRes),
                color = color,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1
            )
        }
    }
}

@Composable
fun SecurityCard(
    modifier: Modifier = Modifier,
    borderColor: Color = NavyBorder,
    content: @Composable () -> Unit
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = NavySurface),
        border = BorderStroke(1.dp, borderColor)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            content()
        }
    }
}

@Composable
fun MetricTile(
    label: String,
    value: String,
    accent: Color = ShieldCyan,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = NavySurfaceElevated),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.35f))
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                text = label,
                color = TextSecondary,
                fontSize = 11.sp,
                lineHeight = 16.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = value,
                color = TextPrimary,
                fontSize = 22.sp,
                fontWeight = FontWeight.ExtraBold,
                fontFamily = FontFamily.Monospace
            )
        }
    }
}

@Composable
fun AnalysisResultPanel(result: FraudAnalysisResult) {
    val borderColor = when (result.classification) {
        RiskClassification.SAFE -> SafeEmerald.copy(alpha = 0.45f)
        RiskClassification.SUSPICIOUS -> SuspiciousAmber.copy(alpha = 0.5f)
        RiskClassification.HIGH_RISK -> HighRiskRose.copy(alpha = 0.55f)
    }

    SecurityCard(borderColor = borderColor) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = result.title,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f)
            )
            Spacer(modifier = Modifier.width(8.dp))
            RiskBadge(classification = result.classification, score = result.riskScore)
        }

        Spacer(modifier = Modifier.height(10.dp))
        Text(text = result.explanation, color = TextPrimary, fontSize = 13.sp, lineHeight = 20.sp)

        if (result.indicators.isNotEmpty()) {
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = stringResource(R.string.threat_indicators_heading),
                color = ShieldBlue,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(modifier = Modifier.height(4.dp))
            result.indicators.forEach { indicator ->
                Text(
                    text = "• $indicator",
                    color = TextSecondary,
                    fontSize = 12.sp,
                    lineHeight = 18.sp,
                    modifier = Modifier.padding(vertical = 2.dp)
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))
        Surface(
            shape = RoundedCornerShape(10.dp),
            color = NavySurfaceElevated,
            border = BorderStroke(1.dp, NavyBorder)
        ) {
            Column(modifier = Modifier.padding(10.dp)) {
                Text(
                    text = stringResource(R.string.recommended_action_heading),
                    color = ShieldCyan,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = result.recommendedAction,
                    color = TextPrimary,
                    fontSize = 12.sp,
                    lineHeight = 18.sp
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = stringResource(R.string.engine_label, result.evaluatedBy),
            color = TextSecondary,
            fontSize = 11.sp
        )
    }
}

@Composable
fun AlertHistoryCard(
    alert: FraudAlertRecord,
    onAcknowledge: (() -> Unit)? = null
) {
    val icon: ImageVector = when (alert.classification) {
        RiskClassification.HIGH_RISK -> Icons.Default.ErrorOutline
        RiskClassification.SUSPICIOUS -> Icons.Default.Warning
        RiskClassification.SAFE -> Icons.Default.CheckCircle
    }
    val tint = when (alert.classification) {
        RiskClassification.HIGH_RISK -> HighRiskRose
        RiskClassification.SUSPICIOUS -> SuspiciousAmber
        RiskClassification.SAFE -> SafeEmerald
    }
    val channelName = stringResource(alert.channel.labelRes)

    SecurityCard(
        borderColor = if (alert.acknowledged) NavyBorder else tint.copy(alpha = 0.45f)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(imageVector = icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                Text(
                    text = "$channelName · ${alert.source}",
                    color = TextPrimary,
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp,
                    maxLines = 1
                )
            }
            RiskBadge(classification = alert.classification, score = alert.riskScore)
        }

        Spacer(modifier = Modifier.height(8.dp))
        Text(text = alert.previewSnippet, color = TextSecondary, fontSize = 12.sp, lineHeight = 18.sp, maxLines = 2)
        Spacer(modifier = Modifier.height(6.dp))
        Text(text = alert.recommendedAction, color = ShieldBlue, fontSize = 12.sp, lineHeight = 18.sp)

        Spacer(modifier = Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = SimpleDateFormat("MMM d, HH:mm", Locale.getDefault()).format(Date(alert.timestampMillis)),
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            if (!alert.acknowledged && onAcknowledge != null) {
                OutlinedButton(
                    onClick = onAcknowledge,
                    border = BorderStroke(1.dp, ShieldCyan.copy(alpha = 0.5f))
                ) {
                    Text(stringResource(R.string.action_acknowledge), color = ShieldCyan, fontSize = 11.sp)
                }
            }
        }
    }
}

@Composable
fun PermissionStatusRow(
    title: String,
    description: String,
    granted: Boolean,
    actionLabel: String,
    onAction: () -> Unit
) {
    SecurityCard(borderColor = if (granted) SafeEmerald.copy(alpha = 0.35f) else NavyBorder) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(text = title, color = TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 20.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text(text = description, color = TextSecondary, fontSize = 12.sp, lineHeight = 18.sp)
            }
            Spacer(modifier = Modifier.width(10.dp))
            Button(
                onClick = onAction,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (granted) SafeEmeraldContainer else ShieldCyan,
                    contentColor = if (granted) SafeEmerald else Color(0xFF040711)
                )
            ) {
                Icon(Icons.Default.Shield, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = if (granted) stringResource(R.string.permission_granted_label) else actionLabel,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}
