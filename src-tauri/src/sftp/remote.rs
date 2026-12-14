use super::helpers::{
    assert_safe_remote_delete, detect_is_binary, detect_line_ending, exec_command, exec_stdout,
    format_bytes_label, format_mode_octal, format_mode_symbolic, format_modified_label,
    guess_image_mime, join_remote, make_entry, parent_remote, path_name, remote_modified_secs,
    resolve_remote_home, shell_quote, sort_entries,
};
use super::transfer::{exec_sudo_simple, mkdir_remote_opts, remove_remote_opts, SudoOpts};
use super::types::{
    ConnectResult, FileContentResult, FilePermissionsInfo, FsEntry, ImageContentResult,
};
use super::{establish_session, put_session, take_session, LiveSession, SessionAuth, SftpState};
use base64::Engine;
use ssh2::{FileStat, Session};
use std::io::{Read, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

#[tauri::command]
pub async fn sftp_connect(
    app: tauri::AppHandle,
    state: State<'_, SftpState>,
    address: String,
    port: u16,
    username: String,
    auth_method: String,
    password: String,
    private_key: String,
) -> Result<ConnectResult, String> {
    let address = address.trim().to_string();
    let username = username.trim().to_string();
    if address.is_empty() {
        return Err("Host address is required.".into());
    }
    if username.is_empty() {
        return Err("Username is required.".into());
    }
    if port == 0 {
        return Err("Invalid SSH port.".into());
    }

    let known_hosts_path = crate::app_known_hosts_path(&app)?;
    let endpoint = format!("{username}@{address}:{port}");
    let auth = SessionAuth {
        address,
        port,
        username,
        auth_method,
        password,
        private_key,
        endpoint: endpoint.clone(),
        known_hosts_path,
    };

    let (session_id, live) = tauri::async_runtime::spawn_blocking(move || {
        let session = establish_session(&auth)?;
        let home = resolve_remote_home(&session);
        let session_id = format!(
            "{}-{}",
            auth.endpoint,
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0)
        );

        Ok::<(String, LiveSession), String>((
            session_id,
            LiveSession {
                session,
                home: Some(home),
                auth,
            },
        ))
    })
    .await
    .map_err(|e| format!("Connection task failed: {e}"))??;

    let home = live.home.clone().unwrap_or_else(|| "/".into());
    let mut map = state
        .sessions
        .lock()
        .map_err(|_| "SFTP lock poisoned.".to_string())?;
    map.insert(session_id.clone(), live);
    Ok(ConnectResult { session_id, home })
}

#[tauri::command]
pub fn sftp_disconnect(state: State<'_, SftpState>, session_id: String) -> Result<(), String> {
    let removed_endpoint = {
        let mut map = state
            .sessions
            .lock()
            .map_err(|_| "SFTP lock poisoned.".to_string())?;
        let removed = map.remove(&session_id);
        removed.and_then(|live| {
            let still_used = map.values().any(|other| other.auth.endpoint == live.auth.endpoint);
            if still_used {
                None
            } else {
                Some(live.auth.endpoint)
            }
        })
    };
    if let Some(endpoint) = removed_endpoint {
        if let Ok(mut pool) = state.transfer_sessions.lock() {
            pool.remove(&endpoint);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn sftp_home_dir(
    state: State<'_, SftpState>,
    session_id: String,
) -> Result<String, String> {
    let mut live = take_session(&state, &session_id)?;
    if let Some(home) = live.home.clone() {
        put_session(&state, session_id, live)?;
        return Ok(home);
    }
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let home = resolve_remote_home(&live.session);
        live.home = Some(home.clone());
        (Ok::<String, String>(home), live)
    })
    .await
    .map_err(|e| format!("SFTP task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

#[tauri::command]
pub async fn sftp_list_dir(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
) -> Result<Vec<FsEntry>, String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = (|| {
            let sftp = live
                .session
                .sftp()
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            let remote = if path.trim().is_empty() {
                "/"
            } else {
                path.trim()
            };
            let listed = sftp
                .readdir(Path::new(remote))
                .map_err(|e| format!("Failed to list remote directory: {e}"))?;

            let mut entries = Vec::with_capacity(listed.len());
            for (entry_path, stat) in listed {
                let name = path_name(&entry_path);
                if name == "." || name == ".." {
                    continue;
                }
                let full = if entry_path.is_absolute() {
                    entry_path.to_string_lossy().to_string()
                } else {
                    join_remote(remote, &name)
                };
                let kind = if stat.is_dir() {
                    "dir"
                } else if stat.is_file() {
                    "file"
                } else {
                    "other"
                };
                entries.push(make_entry(
                    name,
                    full,
                    kind,
                    stat.size.unwrap_or(0),
                    remote_modified_secs(&stat),
                ));
            }
            sort_entries(&mut entries);
            Ok(entries)
        })();
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

#[tauri::command]
pub fn sftp_parent_dir(path: String) -> Result<String, String> {
    Ok(parent_remote(&path))
}

#[tauri::command]
pub async fn sftp_mkdir(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    sudo: Option<bool>,
    sudo_password: Option<String>,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let sudo_opts = SudoOpts::new(sudo.unwrap_or(false), sudo_password, &live.auth.password);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = mkdir_remote_opts(&live.session, &path, &sudo_opts);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

pub(crate) fn mkdir_remote(session: &Session, path: &str) -> Result<(), String> {
    let cmd = format!("mkdir -p -- {}", shell_quote(path));
    match exec_command(session, &cmd) {
        Ok((0, _)) => Ok(()),
        Ok((status, stderr)) => {
            // Fallback to SFTP single-level mkdir.
            let sftp = session
                .sftp()
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            sftp.mkdir(Path::new(path), 0o755).map_err(|e| {
                let detail = stderr.trim();
                if detail.is_empty() {
                    format!("Failed to create remote folder (exit {status}): {e}")
                } else {
                    format!("Failed to create remote folder: {detail}")
                }
            })
        }
        Err(exec_err) => {
            let sftp = session
                .sftp()
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            sftp.mkdir(Path::new(path), 0o755)
                .map_err(|e| format!("{exec_err} (SFTP fallback also failed: {e})"))
        }
    }
}

#[tauri::command]
pub async fn sftp_create_file(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    sudo: Option<bool>,
    sudo_password: Option<String>,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let sudo_opts = SudoOpts::new(sudo.unwrap_or(false), sudo_password, &live.auth.password);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = create_file_remote(&live.session, &path, &sudo_opts);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn create_file_remote(session: &Session, path: &str, sudo: &SudoOpts) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() || path == "/" {
        return Err("Invalid remote file path.".into());
    }
    assert_safe_remote_delete(path)
        .map_err(|_| "Refusing to create a file at that remote path.".to_string())?;

    if sudo.enabled {
        let cmd = format!(
            "sh -c 'if [ -e \"$1\" ]; then echo \"A file or folder with that name already exists.\" >&2; exit 17; fi; : > \"$1\"' _ {}",
            shell_quote(path)
        );
        return exec_sudo_simple(session, &cmd, sudo, "Failed to create remote file");
    }

    let sftp = session
        .sftp()
        .map_err(|e| format!("SFTP open failed: {e}"))?;
    if sftp.stat(Path::new(path)).is_ok() {
        return Err("A file or folder with that name already exists.".into());
    }

    // Prefer shell `set -C` (noclobber) so we never clobber an existing file.
    let cmd = format!("set -C && : > {}", shell_quote(path));
    match exec_command(session, &cmd) {
        Ok((0, _)) => Ok(()),
        Ok((status, stderr)) => {
            let detail = stderr.trim();
            sftp.create(Path::new(path)).map(|_| ()).map_err(|e| {
                if detail.is_empty() {
                    format!("Failed to create remote file (exit {status}): {e}")
                } else {
                    format!("Failed to create remote file: {detail}")
                }
            })
        }
        Err(exec_err) => sftp
            .create(Path::new(path))
            .map(|_| ())
            .map_err(|e| format!("{exec_err} (SFTP fallback also failed: {e})")),
    }
}

#[tauri::command]
pub async fn sftp_remove(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    is_dir: bool,
    sudo: Option<bool>,
    sudo_password: Option<String>,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let sudo_opts = SudoOpts::new(sudo.unwrap_or(false), sudo_password, &live.auth.password);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = if sudo_opts.enabled {
            remove_remote_opts(&live.session, &path, &sudo_opts)
        } else {
            remove_remote(&live.session, &path, is_dir)
        };
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn rename_remote(session: &Session, from: &str, to: &str, sudo: &SudoOpts) -> Result<(), String> {
    let from = from.trim();
    let to = to.trim();
    if from.is_empty() || to.is_empty() {
        return Err("Source and destination paths are required.".into());
    }
    if from == to {
        return Ok(());
    }
    assert_safe_remote_delete(from)?;
    assert_safe_remote_delete(to)?;

    let cmd = format!("mv -- {} {}", shell_quote(from), shell_quote(to));
    if sudo.enabled {
        return exec_sudo_simple(session, &cmd, sudo, "Failed to rename");
    }
    match exec_command(session, &cmd) {
        Ok((0, _)) => Ok(()),
        Ok((status, stderr)) => {
            let sftp = session
                .sftp()
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            sftp.rename(Path::new(from), Path::new(to), None)
                .map_err(|e| {
                    let detail = stderr.trim();
                    if detail.is_empty() {
                        format!("Failed to rename (exit {status}): {e}")
                    } else {
                        format!("Failed to rename: {detail}")
                    }
                })
        }
        Err(exec_err) => {
            let sftp = session
                .sftp()
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            sftp.rename(Path::new(from), Path::new(to), None)
                .map_err(|e| format!("{exec_err} (SFTP fallback also failed: {e})"))
        }
    }
}

#[tauri::command]
pub async fn sftp_rename(
    state: State<'_, SftpState>,
    session_id: String,
    from: String,
    to: String,
    sudo: Option<bool>,
    sudo_password: Option<String>,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let sudo_opts = SudoOpts::new(sudo.unwrap_or(false), sudo_password, &live.auth.password);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = rename_remote(&live.session, &from, &to, &sudo_opts);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

#[tauri::command]
pub async fn sftp_read_image(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    max_bytes: Option<usize>,
) -> Result<ImageContentResult, String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = read_image_remote(&live.session, &path, max_bytes);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP image read task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn read_image_remote(
    session: &Session,
    path: &str,
    max_bytes: Option<usize>,
) -> Result<ImageContentResult, String> {
    let path = path.trim();
    if path.is_empty() || path == "/" {
        return Err("Invalid remote image path.".into());
    }

    let sftp = session
        .sftp()
        .map_err(|e| format!("SFTP open failed: {e}"))?;
    let mut file = sftp
        .open(Path::new(path))
        .map_err(|e| format!("Failed to open remote file: {e}"))?;
    let stat = file
        .stat()
        .map_err(|e| format!("Failed to stat remote file: {e}"))?;
    let size = stat.size.unwrap_or(0);
    let limit = max_bytes.unwrap_or(25 * 1024 * 1024);

    if size > limit as u64 {
        return Err(format!(
            "Image is too large to preview ({:.1} MB). Limit is 25 MB.",
            size as f64 / (1024.0 * 1024.0)
        ));
    }

    let mut buf = Vec::with_capacity(size as usize);
    file.read_to_end(&mut buf)
        .map_err(|e| format!("Failed to read remote image: {e}"))?;

    let name = path
        .rsplit('/')
        .find(|s| !s.is_empty())
        .unwrap_or(path)
        .to_string();
    let mime_type = guess_image_mime(&name);
    let b64 = base64::engine::general_purpose::STANDARD.encode(&buf);
    let data_url = format!("data:{mime_type};base64,{b64}");

    Ok(ImageContentResult {
        data_url,
        mime_type: mime_type.to_string(),
        size,
        size_label: format_bytes_label(size),
        name,
    })
}

#[tauri::command]
pub async fn sftp_get_properties(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
) -> Result<FilePermissionsInfo, String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = get_remote_properties(&live.session, &path);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP properties task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn get_remote_properties(session: &Session, path: &str) -> Result<FilePermissionsInfo, String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("Invalid remote path.".into());
    }

    let sftp = session
        .sftp()
        .map_err(|e| format!("SFTP open failed: {e}"))?;
    let stat = sftp
        .stat(Path::new(path))
        .or_else(|_| sftp.lstat(Path::new(path)))
        .map_err(|e| format!("Failed to inspect remote path: {e}"))?;

    let is_dir = stat.is_dir();
    let is_symlink = stat.file_type().is_symlink();
    let size = stat.size.unwrap_or(0);
    let modified = stat.mtime;
    let accessed = stat.atime;

    let perm_mode = stat.perm.unwrap_or(if is_dir { 0o755 } else { 0o644 }) & 0o7777;
    let uid = stat.uid;
    let gid = stat.gid;

    let name = path
        .rsplit('/')
        .find(|s| !s.is_empty())
        .unwrap_or(path)
        .to_string();

    // Query user and group name from remote session if uid/gid exist
    let mut user = None;
    let mut group = None;

    if let (Some(u), Some(g)) = (uid, gid) {
        let cmd = format!(
            "id -nu {u} 2>/dev/null || echo {u}; id -ng {g} 2>/dev/null || echo {g}"
        );
        if let Ok(out) = exec_stdout(session, &cmd) {
            let mut lines = out.lines();
            if let Some(l1) = lines.next() {
                let s = l1.trim();
                if !s.is_empty() {
                    user = Some(s.to_string());
                }
            }
            if let Some(l2) = lines.next() {
                let s = l2.trim();
                if !s.is_empty() {
                    group = Some(s.to_string());
                }
            }
        }
    }

    Ok(FilePermissionsInfo {
        path: path.to_string(),
        name,
        is_dir,
        is_symlink,
        size,
        size_label: format_bytes_label(size),
        modified,
        modified_label: format_modified_label(modified),
        accessed,
        accessed_label: format_modified_label(accessed),
        mode: perm_mode,
        mode_octal: format_mode_octal(perm_mode),
        mode_symbolic: format_mode_symbolic(perm_mode, is_dir, is_symlink),
        uid,
        gid,
        user,
        group,
        read_only: false,
    })
}

#[tauri::command]
pub async fn sftp_set_permissions(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    mode: u32,
    recursive: bool,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = set_remote_permissions(&live.session, &path, mode, recursive);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP set permissions task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn set_remote_permissions(
    session: &Session,
    path: &str,
    mode: u32,
    recursive: bool,
) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("Invalid remote path.".into());
    }

    let octal = format!("{:04o}", mode & 0o7777);

    if recursive {
        let quoted = shell_quote(path);
        let cmd = format!("chmod -R {octal} {quoted}");
        let (status, stderr) = exec_command(session, &cmd)?;
        if status != 0 {
            let msg = if stderr.trim().is_empty() {
                format!("chmod failed with exit status {status}")
            } else {
                stderr.trim().to_string()
            };
            return Err(msg);
        }
        Ok(())
    } else {
        let sftp = session
            .sftp()
            .map_err(|e| format!("SFTP open failed: {e}"))?;
        let stat = FileStat {
            size: None,
            uid: None,
            gid: None,
            perm: Some(mode & 0o7777),
            atime: None,
            mtime: None,
        };
        sftp.setstat(Path::new(path), stat)
            .map_err(|e| format!("Failed to set permissions: {e}"))
    }
}

#[tauri::command]
pub async fn sftp_set_ownership(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    user: Option<String>,
    group: Option<String>,
    recursive: bool,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = set_remote_ownership(&live.session, &path, user, group, recursive);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP set ownership task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn set_remote_ownership(
    session: &Session,
    path: &str,
    user: Option<String>,
    group: Option<String>,
    recursive: bool,
) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("Invalid remote path.".into());
    }

    let u_clean = user.as_deref().unwrap_or("").trim();
    let g_clean = group.as_deref().unwrap_or("").trim();

    if u_clean.is_empty() && g_clean.is_empty() {
        return Ok(());
    }

    let spec = match (!u_clean.is_empty(), !g_clean.is_empty()) {
        (true, true) => format!("{u_clean}:{g_clean}"),
        (true, false) => u_clean.to_string(),
        (false, true) => format!(":{g_clean}"),
        (false, false) => return Ok(()),
    };

    let rec_flag = if recursive { "-R " } else { "" };
    let quoted = shell_quote(path);
    let cmd = format!("chown {rec_flag}{spec} {quoted}");
    let (status, stderr) = exec_command(session, &cmd)?;
    if status != 0 {
        let msg = if stderr.trim().is_empty() {
            format!("chown failed with exit status {status}")
        } else {
            stderr.trim().to_string()
        };
        return Err(msg);
    }
    Ok(())
}

#[tauri::command]
pub async fn sftp_sudo_exec(
    state: State<'_, SftpState>,
    session_id: String,
    command: String,
    password: Option<String>,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = exec_sudo_remote(&live.session, &command, password.as_deref());
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP sudo task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn exec_sudo_remote(
    session: &Session,
    command: &str,
    password: Option<&str>,
) -> Result<(), String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return Err("No command specified for sudo execution.".into());
    }

    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;

    let sudo_cmd = format!("sudo -S -p '' -- {trimmed}");
    channel
        .exec(&sudo_cmd)
        .map_err(|e| format!("Remote sudo exec failed: {e}"))?;

    if let Some(pw) = password {
        if !pw.is_empty() {
            let _ = channel.write_all(pw.as_bytes());
            let _ = channel.write_all(b"\n");
            let _ = channel.flush();
        }
    }
    let _ = channel.send_eof();

    let mut stderr = String::new();
    let _ = channel.stderr().read_to_string(&mut stderr);
    let mut stdout = String::new();
    let _ = channel.read_to_string(&mut stdout);
    channel
        .wait_close()
        .map_err(|e| format!("Remote command wait failed: {e}"))?;

    let status = channel.exit_status().unwrap_or(-1);
    if status != 0 {
        let err_text = stderr.trim();
        if err_text.to_lowercase().contains("incorrect password")
            || err_text.to_lowercase().contains("authentication failure")
            || err_text.to_lowercase().contains("try again")
        {
            return Err("Sudo authentication failed: Incorrect password.".into());
        }
        if !err_text.is_empty() {
            return Err(err_text.to_string());
        }
        return Err(format!("Command failed with exit status {status}."));
    }

    Ok(())
}

#[tauri::command]
pub async fn sftp_read_text_file(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    max_bytes: Option<usize>,
) -> Result<FileContentResult, String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = read_text_remote(&live.session, &path, max_bytes);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP read task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn read_text_remote(
    session: &Session,
    path: &str,
    max_bytes: Option<usize>,
) -> Result<FileContentResult, String> {
    let path = path.trim();
    if path.is_empty() || path == "/" {
        return Err("Invalid remote file path.".into());
    }
    assert_safe_remote_delete(path).map_err(|_| "Invalid remote file path.".to_string())?;

    let sftp = session
        .sftp()
        .map_err(|e| format!("SFTP open failed: {e}"))?;
    let mut file = sftp
        .open(Path::new(path))
        .map_err(|e| format!("Failed to open remote file: {e}"))?;
    let stat = file
        .stat()
        .map_err(|e| format!("Failed to stat remote file: {e}"))?;
    let size = stat.size.unwrap_or(0);
    let limit = max_bytes.unwrap_or(5 * 1024 * 1024);

    if size > limit as u64 {
        let mut buf = Vec::with_capacity(limit);
        let mut chunk = [0u8; 64 * 1024];
        while buf.len() < limit {
            let to_read = (limit - buf.len()).min(chunk.len());
            let n = file
                .read(&mut chunk[..to_read])
                .map_err(|e| format!("Failed to read remote file: {e}"))?;
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..n]);
        }
        let is_binary = detect_is_binary(&buf);
        let content = if is_binary {
            String::new()
        } else {
            String::from_utf8_lossy(&buf).to_string()
        };
        let line_ending = detect_line_ending(&content);
        Ok(FileContentResult {
            content,
            size,
            is_binary,
            line_ending,
            truncated: true,
        })
    } else {
        let mut buf = Vec::new();
        file.read_to_end(&mut buf)
            .map_err(|e| format!("Failed to read remote file: {e}"))?;
        let is_binary = detect_is_binary(&buf);
        let content = if is_binary {
            String::new()
        } else {
            String::from_utf8(buf)
                .map_err(|_| "File contains invalid UTF-8 characters.".to_string())?
        };
        let line_ending = detect_line_ending(&content);
        Ok(FileContentResult {
            content,
            size,
            is_binary,
            line_ending,
            truncated: false,
        })
    }
}

#[tauri::command]
pub async fn sftp_write_text_file(
    state: State<'_, SftpState>,
    session_id: String,
    path: String,
    contents: String,
    sudo: Option<bool>,
    sudo_password: Option<String>,
) -> Result<(), String> {
    let live = take_session(&state, &session_id)?;
    let sid = session_id.clone();
    let sudo_opts = SudoOpts::new(sudo.unwrap_or(false), sudo_password, &live.auth.password);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = write_text_remote(&live.session, &path, &contents, &sudo_opts);
        (result, live)
    })
    .await
    .map_err(|e| format!("SFTP write task failed: {e}"))?;

    let (result, live) = joined;
    put_session(&state, sid, live)?;
    result
}

fn write_text_remote(
    session: &Session,
    path: &str,
    contents: &str,
    sudo: &SudoOpts,
) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() || path == "/" {
        return Err("Invalid remote file path.".into());
    }
    assert_safe_remote_delete(path).map_err(|_| "Invalid remote file path.".to_string())?;

    let sftp = session
        .sftp()
        .map_err(|e| format!("SFTP open failed: {e}"))?;

    if sudo.enabled {
        let ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let stage_path = format!("/tmp/foxinal-sudo-write-{}-{ms}", std::process::id());
        {
            let mut file = sftp
                .create(Path::new(&stage_path))
                .map_err(|e| format!("Failed to stage remote file for sudo write: {e}"))?;
            file.write_all(contents.as_bytes())
                .map_err(|e| format!("Failed to write staged file: {e}"))?;
            file.flush()
                .map_err(|e| format!("Failed to flush staged file: {e}"))?;
        }
        let cmd = format!(
            "sh -c 'cat -- \"$1\" > \"$2\"' _ {} {}",
            shell_quote(&stage_path),
            shell_quote(path)
        );
        let res = exec_sudo_simple(session, &cmd, sudo, "Failed to write remote file with sudo");
        let _ = sftp.unlink(Path::new(&stage_path));
        return res;
    }

    let mut file = sftp
        .create(Path::new(path))
        .map_err(|e| format!("Failed to open remote file for writing: {e}"))?;
    file.write_all(contents.as_bytes())
        .map_err(|e| format!("Failed to write to remote file: {e}"))?;
    file.flush()
        .map_err(|e| format!("Failed to flush remote file: {e}"))?;
    Ok(())
}

pub(crate) fn remove_remote_via_exec(session: &Session, path: &str) -> Result<(), String> {
    assert_safe_remote_delete(path)?;
    let cmd = format!("rm -rf -- {}", shell_quote(path));
    let (status, stderr) = exec_command(session, &cmd)?;
    if status != 0 {
        let detail = stderr.trim();
        return Err(if detail.is_empty() {
            format!("Failed to delete remote path (exit {status}).")
        } else {
            format!("Failed to delete remote path: {detail}")
        });
    }
    Ok(())
}

fn remove_remote(session: &Session, path: &str, is_dir: bool) -> Result<(), String> {
    if is_dir {
        match remove_remote_via_exec(session, path) {
            Ok(()) => return Ok(()),
            Err(exec_err) => {
                let sftp = session
                    .sftp()
                    .map_err(|e| format!("SFTP open failed: {e}"))?;
                return remove_remote_dir(&sftp, Path::new(path)).map_err(|sftp_err| {
                    format!("{exec_err} (SFTP fallback also failed: {sftp_err})")
                });
            }
        }
    }

    // Prefer shell rm for files too (same RTT, handles busy files better).
    match remove_remote_via_exec(session, path) {
        Ok(()) => Ok(()),
        Err(exec_err) => {
            let sftp = session
                .sftp()
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            sftp.unlink(Path::new(path))
                .map_err(|e| format!("Failed to delete remote file: {e} ({exec_err})"))
        }
    }
}

fn remove_remote_dir(sftp: &ssh2::Sftp, path: &Path) -> Result<(), String> {
    assert_safe_remote_delete(&path.to_string_lossy())?;
    let entries = sftp
        .readdir(path)
        .map_err(|e| format!("Failed to read remote folder: {e}"))?;
    for (child, stat) in entries {
        let name = path_name(&child);
        if name == "." || name == ".." {
            continue;
        }
        let child_path = if child.is_absolute() {
            child
        } else {
            path.join(&name)
        };
        if stat.is_dir() {
            remove_remote_dir(sftp, &child_path)?;
        } else {
            sftp.unlink(&child_path)
                .map_err(|e| format!("Failed to delete remote file: {e}"))?;
        }
    }
    sftp.rmdir(path)
        .map_err(|e| format!("Failed to delete remote folder: {e}"))
}
