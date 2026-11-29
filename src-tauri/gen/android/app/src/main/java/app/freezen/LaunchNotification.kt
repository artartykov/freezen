package app.freezen

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

private const val notificationIdKey = "NotificationId"

@TauriPlugin
class LaunchNotification(private val host: Activity) : Plugin(host) {
    @Command
    fun takeLaunchNotification(invoke: Invoke) {
        val intent = host.intent
        val id = intent?.getIntExtra(notificationIdKey, -1) ?: -1
        intent?.removeExtra(notificationIdKey)
        invoke.resolveObject(id)
    }
}
