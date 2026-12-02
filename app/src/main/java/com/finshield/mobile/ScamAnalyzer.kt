package com.finshield.mobile

enum class MessageCategory {
    WHATSAPP,
    EMAIL,
    SMS,
    UPI_FINANCIAL,
    OTHER
}

enum class ThreatCategory {
    PHISHING_LINK,
    OTP_SCAM,
    FINANCIAL_FRAUD,
    FAKE_PAYMENT,
    SUSPICIOUS_LINK,
    UNSAFE
}

enum class RiskLevel {
    HIGH,
    MEDIUM,
    LOW,
    SAFE
}

data class ScamAnalysisResult(
    val isSuspicious: Boolean,
    val riskScore: Int, // 0 to 100
    val riskLevel: RiskLevel,
    val threatCategory: ThreatCategory,
    val matchedTerms: List<String>,
    val reason: String,
    val recommendedAction: String
)

object ScamAnalyzer {

    fun analyze(content: String, category: MessageCategory): ScamAnalysisResult {
        if (content.isBlank()) {
            return ScamAnalysisResult(
                isSuspicious = false,
                riskScore = 0,
                riskLevel = RiskLevel.SAFE,
                threatCategory = ThreatCategory.UNSAFE,
                matchedTerms = emptyList(),
                reason = "No content to analyze.",
                recommendedAction = "No action required."
            )
        }

        val text = content.lowercase()
        var score = 0
        val matched = mutableListOf<String>()
        val reasons = mutableListOf<String>()
        var primaryThreat = ThreatCategory.UNSAFE

        // 1. OTP Scam Detection
        val otpPhrases = listOf(
            "share otp", "enter otp", "send otp", "bank otp", "verification code",
            "one time password", "don't share otp", "do not share otp",
            "ಒಟಿಪಿ", "ಒಟಿಪಿ ನಮೂದಿಸಿ", "ಒಟಿಪಿ ಶೇರ್",
            "ओटीपी", "ओटीपी दर्ज", "ओटीपी शेयर"
        )
        val matchedOtp = otpPhrases.filter { text.contains(it) }
        if (matchedOtp.isNotEmpty()) {
            score += 60
            matched.addAll(matchedOtp)
            primaryThreat = ThreatCategory.OTP_SCAM
            reasons.add("Requests sensitive OTP or security verification credentials.")
        }

        // 2. Financial & Banking Fraud (KYC, Account Blocked, Suspension)
        val bankPhrases = listOf(
            "account blocked", "account suspended", "bank account", "card blocked",
            "complete your kyc", "kyc update", "kyc immediately", "bank update",
            "electricity bill overdue", "unauthorized transaction",
            "ಖಾತೆ ಬ್ಲಾಕ್", "ಖಾತೆ ರದ್ದು", "ಕೆವೈಸಿ ನವೀಕರಣ", "ವಿದ್ಯುತ್ ಬಿಲ್",
            "खाता ब्लॉक", "खाता निलंबित", "केवाईसी अपडेट", "बिजली बिल"
        )
        val matchedBank = bankPhrases.filter { text.contains(it) }
        if (matchedBank.isNotEmpty()) {
            score += 50
            matched.addAll(matchedBank)
            if (primaryThreat == ThreatCategory.UNSAFE) {
                primaryThreat = ThreatCategory.FINANCIAL_FRAUD
            }
            reasons.add("Threatens account/service suspension or demands urgent KYC compliance.")
        }

        // 3. Fake Payment / UPI Scams
        val paymentPhrases = listOf(
            "upi pin", "enter upi pin", "claim reward", "claim prize",
            "lottery winner", "cashback received", "claim cashback", "send money to receive",
            "ಯುಪಿಐ ಪಿನ್", "ಹಣ ಗೆದ್ದಿದ್ದೀರಿ", "ಬಹುಮಾನ",
            "UPI पिन", "इनाम जीत", "पुरस्कार"
        )
        val matchedPayment = paymentPhrases.filter { text.contains(it) }
        if (matchedPayment.isNotEmpty()) {
            score += 50
            matched.addAll(matchedPayment)
            if (primaryThreat == ThreatCategory.UNSAFE || primaryThreat == ThreatCategory.FINANCIAL_FRAUD) {
                primaryThreat = ThreatCategory.FAKE_PAYMENT
            }
            reasons.add("Contains fake payment, reward claim, or unsafe UPI PIN entry request.")
        }

        // 4. Phishing & Suspicious Link Detection
        val linkIndicators = listOf("http://", "https://", "bit.ly", "tinyurl.com", "is.gd", "@", ".apk", "click here", "ಲಿಂಕ್ ಕ್ಲಿಕ್", "लिंक पर क्लिक")
        val matchedLinks = linkIndicators.filter { text.contains(it) }
        if (matchedLinks.isNotEmpty()) {
            score += 35
            matched.addAll(matchedLinks)
            if (primaryThreat == ThreatCategory.UNSAFE) {
                primaryThreat = ThreatCategory.PHISHING_LINK
            }
            reasons.add("Contains external website links or redirection URLs.")
        }

        // 5. High Urgency Tone Detection
        val urgencyPhrases = listOf("urgent", "immediately", "today only", "within 24 hours", "act now", "ತಕ್ಷಣ", "तुरंत")
        val matchedUrgent = urgencyPhrases.filter { text.contains(it) }
        if (matchedUrgent.isNotEmpty()) {
            score += 15
            matched.addAll(matchedUrgent)
            reasons.add("Uses high-pressure tactics demanding immediate action.")
        }

        // Cap score at 100
        val finalScore = score.coerceAtMost(100)

        val riskLevel = when {
            finalScore >= 60 -> RiskLevel.HIGH
            finalScore >= 35 -> RiskLevel.MEDIUM
            finalScore > 0 -> RiskLevel.LOW
            else -> RiskLevel.SAFE
        }

        val isSuspicious = riskLevel == RiskLevel.HIGH || riskLevel == RiskLevel.MEDIUM

        val effectiveThreat = if (isSuspicious && primaryThreat == ThreatCategory.UNSAFE) {
            ThreatCategory.SUSPICIOUS_LINK
        } else {
            primaryThreat
        }

        val compiledReason = if (reasons.isNotEmpty()) {
            reasons.joinToString(" ")
        } else {
            "No obvious scam indicators or suspicious patterns were detected."
        }

        val action = when (effectiveThreat) {
            ThreatCategory.OTP_SCAM -> "Do NOT share OTPs, PINs, or passwords with anyone. Banks never ask for OTPs over phone or message."
            ThreatCategory.FINANCIAL_FRAUD -> "Do NOT update KYC or bank details via unverified links. Contact your official bank customer service directly."
            ThreatCategory.FAKE_PAYMENT -> "Never enter your UPI PIN to receive money. UPI PIN is required ONLY to send or transfer money."
            ThreatCategory.PHISHING_LINK, ThreatCategory.SUSPICIOUS_LINK -> "Do NOT click on unverified links or download unexpected files/APKs. Verify official web domain."
            ThreatCategory.UNSAFE -> "Verify sender identity independently before taking any financial action."
        }

        return ScamAnalysisResult(
            isSuspicious = isSuspicious,
            riskScore = finalScore,
            riskLevel = riskLevel,
            threatCategory = effectiveThreat,
            matchedTerms = matched.distinct(),
            reason = compiledReason,
            recommendedAction = action
        )
    }

    fun categoryFromPackageName(packageName: String): MessageCategory {
        return when (packageName) {
            "com.whatsapp", "com.whatsapp.w4b" -> MessageCategory.WHATSAPP
            "com.google.android.gm", "com.microsoft.office.outlook", "com.yahoo.mobile.client.android.mail" -> MessageCategory.EMAIL
            "com.google.android.apps.messaging", "com.android.messaging", "com.samsung.android.messaging" -> MessageCategory.SMS
            "com.phonepe.app", "com.google.android.apps.nbu.paisa.user", "net.one97.paytm", "in.org.npci.upiapp", "com.sbi.upi" -> MessageCategory.UPI_FINANCIAL
            else -> MessageCategory.OTHER
        }
    }
}
