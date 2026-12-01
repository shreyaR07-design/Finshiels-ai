package com.finshield.mobile

import android.content.Context
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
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
import com.finshield.mobile.domain.model.BackendConnectionState
import com.finshield.mobile.platform.locale.AppLanguageManager
import com.finshield.mobile.platform.locale.LocalUserProfile
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.BackendStatusChip
import com.finshield.mobile.ui.components.LanguageSelectionList
import com.finshield.mobile.ui.navigation.FinShieldRoute
import com.finshield.mobile.ui.screens.AlertHistoryScreen
import com.finshield.mobile.ui.screens.DashboardScreen
import com.finshield.mobile.ui.screens.LinkScannerScreen
import com.finshield.mobile.ui.screens.QrScannerScreen
import com.finshield.mobile.ui.screens.SettingsPermissionsScreen
import com.finshield.mobile.ui.screens.SmsFraudScreen
import com.finshield.mobile.ui.screens.UpiSafetyScreen
import com.finshield.mobile.ui.screens.VideoLibraryScreen
import com.finshield.mobile.ui.theme.FinShieldMobileTheme
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavySurface
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary

class MainActivity : AppCompatActivity() {

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLanguageManager.wrapContext(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        AppLanguageManager.applyStoredLocaleOnStartup(this)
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

    val prefs by viewModel.preferences.collectAsState()
    val selectedLanguage by viewModel.selectedLanguage.collectAsState()
    val needsLanguageOnboarding by viewModel.needsLanguageOnboarding.collectAsState()
    val userProfile by viewModel.userProfile.collectAsState()
    val backendState = viewModel.getBackendState()

    var showProfileLanguageDialog by remember { mutableStateOf(false) }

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
                            text = stringResource(R.string.brand_title),
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 18.sp
                        )
                    }
                },
                actions = {
                    val liveBackendState = if (!prefs.backendConnected) {
                        BackendConnectionState.NOT_CONNECTED
                    } else if (!prefs.masterProtectionEnabled) {
                        BackendConnectionState.PAUSED
                    } else {
                        backendState
                    }
                    BackendStatusChip(state = liveBackendState)
                    IconButton(onClick = { showProfileLanguageDialog = true }) {
                        Icon(
                            imageVector = Icons.Default.AccountCircle,
                            contentDescription = stringResource(R.string.cd_user_profile),
                            tint = ShieldCyan
                        )
                    }
                    IconButton(onClick = { navigateToRoute(FinShieldRoute.AlertHistory.route) }) {
                        Icon(
                            imageVector = Icons.Default.Notifications,
                            contentDescription = stringResource(R.string.cd_alert_history),
                            tint = ShieldCyan
                        )
                    }
                    Spacer(modifier = Modifier.width(4.dp))
                }
            )
        },
        bottomBar = {
            NavigationBar(containerColor = NavySurface) {
                FinShieldRoute.bottomBarDestinations.forEach { destination ->
                    val selected = currentRoute == destination.route
                    val destLabel = stringResource(destination.labelRes)
                    NavigationBarItem(
                        selected = selected,
                        onClick = { navigateToRoute(destination.route) },
                        icon = {
                            Icon(
                                imageVector = destination.icon,
                                contentDescription = destLabel
                            )
                        },
                        label = {
                            Text(
                                text = destLabel,
                                fontSize = 10.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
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
            composable(FinShieldRoute.VideoLibrary.route) {
                VideoLibraryScreen()
            }
            composable(FinShieldRoute.AlertHistory.route) {
                AlertHistoryScreen(viewModel = viewModel)
            }
            composable(FinShieldRoute.Settings.route) {
                SettingsPermissionsScreen(viewModel = viewModel)
            }
        }
    }

    // First-Time Application Launch Language Selection Dialog
    if (needsLanguageOnboarding) {
        AlertDialog(
            onDismissRequest = { viewModel.dismissLanguageOnboarding() },
            containerColor = NavySurfaceElevated,
            titleContentColor = TextPrimary,
            textContentColor = TextSecondary,
            icon = {
                Icon(
                    imageVector = Icons.Default.Language,
                    contentDescription = null,
                    tint = ShieldCyan,
                    modifier = Modifier.size(30.dp)
                )
            },
            title = {
                Text(
                    text = stringResource(R.string.lang_onboarding_title),
                    fontWeight = FontWeight.Bold,
                    lineHeight = 26.sp
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = stringResource(R.string.lang_onboarding_subtitle),
                        fontSize = 13.sp,
                        lineHeight = 19.sp
                    )
                    LanguageSelectionList(
                        selectedLanguage = selectedLanguage,
                        onSelectLanguage = { lang ->
                            viewModel.selectLanguage(lang, completeOnboarding = false)
                        }
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = { viewModel.selectLanguage(selectedLanguage, completeOnboarding = true) },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = ShieldCyan,
                        contentColor = NavyBackground
                    )
                ) {
                    Text(
                        text = stringResource(R.string.lang_onboarding_continue),
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        )
    }

    // Quick User Profile & Language Modal from TopAppBar
    if (showProfileLanguageDialog && !needsLanguageOnboarding) {
        var nameInput by remember(userProfile.fullName) { mutableStateOf(userProfile.fullName) }
        var emailInput by remember(userProfile.email) { mutableStateOf(userProfile.email) }
        var savedNotice by remember { mutableStateOf(false) }

        AlertDialog(
            onDismissRequest = { showProfileLanguageDialog = false },
            containerColor = NavySurfaceElevated,
            titleContentColor = TextPrimary,
            textContentColor = TextSecondary,
            title = {
                Text(
                    text = stringResource(R.string.profile_title),
                    fontWeight = FontWeight.Bold,
                    lineHeight = 24.sp
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = stringResource(R.string.profile_subtitle),
                        fontSize = 12.sp,
                        lineHeight = 18.sp
                    )
                    OutlinedTextField(
                        value = nameInput,
                        onValueChange = { nameInput = it; savedNotice = false },
                        label = { Text(stringResource(R.string.profile_name_label)) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = emailInput,
                        onValueChange = { emailInput = it; savedNotice = false },
                        label = { Text(stringResource(R.string.profile_email_label)) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (savedNotice) {
                        Text(
                            text = stringResource(R.string.profile_saved_msg),
                            color = SafeEmerald,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = stringResource(R.string.lang_card_title),
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp
                    )
                    LanguageSelectionList(
                        selectedLanguage = selectedLanguage,
                        onSelectLanguage = { lang ->
                            viewModel.selectLanguage(lang, completeOnboarding = true)
                        }
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.saveUserProfile(
                            LocalUserProfile(
                                fullName = nameInput,
                                email = emailInput,
                                phoneHint = userProfile.phoneHint
                            )
                        )
                        savedNotice = true
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = ShieldCyan,
                        contentColor = NavyBackground
                    )
                ) {
                    Text(
                        text = stringResource(R.string.profile_save_button),
                        fontWeight = FontWeight.Bold
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showProfileLanguageDialog = false }) {
                    Text(
                        text = stringResource(R.string.profile_close),
                        color = TextSecondary
                    )
                }
            }
        )
    }
}
