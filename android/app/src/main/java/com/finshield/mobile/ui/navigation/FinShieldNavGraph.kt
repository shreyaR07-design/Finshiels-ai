package com.finshield.mobile.ui.navigation

import androidx.annotation.StringRes
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Sms
import androidx.compose.ui.graphics.vector.ImageVector
import com.finshield.mobile.R

sealed class FinShieldRoute(
    val route: String,
    val label: String,
    @StringRes val labelRes: Int,
    val icon: ImageVector
) {
    data object Dashboard : FinShieldRoute("dashboard", "Home", R.string.nav_home, Icons.Default.Dashboard)
    data object SmsFraud : FinShieldRoute("sms", "SMS", R.string.nav_sms, Icons.Default.Sms)
    data object LinkScanner : FinShieldRoute("links", "Links", R.string.nav_links, Icons.Default.Link)
    data object QrScanner : FinShieldRoute("qr", "QR Scan", R.string.nav_qr, Icons.Default.QrCodeScanner)
    data object UpiSafety : FinShieldRoute("upi", "UPI", R.string.nav_upi, Icons.Default.AccountBalanceWallet)
    data object VideoLibrary : FinShieldRoute("videos", "Videos", R.string.nav_videos, Icons.Default.PlayCircle)
    data object AlertHistory : FinShieldRoute("alerts", "Alerts", R.string.nav_alerts, Icons.Default.History)
    data object Settings : FinShieldRoute("settings", "Settings", R.string.nav_settings, Icons.Default.Settings)

    companion object {
        val bottomBarDestinations = listOf(Dashboard, SmsFraud, QrScanner, UpiSafety, VideoLibrary, Settings)
    }
}
