package com.finshield.mobile

import org.junit.Test
import org.junit.Assert.*

class ExampleUnitTest {

    @Test
    fun testPackageCategoryMapping() {
        assertEquals(MessageCategory.WHATSAPP, ScamAnalyzer.categoryFromPackageName("com.whatsapp"))
        assertEquals(MessageCategory.WHATSAPP, ScamAnalyzer.categoryFromPackageName("com.whatsapp.w4b"))
        assertEquals(MessageCategory.EMAIL, ScamAnalyzer.categoryFromPackageName("com.google.android.gm"))
        assertEquals(MessageCategory.EMAIL, ScamAnalyzer.categoryFromPackageName("com.microsoft.office.outlook"))
        assertEquals(MessageCategory.SMS, ScamAnalyzer.categoryFromPackageName("com.google.android.apps.messaging"))
        assertEquals(MessageCategory.UPI_FINANCIAL, ScamAnalyzer.categoryFromPackageName("com.phonepe.app"))
    }

    @Test
    fun testOtpScamDetection() {
        val message = "Your bank OTP is 987654. Do not share OTP with anyone to avoid fraud."
        val result = ScamAnalyzer.analyze(message, MessageCategory.WHATSAPP)

        assertTrue(result.isSuspicious)
        assertTrue(result.riskScore >= 50)
        assertEquals(RiskLevel.HIGH, result.riskLevel)
        assertEquals(ThreatCategory.OTP_SCAM, result.threatCategory)
        assertTrue(result.recommendedAction.contains("Do NOT share OTPs"))
    }

    @Test
    fun testKycBankingFraudDetection() {
        val message = "URGENT: Your SBI account has been suspended! Complete your KYC immediately at http://bit.ly/sbi-kyc-verify"
        val result = ScamAnalyzer.analyze(message, MessageCategory.EMAIL)

        assertTrue(result.isSuspicious)
        assertTrue(result.riskScore >= 60)
        assertEquals(RiskLevel.HIGH, result.riskLevel)
        assertEquals(ThreatCategory.FINANCIAL_FRAUD, result.threatCategory)
        assertTrue(result.reason.contains("KYC"))
    }

    @Test
    fun testFakeUpiPaymentScamDetection() {
        val message = "You have won a reward of Rs. 5000! Enter your UPI PIN to receive money in your bank account."
        val result = ScamAnalyzer.analyze(message, MessageCategory.UPI_FINANCIAL)

        assertTrue(result.isSuspicious)
        assertTrue(result.riskScore >= 60)
        assertEquals(RiskLevel.HIGH, result.riskLevel)
        assertEquals(ThreatCategory.FAKE_PAYMENT, result.threatCategory)
        assertTrue(result.recommendedAction.contains("UPI PIN"))
    }

    @Test
    fun testNormalSafeMessageNotFlagged() {
        val message = "Hey, are we still meeting for dinner tonight at 8 PM?"
        val result = ScamAnalyzer.analyze(message, MessageCategory.WHATSAPP)

        assertFalse(result.isSuspicious)
        assertEquals(0, result.riskScore)
        assertEquals(RiskLevel.SAFE, result.riskLevel)
        assertEquals(ThreatCategory.UNSAFE, result.threatCategory)
    }

    @Test
    fun testDeduplicationLogic() {
        val sender = "BankAlert"
        val text = "Urgent: Complete KYC at http://bit.ly/verify"

        val firstCheck = AlertRepository.isDuplicate(sender, text)
        assertFalse("First notification should not be duplicate", firstCheck)

        val secondCheck = AlertRepository.isDuplicate(sender, text)
        assertTrue("Immediate repeated notification must be flagged as duplicate", secondCheck)
    }
}
