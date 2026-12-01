package com.finshield.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.BackendStatusChip
import com.finshield.mobile.ui.navigation.FinShieldRoute
import com.finshield.mobile.ui.screens.AlertHistoryScreen
import com.finshield.mobile.ui.screens.DashboardScreen
import com.finshield.mobile.ui.screens.LinkScannerScreen
import com.finshield.mobile.ui.screens.QrScannerScreen
import com.finshield.mobile.ui.screens.SettingsPermissionsScreen
import com.finshield.mobile.ui.screens.SmsFraudScreen
import com.finshield.mobile.ui.screens.UpiSafetyScreen
import com.finshield.mobile.ui.theme.FinShieldMobileTheme
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavySurface
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            FinShieldMobileTheme {
                FinShieldAppRoot()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FinShieldAppRoot(
    viewModel: FinShieldViewModel = viewModel()
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    // Refresh permissions whenever user returns from system Settings screens
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.refreshPermissions()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    // Observe preferences so TopAppBar status updates reactively
    val prefs by viewModel.preferences.collectAsState()
    val backendState = viewModel.getBackendState()

    val navigateToRoute: (String) -> Unit = { route ->
        navController.navigate(route) {
            popUpTo(navController.graph.findStartDestination().id) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = NavyBackground,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = NavySurface,
                    titleContentColor = TextPrimary
                ),
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = ShieldCyan,
                            modifier = Modifier.size(22.dp)
                        )
                        Text(
                            text = "FinShield",
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 18.sp
                        )
                    }
                },
                actions = {
                    val liveBackendState = if (!prefs.backendConnected) {
                        com.finshield.mobile.domain.model.BackendConnectionState.NOT_CONNECTED
                    } else if (!prefs.masterProtectionEnabled) {
                        com.finshield.mobile.domain.model.BackendConnectionState.PAUSED
                    } else {
                        backendState
                    }
                    BackendStatusChip(state = liveBackendState)
                    Spacer(modifier = Modifier.width(12.dp))
                }
            )
        },
        bottomBar = {
            NavigationBar(containerColor = NavySurface) {
                FinShieldRoute.bottomBarDestinations.forEach { destination ->
                    val selected = currentRoute == destination.route
                    NavigationBarItem(
                        selected = selected,
                        onClick = { navigateToRoute(destination.route) },
                        icon = {
                            Icon(
                                imageVector = destination.icon,
                                contentDescription = destination.label
                            )
                        },
                        label = {
                            Text(
                                text = destination.label,
                                fontSize = 10.sp,
                                maxLines = 1
                            )
                        },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = ShieldCyan,
                            selectedTextColor = ShieldCyan,
                            indicatorColor = NavySurfaceElevated,
                            unselectedIconColor = TextSecondary,
                            unselectedTextColor = TextSecondary
                        )
                    )
                }
            }
        }
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = FinShieldRoute.Dashboard.route,
            modifier = Modifier.padding(innerPadding)
        ) {
            composable(FinShieldRoute.Dashboard.route) {
                DashboardScreen(viewModel = viewModel, onNavigate = navigateToRoute)
            }
            composable(FinShieldRoute.SmsFraud.route) {
                SmsFraudScreen(viewModel = viewModel)
            }
            composable(FinShieldRoute.LinkScanner.route) {
                LinkScannerScreen(viewModel = viewModel)
            }
            composable(FinShieldRoute.QrScanner.route) {
                QrScannerScreen(viewModel = viewModel)
            }
            composable(FinShieldRoute.UpiSafety.route) {
                UpiSafetyScreen(viewModel = viewModel)
            }
            composable(FinShieldRoute.AlertHistory.route) {
                AlertHistoryScreen(viewModel = viewModel)
            }
            composable(FinShieldRoute.Settings.route) {
                SettingsPermissionsScreen(viewModel = viewModel)
            }
        }
    }
}
