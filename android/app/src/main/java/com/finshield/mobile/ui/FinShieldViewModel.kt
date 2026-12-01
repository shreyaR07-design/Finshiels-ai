package com.finshield.mobile.ui

import android.app.Application
import android.os.Build
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.finshield.mobile.FinShieldApplication
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.BackendConnectionState
import com.finshield.mobile.domain.model.FraudAlertRecord
import com.finshield.mobile.domain.model.FraudAnalysisResult
import com.finshield.mobile.domain.model.PermissionSnapshot
import com.finshield.mobile.domain.model.ProtectionPreferences
import com.finshield.mobile.domain.model.QrParsedPayload
import com.finshield.mobile.domain.model.ThreatChannel
import com.finshield.mobile.domain.model.UpiCheckInput
import com.finshield.mobile.platform.locale.AppLanguage
import com.finshield.mobile.platform.locale.AppLanguageManager
import com.finshield.mobile.platform.locale.LocalUserProfile
import com.finshield.mobile.platform.notifications.FraudAlertNotifier
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class FinShieldViewModel(application: Application) : AndroidViewModel(application) {

    private val repo = (application as FinShieldApplication).securityRepository

    val preferences: StateFlow<ProtectionPreferences> = repo.preferences
    val permissions: StateFlow<PermissionSnapshot> = repo.permissions
    val alerts: StateFlow<List<FraudAlertRecord>> = repo.alerts

    private val _selectedLanguage = MutableStateFlow(AppLanguageManager.getSelectedLanguage(application))
    val selectedLanguage: StateFlow<AppLanguage> = _selectedLanguage.asStateFlow()

    private val _needsLanguageOnboarding = MutableStateFlow(
        !AppLanguageManager.hasCompletedLanguageOnboarding(application)
    )
    val needsLanguageOnboarding: StateFlow<Boolean> = _needsLanguageOnboarding.asStateFlow()

    private val _userProfile = MutableStateFlow(AppLanguageManager.getUserProfile(application))
    val userProfile: StateFlow<LocalUserProfile> = _userProfile.asStateFlow()

    private val _smsResult = MutableStateFlow<FraudAnalysisResult?>(null)
    val smsResult: StateFlow<FraudAnalysisResult?> = _smsResult.asStateFlow()

    private val _urlResult = MutableStateFlow<FraudAnalysisResult?>(null)
    val urlResult: StateFlow<FraudAnalysisResult?> = _urlResult.asStateFlow()

    private val _upiResult = MutableStateFlow<FraudAnalysisResult?>(null)
    val upiResult: StateFlow<FraudAnalysisResult?> = _upiResult.asStateFlow()

    private val _qrResult = MutableStateFlow<Pair<QrParsedPayload, FraudAnalysisResult>?>(null)
    val qrResult: StateFlow<Pair<QrParsedPayload, FraudAnalysisResult>?> = _qrResult.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _statusFeedback = MutableStateFlow<String?>(null)
    val statusFeedback: StateFlow<String?> = _statusFeedback.asStateFlow()

    private fun localizedContext() = AppLanguageManager.wrapContext(getApplication())

    fun selectLanguage(language: AppLanguage, completeOnboarding: Boolean = true) {
        val ctx = getApplication<Application>()
        AppLanguageManager.setLanguage(ctx, language, markOnboarded = completeOnboarding)
        _selectedLanguage.value = language
        if (completeOnboarding) {
            _needsLanguageOnboarding.value = false
        }
        // Keep notification channel title/description synced with active language
        runCatching { FraudAlertNotifier.ensureChannel(ctx) }
    }

    fun dismissLanguageOnboarding() {
        val ctx = getApplication<Application>()
        AppLanguageManager.markLanguageOnboardingCompleted(ctx)
        _needsLanguageOnboarding.value = false
    }

    fun saveUserProfile(profile: LocalUserProfile) {
        AppLanguageManager.saveUserProfile(getApplication(), profile)
        _userProfile.value = profile
    }

    fun refreshPermissions() {
        repo.refreshPermissions()
    }

    fun getBackendState(): BackendConnectionState = repo.getBackendConnectionState()

    fun toggleMasterProtection(enabled: Boolean) {
        repo.updatePreferences { it.copy(masterProtectionEnabled = enabled) }
    }

    fun toggleSmsAutoMonitor(enabled: Boolean) {
        repo.updatePreferences { it.copy(smsAutoMonitorEnabled = enabled) }
    }

    fun toggleWhatsappNotificationMonitor(enabled: Boolean) {
        repo.updatePreferences { it.copy(whatsappNotificationMonitorEnabled = enabled) }
    }

    fun toggleUpiNotificationMonitor(enabled: Boolean) {
        repo.updatePreferences { it.copy(upiNotificationMonitorEnabled = enabled) }
    }

    fun analyzeSmsMessage(sender: String, messageText: String) {
        if (messageText.isBlank()) return
        val defaultSender = localizedContext().getString(R.string.sms_default_sender)
        viewModelScope.launch {
            _busy.value = true
            _smsResult.value = repo.evaluateAndRecordMessage(
                sender = sender.ifBlank { defaultSender },
                messageText = messageText,
                channel = ThreatChannel.SMS,
                notifyIfThreat = false
            )
            _busy.value = false
        }
    }

    fun scanSuspiciousUrl(urlInput: String) {
        if (urlInput.isBlank()) return
        viewModelScope.launch {
            _busy.value = true
            _urlResult.value = repo.scanUrl(urlInput)
            _busy.value = false
        }
    }

    fun checkUpiSafety(input: UpiCheckInput) {
        if (input.upiIdOrMobile.isBlank()) return
        viewModelScope.launch {
            _busy.value = true
            _upiResult.value = repo.checkUpi(input)
            _busy.value = false
        }
    }

    fun processScannedQr(rawQr: String) {
        if (rawQr.isBlank()) return
        viewModelScope.launch {
            _busy.value = true
            _qrResult.value = repo.analyzeQr(rawQr)
            _busy.value = false
        }
    }

    fun clearQrResult() {
        _qrResult.value = null
    }

    fun acknowledgeAlert(alertId: String) {
        repo.acknowledgeAlert(alertId)
    }

    fun clearAlerts() {
        repo.clearAlertHistory()
    }

    fun connectBackendCompanion(baseUrl: String, pairingCode: String) {
        val ctx = localizedContext()
        viewModelScope.launch {
            _busy.value = true
            _statusFeedback.value = null
            val result = repo.backendSync.registerDevice(
                baseUrl = baseUrl,
                pairingCode = pairingCode,
                deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
                permissions = permissions.value
            )
            repo.refreshPermissions()
            _statusFeedback.value = result.fold(
                onSuccess = { deviceId ->
                    ctx.getString(R.string.vm_backend_connected_feedback, deviceId)
                },
                onFailure = { err ->
                    err.message ?: ctx.getString(R.string.vm_backend_failed_feedback)
                }
            )
            _busy.value = false
        }
    }

    fun syncBackendPermissions() {
        val ctx = localizedContext()
        viewModelScope.launch {
            _busy.value = true
            val ok = repo.backendSync.syncPermissions(permissions.value)
            _statusFeedback.value = if (ok) {
                ctx.getString(R.string.vm_backend_synced_feedback)
            } else {
                ctx.getString(R.string.vm_backend_saved_local_feedback)
            }
            _busy.value = false
        }
    }

    fun disconnectBackendCompanion() {
        val ctx = localizedContext()
        viewModelScope.launch {
            _busy.value = true
            repo.backendSync.disconnect()
            repo.refreshPermissions()
            _statusFeedback.value = ctx.getString(R.string.vm_backend_disconnected_feedback)
            _busy.value = false
        }
    }

    fun clearStatusFeedback() {
        _statusFeedback.value = null
    }
}
