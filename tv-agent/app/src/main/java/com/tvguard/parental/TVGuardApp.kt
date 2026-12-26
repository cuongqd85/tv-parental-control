package com.tvguard.parental

import android.app.Application
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.service.GuardForegroundService

class TVGuardApp : Application() {
    override fun onCreate() {
        super.onCreate()
        PolicyRepository.init(this)
        GuardForegroundService.start(this)
    }
}
