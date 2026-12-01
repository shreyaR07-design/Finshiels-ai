package com.finshield.mobile

import android.app.Application
import android.content.Context
import com.finshield.mobile.data.repository.SecurityRepository
import com.finshield.mobile.platform.locale.AppLanguageManager

class FinShieldApplication : Application() {
    val securityRepository: SecurityRepository by lazy {
        SecurityRepository(this)
    }

    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(AppLanguageManager.wrapContext(base))
    }

    override fun onCreate() {
        super.onCreate()
        AppLanguageManager.applyStoredLocaleOnStartup(this)
    }
}
