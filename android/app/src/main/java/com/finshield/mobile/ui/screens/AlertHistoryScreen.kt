package com.finshield.mobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.RiskClassification
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.AlertHistoryCard
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.HighRiskRose
import com.finshield.mobile.ui.theme.NavyBorder
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.SuspiciousAmber
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary

@Composable
fun AlertHistoryScreen(viewModel: FinShieldViewModel) {
    val alerts by viewModel.alerts.collectAsState()
    var selectedFilter by remember { mutableStateOf<RiskClassification?>(null) }

    val filteredAlerts = remember(alerts, selectedFilter) {
        if (selectedFilter == null) alerts else alerts.filter { it.classification == selectedFilter }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(text = stringResource(R.string.alerts_title), style = MaterialTheme.typography.headlineSmall)
                    Text(
                        text = stringResource(R.string.alerts_count_subtitle, alerts.size),
                        color = TextSecondary,
                        fontSize = 13.sp,
                        lineHeight = 19.sp
                    )
                }

                if (alerts.isNotEmpty()) {
                    OutlinedButton(
                        onClick = { viewModel.clearAlerts() },
                        border = BorderStroke(1.dp, HighRiskRose.copy(alpha = 0.5f))
                    ) {
                        Icon(
                            imageVector = Icons.Default.DeleteOutline,
                            contentDescription = null,
                            tint = HighRiskRose,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.alerts_clear_btn), color = HighRiskRose, fontSize = 12.sp)
                    }
                }
            }
        }

        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val filters: List<Pair<RiskClassification?, String>> = listOf(
                    null to stringResource(R.string.alerts_filter_all, alerts.size),
                    RiskClassification.HIGH_RISK to stringResource(
                        R.string.alerts_filter_high_risk,
                        alerts.count { it.classification == RiskClassification.HIGH_RISK }
                    ),
                    RiskClassification.SUSPICIOUS to stringResource(
                        R.string.alerts_filter_suspicious,
                        alerts.count { it.classification == RiskClassification.SUSPICIOUS }
                    ),
                    RiskClassification.SAFE to stringResource(
                        R.string.alerts_filter_safe,
                        alerts.count { it.classification == RiskClassification.SAFE }
                    )
                )

                filters.forEach { (classification, label) ->
                    val selected = selectedFilter == classification
                    val accent = when (classification) {
                        RiskClassification.HIGH_RISK -> HighRiskRose
                        RiskClassification.SUSPICIOUS -> SuspiciousAmber
                        RiskClassification.SAFE -> SafeEmerald
                        null -> ShieldCyan
                    }
                    FilterChip(
                        selected = selected,
                        onClick = { selectedFilter = classification },
                        label = {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = accent.copy(alpha = 0.2f),
                            selectedLabelColor = accent,
                            containerColor = NavySurfaceElevated,
                            labelColor = TextSecondary
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = selected,
                            borderColor = NavyBorder,
                            selectedBorderColor = accent.copy(alpha = 0.6f)
                        )
                    )
                }
            }
        }

        if (filteredAlerts.isEmpty()) {
            item {
                SecurityCard {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = ShieldCyan,
                            modifier = Modifier.size(22.dp)
                        )
                        Column {
                            Text(
                                text = stringResource(R.string.alerts_empty_title),
                                color = TextPrimary,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                lineHeight = 20.sp
                            )
                            Spacer(modifier = Modifier.height(3.dp))
                            Text(
                                text = stringResource(R.string.alerts_empty_desc),
                                color = TextSecondary,
                                fontSize = 12.sp,
                                lineHeight = 18.sp
                            )
                        }
                    }
                }
            }
        } else {
            items(filteredAlerts, key = { it.id }) { alert ->
                AlertHistoryCard(
                    alert = alert,
                    onAcknowledge = { viewModel.acknowledgeAlert(alert.id) }
                )
            }
        }
    }
}
