package app.freezen

import android.app.Activity
import android.content.Intent
import android.webkit.WebView
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

private const val notificationIdKey = "NotificationId"

@TauriPlugin
class LaunchNotification(private val host: Activity) : Plugin(host) {
    private var launched = -1

    override fun load(webView: WebView) {
        super.load(webView)
        remember(host.intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        remember(intent)
    }

    @Command
    fun takeLaunchNotification(invoke: Invoke) {
        remember(host.intent)
        host.intent?.removeExtra(notificationIdKey)
        invoke.resolveObject(launched)
        launched = -1
    }

    private fun remember(intent: Intent?) {
        val id = intent?.getIntExtra(notificationIdKey, -1) ?: -1
        if (id > 0) launched = id
    }
}
