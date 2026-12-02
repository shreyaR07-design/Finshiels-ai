package com.finshield.mobile

import android.app.Service
import android.content.Intent
import android.os.IBinder

class FinShieldMonitorService : Service() {
    override fun onBind(intent: Intent?): IBinder? {
        return null
    }
}
