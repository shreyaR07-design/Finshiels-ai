package com.finshield.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val FinShieldDarkColorScheme = darkColorScheme(
    primary = ShieldCyan,
    onPrimary = NavyBackground,
    secondary = ShieldIndigo,
    onSecondary = TextPrimary,
    background = NavyBackground,
    onBackground = TextPrimary,
    surface = NavySurface,
    onSurface = TextPrimary,
    surfaceVariant = NavySurfaceElevated,
    onSurfaceVariant = TextSecondary,
    outline = NavyBorder,
    error = HighRiskRose,
    onError = TextPrimary
)

@Composable
fun FinShieldMobileTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FinShieldDarkColorScheme,
        typography = FinShieldTypography,
        content = content
    )
}
