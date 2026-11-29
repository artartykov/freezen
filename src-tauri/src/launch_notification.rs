#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager, Wry};

#[cfg(target_os = "android")]
struct LaunchNotification(PluginHandle<Wry>);

#[cfg(target_os = "android")]
pub fn plugin() -> tauri::plugin::TauriPlugin<Wry> {
    tauri::plugin::Builder::new("launch-notification")
        .setup(|app, api| {
            app.manage(LaunchNotification(
                api.register_android_plugin("app.freezen", "LaunchNotification")?,
            ));
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn take_launch_notification(app: tauri::AppHandle) -> Result<Option<i32>, String> {
    #[cfg(target_os = "android")]
    {
        let id = app
            .state::<LaunchNotification>()
            .0
            .run_mobile_plugin_async::<i32>("takeLaunchNotification", ())
            .await
            .map_err(|error| error.to_string())?;
        Ok((id > 0).then_some(id))
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(None)
    }
}
