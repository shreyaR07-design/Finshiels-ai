package com.finshield.mobile.domain.model

enum class RiskClassification(val label: String) {
    SAFE("Safe"),
    SUSPICIOUS("Suspicious"),
    HIGH_RISK("High Risk")
}

enum class ThreatChannel(val label: String) {
    SMS("SMS"),
    WHATSAPP_NOTIFICATION("WhatsApp Notification"),
    URL("Suspicious Link"),
    QR_CODE("QR Scan"),
    UPI("UPI Check")
}

enum class BackendConnectionState(val label: String) {
    NOT_CONNECTED("Not Connected"),
    CONNECTED("Connected"),
    PAUSED("Paused")
}

data class FraudAnalysisResult(
    val classification: RiskClassification,
    val riskScore: Int,
    val title: String,
    val indicators: List<String>,
    val explanation: String,
    val recommendedAction: String,
    val evaluatedBy: String,
    val timestampMillis: Long = System.currentTimeMillis()
)

data class FraudAlertRecord(
    val id: String,
    val channel: ThreatChannel,
    val source: String,
    val previewSnippet: String,
    val classification: RiskClassification,
    val riskScore: Int,
    val indicators: List<String>,
    val explanation: String,
    val recommendedAction: String,
    val timestampMillis: Long,
    val acknowledged: Boolean = false
)

data class PermissionSnapshot(
    val cameraGranted: Boolean = false,
    val smsReceiveGranted: Boolean = false,
    val notificationsGranted: Boolean = false,
    val notificationListenerEnabled: Boolean = false
)

data class ProtectionPreferences(
    val masterProtectionEnabled: Boolean = true,
    val smsAutoMonitorEnabled: Boolean = false,
    val whatsappNotificationMonitorEnabled: Boolean = false,
    val upiNotificationMonitorEnabled: Boolean = false,
    val backendBaseUrl: String = "",
    val deviceId: String = "",
    val backendConnected: Boolean = false
)

data class UpiCheckInput(
    val upiIdOrMobile: String,
    val recipientName: String = "",
    val amountInr: Double = 0.0,
    val transactionNote: String = ""
)

data class QrParsedPayload(
    val rawContent: String,
    val payloadType: QrPayloadType,
    val upiPayeeVpa: String? = null,
    val upiPayeeName: String? = null,
    val upiAmount: Double? = null,
    val upiNote: String? = null,
    val extractedUrl: String? = null
)

enum class QrPayloadType {
    UPI_PAYMENT,
    WEB_URL,
    PLAIN_TEXT
}
