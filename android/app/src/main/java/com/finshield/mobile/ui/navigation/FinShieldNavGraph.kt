package com.finshield.mobile.ui.navigation

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Sms
import androidx.compose.ui.graphics.vector.ImageVector

sealed class FinShieldRoute(
    val route: String,
    val label: String,
    val icon: ImageVector
) {
    data object Dashboard : FinShieldRoute("dashboard", "Home", Icons.Default.Dashboard)
    data object SmsFraud : FinShieldRoute("sms", "SMS", Icons.Default.Sms)
    data object LinkScanner : FinShieldRoute("links", "Links", Icons.Default.Link)
    data object QrScanner : FinShieldRoute("qr", "QR Scan", Icons.Default.QrCodeScanner)
    data object UpiSafety : FinShieldRoute("upi", "UPI", Icons.Default.AccountBalanceWallet)
    data object AlertHistory : FinShieldRoute("alerts", "Alerts", Icons.Default.History)
    data object Settings : FinShieldRoute("settings", "Settings", Icons.Default.Settings)

    companion object {
        val bottomBarDestinations = listOf(Dashboard, SmsFraud, QrScanner, UpiSafety, AlertHistory, Settings)
    }
}
