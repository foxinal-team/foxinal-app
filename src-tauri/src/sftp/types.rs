use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

pub(crate) const PROGRESS_EVENT: &str = "sftp-transfer-progress";
pub(crate) const PROGRESS_EMIT_EVERY: u64 = 1024 * 1024;
pub(crate) const PROGRESS_EMIT_MS: u128 = 160;
pub(crate) const TRANSFER_BUF: usize = 1024 * 1024;
pub const TRANSFER_CANCELLED: &str = "Transfer cancelled.";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub kind: String,
    pub size: u64,
    pub modified: Option<u64>,
    pub hidden: bool,
    pub size_label: String,
    pub modified_label: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectResult {
    pub session_id: String,
    pub home: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferResult {
    pub transferred: u64,
    pub message: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferProgress {
    pub transfer_id: String,
    pub name: String,
    pub transferred: u64,
    pub total: u64,
    pub done: bool,
}

#[derive(Clone, Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileContentResult {
    pub content: String,
    pub size: u64,
    pub is_binary: bool,
    pub line_ending: String,
    pub truncated: bool,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ImageContentResult {
    pub data_url: String,
    pub mime_type: String,
    pub size: u64,
    pub size_label: String,
    pub name: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FilePermissionsInfo {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub size_label: String,
    pub modified: Option<u64>,
    pub modified_label: String,
    pub accessed: Option<u64>,
    pub accessed_label: String,
    pub mode: u32,
    pub mode_octal: String,
    pub mode_symbolic: String,
    pub uid: Option<u32>,
    pub gid: Option<u32>,
    pub user: Option<String>,
    pub group: Option<String>,
    pub read_only: bool,
}

pub(crate) struct Progress {
    app: AppHandle,
    transfer_id: String,
    name: String,
    transferred: u64,
    total: u64,
    last_emit_bytes: u64,
    last_emit_at: Instant,
    cancel: Arc<AtomicBool>,
}

impl Progress {
    pub(crate) fn new(
        app: AppHandle,
        transfer_id: String,
        name: String,
        total: u64,
        cancel: Arc<AtomicBool>,
    ) -> Self {
        let mut progress = Self {
            app,
            transfer_id,
            name,
            transferred: 0,
            total,
            last_emit_bytes: 0,
            last_emit_at: Instant::now(),
            cancel,
        };
        progress.emit(true);
        progress
    }

    pub(crate) fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    pub(crate) fn check(&self) -> Result<(), String> {
        if self.cancelled() {
            Err(TRANSFER_CANCELLED.into())
        } else {
            Ok(())
        }
    }

    fn emit(&mut self, force: bool) {
        if !force {
            let bytes_delta = self.transferred.saturating_sub(self.last_emit_bytes);
            let elapsed_ms = self.last_emit_at.elapsed().as_millis();
            if bytes_delta < PROGRESS_EMIT_EVERY && elapsed_ms < PROGRESS_EMIT_MS {
                return;
            }
        }
        self.last_emit_bytes = self.transferred;
        self.last_emit_at = Instant::now();
        let _ = self.app.emit(
            PROGRESS_EVENT,
            TransferProgress {
                transfer_id: self.transfer_id.clone(),
                name: self.name.clone(),
                transferred: self.transferred,
                total: self.total,
                done: false,
            },
        );
    }

    pub(crate) fn add(&mut self, n: u64) -> Result<(), String> {
        self.check()?;
        self.transferred = self.transferred.saturating_add(n);
        self.emit(false);
        Ok(())
    }

    pub(crate) fn finish(&mut self) {
        if self.total == 0 {
            self.total = self.transferred;
        }
        let _ = self.app.emit(
            PROGRESS_EVENT,
            TransferProgress {
                transfer_id: self.transfer_id.clone(),
                name: self.name.clone(),
                transferred: self.transferred,
                total: self.total.max(self.transferred),
                done: true,
            },
        );
    }
}
