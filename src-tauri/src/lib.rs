use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use tauri::{AppHandle, Manager};

mod health;
mod known_hosts;
mod popout;
mod sftp;
mod tunnels;

use sftp::{
    cancel_sftp_transfer, fs_create_file, fs_get_properties, fs_home_dir, fs_list_dir, fs_mkdir,
    fs_parent_dir, fs_read_image, fs_read_text_file, fs_remove, fs_rename, fs_set_permissions,
    fs_write_text_file, sftp_connect, sftp_create_file, sftp_disconnect, sftp_get_properties,
    sftp_home_dir, sftp_list_dir, sftp_mkdir, sftp_parent_dir, sftp_read_image,
    sftp_read_text_file, sftp_remove, sftp_rename, sftp_set_ownership, sftp_set_permissions,
    sftp_sudo_exec, sftp_write_text_file, transfer_entries, SftpState,
};

const KNOWN_HOSTS_FILE: &str = "ssh_known_hosts";

pub(crate) fn app_known_hosts_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create app data dir: {e}"))?;
    Ok(dir.join(KNOWN_HOSTS_FILE))
}

fn global_known_hosts_null() -> &'static str {
    if cfg!(windows) {
        "NUL"
    } else {
        "/dev/null"
    }
}

fn unique_download_path(dir: &std::path::Path, filename: &str) -> PathBuf {
    let safe_name = PathBuf::from(filename)
        .file_name()
        .map(|n| n.to_owned())
        .unwrap_or_else(|| std::ffi::OsString::from("foxinal-export.json"));
    let path = dir.join(&safe_name);
    if !path.exists() {
        return path;
    }

    let stem = PathBuf::from(&safe_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("foxinal-export")
        .to_string();
    let ext = PathBuf::from(&safe_name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("json")
        .to_string();

    for i in 1..10_000 {
        let candidate = dir.join(format!("{stem} ({i}).{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }

    dir.join(format!("{}-{}.{}", stem, uuid_like(), ext))
}

/// Write an inventory export JSON into the user's Downloads folder.
/// Returns the absolute path so the UI can reveal it in Finder / Files / Explorer.
#[tauri::command]
fn write_export_file(app: AppHandle, filename: String, contents: String) -> Result<String, String> {
    let downloads = app
        .path()
        .download_dir()
        .map_err(|e| format!("Could not resolve Downloads folder: {e}"))?;
    fs::create_dir_all(&downloads)
        .map_err(|e| format!("Could not create Downloads folder: {e}"))?;

    let path = unique_download_path(&downloads, &filename);
    fs::write(&path, contents).map_err(|e| format!("Could not write export file: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Local account name used when an SSH config Host block omits User.
#[tauri::command]
fn local_os_username() -> String {
    std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "user".to_string())
}

/// Read a user-selected import file (dialog / drag-drop path).
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("No file path provided.".into());
    }
    let file_path = PathBuf::from(path);
    if !file_path.is_file() {
        return Err("That path is not a file.".into());
    }
    fs::read_to_string(&file_path).map_err(|e| format!("Could not read file: {e}"))
}

/// Open an independent native desktop window for a detached terminal or SFTP session.
#[tauri::command]
async fn open_detached_window(
    app: AppHandle,
    label: String,
    title: String,
    url: String,
) -> Result<(), String> {
    let label = label.trim().to_string();
    if label.is_empty() {
        return Err("Window label cannot be empty.".into());
    }

    if let Some(existing) = app.get_webview_window(&label) {
        existing
            .set_focus()
            .map_err(|e| format!("Failed to focus window: {e}"))?;
        return Ok(());
    }

    tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::App(url.into()))
        .title(&title)
        .inner_size(960.0, 640.0)
        .min_inner_size(480.0, 320.0)
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to create detached window: {e}"))?;

    Ok(())
}

/// Bring an open window to the foreground.
#[tauri::command]
async fn focus_window(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(label.trim()) {
        w.set_focus()
            .map_err(|e| format!("Failed to focus window: {e}"))?;
    }
    Ok(())
}

/// Close a detached window programmatically.
#[tauri::command]
async fn close_window(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(label.trim()) {
        w.close()
            .map_err(|e| format!("Failed to close window: {e}"))?;
    }
    Ok(())
}

fn known_hosts_host_patterns(address: &str, port: u16) -> Vec<String> {
    let address = address.trim();
    let mut hosts = vec![address.to_string(), format!("[{address}]:{port}")];
    if port == 22 {
        hosts.push(format!("[{address}]"));
    }
    hosts.sort();
    hosts.dedup();
    hosts
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SshLaunch {
    program: String,
    args: Vec<String>,
    env: HashMap<String, String>,
    cleanup_paths: Vec<String>,
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn default_shell() -> String {
    std::env::var("SHELL").unwrap_or_else(|_| {
        if cfg!(windows) {
            "powershell.exe".into()
        } else if cfg!(target_os = "macos") {
            "/bin/zsh".into()
        } else {
            "/bin/bash".into()
        }
    })
}

#[tauri::command]
fn prepare_ssh_launch(
    app: AppHandle,
    address: String,
    port: u16,
    username: String,
    auth_method: String,
    private_key: String,
    server_alive_interval: Option<u32>,
    server_alive_count_max: Option<u32>,
    tcp_keep_alive: Option<bool>,
    jump_address: Option<String>,
    jump_port: Option<u16>,
    jump_username: Option<String>,
    jump_auth_method: Option<String>,
    jump_private_key: Option<String>,
) -> Result<SshLaunch, String> {
    let address = address.trim();
    let username = username.trim();
    if address.is_empty() {
        return Err("Host address is required.".into());
    }
    if username.is_empty() {
        return Err("Username is required.".into());
    }
    if port == 0 {
        return Err("Invalid SSH port.".into());
    }

    let program = if cfg!(windows) {
        "ssh.exe".to_string()
    } else {
        "ssh".to_string()
    };

    // Use Foxinal's own known_hosts so ~/.ssh mismatches don't block connects.
    let known_hosts = app_known_hosts_path(&app)?;
    // Ensure the file exists — OpenSSH can error if UserKnownHostsFile is missing.
    if !known_hosts.exists() {
        fs::File::create(&known_hosts)
            .map_err(|e| format!("Could not create known_hosts file: {e}"))?;
    }

    let mut cleanup_paths = Vec::new();
    let temp_key_path = if auth_method == "key" {
        let key = private_key.trim();
        if key.is_empty() {
            return Err("Private key is empty.".into());
        }
        let path = write_temp_private_key(key)?;
        cleanup_paths.push(path.display().to_string());
        Some(path)
    } else {
        None
    };

    let jump_temp_key = if let Some(jump_key) = jump_private_key.as_deref() {
        if jump_auth_method.as_deref() == Some("key") {
            let key = jump_key.trim();
            if key.is_empty() {
                return Err("Jump host private key is empty.".into());
            }
            let path = write_temp_private_key(key)?;
            cleanup_paths.push(path.display().to_string());
            Some(path)
        } else {
            None
        }
    } else {
        None
    };

    let proxy_command = build_jump_proxy_command(
        jump_address.as_deref(),
        jump_port,
        jump_username.as_deref(),
        jump_auth_method.as_deref(),
        jump_temp_key.as_deref(),
        &known_hosts,
        global_known_hosts_null(),
    )?;

    let args = build_ssh_launch_args(
        port,
        &known_hosts,
        global_known_hosts_null(),
        &auth_method,
        temp_key_path.as_deref(),
        username,
        address,
        server_alive_interval.unwrap_or(30),
        server_alive_count_max.unwrap_or(3).max(1),
        tcp_keep_alive.unwrap_or(true),
        proxy_command.as_deref(),
    );

    let env = HashMap::new();

    Ok(SshLaunch {
        program,
        args,
        env,
        cleanup_paths,
    })
}

fn build_ssh_launch_args(
    port: u16,
    known_hosts: &std::path::Path,
    global_known_hosts: &str,
    auth_method: &str,
    temp_key_path: Option<&std::path::Path>,
    username: &str,
    address: &str,
    server_alive_interval: u32,
    server_alive_count_max: u32,
    tcp_keep_alive: bool,
    proxy_command: Option<&str>,
) -> Vec<String> {
    let mut args = vec![
        "-p".to_string(),
        port.to_string(),
        "-o".to_string(),
        "StrictHostKeyChecking=accept-new".to_string(),
        "-o".to_string(),
        format!("UserKnownHostsFile={}", known_hosts.display()),
        "-o".to_string(),
        format!("GlobalKnownHostsFile={}", global_known_hosts),
        "-o".to_string(),
        format!("ServerAliveInterval={server_alive_interval}"),
        "-o".to_string(),
        format!(
            "ServerAliveCountMax={}",
            server_alive_count_max.max(1)
        ),
        "-o".to_string(),
        format!(
            "TCPKeepAlive={}",
            if tcp_keep_alive { "yes" } else { "no" }
        ),
        "-tt".to_string(),
    ];

    if let Some(proxy) = proxy_command {
        args.push("-o".to_string());
        args.push(format!("ProxyCommand={proxy}"));
    }

    if auth_method == "key" {
        if let Some(path) = temp_key_path {
            args.push("-i".to_string());
            args.push(path.display().to_string());
            args.push("-o".to_string());
            args.push("IdentitiesOnly=yes".to_string());
        }
    } else {
        args.push("-o".to_string());
        args.push("PreferredAuthentications=password,keyboard-interactive".to_string());
        args.push("-o".to_string());
        args.push("PubkeyAuthentication=no".to_string());
        args.push("-o".to_string());
        args.push("NumberOfPasswordPrompts=3".to_string());
    }

    args.push(format!("{username}@{address}"));
    args
}

#[tauri::command]
fn cleanup_ssh_temp(paths: Vec<String>) -> Result<(), String> {
    for path in paths {
        let path = PathBuf::from(path);
        if path.exists() {
            let _ = fs::remove_file(&path);
        }
    }
    Ok(())
}

/// Remove a host from Foxinal's known_hosts so the next connect can accept a new key.
#[tauri::command]
fn clear_ssh_host_key(app: AppHandle, address: String, port: u16) -> Result<(), String> {
    let address = address.trim();
    if address.is_empty() {
        return Err("Host address is required.".into());
    }
    if port == 0 {
        return Err("Invalid SSH port.".into());
    }

    let known_hosts = app_known_hosts_path(&app)?;
    if !known_hosts.exists() {
        return Ok(());
    }

    let patterns = known_hosts_host_patterns(address, port);
    known_hosts::remove_entries_matching_patterns(&known_hosts, &patterns)?;

    // Also run ssh-keygen -R for hashed entries OpenSSH may have written.
    let program = if cfg!(windows) {
        "ssh-keygen.exe"
    } else {
        "ssh-keygen"
    };
    for host in &patterns {
        let _ = Command::new(program)
            .args(["-R", host, "-f", &known_hosts.to_string_lossy()])
            .output();
    }
    let old = PathBuf::from(format!("{}.old", known_hosts.display()));
    if old.exists() {
        let _ = fs::remove_file(&old);
    }

    Ok(())
}

#[tauri::command]
fn list_ssh_known_hosts(app: AppHandle) -> Result<Vec<known_hosts::KnownHostEntry>, String> {
    let path = app_known_hosts_path(&app)?;
    known_hosts::list_entries(&path)
}

#[tauri::command]
fn remove_ssh_known_host(app: AppHandle, id: String) -> Result<(), String> {
    let path = app_known_hosts_path(&app)?;
    let removed = known_hosts::remove_entry_by_id(&path, &id)?;
    if !removed {
        return Err("Trusted host entry not found.".into());
    }
    Ok(())
}

#[tauri::command]
fn clear_all_ssh_known_hosts(app: AppHandle) -> Result<(), String> {
    let path = app_known_hosts_path(&app)?;
    known_hosts::clear_all_entries(&path)
}

fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

fn build_jump_proxy_command(
    jump_address: Option<&str>,
    jump_port: Option<u16>,
    jump_username: Option<&str>,
    jump_auth_method: Option<&str>,
    jump_key_path: Option<&std::path::Path>,
    known_hosts: &std::path::Path,
    global_known_hosts: &str,
) -> Result<Option<String>, String> {
    let Some(address) = jump_address.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    let username = jump_username.unwrap_or("").trim();
    if username.is_empty() {
        return Err("Jump host username is required.".into());
    }
    let port = jump_port.unwrap_or(22);
    if port == 0 {
        return Err("Invalid jump host port.".into());
    }

    let program = if cfg!(windows) { "ssh.exe" } else { "ssh" };
    let mut parts = vec![
        program.to_string(),
        "-W".to_string(),
        "[%h]:%p".to_string(),
        "-p".to_string(),
        port.to_string(),
        "-o".to_string(),
        "StrictHostKeyChecking=accept-new".to_string(),
        "-o".to_string(),
        format!("UserKnownHostsFile={}", known_hosts.display()),
        "-o".to_string(),
        format!("GlobalKnownHostsFile={global_known_hosts}"),
    ];

    if jump_auth_method == Some("key") {
        let path = jump_key_path.ok_or_else(|| "Jump host private key is missing.".to_string())?;
        parts.push("-i".to_string());
        parts.push(path.display().to_string());
        parts.push("-o".to_string());
        parts.push("IdentitiesOnly=yes".to_string());
    } else {
        parts.push("-o".to_string());
        parts.push("PreferredAuthentications=password,keyboard-interactive".to_string());
        parts.push("-o".to_string());
        parts.push("PubkeyAuthentication=no".to_string());
    }

    parts.push(format!("{username}@{address}"));
    Ok(Some(
        parts
            .iter()
            .map(|part| shell_quote(part))
            .collect::<Vec<_>>()
            .join(" "),
    ))
}

fn write_temp_private_key(private_key: &str) -> Result<PathBuf, String> {
    let mut path = std::env::temp_dir();
    path.push(format!("foxinal-ssh-{}.key", uuid_like()));

    let mut file = fs::File::create(&path)
        .map_err(|e| format!("Failed to create temporary key file: {e}"))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o600);
        fs::set_permissions(&path, perms)
            .map_err(|e| format!("Failed to set key permissions: {e}"))?;
    }

    let contents = if private_key.ends_with('\n') {
        private_key.to_string()
    } else {
        format!("{private_key}\n")
    };

    file
        .write_all(contents.as_bytes())
        .map_err(|e| format!("Failed to write private key: {e}"))?;

    Ok(path)
}

fn uuid_like() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{nanos:x}")
}

#[tauri::command]
async fn clipboard_write_text(text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        arboard::Clipboard::new()
            .map_err(|e| format!("Clipboard unavailable: {e}"))?
            .set_text(text)
            .map_err(|e| format!("Could not copy: {e}"))
    })
    .await
    .map_err(|e| format!("Clipboard write task failed: {e}"))?
}

#[tauri::command]
async fn clipboard_read_text() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        arboard::Clipboard::new()
            .map_err(|e| format!("Clipboard unavailable: {e}"))?
            .get_text()
            .map_err(|e| format!("Could not paste: {e}"))
    })
    .await
    .map_err(|e| format!("Clipboard read task failed: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_pty::init())
        .manage(SftpState::default())
        .manage(health::HealthState::default())
        .manage(popout::PopoutSecretStore::default())
        .manage(tunnels::TunnelState::default())
        .invoke_handler(tauri::generate_handler![
            greet,
            default_shell,
            prepare_ssh_launch,
            cleanup_ssh_temp,
            clear_ssh_host_key,
            list_ssh_known_hosts,
            remove_ssh_known_host,
            clear_all_ssh_known_hosts,
            clipboard_write_text,
            clipboard_read_text,
            write_export_file,
            read_text_file,
            local_os_username,
            open_detached_window,
            focus_window,
            close_window,
            popout::store_popout_secrets,
            popout::get_popout_secrets,
            popout::clear_popout_secrets,
            popout::clear_all_popout_secrets,
            popout::close_all_popout_windows,
            fs_home_dir,
            fs_list_dir,
            fs_parent_dir,
            fs_mkdir,
            fs_create_file,
            fs_remove,
            fs_rename,
            fs_read_text_file,
            fs_read_image,
            fs_write_text_file,
            fs_get_properties,
            fs_set_permissions,
            sftp_connect,
            sftp_disconnect,
            sftp_home_dir,
            sftp_list_dir,
            sftp_parent_dir,
            sftp_mkdir,
            sftp_create_file,
            sftp_remove,
            sftp_rename,
            sftp_read_text_file,
            sftp_read_image,
            sftp_write_text_file,
            sftp_get_properties,
            sftp_set_permissions,
            sftp_set_ownership,
            sftp_sudo_exec,
            cancel_sftp_transfer,
            transfer_entries,
            health::host_health_snapshot,
            health::host_health_disconnect,
            health::local_health_snapshot,
            tunnels::start_ssh_tunnel,
            tunnels::stop_ssh_tunnel,
            tunnels::list_ssh_tunnels
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_greet() {
        assert_eq!(
            greet("Foxinal"),
            "Hello, Foxinal! You've been greeted from Rust!"
        );
    }

    #[test]
    fn test_default_shell_not_empty() {
        let shell = default_shell();
        assert!(!shell.trim().is_empty());
    }

    #[test]
    fn test_global_known_hosts_null() {
        let null_path = global_known_hosts_null();
        if cfg!(windows) {
            assert_eq!(null_path, "NUL");
        } else {
            assert_eq!(null_path, "/dev/null");
        }
    }

    #[test]
    fn test_known_hosts_host_patterns_port_22() {
        let patterns = known_hosts_host_patterns("192.168.1.10", 22);
        assert!(patterns.contains(&"192.168.1.10".to_string()));
        assert!(patterns.contains(&"[192.168.1.10]:22".to_string()));
        assert!(patterns.contains(&"[192.168.1.10]".to_string()));
    }

    #[test]
    fn test_known_hosts_host_patterns_custom_port() {
        let patterns = known_hosts_host_patterns("example.com", 2222);
        assert!(patterns.contains(&"example.com".to_string()));
        assert!(patterns.contains(&"[example.com]:2222".to_string()));
        assert!(!patterns.contains(&"[example.com]".to_string()));
    }

    #[test]
    fn test_uuid_like_length_and_hex() {
        let u1 = uuid_like();
        let u2 = uuid_like();
        assert!(!u1.is_empty());
        assert!(u1.chars().all(|c| c.is_ascii_hexdigit()));
        assert!(!u2.is_empty());
    }

    #[test]
    fn test_unique_download_path_no_conflict() {
        let temp_dir = std::env::temp_dir().join(format!("foxinal-test-{}", uuid_like()));
        let _ = fs::create_dir_all(&temp_dir);

        let path = unique_download_path(&temp_dir, "export.json");
        assert_eq!(path.file_name().unwrap(), "export.json");

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_unique_download_path_with_conflict() {
        let temp_dir = std::env::temp_dir().join(format!("foxinal-test-{}", uuid_like()));
        let _ = fs::create_dir_all(&temp_dir);

        // Pre-create original file
        let original = temp_dir.join("export.json");
        let _ = fs::write(&original, "{}");

        let path = unique_download_path(&temp_dir, "export.json");
        assert_eq!(path.file_name().unwrap(), "export (1).json");

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_write_and_cleanup_temp_private_key() {
        let key_data = "-----BEGIN OPENSSH PRIVATE KEY-----\ntest\n-----END OPENSSH PRIVATE KEY-----";
        let path = write_temp_private_key(key_data).expect("should write temp key");
        assert!(path.exists());

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let metadata = fs::metadata(&path).unwrap();
            let mode = metadata.permissions().mode() & 0o777;
            assert_eq!(mode, 0o600, "Unix private key must be permission 0600");
        }

        let read_back = fs::read_to_string(&path).unwrap();
        assert!(read_back.contains("BEGIN OPENSSH PRIVATE KEY"));

        let cleanup_res = cleanup_ssh_temp(vec![path.to_string_lossy().to_string()]);
        assert!(cleanup_res.is_ok());
        assert!(!path.exists(), "temp key must be deleted after cleanup");
    }

    #[test]
    fn test_read_text_file_validation() {
        assert!(read_text_file("".into()).is_err());
        assert!(read_text_file("/non/existent/path/foxinal.json".into()).is_err());

        // A directory path should also error
        let temp = std::env::temp_dir();
        let dir_err = read_text_file(temp.to_string_lossy().to_string());
        assert!(dir_err.is_err());
    }

    #[test]
    fn test_build_ssh_launch_args_password() {
        let known_hosts = std::path::Path::new("/tmp/known_hosts");
        let args = build_ssh_launch_args(
            22,
            known_hosts,
            "/dev/null",
            "password",
            None,
            "ubuntu",
            "10.0.0.1",
            30,
            3,
            true,
            None,
        );

        assert!(args.contains(&"-p".to_string()));
        assert!(args.contains(&"22".to_string()));
        assert!(args.contains(&"UserKnownHostsFile=/tmp/known_hosts".to_string()));
        assert!(args.contains(&"ServerAliveInterval=30".to_string()));
        assert!(args.contains(&"ServerAliveCountMax=3".to_string()));
        assert!(args.contains(&"TCPKeepAlive=yes".to_string()));
        assert!(args.contains(&"PreferredAuthentications=password,keyboard-interactive".to_string()));
        assert_eq!(args.last().unwrap(), "ubuntu@10.0.0.1");
    }

    #[test]
    fn test_build_ssh_launch_args_custom_keepalive() {
        let known_hosts = std::path::Path::new("/tmp/known_hosts");
        let args = build_ssh_launch_args(
            22,
            known_hosts,
            "/dev/null",
            "password",
            None,
            "ubuntu",
            "10.0.0.1",
            0,
            5,
            false,
            None,
        );
        assert!(args.contains(&"ServerAliveInterval=0".to_string()));
        assert!(args.contains(&"ServerAliveCountMax=5".to_string()));
        assert!(args.contains(&"TCPKeepAlive=no".to_string()));
    }

    #[test]
    fn test_build_ssh_launch_args_key() {
        let known_hosts = std::path::Path::new("/tmp/known_hosts");
        let key_path = std::path::Path::new("/tmp/test.key");
        let args = build_ssh_launch_args(
            2222,
            known_hosts,
            "/dev/null",
            "key",
            Some(key_path),
            "admin",
            "server.com",
            30,
            3,
            true,
            None,
        );

        assert!(args.contains(&"2222".to_string()));
        assert!(args.contains(&"-i".to_string()));
        assert!(args.contains(&"/tmp/test.key".to_string()));
        assert!(args.contains(&"IdentitiesOnly=yes".to_string()));
        assert_eq!(args.last().unwrap(), "admin@server.com");
    }

    #[test]
    fn test_build_ssh_launch_args_proxy_command() {
        let known_hosts = std::path::Path::new("/tmp/known_hosts");
        let args = build_ssh_launch_args(
            22,
            known_hosts,
            "/dev/null",
            "password",
            None,
            "ubuntu",
            "10.0.0.8",
            30,
            3,
            true,
            Some("ssh -W '[%h]:%p' bastion"),
        );
        assert!(args.iter().any(|arg| arg.starts_with("ProxyCommand=")));
        assert_eq!(args.last().unwrap(), "ubuntu@10.0.0.8");
    }

    #[test]
    fn test_unique_download_path_multiple_conflicts() {
        let temp_dir = std::env::temp_dir().join(format!("foxinal-test-multi-{}", uuid_like()));
        let _ = fs::create_dir_all(&temp_dir);

        let f0 = temp_dir.join("export.json");
        let f1 = temp_dir.join("export (1).json");
        let f2 = temp_dir.join("export (2).json");
        let _ = fs::write(&f0, "{}");
        let _ = fs::write(&f1, "{}");
        let _ = fs::write(&f2, "{}");

        let candidate = unique_download_path(&temp_dir, "export.json");
        assert_eq!(candidate.file_name().unwrap(), "export (3).json");

        let _ = fs::remove_dir_all(&temp_dir);
    }
}

