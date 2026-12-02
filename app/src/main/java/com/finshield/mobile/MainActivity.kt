package com.finshield.mobile

import android.Manifest
import android.app.LocaleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.LocaleList
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.finshield.mobile.ui.theme.FinshieldMobileTheme
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Navy = Color(0xFF101827)
private val CardColor = Color(0xFF1D2A40)
private val Green = Color(0xFF00D6A0)
private val Red = Color(0xFFFF5252)
private val Orange = Color(0xFFFF9800)
private val White = Color.White
private val Grey = Color(0xFFB8C4D8)

object PermissionHelper {
    fun isNotificationListenerEnabled(context: Context): Boolean {
        val packageName = context.packageName
        val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
        if (flat != null) {
            val names = flat.split(":")
            for (name in names) {
                val componentName = ComponentName.unflattenFromString(name)
                if (componentName != null && componentName.packageName == packageName) {
                    return true
                }
            }
        }
        return false
    }

    fun hasPostNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun hasSmsPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECEIVE_SMS
        ) == PackageManager.PERMISSION_GRANTED
    }
}

object LanguageHelper {
    private const val PREFS_NAME = "finshield_prefs"
    private const val KEY_LANG = "app_language"

    fun getSavedLanguage(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_LANG, "en") ?: "en"
    }

    fun setLanguage(context: Context, languageCode: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_LANG, languageCode).apply()

        val locale = Locale.forLanguageTag(languageCode)
        Locale.setDefault(locale)
        val config = context.resources.configuration
        config.setLocale(locale)
        @Suppress("DEPRECATION")
        context.resources.updateConfiguration(config, context.resources.displayMetrics)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                val localeManager = context.getSystemService(LocaleManager::class.java)
                localeManager?.applicationLocales = LocaleList.forLanguageTags(languageCode)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }
}

enum class NavTab(val titleRes: Int) {
    HOME(R.string.tab_home),
    ALERTS(R.string.tab_alerts),
    LEARN(R.string.tab_learn),
    PROFILE(R.string.tab_profile)
}

data class SafetyTool(
    val id: String,
    val icon: String,
    val nameRes: Int,
    val promptRes: Int
)

val availableTools = listOf(
    SafetyTool("scam_detection", "🛡", R.string.tool_scam_detection, R.string.prompt_scam_detection),
    SafetyTool("url_scanner", "🔗", R.string.tool_url_scanner, R.string.prompt_url_scanner),
    SafetyTool("upi_safety", "💳", R.string.tool_upi_safety, R.string.prompt_upi_safety),
    SafetyTool("transaction_analysis", "📊", R.string.tool_transaction_analysis, R.string.prompt_transaction_analysis),
    SafetyTool("screenshot_scanner", "📷", R.string.tool_screenshot_scanner, R.string.prompt_screenshot_scanner),
    SafetyTool("safety_copilot", "🤖", R.string.tool_safety_copilot, R.string.prompt_safety_copilot)
)

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: Context) {
        val lang = LanguageHelper.getSavedLanguage(newBase)
        val locale = Locale.forLanguageTag(lang)
        Locale.setDefault(locale)
        val config = newBase.resources.configuration
        config.setLocale(locale)
        super.attachBaseContext(newBase.createConfigurationContext(config))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AlertRepository.init(applicationContext)

        setContent {
            FinshieldMobileTheme {
                FinShieldApp(
                    onLanguageChange = { lang ->
                        LanguageHelper.setLanguage(this, lang)
                        recreate()
                    }
                )
            }
        }
    }
}

@Composable
fun FinShieldApp(onLanguageChange: (String) -> Unit = {}) {
    var selectedTab by remember { mutableStateOf(NavTab.HOME) }
    var selectedTool by remember { mutableStateOf<SafetyTool?>(null) }

    Scaffold(
        containerColor = Navy,
        bottomBar = {
            NavigationBar(containerColor = CardColor) {
                NavTab.entries.forEach { tab ->
                    NavigationBarItem(
                        selected = selectedTab == tab,
                        onClick = {
                            selectedTab = tab
                            selectedTool = null
                        },
                        icon = {},
                        label = { Text(stringResource(tab.titleRes), color = White) }
                    )
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .background(Navy)
                .padding(16.dp)
        ) {
            if (selectedTool != null) {
                ToolScreen(
                    tool = selectedTool!!,
                    onBack = { selectedTool = null }
                )
            } else {
                when (selectedTab) {
                    NavTab.HOME -> HomeScreen(onToolClick = { tool -> selectedTool = tool })
                    NavTab.ALERTS -> DashboardAlertsScreen()
                    NavTab.LEARN -> SimpleScreen(
                        title = stringResource(R.string.title_scam_awareness),
                        message = stringResource(R.string.desc_scam_awareness)
                    )
                    NavTab.PROFILE -> ProfileScreen(onLanguageChange = onLanguageChange)
                }
            }
        }
    }
}

@Composable
fun HomeScreen(onToolClick: (SafetyTool) -> Unit) {
    val context = LocalContext.current
    var isListenerEnabled by remember { mutableStateOf(PermissionHelper.isNotificationListenerEnabled(context)) }
    var hasPostNotifPermission by remember { mutableStateOf(PermissionHelper.hasPostNotificationPermission(context)) }
    var hasSmsPermission by remember { mutableStateOf(PermissionHelper.hasSmsPermission(context)) }

    val postNotifLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        hasPostNotifPermission = isGranted
    }

    val smsPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        hasSmsPermission = isGranted
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                isListenerEnabled = PermissionHelper.isNotificationListenerEnabled(context)
                hasPostNotifPermission = PermissionHelper.hasPostNotificationPermission(context)
                hasSmsPermission = PermissionHelper.hasSmsPermission(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text(
                stringResource(R.string.app_name),
                color = Green,
                fontSize = 27.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                stringResource(R.string.tagline),
                color = Grey
            )
        }

        item {
            Spacer(Modifier.height(4.dp))
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF263D5C))) {
                Column(Modifier.padding(18.dp)) {
                    Text(
                        stringResource(R.string.dashboard_title),
                        color = Green,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        stringResource(R.string.dashboard_subtitle),
                        color = White,
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        stringResource(R.string.dashboard_desc),
                        color = Grey
                    )

                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        StatusChip(label = "WhatsApp", active = isListenerEnabled)
                        StatusChip(label = "Email", active = isListenerEnabled)
                        StatusChip(label = "SMS", active = hasSmsPermission || isListenerEnabled)
                    }
                }
            }
        }

        if (!isListenerEnabled) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF5C2626))) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            stringResource(R.string.notif_perm_title),
                            color = Color(0xFFFF6B6B),
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            stringResource(R.string.notif_perm_desc),
                            color = White,
                            fontSize = 14.sp
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "Setup Steps:\n1. Tap 'Enable Notification Access' below.\n2. Locate 'FinShield AI Monitor' in system settings.\n3. Turn the toggle ON and grant access.",
                            color = Grey,
                            fontSize = 12.sp
                        )
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                                context.startActivity(intent)
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFFF6B6B))
                        ) {
                            Text(
                                stringResource(R.string.notif_perm_btn),
                                color = White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }

        if (!hasSmsPermission) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF4A3820))) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            stringResource(R.string.sms_perm_title),
                            color = Orange,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            stringResource(R.string.sms_perm_desc),
                            color = White,
                            fontSize = 14.sp
                        )
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                smsPermissionLauncher.launch(Manifest.permission.RECEIVE_SMS)
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Orange)
                        ) {
                            Text(
                                stringResource(R.string.sms_perm_btn),
                                color = Navy,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }

        if (!hasPostNotifPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF5C4326))) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            stringResource(R.string.notif_post_perm_title),
                            color = Color(0xFFFFB86C),
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            stringResource(R.string.notif_post_perm_desc),
                            color = White,
                            fontSize = 14.sp
                        )
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                postNotifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFFFB86C))
                        ) {
                            Text(
                                stringResource(R.string.notif_post_perm_btn),
                                color = Navy,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }

        item {
            Text(
                stringResource(R.string.security_tools),
                color = White,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )
        }

        items(availableTools.size) { index ->
            val tool = availableTools[index]
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onToolClick(tool) },
                colors = CardDefaults.cardColors(containerColor = CardColor),
                shape = RoundedCornerShape(14.dp)
            ) {
                Row(
                    modifier = Modifier.padding(17.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(tool.icon, fontSize = 23.sp)
                    Spacer(Modifier.width(14.dp))
                    Text(
                        stringResource(tool.nameRes),
                        color = White,
                        modifier = Modifier.weight(1f),
                        fontWeight = FontWeight.SemiBold
                    )
                    Text("›", color = Green, fontSize = 25.sp)
                }
            }
        }
    }
}

@Composable
fun StatusChip(label: String, active: Boolean) {
    Surface(
        color = if (active) Color(0xFF1E3A30) else Color(0xFF3D2626),
        shape = RoundedCornerShape(8.dp)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .background(if (active) Green else Red, shape = RoundedCornerShape(4.dp))
            )
            Spacer(Modifier.width(6.dp))
            Text(label, color = White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
fun DashboardAlertsScreen() {
    val context = LocalContext.current
    var selectedCategoryFilter by remember { mutableStateOf<MessageCategory?>(null) }
    var selectedDetailAlert by remember { mutableStateOf<ScamAlert?>(null) }

    val alerts = AlertRepository.alerts
    val safeCount = AlertRepository.safeMessageCount.value
    val suspiciousCount = AlertRepository.suspiciousMessageCount.value
    val totalCount = safeCount + suspiciousCount

    val filteredAlerts = remember(alerts.size, selectedCategoryFilter) {
        if (selectedCategoryFilter == null) alerts
        else alerts.filter { it.category == selectedCategoryFilter }
    }

    if (selectedDetailAlert != null) {
        AlertDialog(
            onDismissRequest = { selectedDetailAlert = null },
            containerColor = CardColor,
            title = {
                Text(
                    text = "🚨 Threat Analysis Details",
                    color = Green,
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp
                )
            },
            text = {
                val alert = selectedDetailAlert!!
                val dateFormat = remember { SimpleDateFormat("dd MMM yyyy, hh:mm a", Locale.getDefault()) }
                val formattedTime = dateFormat.format(Date(alert.timestamp))

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Source: ${alert.sourceApp} (${alert.category.name})", color = White, fontSize = 14.sp)
                    Text("From: ${alert.sender}", color = White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Text("Risk Score: ${alert.riskScore}% (${alert.riskLevel.name})", color = if (alert.riskScore >= 60) Red else Orange, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("Category: ${alert.threatCategory.name}", color = Green, fontSize = 14.sp)
                    Text("Message Content:", color = Grey, fontSize = 12.sp)
                    Surface(color = Navy, shape = RoundedCornerShape(6.dp), modifier = Modifier.fillMaxWidth()) {
                        Text(alert.messageText, color = White, fontSize = 13.sp, modifier = Modifier.padding(8.dp))
                    }
                    Text("Reason: ${alert.reason}", color = Color(0xFFFF8A8A), fontSize = 13.sp)
                    if (alert.recommendedAction.isNotBlank()) {
                        Text("Recommended Action: ${alert.recommendedAction}", color = Green, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Text("Detected: $formattedTime", color = Grey, fontSize = 11.sp)
                }
            },
            confirmButton = {
                Button(
                    onClick = { selectedDetailAlert = null },
                    colors = ButtonDefaults.buttonColors(containerColor = Green)
                ) {
                    Text("Close", color = Navy, fontWeight = FontWeight.Bold)
                }
            }
        )
    }

    LazyColumn(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text(
                stringResource(R.string.title_security_alerts),
                color = Green,
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                stringResource(R.string.desc_security_alerts),
                color = Grey,
                fontSize = 14.sp
            )
        }

        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = CardColor),
                shape = RoundedCornerShape(14.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceAround
                ) {
                    StatBox(label = stringResource(R.string.stats_analyzed), value = totalCount.toString(), color = White)
                    StatBox(label = stringResource(R.string.stats_suspicious), value = suspiciousCount.toString(), color = Red)
                    StatBox(label = stringResource(R.string.stats_safe), value = safeCount.toString(), color = Green)
                }
            }
        }

        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    FilterChip(
                        selected = selectedCategoryFilter == null,
                        onClick = { selectedCategoryFilter = null },
                        label = { Text(stringResource(R.string.filter_all)) }
                    )
                }
                item {
                    FilterChip(
                        selected = selectedCategoryFilter == MessageCategory.WHATSAPP,
                        onClick = { selectedCategoryFilter = MessageCategory.WHATSAPP },
                        label = { Text(stringResource(R.string.filter_whatsapp)) }
                    )
                }
                item {
                    FilterChip(
                        selected = selectedCategoryFilter == MessageCategory.EMAIL,
                        onClick = { selectedCategoryFilter = MessageCategory.EMAIL },
                        label = { Text(stringResource(R.string.filter_email)) }
                    )
                }
                item {
                    FilterChip(
                        selected = selectedCategoryFilter == MessageCategory.SMS,
                        onClick = { selectedCategoryFilter = MessageCategory.SMS },
                        label = { Text(stringResource(R.string.filter_sms)) }
                    )
                }
                item {
                    FilterChip(
                        selected = selectedCategoryFilter == MessageCategory.UPI_FINANCIAL,
                        onClick = { selectedCategoryFilter = MessageCategory.UPI_FINANCIAL },
                        label = { Text(stringResource(R.string.filter_upi)) }
                    )
                }
            }
        }

        if (filteredAlerts.isEmpty()) {
            item {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = CardColor)
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text("🛡", fontSize = 40.sp)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            stringResource(R.string.no_alerts_title),
                            color = White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 17.sp
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            stringResource(R.string.no_alerts_desc),
                            color = Grey,
                            fontSize = 13.sp
                        )
                    }
                }
            }
        } else {
            items(filteredAlerts) { alert ->
                AlertCard(
                    alert = alert,
                    onClick = { selectedDetailAlert = alert }
                )
            }

            item {
                Button(
                    onClick = { AlertRepository.clearAlerts(context) },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF3A2424))
                ) {
                    Text(stringResource(R.string.clear_history), color = Red)
                }
            }
        }

        item {
            Text(
                "🔒 Privacy Note: Email and message analysis is strictly limited to notification previews exposed by Android system notifications. FinShield performs 100% on-device local analysis with zero cloud data uploads.",
                color = Grey,
                fontSize = 11.sp
            )
        }
    }
}

@Composable
fun StatBox(label: String, value: String, color: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, color = color, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text(label, color = Grey, fontSize = 12.sp)
    }
}

@Composable
fun AlertCard(alert: ScamAlert, onClick: () -> Unit = {}) {
    val dateFormat = remember { SimpleDateFormat("dd MMM, hh:mm a", Locale.getDefault()) }
    val formattedDate = remember(alert.timestamp) { dateFormat.format(Date(alert.timestamp)) }

    val categoryColor = when (alert.category) {
        MessageCategory.WHATSAPP -> Green
        MessageCategory.EMAIL -> Color(0xFF64B5F6)
        MessageCategory.SMS -> Orange
        MessageCategory.UPI_FINANCIAL -> Color(0xFFBA68C8)
        MessageCategory.OTHER -> Grey
    }

    val riskBadgeColor = when (alert.riskLevel) {
        RiskLevel.HIGH -> Red
        RiskLevel.MEDIUM -> Orange
        RiskLevel.LOW -> Color(0xFFFFD54F)
        RiskLevel.SAFE -> Green
    }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
        colors = CardDefaults.cardColors(containerColor = CardColor),
        shape = RoundedCornerShape(14.dp)
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    color = categoryColor.copy(alpha = 0.2f),
                    shape = RoundedCornerShape(6.dp)
                ) {
                    Text(
                        text = "${alert.sourceApp} • ${alert.category.name}",
                        color = categoryColor,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }

                Surface(
                    color = riskBadgeColor.copy(alpha = 0.2f),
                    shape = RoundedCornerShape(6.dp)
                ) {
                    Text(
                        text = "${alert.riskScore}% ${alert.riskLevel.name}",
                        color = riskBadgeColor,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            Spacer(Modifier.height(10.dp))

            Text(
                text = "From: ${alert.sender}",
                color = White,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold
            )

            Spacer(Modifier.height(4.dp))

            Surface(
                color = Navy,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = alert.messageText,
                    color = White,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(10.dp)
                )
            }

            Spacer(Modifier.height(10.dp))

            Text(
                text = "Reason: ${alert.reason}",
                color = Color(0xFFFF8A8A),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold
            )

            if (alert.recommendedAction.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Surface(
                    color = Color(0xFF1E332A),
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "💡 Action: ${alert.recommendedAction}",
                        color = Green,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            Spacer(Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = formattedDate,
                    color = Grey,
                    fontSize = 11.sp
                )
                Text(
                    text = "Tap for full analysis ›",
                    color = Green,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
fun ToolScreen(tool: SafetyTool, onBack: () -> Unit) {
    var input by remember(tool) { mutableStateOf("") }
    var result by remember(tool) { mutableStateOf("") }
    val context = LocalContext.current

    Column(modifier = Modifier.fillMaxSize()) {
        Text(
            stringResource(R.string.back),
            color = Green,
            modifier = Modifier
                .clickable { onBack() }
                .padding(vertical = 12.dp)
        )

        Text(
            stringResource(tool.nameRes),
            color = White,
            fontSize = 25.sp,
            fontWeight = FontWeight.Bold
        )

        Spacer(Modifier.height(16.dp))

        Text(
            stringResource(tool.promptRes),
            color = Grey
        )

        Spacer(Modifier.height(16.dp))

        OutlinedTextField(
            value = input,
            onValueChange = {
                input = it
                result = ""
            },
            modifier = Modifier.fillMaxWidth(),
            label = { Text(stringResource(R.string.enter_details)) },
            minLines = 3,
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = White,
                unfocusedTextColor = White,
                focusedBorderColor = Green,
                unfocusedBorderColor = Grey,
                focusedLabelColor = Green,
                unfocusedLabelColor = Grey
            )
        )

        Spacer(Modifier.height(16.dp))

        Button(
            onClick = {
                result = analyzeInput(context, tool, input)
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Green)
        ) {
            Text(
                stringResource(R.string.analyze_now),
                color = Navy,
                fontWeight = FontWeight.Bold
            )
        }

        if (result.isNotEmpty()) {
            Spacer(Modifier.height(20.dp))
            Card(
                colors = CardDefaults.cardColors(containerColor = CardColor)
            ) {
                Column(Modifier.padding(18.dp)) {
                    Text(
                        stringResource(R.string.analysis_result),
                        color = Green,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(result, color = White)
                }
            }
        }
    }
}

@Composable
fun ProfileScreen(onLanguageChange: (String) -> Unit) {
    val context = LocalContext.current
    var selectedLang by remember { mutableStateOf(LanguageHelper.getSavedLanguage(context)) }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(
            stringResource(R.string.title_profile),
            color = Green,
            fontSize = 25.sp,
            fontWeight = FontWeight.Bold
        )
        Text(
            stringResource(R.string.desc_profile),
            color = White,
            fontSize = 16.sp
        )

        Spacer(Modifier.height(8.dp))

        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = CardColor)
        ) {
            Column(Modifier.padding(18.dp)) {
                Text(
                    stringResource(R.string.select_language),
                    color = Green,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(12.dp))

                val languages = listOf(
                    "en" to stringResource(R.string.lang_english),
                    "kn" to stringResource(R.string.lang_kannada),
                    "hi" to stringResource(R.string.lang_hindi)
                )

                languages.forEach { (code, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                selectedLang = code
                                onLanguageChange(code)
                            }
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        RadioButton(
                            selected = selectedLang == code,
                            onClick = {
                                selectedLang = code
                                onLanguageChange(code)
                            },
                            colors = RadioButtonDefaults.colors(
                                selectedColor = Green,
                                unselectedColor = Grey
                            )
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(label, color = White, fontSize = 16.sp)
                    }
                }
            }
        }
    }
}

fun analyzeInput(context: Context, tool: SafetyTool, input: String): String {
    val category = MessageCategory.OTHER
    val analysis = ScamAnalyzer.analyze(input, category)

    if (input.isBlank()) return context.getString(R.string.result_please_enter)

    return when {
        analysis.isSuspicious ->
            context.getString(R.string.result_warning, analysis.matchedTerms.joinToString(", ")) + "\n\nReason: ${analysis.reason}\n\nAction: ${analysis.recommendedAction}"

        tool.id == "url_scanner" &&
                (input.contains("http://") ||
                        input.contains("@") ||
                        input.contains("bit.ly")) ->
            context.getString(R.string.result_url_warning)

        else ->
            context.getString(R.string.result_safe_demo)
    }
}

@Composable
fun SimpleScreen(title: String, message: String) {
    Column {
        Text(title, color = Green, fontSize = 25.sp,
            fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(16.dp))
        Text(message, color = White, fontSize = 16.sp)
    }
}