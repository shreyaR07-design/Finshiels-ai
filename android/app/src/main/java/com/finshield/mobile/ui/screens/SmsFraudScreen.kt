package com.finshield.mobile.ui.screens

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Sms
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.AnalysisResultPanel
import com.finshield.mobile.ui.components.PermissionStatusRow
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.TextSecondary

@Composable
fun SmsFraudScreen(viewModel: FinShieldViewModel) {
    val perms by viewModel.permissions.collectAsState()
    val prefs by viewModel.preferences.collectAsState()
    val result by viewModel.smsResult.collectAsState()
    val busy by viewModel.busy.collectAsState()

    var sender by remember { mutableStateOf("") }
    var messageText by remember { mutableStateOf("") }

    val smsPermissionLauncher = rememberLauncherForActivityResult(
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
            Text(text = stringResource(R.string.sms_title), style = MaterialTheme.typography.headlineSmall)
            Text(
                text = stringResource(R.string.sms_subtitle),
                color = TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.sp
            )
        }

        item {
            PermissionStatusRow(
                title = stringResource(R.string.sms_perm_title),
                description = stringResource(
                    if (perms.smsReceiveGranted && prefs.smsAutoMonitorEnabled) {
                        R.string.sms_perm_active
                    } else if (perms.smsReceiveGranted) {
                        R.string.sms_perm_granted_inactive
                    } else {
                        R.string.sms_perm_missing
                    }
                ),
                granted = perms.smsReceiveGranted,
                actionLabel = stringResource(R.string.sms_perm_grant_btn),
                onAction = { smsPermissionLauncher.launch(Manifest.permission.RECEIVE_SMS) }
            )
        }

        item {
            SecurityCard {
                Text(stringResource(R.string.sms_card_title), style = MaterialTheme.typography.titleMedium)
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = sender,
                    onValueChange = { sender = it },
                    label = { Text(stringResource(R.string.sms_sender_label)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(10.dp))
                OutlinedTextField(
                    value = messageText,
                    onValueChange = { messageText = it },
                    label = { Text(stringResource(R.string.sms_message_label)) },
                    minLines = 4,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = { viewModel.analyzeSmsMessage(sender, messageText) },
                        enabled = !busy && messageText.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ShieldCyan,
                            contentColor = NavyBackground
                        ),
                        modifier = Modifier.weight(1f)
                    ) {
                        if (busy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = NavyBackground
                            )
                        } else {
                            Icon(Icons.Default.Sms, contentDescription = null)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(stringResource(R.string.sms_analyze_btn), fontWeight = FontWeight.Bold)
                        }
                    }

                    OutlinedButton(
                        onClick = {
                            sender = "AD-SBIKYC"
                            messageText = "URGENT: Your SBI KYC has expired! Update within 2 hours at http://sbi-online-kyc-update.xyz/login.php or account will be blocked."
                        }
                    ) {
                        Icon(Icons.Default.Security, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.sms_sample_btn), fontSize = 12.sp)
                    }
                }
            }
        }

        result?.let { analysis ->
            item {
                AnalysisResultPanel(result = analysis)
            }
        }
    }
}
