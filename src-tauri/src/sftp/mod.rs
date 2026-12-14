mod helpers;
mod local;
mod remote;
mod transfer;
mod types;

pub(crate) use helpers::exec_stdout;

#[cfg(test)]
mod tests;

pub use local::{
    fs_create_file, fs_get_properties, fs_home_dir, fs_list_dir, fs_mkdir, fs_parent_dir,
    fs_read_image, fs_read_text_file, fs_remove, fs_rename, fs_set_permissions,
    fs_write_text_file,
};
pub use remote::{
    sftp_connect, sftp_create_file, sftp_disconnect, sftp_get_properties, sftp_home_dir,
    sftp_list_dir, sftp_mkdir, sftp_parent_dir, sftp_read_image, sftp_read_text_file,
    sftp_remove, sftp_rename, sftp_set_ownership, sftp_set_permissions, sftp_sudo_exec,
    sftp_write_text_file,
};
pub use transfer::{cancel_sftp_transfer, transfer_entries};

use ssh2::{CheckResult, KnownHostFileKind, Session};
use std::collections::HashMap;
use std::fs;
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[derive(Clone)]
pub(crate) struct SessionAuth {
    pub(crate) address: String,
    pub(crate) port: u16,
    pub(crate) username: String,
    pub(crate) auth_method: String,
    pub(crate) password: String,
    pub(crate) private_key: String,
    pub(crate) endpoint: String,
    /// Foxinal app-data `ssh_known_hosts` (same file as OpenSSH terminal launches).
    pub(crate) known_hosts_path: PathBuf,
}

pub(crate) struct LiveSession {
    pub(crate) session: Session,
    pub(crate) home: Option<String>,
    /// Credentials to open dedicated transfer connections (browse stays free).
    pub(crate) auth: SessionAuth,
}

pub struct SftpState {
    pub(crate) sessions: Mutex<HashMap<String, LiveSession>>,
    /// Per-transfer cancel flags (transferId → flag).
    pub(crate) cancel_flags: Mutex<HashMap<String, Arc<AtomicBool>>>,
    /// Idle SSH sessions pooled per endpoint (`user@host:port`) for fast batch transfers.
    pub(crate) transfer_sessions: Mutex<HashMap<String, Vec<Session>>>,
}

impl Default for SftpState {
    fn default() -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
            cancel_flags: Mutex::new(HashMap::new()),
            transfer_sessions: Mutex::new(HashMap::new()),
        }
    }
}

pub(crate) fn take_session(state: &SftpState, session_id: &str) -> Result<LiveSession, String> {
    let mut map = state
        .sessions
        .lock()
        .map_err(|_| "SFTP lock poisoned.".to_string())?;
    map.remove(session_id)
        .ok_or_else(|| "SFTP session not connected. Select the host again.".to_string())
}

pub(crate) fn put_session(
    state: &SftpState,
    session_id: String,
    live: LiveSession,
) -> Result<(), String> {
    let mut map = state
        .sessions
        .lock()
        .map_err(|_| "SFTP lock poisoned.".to_string())?;
    map.insert(session_id, live);
    Ok(())
}

pub(crate) fn get_auth(state: &SftpState, session_id: &str) -> Result<SessionAuth, String> {
    let map = state
        .sessions
        .lock()
        .map_err(|_| "SFTP lock poisoned.".to_string())?;
    map.get(session_id)
        .map(|live| live.auth.clone())
        .ok_or_else(|| "SFTP session not connected. Select the host again.".to_string())
}

/// Verify (or TOFU-accept) the remote host key against Foxinal's known_hosts.
/// Mirrors OpenSSH `StrictHostKeyChecking=accept-new` used by terminal SSH.
pub(crate) fn verify_host_key(
    session: &Session,
    address: &str,
    port: u16,
    known_hosts_path: &Path,
) -> Result<(), String> {
    if let Some(parent) = known_hosts_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create known_hosts directory: {e}"))?;
    }
    if !known_hosts_path.exists() {
        fs::File::create(known_hosts_path)
            .map_err(|e| format!("Could not create known_hosts file: {e}"))?;
    }

    let mut known = session
        .known_hosts()
        .map_err(|e| format!("Could not open known_hosts: {e}"))?;
    // Empty / missing entries are fine — read_file returns an error only on I/O/parse failure.
    let _ = known.read_file(known_hosts_path, KnownHostFileKind::OpenSSH);

    let (key, key_type) = session
        .host_key()
        .ok_or_else(|| "SSH server did not present a host key.".to_string())?;

    match known.check_port(address, port, key) {
        CheckResult::Match => Ok(()),
        CheckResult::Mismatch => Err(
            "Host key verification failed. The host key does not match Foxinal's known_hosts."
                .into(),
        ),
        CheckResult::NotFound => {
            let host_entry = if port == 22 {
                address.to_string()
            } else {
                format!("[{address}]:{port}")
            };
            known
                .add(&host_entry, key, "foxinal", key_type.into())
                .map_err(|e| format!("Could not trust new host key: {e}"))?;
            known
                .write_file(known_hosts_path, KnownHostFileKind::OpenSSH)
                .map_err(|e| format!("Could not write known_hosts: {e}"))?;
            Ok(())
        }
        CheckResult::Failure => Err("Host key verification failed.".into()),
    }
}

pub(crate) fn establish_session(auth: &SessionAuth) -> Result<Session, String> {
    let tcp = TcpStream::connect((auth.address.as_str(), auth.port))
        .map_err(|e| format!("Connection failed: {e}"))?;
    let _ = tcp.set_nodelay(true);
    let _ = tcp.set_read_timeout(Some(Duration::from_secs(60)));
    let _ = tcp.set_write_timeout(Some(Duration::from_secs(60)));

    let mut session = Session::new().map_err(|e| format!("SSH session error: {e}"))?;
    session.set_compress(true);
    session.set_tcp_stream(tcp);
    session
        .handshake()
        .map_err(|e| format!("SSH handshake failed: {e}"))?;

    verify_host_key(
        &session,
        auth.address.as_str(),
        auth.port,
        &auth.known_hosts_path,
    )?;

    if auth.auth_method == "key" {
        let key = auth.private_key.trim();
        if key.is_empty() {
            return Err("Private key is empty.".into());
        }
        session
            .userauth_pubkey_memory(auth.username.as_str(), None, key, None)
            .map_err(|e| format!("Key authentication failed: {e}"))?;
    } else {
        session
            .userauth_password(auth.username.as_str(), auth.password.trim())
            .map_err(|e| format!("Password authentication failed: {e}"))?;
    }

    if !session.authenticated() {
        return Err("Authentication failed.".into());
    }
    session.set_keepalive(true, 30);
    Ok(session)
}

pub(crate) fn begin_transfer_cancel(
    state: &SftpState,
    transfer_id: &str,
) -> Result<Arc<AtomicBool>, String> {
    let flag = Arc::new(AtomicBool::new(false));
    let mut map = state
        .cancel_flags
        .lock()
        .map_err(|_| "SFTP lock poisoned.".to_string())?;
    map.insert(transfer_id.to_string(), Arc::clone(&flag));
    Ok(flag)
}

pub(crate) fn end_transfer_cancel(state: &SftpState, transfer_id: &str) {
    if let Ok(mut map) = state.cancel_flags.lock() {
        map.remove(transfer_id);
    }
}

pub(crate) fn checkout_transfer_session(
    state: &SftpState,
    auth: &SessionAuth,
) -> Result<Session, String> {
    let pooled = state
        .transfer_sessions
        .lock()
        .ok()
        .and_then(|mut map| map.get_mut(&auth.endpoint).and_then(|list| list.pop()));
    if let Some(session) = pooled {
        if session.keepalive_send().is_ok() {
            return Ok(session);
        }
    }
    establish_session(auth)
}

pub(crate) fn checkin_transfer_session(state: &SftpState, endpoint: String, session: Session) {
    const MAX_POOLED_PER_ENDPOINT: usize = 4;
    if let Ok(mut map) = state.transfer_sessions.lock() {
        let list = map.entry(endpoint).or_default();
        if list.len() < MAX_POOLED_PER_ENDPOINT {
            list.push(session);
        }
    }
}
