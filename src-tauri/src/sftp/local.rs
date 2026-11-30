use super::helpers::{
    detect_is_binary, detect_line_ending, dirs_home, format_bytes_label, format_mode_octal,
    format_mode_symbolic, format_modified_label, guess_image_mime, make_entry, modified_secs,
    sort_entries,
};
use super::types::{FileContentResult, FilePermissionsInfo, FsEntry, ImageContentResult};
use base64::Engine;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;

#[cfg(unix)]
fn cached_unix_name(
    flag: &str,
    id: u32,
    cache: &OnceLock<Mutex<HashMap<u32, String>>>,
) -> Option<String> {
    let lock = cache.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(map) = lock.lock() {
        if let Some(found) = map.get(&id) {
            return Some(found.clone());
        }
    }
    let resolved = Command::new("id")
        .args([flag, &id.to_string()])
        .output()
        .ok()
        .and_then(|out| {
            if out.status.success() {
                let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if !s.is_empty() {
                    Some(s)
                } else {
                    None
                }
            } else {
                None
            }
        })
        .unwrap_or_else(|| id.to_string());
    if let Ok(mut map) = lock.lock() {
        map.insert(id, resolved.clone());
    }
    Some(resolved)
}

#[tauri::command]
pub fn fs_home_dir() -> Result<String, String> {
    dirs_home().map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn fs_list_dir(path: String) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || list_local_dir(path))
        .await
        .map_err(|e| format!("List task failed: {e}"))?
}

fn list_local_dir(path: String) -> Result<Vec<FsEntry>, String> {
    let path = if path.trim().is_empty() {
        dirs_home()?
    } else {
        PathBuf::from(path)
    };
    if !path.is_dir() {
        return Err(format!("Not a directory: {}", path.display()));
    }

    let mut entries = Vec::new();
    let read = fs::read_dir(&path).map_err(|e| format!("Failed to read directory: {e}"))?;
    for item in read {
        let item = item.map_err(|e| format!("Failed to read entry: {e}"))?;
        let name = item.file_name().to_string_lossy().to_string();
        let full = item.path();
        let file_type = item.file_type().ok();
        let kind = if file_type.as_ref().map(|t| t.is_dir()).unwrap_or(false) {
            "dir"
        } else if file_type.as_ref().map(|t| t.is_file()).unwrap_or(false) {
            "file"
        } else {
            "other"
        };
        // Prefer dirent type; only hit metadata for size/mtime when useful.
        let meta = item.metadata().ok();
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified = meta.as_ref().and_then(modified_secs);
        entries.push(make_entry(
            name,
            full.to_string_lossy().to_string(),
            kind,
            size,
            modified,
        ));
    }
    sort_entries(&mut entries);
    Ok(entries)
}

#[tauri::command]
pub fn fs_parent_dir(path: String) -> Result<String, String> {
    let path = PathBuf::from(path);
    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => {
            Ok(parent.to_string_lossy().to_string())
        }
        _ => Ok(path.to_string_lossy().to_string()),
    }
}

#[tauri::command]
pub async fn fs_mkdir(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        fs::create_dir_all(&path).map_err(|e| format!("Failed to create folder: {e}"))
    })
    .await
    .map_err(|e| format!("Mkdir task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_create_file(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = PathBuf::from(&path);
        if path.exists() {
            return Err("A file or folder with that name already exists.".into());
        }
        File::options()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|e| format!("Failed to create file: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("Create file task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_remove(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = PathBuf::from(path);
        if path.is_dir() {
            fs::remove_dir_all(&path).map_err(|e| format!("Failed to delete folder: {e}"))
        } else {
            fs::remove_file(&path).map_err(|e| format!("Failed to delete file: {e}"))
        }
    })
    .await
    .map_err(|e| format!("Remove task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_rename(from: String, to: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let from = PathBuf::from(&from);
        let to = PathBuf::from(&to);
        if !from.exists() {
            return Err("Source path does not exist.".into());
        }
        if to.exists() {
            return Err("A file or folder with that name already exists.".into());
        }
        fs::rename(&from, &to).map_err(|e| format!("Failed to rename: {e}"))
    })
    .await
    .map_err(|e| format!("Rename task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_read_text_file(
    path: String,
    max_bytes: Option<usize>,
) -> Result<FileContentResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let file_path = PathBuf::from(&path);
        if !file_path.is_file() {
            return Err("Target path is not a file.".into());
        }
        let metadata =
            fs::metadata(&file_path).map_err(|e| format!("Failed to read metadata: {e}"))?;
        let size = metadata.len();
        let limit = max_bytes.unwrap_or(5 * 1024 * 1024);

        let mut file =
            File::open(&file_path).map_err(|e| format!("Failed to open file: {e}"))?;
        if size > limit as u64 {
            let mut buf = vec![0u8; limit];
            let n = file
                .read(&mut buf)
                .map_err(|e| format!("Failed to read file: {e}"))?;
            buf.truncate(n);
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
                .map_err(|e| format!("Failed to read file: {e}"))?;
            let is_binary = detect_is_binary(&buf);
            let content = if is_binary {
                String::new()
            } else {
                String::from_utf8(buf)
                    .map_err(|_| "File contains non-UTF-8 characters.".to_string())?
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
    })
    .await
    .map_err(|e| format!("Read text file task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_write_text_file(path: String, contents: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let file_path = PathBuf::from(&path);
        if let Some(parent) = file_path.parent() {
            if !parent.as_os_str().is_empty() && !parent.exists() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create parent directory: {e}"))?;
            }
        }
        fs::write(&file_path, contents.as_bytes())
            .map_err(|e| format!("Failed to save file: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("Write text file task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_read_image(
    path: String,
    max_bytes: Option<usize>,
) -> Result<ImageContentResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(path.trim());
        if !p.is_file() {
            return Err("File does not exist or is not a regular file.".into());
        }

        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| p.to_string_lossy().to_string());

        let meta = fs::metadata(&p).map_err(|e| format!("Failed to read metadata: {e}"))?;
        let size = meta.len();
        let limit = max_bytes.unwrap_or(25 * 1024 * 1024);

        if size > limit as u64 {
            return Err(format!(
                "Image is too large to preview ({:.1} MB). Limit is 25 MB.",
                size as f64 / (1024.0 * 1024.0)
            ));
        }

        let bytes = fs::read(&p).map_err(|e| format!("Failed to read image: {e}"))?;
        let mime_type = guess_image_mime(&name);
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        let data_url = format!("data:{mime_type};base64,{b64}");

        Ok(ImageContentResult {
            data_url,
            mime_type: mime_type.to_string(),
            size,
            size_label: format_bytes_label(size),
            name,
        })
    })
    .await
    .map_err(|e| format!("Local image read task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_get_properties(path: String) -> Result<FilePermissionsInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(path.trim());
        if !p.exists() {
            return Err("File or directory does not exist.".into());
        }

        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| p.to_string_lossy().to_string());

        let sym_meta = fs::symlink_metadata(&p)
            .map_err(|e| format!("Failed to read metadata: {e}"))?;
        let is_symlink = sym_meta.file_type().is_symlink();
        let is_dir = sym_meta.is_dir();
        let size = sym_meta.len();

        let modified = sym_meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs());
        let accessed = sym_meta
            .accessed()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs());

        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let mode = sym_meta.mode();
            let uid = sym_meta.uid();
            let gid = sym_meta.gid();

            static UID_CACHE: OnceLock<Mutex<HashMap<u32, String>>> = OnceLock::new();
            static GID_CACHE: OnceLock<Mutex<HashMap<u32, String>>> = OnceLock::new();

            let user = cached_unix_name("-nu", uid, &UID_CACHE);
            let group = cached_unix_name("-ng", gid, &GID_CACHE);

            let perm_mode = mode & 0o7777;
            let read_only = sym_meta.permissions().readonly();

            Ok(FilePermissionsInfo {
                path: p.to_string_lossy().to_string(),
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
                uid: Some(uid),
                gid: Some(gid),
                user,
                group,
                read_only,
            })
        }

        #[cfg(not(unix))]
        {
            let read_only = sym_meta.permissions().readonly();
            let mode = if is_dir {
                0o755
            } else if read_only {
                0o444
            } else {
                0o644
            };

            Ok(FilePermissionsInfo {
                path: p.to_string_lossy().to_string(),
                name,
                is_dir,
                is_symlink,
                size,
                size_label: format_bytes_label(size),
                modified,
                modified_label: format_modified_label(modified),
                accessed,
                accessed_label: format_modified_label(accessed),
                mode,
                mode_octal: format_mode_octal(mode),
                mode_symbolic: format_mode_symbolic(mode, is_dir, is_symlink),
                uid: None,
                gid: None,
                user: None,
                group: None,
                read_only,
            })
        }
    })
    .await
    .map_err(|e| format!("Local property task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_set_permissions(
    path: String,
    mode: u32,
    recursive: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(path.trim());
        if !p.exists() {
            return Err("File or directory does not exist.".into());
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let permissions = fs::Permissions::from_mode(mode & 0o7777);

            if recursive && p.is_dir() {
                set_local_permissions_recursive(&p, mode & 0o7777)?;
            } else {
                fs::set_permissions(&p, permissions)
                    .map_err(|e| format!("Failed to set permissions: {e}"))?;
            }
            Ok(())
        }

        #[cfg(not(unix))]
        {
            let _ = (mode, recursive);
            Ok(())
        }
    })
    .await
    .map_err(|e| format!("Set permissions task failed: {e}"))?
}

#[cfg(unix)]
fn set_local_permissions_recursive(dir: &Path, mode: u32) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(dir, fs::Permissions::from_mode(mode))
        .map_err(|e| format!("Failed to set permissions on {}: {e}", dir.display()))?;

    let entries = fs::read_dir(dir)
        .map_err(|e| format!("Failed to read directory {}: {e}", dir.display()))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            set_local_permissions_recursive(&path, mode)?;
        } else {
            fs::set_permissions(&path, fs::Permissions::from_mode(mode))
                .map_err(|e| format!("Failed to set permissions on {}: {e}", path.display()))?;
        }
    }
    Ok(())
}
