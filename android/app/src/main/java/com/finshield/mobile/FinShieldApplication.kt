package com.finshield.mobile

import android.app.Application
import com.finshield.mobile.data.repository.SecurityRepository

class FinShieldApplication : Application() {
    val securityRepository: SecurityRepository by lazy {
        SecurityRepository(this)
    }
}
