package com.finshield.mobile.platform.locale

import android.content.Context
import android.content.res.Configuration
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import java.util.Locale

enum class AppLanguage(
    val code: String,
    val nativeLabel: String,
    val englishLabel: String,
    val badgeFlag: String
) {
    ENGLISH("en", "English", "English", "🇬🇧"),
    KANNADA("kn", "ಕನ್ನಡ", "Kannada", "🇮🇳"),
    HINDI("hi", "हिन्दी", "Hindi", "🇮🇳");

    companion object {
        fun fromTag(tag: String?): AppLanguage {
            val clean = tag?.trim()?.lowercase()?.substringBefore("-")?.substringBefore("_")
            return entries.firstOrNull { it.code == clean } ?: ENGLISH
        }
    }
}

data class LocalUserProfile(
    val fullName: String,
    val email: String,
    val phoneHint: String
)

object AppLanguageManager {
    private const val PREFS_NAME = "finshield_language_prefs"
    private const val KEY_LANGUAGE_CODE = "selected_language_code"
    private const val KEY_ONBOARDING_COMPLETED = "language_onboarding_completed"
    private const val KEY_PROFILE_NAME = "profile_full_name"
    private const val KEY_PROFILE_EMAIL = "profile_email"
    private const val KEY_PROFILE_PHONE = "profile_phone"

    fun getSelectedLanguage(context: Context): AppLanguage {
        val appLocales = AppCompatDelegate.getApplicationLocales()
        if (!appLocales.isEmpty) {
            val tag = appLocales[0]?.toLanguageTag()
            if (!tag.isNullOrBlank()) {
                return AppLanguage.fromTag(tag)
            }
        }
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_LANGUAGE_CODE, null)
        return AppLanguage.fromTag(saved)
    }

    fun hasCompletedLanguageOnboarding(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_ONBOARDING_COMPLETED, false)
    }

    fun markLanguageOnboardingCompleted(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_ONBOARDING_COMPLETED, true).apply()
    }

    fun setLanguage(
        context: Context,
        language: AppLanguage,
        markOnboarded: Boolean = true
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_LANGUAGE_CODE, language.code)
            .apply {
                if (markOnboarded) {
                    putBoolean(KEY_ONBOARDING_COMPLETED, true)
                }
            }
            .apply()

        val locale = Locale.forLanguageTag(language.code)
        Locale.setDefault(locale)
        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(language.code))
    }

    fun applyStoredLocaleOnStartup(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_LANGUAGE_CODE, null) ?: return
        val language = AppLanguage.fromTag(saved)
        val locale = Locale.forLanguageTag(language.code)
        Locale.setDefault(locale)
        val desired = LocaleListCompat.forLanguageTags(language.code)
        if (AppCompatDelegate.getApplicationLocales().toLanguageTags() != desired.toLanguageTags()) {
            AppCompatDelegate.setApplicationLocales(desired)
        }
    }

    fun wrapContext(base: Context): Context {
        val prefs = base.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_LANGUAGE_CODE, null)
        val appTags = AppCompatDelegate.getApplicationLocales()
        val effectiveCode = when {
            !saved.isNullOrBlank() -> AppLanguage.fromTag(saved).code
            !appTags.isEmpty -> AppLanguage.fromTag(appTags[0]?.toLanguageTag()).code
            else -> return base
        }
        val locale = Locale.forLanguageTag(effectiveCode)
        Locale.setDefault(locale)
        val config = Configuration(base.resources.configuration)
        config.setLocale(locale)
        config.setLayoutDirection(locale)
        return base.createConfigurationContext(config)
    }

    fun getUserProfile(context: Context): LocalUserProfile {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return LocalUserProfile(
            fullName = prefs.getString(KEY_PROFILE_NAME, "").orEmpty(),
            email = prefs.getString(KEY_PROFILE_EMAIL, "").orEmpty(),
            phoneHint = prefs.getString(KEY_PROFILE_PHONE, "").orEmpty()
        )
    }

    fun saveUserProfile(context: Context, profile: LocalUserProfile) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_PROFILE_NAME, profile.fullName.trim())
            .putString(KEY_PROFILE_EMAIL, profile.email.trim())
            .putString(KEY_PROFILE_PHONE, profile.phoneHint.trim())
            .apply()
    }
}
