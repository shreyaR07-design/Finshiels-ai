package com.finshield.mobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.UpiCheckInput
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.AnalysisResultPanel
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.SuspiciousAmber
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary

@Composable
fun UpiSafetyScreen(viewModel: FinShieldViewModel) {
    val result by viewModel.upiResult.collectAsState()
    val busy by viewModel.busy.collectAsState()

    var upiIdOrMobile by remember { mutableStateOf("") }
    var recipientName by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("") }
    var transactionNote by remember { mutableStateOf("") }

    val sampleScamNote = stringResource(R.string.upi_sample_scam_note)
    val sampleSafeNote = stringResource(R.string.upi_sample_safe_note)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(text = stringResource(R.string.upi_title), style = MaterialTheme.typography.headlineSmall)
            Text(
                text = stringResource(R.string.upi_subtitle),
                color = TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.sp
            )
        }

        item {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = NavySurfaceElevated,
                border = BorderStroke(1.dp, SafeEmerald.copy(alpha = 0.4f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Lock,
                        contentDescription = null,
                        tint = SafeEmerald,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = stringResource(R.string.upi_zero_pin_banner),
                        color = TextPrimary,
                        fontSize = 12.sp,
                        lineHeight = 18.sp
                    )
                }
            }
        }

        item {
            SecurityCard {
                Text(stringResource(R.string.upi_card_title), style = MaterialTheme.typography.titleMedium)
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = upiIdOrMobile,
                    onValueChange = { upiIdOrMobile = it },
                    label = { Text(stringResource(R.string.upi_id_label)) },
                    placeholder = { Text(stringResource(R.string.upi_id_placeholder)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = recipientName,
                    onValueChange = { recipientName = it },
                    label = { Text(stringResource(R.string.upi_name_label)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it },
                    label = { Text(stringResource(R.string.upi_amount_label)) },
                    placeholder = { Text(stringResource(R.string.upi_amount_placeholder)) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = transactionNote,
                    onValueChange = { transactionNote = it },
                    label = { Text(stringResource(R.string.upi_note_label)) },
                    placeholder = { Text(stringResource(R.string.upi_note_placeholder)) },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(12.dp))

                Button(
                    onClick = {
                        val parsedAmount = amountText.trim().toDoubleOrNull() ?: 0.0
                        viewModel.checkUpiSafety(
                            UpiCheckInput(
                                upiIdOrMobile = upiIdOrMobile.trim(),
                                recipientName = recipientName.trim(),
                                amountInr = parsedAmount,
                                transactionNote = transactionNote.trim()
                            )
                        )
                    },
                    enabled = !busy && upiIdOrMobile.isNotBlank(),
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
                        Icon(Icons.Default.AccountBalanceWallet, contentDescription = null)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.upi_check_btn), fontWeight = FontWeight.Bold)
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            upiIdOrMobile = "refund.claim-desk@ybl"
                            recipientName = "Customer Care Refund Support"
                            amountText = "19999"
                            transactionNote = sampleScamNote
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Warning,
                            contentDescription = null,
                            tint = SuspiciousAmber,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.upi_test_scam_btn), fontSize = 12.sp)
                    }

                    OutlinedButton(
                        onClick = {
                            upiIdOrMobile = "freshmart.groceries@okhdfcbank"
                            recipientName = "FreshMart Groceries"
                            amountText = "480"
                            transactionNote = sampleSafeNote
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(
                            imageVector = Icons.Default.VerifiedUser,
                            contentDescription = null,
                            tint = SafeEmerald,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.upi_test_safe_btn), fontSize = 12.sp)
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
