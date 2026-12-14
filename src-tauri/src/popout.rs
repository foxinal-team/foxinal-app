use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

/// In-memory host credentials for detached windows (never written to disk).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PopoutHostSecret {
    pub host_id: String,
    pub password: String,
    pub private_key: String,
}

#[derive(Default)]
pub struct PopoutSecretStore {
    /// tabId → secrets for SSH hosts in that detached tab
    secrets: Mutex<HashMap<String, Vec<PopoutHostSecret>>>,
}

#[tauri::command]
pub fn store_popout_secrets(
    state: State<'_, PopoutSecretStore>,
    tab_id: String,
    secrets: Vec<PopoutHostSecret>,
) -> Result<(), String> {
    let tab_id = tab_id.trim().to_string();
    if tab_id.is_empty() {
        return Err("Missing popout tab id.".into());
    }
    let mut map = state
        .secrets
        .lock()
        .map_err(|_| "Popout secret store lock poisoned.".to_string())?;
    if secrets.is_empty() {
        map.remove(&tab_id);
    } else {
        map.insert(tab_id, secrets);
    }
    Ok(())
}

#[tauri::command]
pub fn get_popout_secrets(
    state: State<'_, PopoutSecretStore>,
    tab_id: String,
) -> Result<Vec<PopoutHostSecret>, String> {
    let map = state
        .secrets
        .lock()
        .map_err(|_| "Popout secret store lock poisoned.".to_string())?;
    Ok(map.get(tab_id.trim()).cloned().unwrap_or_default())
}

#[tauri::command]
pub fn clear_popout_secrets(
    state: State<'_, PopoutSecretStore>,
    tab_id: String,
) -> Result<(), String> {
    let mut map = state
        .secrets
        .lock()
        .map_err(|_| "Popout secret store lock poisoned.".to_string())?;
    map.remove(tab_id.trim());
    Ok(())
}

#[tauri::command]
pub fn clear_all_popout_secrets(state: State<'_, PopoutSecretStore>) -> Result<(), String> {
    let mut map = state
        .secrets
        .lock()
        .map_err(|_| "Popout secret store lock poisoned.".to_string())?;
    map.clear();
    Ok(())
}

/// Close every webview whose label starts with `popout-` and wipe in-memory secrets.
#[tauri::command]
pub fn close_all_popout_windows(
    app: AppHandle,
    state: State<'_, PopoutSecretStore>,
) -> Result<(), String> {
    let labels: Vec<String> = app
        .webview_windows()
        .into_keys()
        .filter(|label| label.starts_with("popout-"))
        .collect();

    for label in labels {
        if let Some(w) = app.get_webview_window(&label) {
            let _ = w.close();
        }
    }

    let mut map = state
        .secrets
        .lock()
        .map_err(|_| "Popout secret store lock poisoned.".to_string())?;
    map.clear();
    Ok(())
}
