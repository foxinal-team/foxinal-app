use super::types::FsEntry;
use ssh2::{FileStat, Session};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub fn detect_is_binary(bytes: &[u8]) -> bool {
    let check_len = bytes.len().min(8192);
    let slice = &bytes[..check_len];
    if slice.contains(&0) {
        return true;
    }
    std::str::from_utf8(bytes).is_err()
}

pub fn detect_line_ending(text: &str) -> String {
    if text.contains("\r\n") {
        "CRLF".to_string()
    } else {
        "LF".to_string()
    }
}

pub fn guess_image_mime(path_or_name: &str) -> &'static str {
    let lower = path_or_name.to_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else if lower.ends_with(".bmp") {
        "image/bmp"
    } else if lower.ends_with(".avif") {
        "image/avif"
    } else {
        "application/octet-stream"
    }
}

pub fn format_mode_octal(mode: u32) -> String {
    format!("{:04o}", mode & 0o7777)
}

pub fn format_mode_symbolic(mode: u32, is_dir: bool, is_symlink: bool) -> String {
    let type_char = if is_symlink {
        'l'
    } else if is_dir {
        'd'
    } else {
        '-'
    };

    let flags = [
        (0o400, 'r'),
        (0o200, 'w'),
        (0o100, 'x'),
        (0o040, 'r'),
        (0o020, 'w'),
        (0o010, 'x'),
        (0o004, 'r'),
        (0o002, 'w'),
        (0o001, 'x'),
    ];

    let mut out = String::with_capacity(10);
    out.push(type_char);

    for (bit, ch) in flags {
        if (mode & bit) != 0 {
            out.push(ch);
        } else {
            out.push('-');
        }
    }

    out
}

pub(crate) fn path_name(path: &Path) -> String {
    path.file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

pub(crate) fn is_hidden_name(name: &str) -> bool {
    name.starts_with('.') && name != "." && name != ".."
}

pub(crate) fn format_bytes_label(size: u64) -> String {
    const KB: u64 = 1024;
    const MB: u64 = 1024 * 1024;
    const GB: u64 = 1024 * 1024 * 1024;
    if size < KB {
        format!("{size} B")
    } else if size < MB {
        format!("{:.1} KB", size as f64 / KB as f64)
    } else if size < GB {
        format!("{:.1} MB", size as f64 / MB as f64)
    } else {
        format!("{:.2} GB", size as f64 / GB as f64)
    }
}

/// Locale-independent short stamp (YYYY-MM-DD HH:MM UTC).
pub(crate) fn format_modified_label(epoch_secs: Option<u64>) -> String {
    let Some(secs) = epoch_secs else {
        return "—".into();
    };
    let z = secs as i64;
    let days = z.div_euclid(86_400);
    let tod = z.rem_euclid(86_400) as u32;
    let hour = tod / 3600;
    let min = (tod % 3600) / 60;
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02} {hour:02}:{min:02}")
}

/// Howard Hinnant’s civil_from_days (UTC).
pub(crate) fn civil_from_days(days: i64) -> (i32, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y as i32, m as u32, d as u32)
}

pub(crate) fn make_entry(
    name: String,
    path: String,
    kind: &str,
    size: u64,
    modified: Option<u64>,
) -> FsEntry {
    let hidden = is_hidden_name(&name);
    FsEntry {
        size_label: if kind == "dir" {
            "—".into()
        } else {
            format_bytes_label(size)
        },
        modified_label: format_modified_label(modified),
        name,
        path,
        kind: kind.into(),
        size,
        modified,
        hidden,
    }
}

pub(crate) fn sort_entries(entries: &mut [FsEntry]) {
    entries.sort_by(|a, b| {
        let a_dir = a.kind == "dir";
        let b_dir = b.kind == "dir";
        match (a_dir, b_dir) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => a
                .name
                .to_ascii_lowercase()
                .cmp(&b.name.to_ascii_lowercase()),
        }
    });
}

pub(crate) fn modified_secs(stat: &std::fs::Metadata) -> Option<u64> {
    stat.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
}

pub(crate) fn remote_modified_secs(stat: &FileStat) -> Option<u64> {
    stat.mtime
}

pub(crate) fn join_remote(parent: &str, name: &str) -> String {
    if parent.is_empty() || parent == "/" {
        format!("/{name}")
    } else {
        format!(
            "{}/{}",
            parent.trim_end_matches('/'),
            name.trim_start_matches('/')
        )
    }
}

pub(crate) fn parent_remote(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    if trimmed.is_empty() || trimmed == "/" {
        return "/".into();
    }
    match trimmed.rsplit_once('/') {
        Some(("", _)) => "/".into(),
        Some((parent, _)) if parent.is_empty() => "/".into(),
        Some((parent, _)) => parent.to_string(),
        None => "/".into(),
    }
}

/// POSIX single-quote escape for remote shell commands.
pub(crate) fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

pub(crate) fn assert_safe_remote_delete(path: &str) -> Result<(), String> {
    let trimmed = path.trim().trim_end_matches('/');
    if trimmed.is_empty() || trimmed == "/" || trimmed == "." || trimmed == ".." {
        return Err("Refusing to delete that remote path.".into());
    }
    Ok(())
}

pub(crate) fn exec_command(session: &Session, cmd: &str) -> Result<(i32, String), String> {
    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    channel
        .exec(cmd)
        .map_err(|e| format!("Remote command failed: {e}"))?;
    let mut stderr = String::new();
    let _ = channel.stderr().read_to_string(&mut stderr);
    let mut stdout = String::new();
    let _ = channel.read_to_string(&mut stdout);
    channel
        .wait_close()
        .map_err(|e| format!("Remote command failed: {e}"))?;
    let status = channel.exit_status().unwrap_or(-1);
    let _ = stdout;
    Ok((status, stderr))
}

pub(crate) fn resolve_remote_home(session: &Session) -> String {
    if let Ok(sftp) = session.sftp() {
        if let Ok(path) = sftp.realpath(Path::new(".")) {
            return path.to_string_lossy().to_string();
        }
    }
    if let Ok(home) = exec_stdout(session, "printf %s \"$HOME\"") {
        if !home.is_empty() {
            return home;
        }
    }
    "/".into()
}

pub(crate) fn exec_stdout(session: &Session, cmd: &str) -> Result<String, String> {
    let mut channel = session
        .channel_session()
        .map_err(|e| format!("SSH channel failed: {e}"))?;
    channel
        .exec(cmd)
        .map_err(|e| format!("Remote command failed: {e}"))?;
    let mut stdout = String::new();
    channel
        .read_to_string(&mut stdout)
        .map_err(|e| format!("Remote read failed: {e}"))?;
    let mut stderr = String::new();
    let _ = channel.stderr().read_to_string(&mut stderr);
    channel
        .wait_close()
        .map_err(|e| format!("Remote command failed: {e}"))?;
    let status = channel.exit_status().unwrap_or(-1);
    if status != 0 {
        let detail = stderr.trim();
        return Err(if detail.is_empty() {
            format!("Remote command failed (exit {status}).")
        } else {
            detail.to_string()
        });
    }
    Ok(stdout.trim_end_matches(['\r', '\n']).to_string())
}

pub(crate) fn is_would_block(err: &std::io::Error) -> bool {
    err.kind() == std::io::ErrorKind::WouldBlock
        || err.to_string().contains("Would block")
        || err.to_string().contains("EAGAIN")
}

pub(crate) fn dirs_home() -> Result<PathBuf, String> {
    if let Ok(home) = std::env::var("HOME") {
        return Ok(PathBuf::from(home));
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        return Ok(PathBuf::from(profile));
    }
    Err("Could not resolve home directory.".into())
}
