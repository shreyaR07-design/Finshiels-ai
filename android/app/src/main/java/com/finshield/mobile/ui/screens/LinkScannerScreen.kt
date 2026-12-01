package com.finshield.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Link
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.TextSecondary

@Composable
fun LinkScannerScreen(viewModel: FinShieldViewModel) {
    val result by viewModel.urlResult.collectAsState()
    val busy by viewModel.busy.collectAsState()
    var urlInput by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(text = stringResource(R.string.link_title), style = MaterialTheme.typography.headlineSmall)
            Text(
                text = stringResource(R.string.link_subtitle),
                color = TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.sp
            )
        }

        item {
            SecurityCard {
                OutlinedTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    label = { Text(stringResource(R.string.link_input_label)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = { viewModel.scanSuspiciousUrl(urlInput) },
                        enabled = !busy && urlInput.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ShieldCyan,
                            contentColor = NavyBackground
                        ),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Link, contentDescription = null)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.link_scan_btn), fontWeight = FontWeight.Bold)
                    }

                    OutlinedButton(
                        onClick = {
                            urlInput = "http://gpay-scratch-reward99.buzz/claim-cashback.html"
                        }
                    ) {
                        Text(stringResource(R.string.link_sample_btn), fontSize = 12.sp)
                    }
                }
            }
        }

        result?.let { scan ->
            item {
                AnalysisResultPanel(result = scan)
            }
        }
    }
}
