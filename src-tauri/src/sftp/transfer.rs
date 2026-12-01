use super::helpers::{
    assert_safe_remote_delete, is_would_block, join_remote, parent_remote, path_name, shell_quote,
};
use super::remote::{mkdir_remote, remove_remote_via_exec};
use super::types::{Progress, TransferResult, TRANSFER_BUF, TRANSFER_CANCELLED};
use super::{
    begin_transfer_cancel, checkin_transfer_session, checkout_transfer_session,
    end_transfer_cancel, get_auth, SftpState,
};
use ssh2::Session;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

#[derive(Clone, Default)]
pub(crate) struct SudoOpts {
    pub(crate) enabled: bool,
    pub(crate) password: String,
}

impl SudoOpts {
    pub(crate) fn new(enabled: bool, explicit_password: Option<String>, session_password: &str) -> Self {
        let password = explicit_password
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| session_password.trim().to_string());
        Self { enabled, password }
    }
}

pub(crate) fn write_sudo_stdin(channel: &mut ssh2::Channel, sudo: &SudoOpts) {
    if sudo.enabled && !sudo.password.is_empty() {
        let _ = channel.write_all(sudo.password.as_bytes());
        let _ = channel.write_all(b"\n");
        let _ = channel.flush();
    }
}

pub(crate) fn format_sudo_or_cmd_error(
    stderr: &str,
    status: i32,
    action: &str,
    used_sudo: bool,
) -> String {
    let detail = stderr.trim();
    if used_sudo {
        let lower = detail.to_lowercase();
        if lower.contains("incorrect password")
            || lower.contains("authentication failure")
            || lower.contains("try again")
        {
            return "Sudo authentication failed: Incorrect password.".into();
        }
        if lower.contains("a password is required") || lower.contains("no password was provided") {
            return "Sudo authentication failed: Password is required.".into();
        }
    }
    if detail.is_empty() {
        format!("{action} (exit {status}).")
    } else {
        format!("{action}: {detail}")
    }
}

pub(crate) fn exec_sudo_simple(
    session: &Session,
    cmd: &str,
    sudo: &SudoOpts,
    action: &str,
) -> Result<(), String> {
    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    let full_cmd = format!("sudo -S -p '' -- {cmd}");
    channel
        .exec(&full_cmd)
        .map_err(|e| format!("{action} failed: {e}"))?;
    write_sudo_stdin(&mut channel, sudo);
    let _ = channel.send_eof();
    let mut stderr = String::new();
    let _ = channel.stderr().read_to_string(&mut stderr);
    let mut stdout = String::new();
    let _ = channel.read_to_string(&mut stdout);
    let _ = channel.wait_close();
    let status = channel.exit_status().unwrap_or(-1);
    if status != 0 {
        return Err(format_sudo_or_cmd_error(&stderr, status, action, true));
    }
    Ok(())
}

pub(crate) fn mkdir_remote_opts(session: &Session, path: &str, sudo: &SudoOpts) -> Result<(), String> {
    if !sudo.enabled {
        return mkdir_remote(session, path);
    }
    let cmd = format!("mkdir -p -- {}", shell_quote(path));
    exec_sudo_simple(session, &cmd, sudo, "Failed to create remote folder")
}

pub(crate) fn remove_remote_opts(session: &Session, path: &str, sudo: &SudoOpts) -> Result<(), String> {
    if !sudo.enabled {
        return remove_remote_via_exec(session, path);
    }
    assert_safe_remote_delete(path)?;
    let cmd = format!("rm -rf -- {}", shell_quote(path));
    exec_sudo_simple(session, &cmd, sudo, "Failed to delete remote path")
}

fn copy_remote_via_cp(
    session: &Session,
    from: &str,
    to: &str,
    sudo: &SudoOpts,
    progress: &mut Progress,
) -> Result<(), String> {
    progress.check()?;
    let parent = parent_remote(to);
    let _ = mkdir_remote_opts(session, &parent, sudo);
    progress.check()?;
    let base_cmd = format!("cp -a -- {} {}", shell_quote(from), shell_quote(to));
    let cmd = if sudo.enabled {
        format!("sudo -S -p '' -- {base_cmd}")
    } else {
        base_cmd
    };
    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    channel
        .exec(&cmd)
        .map_err(|e| format!("Remote copy failed: {e}"))?;
    if sudo.enabled {
        write_sudo_stdin(&mut channel, sudo);
        let _ = channel.send_eof();
    }

    // Non-blocking poll so Cancel can interrupt server-side cp.
    session.set_blocking(false);
    let mut buf = [0u8; 1024];
    let wait_result = (|| -> Result<(), String> {
        loop {
            if let Err(err) = progress.check() {
                let _ = channel.close();
                return Err(err);
            }
            match channel.read(&mut buf) {
                Ok(0) => {
                    if channel.eof() {
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(30));
                }
                Ok(_) => {}
                Err(e) if is_would_block(&e) => {
                    std::thread::sleep(Duration::from_millis(30));
                }
                Err(e) => return Err(format!("Remote copy failed: {e}")),
            }
        }
        Ok(())
    })();
    session.set_blocking(true);

    let _ = channel.wait_close();
    if let Err(err) = wait_result {
        let _ = remove_remote_opts(session, to, sudo);
        return Err(err);
    }

    let status = channel.exit_status().unwrap_or(-1);
    if status != 0 {
        let mut stderr = String::new();
        let _ = channel.stderr().read_to_string(&mut stderr);
        return Err(format_sudo_or_cmd_error(
            &stderr,
            status,
            "Remote copy failed",
            sudo.enabled,
        ));
    }
    Ok(())
}

fn tar_unavailable(err: &str) -> bool {
    // Only fall back to SFTP when tar never started streaming.
    // Cancel / mid-transfer / sudo errors must NOT fall through.
    err.starts_with("Local tar failed")
        || err.starts_with("Remote tar failed")
        || err.starts_with("SSH channel failed")
}

/// Stream a remote directory (or file) via `tar` into a local path. One SSH round-trip for trees.
fn download_via_tar(
    session: &Session,
    remote: &str,
    local: &Path,
    sudo: &SudoOpts,
    progress: &mut Progress,
) -> Result<u64, String> {
    progress.check()?;
    let parent = parent_remote(remote);
    let name = path_name(Path::new(remote));
    let local_parent = local
        .parent()
        .ok_or_else(|| "Invalid local destination.".to_string())?;
    fs::create_dir_all(local_parent).map_err(|e| format!("Failed to create folder: {e}"))?;

    let base_cmd = format!(
        "tar cf - -C {} {}",
        shell_quote(&parent),
        shell_quote(&name)
    );
    let cmd = if sudo.enabled {
        format!("sudo -S -p '' -- {base_cmd}")
    } else {
        base_cmd
    };
    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    channel
        .exec(&cmd)
        .map_err(|e| format!("Remote tar failed: {e}"))?;
    if sudo.enabled {
        write_sudo_stdin(&mut channel, sudo);
        let _ = channel.send_eof();
    }

    let mut child = Command::new("tar")
        .args(["xf", "-", "-C", &local_parent.to_string_lossy()])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Local tar failed: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open local tar stdin.".to_string())?;
    let mut buf = vec![0u8; TRANSFER_BUF];
    let mut total = 0u64;
    let pump = (|| -> Result<u64, String> {
        loop {
            progress.check()?;
            let n = channel
                .read(&mut buf)
                .map_err(|e| format!("Failed to read remote tar: {e}"))?;
            if n == 0 {
                break;
            }
            stdin
                .write_all(&buf[..n])
                .map_err(|e| format!("Failed to write local tar: {e}"))?;
            total += n as u64;
            progress.add(n as u64)?;
        }
        Ok(total)
    })();

    drop(stdin);
    if pump.is_err() {
        let _ = child.kill();
        let _ = channel.close();
    }
    let wait = child.wait_with_output();
    let _ = channel.wait_close();
    let remote_status = channel.exit_status().unwrap_or(-1);
    let mut remote_stderr = String::new();
    let _ = channel.stderr().read_to_string(&mut remote_stderr);

    if let Err(err) = pump {
        let _ = if local.exists() {
            if local.is_dir() {
                fs::remove_dir_all(local)
            } else {
                fs::remove_file(local)
            }
        } else {
            Ok(())
        };
        return Err(err);
    }

    let wait = wait.map_err(|e| format!("Local tar failed: {e}"))?;
    if !wait.status.success() || remote_status != 0 {
        let _ = if local.exists() {
            if local.is_dir() {
                fs::remove_dir_all(local)
            } else {
                fs::remove_file(local)
            }
        } else {
            Ok(())
        };
        if remote_status != 0 {
            return Err(format_sudo_or_cmd_error(
                &remote_stderr,
                remote_status,
                "Tar download failed",
                sudo.enabled,
            ));
        }
        let err_msg = String::from_utf8_lossy(&wait.stderr);
        return Err(if err_msg.trim().is_empty() {
            "Tar download failed.".into()
        } else {
            format!("Tar download failed: {}", err_msg.trim())
        });
    }
    Ok(total)
}

/// Stream a local directory (or file) via `tar` to the remote host.
fn upload_via_tar(
    session: &Session,
    local: &Path,
    remote: &str,
    sudo: &SudoOpts,
    progress: &mut Progress,
) -> Result<u64, String> {
    progress.check()?;
    let local_parent = local
        .parent()
        .ok_or_else(|| "Invalid local source.".to_string())?;
    let name = path_name(local);
    let remote_parent = parent_remote(remote);
    mkdir_remote_opts(session, &remote_parent, sudo)?;
    progress.check()?;

    let base_cmd = format!("tar xf - -C {}", shell_quote(&remote_parent));
    let cmd = if sudo.enabled {
        format!("sudo -S -p '' -- {base_cmd}")
    } else {
        base_cmd
    };
    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    channel
        .exec(&cmd)
        .map_err(|e| format!("Remote tar failed: {e}"))?;
    if sudo.enabled {
        write_sudo_stdin(&mut channel, sudo);
    }

    let mut child = Command::new("tar")
        .args([
            "cf",
            "-",
            "-C",
            &local_parent.to_string_lossy(),
            &name,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Local tar failed: {e}"))?;

    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to open local tar stdout.".to_string())?;
    let mut buf = vec![0u8; TRANSFER_BUF];
    let mut total = 0u64;
    let pump = (|| -> Result<u64, String> {
        loop {
            progress.check()?;
            let n = stdout
                .read(&mut buf)
                .map_err(|e| format!("Failed to read local tar: {e}"))?;
            if n == 0 {
                break;
            }
            channel
                .write_all(&buf[..n])
                .map_err(|e| format!("Failed to write remote tar: {e}"))?;
            total += n as u64;
            progress.add(n as u64)?;
        }
        Ok(total)
    })();

    if pump.is_err() {
        let _ = child.kill();
        let _ = channel.close();
    } else {
        let _ = channel.send_eof();
    }
    let _ = channel.wait_close();
    let remote_status = channel.exit_status().unwrap_or(-1);
    let mut remote_stderr = String::new();
    let _ = channel.stderr().read_to_string(&mut remote_stderr);
    let wait = child.wait_with_output();

    if let Err(err) = pump {
        let _ = remove_remote_opts(session, remote, sudo);
        return Err(err);
    }

    let wait = wait.map_err(|e| format!("Local tar failed: {e}"))?;
    if !wait.status.success() || remote_status != 0 {
        let _ = remove_remote_opts(session, remote, sudo);
        if remote_status != 0 {
            return Err(format_sudo_or_cmd_error(
                &remote_stderr,
                remote_status,
                "Tar upload failed",
                sudo.enabled,
            ));
        }
        let err_msg = String::from_utf8_lossy(&wait.stderr);
        return Err(if err_msg.trim().is_empty() {
            "Tar upload failed.".into()
        } else {
            format!("Tar upload failed: {}", err_msg.trim())
        });
    }
    Ok(total)
}

fn copy_local_recursive(
    from: &Path,
    to: &Path,
    progress: &mut Progress,
    buf: &mut [u8],
) -> Result<u64, String> {
    progress.check()?;
    if from.is_file() {
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create folder: {e}"))?;
        }
        let mut src = File::open(from).map_err(|e| format!("Failed to open local file: {e}"))?;
        let mut dst =
            File::create(to).map_err(|e| format!("Failed to create local file: {e}"))?;
        let mut total = 0u64;
        let result = (|| -> Result<u64, String> {
            loop {
                progress.check()?;
                let n = src
                    .read(buf)
                    .map_err(|e| format!("Failed to read local file: {e}"))?;
                if n == 0 {
                    break;
                }
                dst.write_all(&buf[..n])
                    .map_err(|e| format!("Failed to write local file: {e}"))?;
                total += n as u64;
                progress.add(n as u64)?;
            }
            Ok(total)
        })();
        if result.is_err() {
            drop(dst);
            let _ = fs::remove_file(to);
        }
        result
    } else if from.is_dir() {
        fs::create_dir_all(to).map_err(|e| format!("Failed to create folder: {e}"))?;
        let mut total = 0u64;
        for item in fs::read_dir(from).map_err(|e| format!("Failed to read folder: {e}"))? {
            progress.check()?;
            let item = item.map_err(|e| format!("Failed to read entry: {e}"))?;
            total += copy_local_recursive(&item.path(), &to.join(item.file_name()), progress, buf)?;
        }
        Ok(total)
    } else {
        Err("Unsupported local entry type.".into())
    }
}

fn upload_path(
    session: &Session,
    sftp: &ssh2::Sftp,
    local: &Path,
    remote: &Path,
    sudo: &SudoOpts,
    progress: &mut Progress,
    buf: &mut [u8],
) -> Result<u64, String> {
    progress.check()?;
    let remote_str = remote.to_string_lossy();
    if local.is_dir() || sudo.enabled {
        match upload_via_tar(session, local, &remote_str, sudo, progress) {
            Ok(n) => return Ok(n),
            Err(err) if err == TRANSFER_CANCELLED => return Err(err),
            Err(err) if tar_unavailable(&err) => {
                // Tar missing / channel won't open — fall back to SFTP.
            }
            Err(err) => return Err(err),
        }
    }

    if local.is_dir() {
        let _ = sftp.mkdir(remote, 0o755);
        let mut total = 0u64;
        for item in fs::read_dir(local).map_err(|e| format!("Failed to read folder: {e}"))? {
            progress.check()?;
            let item = item.map_err(|e| format!("Failed to read entry: {e}"))?;
            let name = item.file_name();
            total += upload_path(
                session,
                sftp,
                &item.path(),
                &remote.join(name),
                sudo,
                progress,
                buf,
            )?;
        }
        return Ok(total);
    }

    if !local.is_file() {
        return Err("Unsupported local entry type.".into());
    }

    // SFTP fallback when tar is unavailable: if sudo is enabled, stage in /tmp then sudo mv.
    let stage_remote: Option<String> = if sudo.enabled {
        let ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        Some(format!("/tmp/foxinal-sudo-{}-{ms}", std::process::id()))
    } else {
        None
    };
    let sftp_target = stage_remote
        .as_deref()
        .map(Path::new)
        .unwrap_or(remote);

    if !sudo.enabled {
        if let Some(parent) = remote.parent() {
            let _ = mkdir_remote(session, &parent.to_string_lossy());
        }
    }
    let mut src = File::open(local).map_err(|e| format!("Failed to open local file: {e}"))?;
    let mut dst = sftp
        .create(sftp_target)
        .map_err(|e| format!("Failed to create remote file: {e}"))?;
    let mut total = 0u64;
    let result = (|| -> Result<u64, String> {
        loop {
            progress.check()?;
            let n = src
                .read(buf)
                .map_err(|e| format!("Failed to read local file: {e}"))?;
            if n == 0 {
                break;
            }
            dst.write_all(&buf[..n])
                .map_err(|e| format!("Failed to write remote file: {e}"))?;
            total += n as u64;
            progress.add(n as u64)?;
        }
        Ok(total)
    })();
    if result.is_err() {
        drop(dst);
        let _ = sftp.unlink(sftp_target);
        return result;
    }
    drop(dst);

    if let Some(tmp) = stage_remote {
        if let Some(parent) = remote.parent() {
            let _ = mkdir_remote_opts(session, &parent.to_string_lossy(), sudo);
        }
        let mv_cmd = format!("mv -f -- {} {}", shell_quote(&tmp), shell_quote(&remote_str));
        if let Err(err) = exec_sudo_simple(session, &mv_cmd, sudo, "Failed to move file with sudo") {
            let _ = sftp.unlink(Path::new(&tmp));
            return Err(err);
        }
    }
    result
}

fn download_path(
    session: &Session,
    sftp: &ssh2::Sftp,
    remote: &Path,
    local: &Path,
    is_dir: bool,
    sudo: &SudoOpts,
    progress: &mut Progress,
    buf: &mut [u8],
) -> Result<u64, String> {
    progress.check()?;
    let remote_str = remote.to_string_lossy();
    if is_dir || sudo.enabled {
        match download_via_tar(session, &remote_str, local, sudo, progress) {
            Ok(n) => return Ok(n),
            Err(err) if err == TRANSFER_CANCELLED => return Err(err),
            Err(err) if tar_unavailable(&err) => {
                // Tar missing / channel won't open — fall back to SFTP walk.
            }
            Err(err) => return Err(err),
        }
    }

    if is_dir {
        fs::create_dir_all(local).map_err(|e| format!("Failed to create folder: {e}"))?;
        let entries = sftp
            .readdir(remote)
            .map_err(|e| format!("Failed to list remote folder: {e}"))?;
        let mut total = 0u64;
        for (child, stat) in entries {
            progress.check()?;
            let name = path_name(&child);
            if name == "." || name == ".." {
                continue;
            }
            let child_remote = if child.is_absolute() {
                child
            } else {
                remote.join(&name)
            };
            total += download_path(
                session,
                sftp,
                &child_remote,
                &local.join(name),
                stat.is_dir(),
                sudo,
                progress,
                buf,
            )?;
        }
        return Ok(total);
    }

    if let Some(parent) = local.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create folder: {e}"))?;
    }
    let mut src = sftp
        .open(remote)
        .map_err(|e| format!("Failed to open remote file: {e}"))?;
    let mut dst = File::create(local).map_err(|e| format!("Failed to create local file: {e}"))?;
    let mut total = 0u64;
    let result = (|| -> Result<u64, String> {
        loop {
            progress.check()?;
            let n = src
                .read(buf)
                .map_err(|e| format!("Failed to read remote file: {e}"))?;
            if n == 0 {
                break;
            }
            dst.write_all(&buf[..n])
                .map_err(|e| format!("Failed to write local file: {e}"))?;
            total += n as u64;
            progress.add(n as u64)?;
        }
        Ok(total)
    })();
    if result.is_err() {
        drop(dst);
        let _ = fs::remove_file(local);
    }
    result
}

/// Stream directly between two remote SSH sessions via `tar` (zero local disk I/O).
fn stream_remote_to_remote_via_tar(
    src_session: &Session,
    src_path: &str,
    src_sudo: &SudoOpts,
    dst_session: &Session,
    dst_path: &str,
    dst_sudo: &SudoOpts,
    progress: &mut Progress,
    buf: &mut [u8],
) -> Result<u64, String> {
    progress.check()?;
    let src_parent = parent_remote(src_path);
    let src_name = path_name(Path::new(src_path));
    let dst_parent = parent_remote(dst_path);
    mkdir_remote_opts(dst_session, &dst_parent, dst_sudo)?;
    progress.check()?;

    let src_base = format!(
        "tar cf - -C {} {}",
        shell_quote(&src_parent),
        shell_quote(&src_name)
    );
    let src_cmd = if src_sudo.enabled {
        format!("sudo -S -p '' -- {src_base}")
    } else {
        src_base
    };
    let mut src_ch = src_session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    src_ch
        .exec(&src_cmd)
        .map_err(|e| format!("Remote tar failed: {e}"))?;
    if src_sudo.enabled {
        write_sudo_stdin(&mut src_ch, src_sudo);
        let _ = src_ch.send_eof();
    }

    let dst_base = format!("tar xf - -C {}", shell_quote(&dst_parent));
    let dst_cmd = if dst_sudo.enabled {
        format!("sudo -S -p '' -- {dst_base}")
    } else {
        dst_base
    };
    let mut dst_ch = dst_session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    dst_ch
        .exec(&dst_cmd)
        .map_err(|e| format!("Remote tar failed: {e}"))?;
    if dst_sudo.enabled {
        write_sudo_stdin(&mut dst_ch, dst_sudo);
    }

    let mut total = 0u64;
    let pump = (|| -> Result<u64, String> {
        loop {
            progress.check()?;
            let n = src_ch
                .read(buf)
                .map_err(|e| format!("Failed to read remote stream: {e}"))?;
            if n == 0 {
                break;
            }
            dst_ch
                .write_all(&buf[..n])
                .map_err(|e| format!("Failed to write remote stream: {e}"))?;
            total += n as u64;
            progress.add(n as u64)?;
        }
        Ok(total)
    })();

    if pump.is_err() {
        let _ = src_ch.close();
        let _ = dst_ch.close();
    } else {
        let _ = dst_ch.send_eof();
    }
    let _ = src_ch.wait_close();
    let _ = dst_ch.wait_close();

    let src_status = src_ch.exit_status().unwrap_or(-1);
    let dst_status = dst_ch.exit_status().unwrap_or(-1);
    let mut src_err = String::new();
    let _ = src_ch.stderr().read_to_string(&mut src_err);
    let mut dst_err = String::new();
    let _ = dst_ch.stderr().read_to_string(&mut dst_err);

    if let Err(err) = pump {
        let _ = remove_remote_opts(dst_session, dst_path, dst_sudo);
        return Err(err);
    }
    if src_status != 0 {
        let _ = remove_remote_opts(dst_session, dst_path, dst_sudo);
        return Err(format_sudo_or_cmd_error(
            &src_err,
            src_status,
            "Remote tar read failed",
            src_sudo.enabled,
        ));
    }
    if dst_status != 0 {
        let _ = remove_remote_opts(dst_session, dst_path, dst_sudo);
        return Err(format_sudo_or_cmd_error(
            &dst_err,
            dst_status,
            "Remote tar write failed",
            dst_sudo.enabled,
        ));
    }
    Ok(total)
}

fn local_transfer_total(path: &Path, is_dir: bool, known_size: Option<u64>) -> u64 {
    if let Some(size) = known_size {
        if !is_dir {
            return size;
        }
    }
    if is_dir {
        0
    } else {
        fs::metadata(path).map(|m| m.len()).unwrap_or(0)
    }
}

#[tauri::command]
pub fn cancel_sftp_transfer(state: State<'_, SftpState>, transfer_id: String) {
    if let Ok(map) = state.cancel_flags.lock() {
        if let Some(flag) = map.get(&transfer_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

#[tauri::command]
pub async fn transfer_entries(
    app: AppHandle,
    state: State<'_, SftpState>,
    transfer_id: String,
    source_kind: String,
    source_session_id: Option<String>,
    dest_kind: String,
    dest_session_id: Option<String>,
    source_path: String,
    source_is_dir: bool,
    dest_dir: String,
    entry_name: String,
    entry_size: Option<u64>,
    source_sudo: Option<bool>,
    source_sudo_password: Option<String>,
    dest_sudo: Option<bool>,
    dest_sudo_password: Option<String>,
) -> Result<TransferResult, String> {
    if transfer_id.trim().is_empty() {
        return Err("Missing transfer id.".into());
    }
    let cancel = begin_transfer_cancel(&state, &transfer_id)?;
    let tid = transfer_id.clone();

    let dest_path_local = PathBuf::from(&dest_dir).join(&entry_name);
    let dest_path_remote = join_remote(&dest_dir, &entry_name);
    let source = PathBuf::from(&source_path);
    let entry_name_owned = entry_name.clone();

    let result = match (source_kind.as_str(), dest_kind.as_str()) {
        ("local", "local") => {
            let app = app.clone();
            let cancel = Arc::clone(&cancel);
            let transfer_id = transfer_id.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let total = local_transfer_total(&source, source_is_dir, entry_size);
                let mut progress = Progress::new(
                    app,
                    transfer_id,
                    entry_name_owned.clone(),
                    total,
                    cancel,
                );
                let mut buf = vec![0u8; TRANSFER_BUF];
                let bytes =
                    copy_local_recursive(&source, &dest_path_local, &mut progress, &mut buf)?;
                progress.finish();
                Ok::<TransferResult, String>(TransferResult {
                    transferred: bytes,
                    message: format!("Copied “{entry_name_owned}”."),
                })
            })
            .await
            .map_err(|e| format!("Transfer task failed: {e}"))?
        }
        ("local", "remote") => {
            let session_id = dest_session_id.ok_or("Missing destination SFTP session.")?;
            let auth = get_auth(&state, &session_id)?;
            let dst_sudo = SudoOpts::new(
                dest_sudo.unwrap_or(false),
                dest_sudo_password,
                &auth.password,
            );
            let app = app.clone();
            let cancel = Arc::clone(&cancel);
            let transfer_id = transfer_id.clone();
            let endpoint = auth.endpoint.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let sftp_state = app.state::<SftpState>();
                let total = local_transfer_total(&source, source_is_dir, entry_size);
                let mut progress = Progress::new(
                    app.clone(),
                    transfer_id,
                    entry_name_owned.clone(),
                    total,
                    cancel,
                );
                let mut buf = vec![0u8; TRANSFER_BUF];
                let session = checkout_transfer_session(&sftp_state, &auth)?;
                let sftp = session
                    .sftp()
                    .map_err(|e| format!("SFTP open failed: {e}"))?;
                let bytes = upload_path(
                    &session,
                    &sftp,
                    &source,
                    Path::new(&dest_path_remote),
                    &dst_sudo,
                    &mut progress,
                    &mut buf,
                )?;
                drop(sftp);
                checkin_transfer_session(&sftp_state, endpoint, session);
                progress.finish();
                Ok::<TransferResult, String>(TransferResult {
                    transferred: bytes,
                    message: format!("Uploaded “{entry_name_owned}”."),
                })
            })
            .await
            .map_err(|e| format!("Transfer task failed: {e}"))?
        }
        ("remote", "local") => {
            let session_id = source_session_id.ok_or("Missing source SFTP session.")?;
            let auth = get_auth(&state, &session_id)?;
            let src_sudo = SudoOpts::new(
                source_sudo.unwrap_or(false),
                source_sudo_password,
                &auth.password,
            );
            let app = app.clone();
            let cancel = Arc::clone(&cancel);
            let transfer_id = transfer_id.clone();
            let endpoint = auth.endpoint.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let sftp_state = app.state::<SftpState>();
                let session = checkout_transfer_session(&sftp_state, &auth)?;
                let sftp = session
                    .sftp()
                    .map_err(|e| format!("SFTP open failed: {e}"))?;
                let total = if source_is_dir {
                    0
                } else {
                    entry_size.unwrap_or_else(|| {
                        sftp.stat(&source).ok().and_then(|s| s.size).unwrap_or(0)
                    })
                };
                let mut progress = Progress::new(
                    app.clone(),
                    transfer_id,
                    entry_name_owned.clone(),
                    total,
                    cancel,
                );
                let mut buf = vec![0u8; TRANSFER_BUF];
                let bytes = download_path(
                    &session,
                    &sftp,
                    &source,
                    &dest_path_local,
                    source_is_dir,
                    &src_sudo,
                    &mut progress,
                    &mut buf,
                )?;
                drop(sftp);
                checkin_transfer_session(&sftp_state, endpoint, session);
                progress.finish();
                Ok::<TransferResult, String>(TransferResult {
                    transferred: bytes,
                    message: format!("Downloaded “{entry_name_owned}”."),
                })
            })
            .await
            .map_err(|e| format!("Transfer task failed: {e}"))?
        }
        ("remote", "remote") => {
            let src_id = source_session_id.ok_or("Missing source SFTP session.")?;
            let dst_id = dest_session_id.ok_or("Missing destination SFTP session.")?;
            let src_auth = get_auth(&state, &src_id)?;
            let dst_auth = get_auth(&state, &dst_id)?;
            let same_host = src_auth.endpoint == dst_auth.endpoint;
            let src_sudo = SudoOpts::new(
                source_sudo.unwrap_or(false),
                source_sudo_password.clone(),
                &src_auth.password,
            );
            let dst_sudo = SudoOpts::new(
                dest_sudo.unwrap_or(false),
                dest_sudo_password.clone(),
                &dst_auth.password,
            );
            let same_host_sudo = SudoOpts::new(
                source_sudo.unwrap_or(false) || dest_sudo.unwrap_or(false),
                source_sudo_password.or(dest_sudo_password),
                &src_auth.password,
            );
            let app = app.clone();
            let cancel = Arc::clone(&cancel);
            let transfer_id = transfer_id.clone();
            let src_endpoint = src_auth.endpoint.clone();
            let dst_endpoint = dst_auth.endpoint.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let sftp_state = app.state::<SftpState>();
                if same_host {
                    let session = checkout_transfer_session(&sftp_state, &src_auth)?;
                    let mut progress = Progress::new(
                        app.clone(),
                        transfer_id,
                        entry_name_owned.clone(),
                        0,
                        cancel,
                    );
                    copy_remote_via_cp(
                        &session,
                        &source_path,
                        &dest_path_remote,
                        &same_host_sudo,
                        &mut progress,
                    )?;
                    checkin_transfer_session(&sftp_state, src_endpoint, session);
                    progress.finish();
                    return Ok(TransferResult {
                        transferred: 0,
                        message: format!("Copied “{entry_name_owned}” on host."),
                    });
                }

                let total = if source_is_dir {
                    0
                } else {
                    entry_size.unwrap_or(0)
                };
                let mut progress = Progress::new(
                    app.clone(),
                    transfer_id,
                    entry_name_owned.clone(),
                    total,
                    cancel,
                );
                let mut buf = vec![0u8; TRANSFER_BUF];

                let src_session = checkout_transfer_session(&sftp_state, &src_auth)?;
                let dst_session = checkout_transfer_session(&sftp_state, &dst_auth)?;

                // Fast path: direct memory-to-memory tar stream between hosts (no /tmp disk I/O).
                match stream_remote_to_remote_via_tar(
                    &src_session,
                    &source_path,
                    &src_sudo,
                    &dst_session,
                    &dest_path_remote,
                    &dst_sudo,
                    &mut progress,
                    &mut buf,
                ) {
                    Ok(bytes) => {
                        checkin_transfer_session(&sftp_state, src_endpoint, src_session);
                        checkin_transfer_session(&sftp_state, dst_endpoint, dst_session);
                        progress.finish();
                        return Ok(TransferResult {
                            transferred: bytes,
                            message: format!("Transferred “{entry_name_owned}” between hosts."),
                        });
                    }
                    Err(err) if err == TRANSFER_CANCELLED => return Err(err),
                    Err(err) if tar_unavailable(&err) => {
                        // Fall back to /tmp SFTP download + upload when tar is unavailable.
                    }
                    Err(err) => return Err(err),
                }

                let mut temp = std::env::temp_dir();
                temp.push(format!(
                    "foxinal-sftp-{}-{}-{}",
                    std::process::id(),
                    SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .map(|d| d.as_millis())
                        .unwrap_or(0),
                    path_name(&source)
                ));
                if temp.exists() {
                    let _ = if temp.is_dir() {
                        fs::remove_dir_all(&temp)
                    } else {
                        fs::remove_file(&temp)
                    };
                }

                let src_sftp = src_session
                    .sftp()
                    .map_err(|e| format!("SFTP open failed: {e}"))?;
                let bytes = download_path(
                    &src_session,
                    &src_sftp,
                    &source,
                    &temp,
                    source_is_dir,
                    &src_sudo,
                    &mut progress,
                    &mut buf,
                )?;
                drop(src_sftp);
                checkin_transfer_session(&sftp_state, src_endpoint, src_session);

                let dst_sftp = dst_session
                    .sftp()
                    .map_err(|e| format!("SFTP open failed: {e}"))?;
                let upload_result = upload_path(
                    &dst_session,
                    &dst_sftp,
                    &temp,
                    Path::new(&dest_path_remote),
                    &dst_sudo,
                    &mut progress,
                    &mut buf,
                );
                drop(dst_sftp);

                if temp.is_dir() {
                    let _ = fs::remove_dir_all(&temp);
                } else {
                    let _ = fs::remove_file(&temp);
                }

                let uploaded = upload_result?;
                checkin_transfer_session(&sftp_state, dst_endpoint, dst_session);
                progress.finish();
                Ok::<TransferResult, String>(TransferResult {
                    transferred: bytes.max(uploaded),
                    message: format!("Transferred “{entry_name_owned}” between hosts."),
                })
            })
            .await
            .map_err(|e| format!("Transfer task failed: {e}"))?
        }
        _ => Err("Unsupported transfer direction.".into()),
    };

    end_transfer_cancel(&state, &tid);
    result
}
