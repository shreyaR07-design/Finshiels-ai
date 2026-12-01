package com.finshield.mobile.domain.model

import android.net.Uri
import androidx.annotation.StringRes
import com.finshield.mobile.R

enum class ScamVideoCategory(val label: String, @StringRes val labelRes: Int) {
    UPI_PAYMENT_FRAUD("UPI and payment fraud awareness", R.string.vid_cat_upi),
    WHATSAPP_OTP_FRAUD("WhatsApp scams and OTP fraud", R.string.vid_cat_whatsapp),
    PHISHING_FAKE_WEBSITES("Phishing links and fake websites", R.string.vid_cat_phishing),
    FAKE_JOB_INTERNSHIP("Fake job and internship scams", R.string.vid_cat_jobs),
    DIGITAL_ARREST_POLICE("Digital arrest and fake police scams", R.string.vid_cat_digital_arrest),
    INVESTMENT_TRADING_SCAMS("Online investment and trading scams", R.string.vid_cat_investment),
    FAKE_LOAN_BANKING_FRAUD("Fake loan apps and banking fraud", R.string.vid_cat_loan),
    QR_SCREENSHOT_SCAMS("QR code and payment screenshot scams", R.string.vid_cat_qr),
    LOTTERY_PRIZE_SCAMS("Lottery and prize scams", R.string.vid_cat_lottery),
    SOCIAL_MEDIA_IMPERSONATION("Social media impersonation and account hacking", R.string.vid_cat_social)
}

data class AwarenessVideoItem(
    val id: String,
    val youtubeId: String,
    val title: String,
    val category: ScamVideoCategory,
    val shortDescription: String,
    val channelName: String,
    val sourceBadge: String,
    val durationLabel: String,
    @StringRes val titleRes: Int = 0,
    @StringRes val shortDescriptionRes: Int = 0,
    @StringRes val sourceBadgeRes: Int = 0,
    val videoUrl: String = "https://www.youtube.com/watch?v=$youtubeId",
    val thumbnailUrl: String = "https://i.ytimg.com/vi/$youtubeId/hqdefault.jpg"
)

sealed interface VideoLaunchResult {
    data object OpenedInYouTube : VideoLaunchResult
    data object OpenedInBrowser : VideoLaunchResult
    data class Error(val message: String) : VideoLaunchResult
}

sealed interface VideoAvailabilityCheck {
    data class Available(
        val title: String?,
        val authorName: String?
    ) : VideoAvailabilityCheck

    data class Unavailable(val reason: String) : VideoAvailabilityCheck
}

object AwarenessVideoValidator {
    private val youtubeIdRegex = Regex("^[A-Za-z0-9_-]{11}$")

    private val blockedEntertainmentTerms = listOf(
        "nursery rhyme",
        "baby shark",
        "cocomelon",
        "music video",
        "lyric video",
        "full video song",
        "dj remix",
        "dance video",
        "karaoke",
        "movie trailer",
        "full movie",
        "standup comedy",
        "prank video",
        "minecraft",
        "fortnite",
        "free fire",
        "pubg",
        "bgmi",
        "gaming stream",
        "unboxing",
        "cartoon episode"
    )

    private val trustedChannels = setOf(
        "cyberdost i4c",
        "upi chalega",
        "npci",
        "reserve bank of india",
        "rbi",
        "cert-in"
    )

    private val scamAwarenessKeywords = listOf(
        "scam",
        "fraud",
        "upi",
        "otp",
        "phishing",
        "cyber",
        "digital arrest",
        "fake",
        "impersonation",
        "hacking",
        "deepfake",
        "loan",
        "investment",
        "trading",
        "crypto",
        "job",
        "lottery",
        "prize",
        "qr",
        "screenshot",
        "whatsapp",
        "apk",
        "bank",
        "1930",
        "kyc",
        "alert",
        "safety"
    )

    fun isValidYouTubeId(id: String): Boolean {
        return youtubeIdRegex.matches(id.trim())
    }

    fun isValidYouTubeWatchUrl(url: String): Boolean {
        return runCatching {
            val uri = Uri.parse(url.trim())
            if (uri.scheme?.lowercase() != "https") return false
            val host = uri.host?.lowercase() ?: return false
            when (host) {
                "www.youtube.com", "youtube.com", "m.youtube.com" -> {
                    if (uri.path != "/watch") return false
                    val vid = uri.getQueryParameter("v") ?: return false
                    isValidYouTubeId(vid)
                }
                "youtu.be" -> {
                    val seg = uri.pathSegments.firstOrNull() ?: return false
                    isValidYouTubeId(seg)
                }
                else -> false
            }
        }.getOrDefault(false)
    }

    fun isAllowedTrustedChannelUrl(url: String): Boolean {
        return runCatching {
            val uri = Uri.parse(url.trim())
            uri.scheme?.lowercase() == "https" &&
                (uri.host?.lowercase() == "www.youtube.com" || uri.host?.lowercase() == "youtube.com") &&
                (uri.path?.startsWith("/@") == true)
        }.getOrDefault(false)
    }

    fun isScamAndFraudAwarenessVideo(video: AwarenessVideoItem): Boolean {
        if (!isValidYouTubeId(video.youtubeId)) return false
        if (!isValidYouTubeWatchUrl(video.videoUrl)) return false
        if (!video.thumbnailUrl.startsWith("https://i.ytimg.com/vi/${video.youtubeId}/")) return false

        val combined = "${video.title} ${video.shortDescription} ${video.channelName}".lowercase()
        if (blockedEntertainmentTerms.any { combined.contains(it) }) return false

        val hasTrustedChannel = trustedChannels.contains(video.channelName.trim().lowercase())
        val hasScamKeyword = scamAwarenessKeywords.any { combined.contains(it) }
        return hasTrustedChannel && hasScamKeyword
    }
}
