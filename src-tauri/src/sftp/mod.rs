mod helpers;
pub(crate) mod jump;
mod local;
mod remote;
mod transfer;
mod types;

pub(crate) use jump::JumpTunnel;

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
use std::ops::{Deref, DerefMut};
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
    /// Optional single-hop bastion. Nested jumps are not supported.
    pub(crate) jump: Option<Box<SessionAuth>>,
}

pub(crate) struct EstablishedSession {
    pub session: Session,
    #[allow(dead_code)]
    jump: Option<JumpTunnel>,
}

impl Deref for EstablishedSession {
    type Target = Session;
    fn deref(&self) -> &Self::Target {
        &self.session
    }
}

impl DerefMut for EstablishedSession {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.session
    }
}

pub(crate) struct LiveSession {
    pub(crate) session: EstablishedSession,
    pub(crate) home: Option<String>,
    /// Credentials to open dedicated transfer connections (browse stays free).
    pub(crate) auth: SessionAuth,
}

pub struct SftpState {
    pub(crate) sessions: Mutex<HashMap<String, LiveSession>>,
    /// Per-transfer cancel flags (transferId → flag).
    pub(crate) cancel_flags: Mutex<HashMap<String, Arc<AtomicBool>>>,
    /// Idle SSH sessions pooled per endpoint (`user@host:port`) for fast batch transfers.
    pub(crate) transfer_sessions: Mutex<HashMap<String, Vec<EstablishedSession>>>,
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

fn authenticate_session(session: &Session, auth: &SessionAuth) -> Result<(), String> {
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
    Ok(())
}

fn handshake_tcp(tcp: TcpStream) -> Result<Session, String> {
    let _ = tcp.set_nodelay(true);
    let _ = tcp.set_read_timeout(Some(Duration::from_secs(60)));
    let _ = tcp.set_write_timeout(Some(Duration::from_secs(60)));

    let mut session = Session::new().map_err(|e| format!("SSH session error: {e}"))?;
    session.set_compress(true);
    session.set_tcp_stream(tcp);
    session
        .handshake()
        .map_err(|e| format!("SSH handshake failed: {e}"))?;
    Ok(session)
}

fn connect_direct(auth: &SessionAuth) -> Result<Session, String> {
    let tcp = TcpStream::connect((auth.address.as_str(), auth.port))
        .map_err(|e| format!("Connection failed: {e}"))?;
    let session = handshake_tcp(tcp)?;
    verify_host_key(
        &session,
        auth.address.as_str(),
        auth.port,
        &auth.known_hosts_path,
    )?;
    authenticate_session(&session, auth)?;
    session.set_keepalive(true, 30);
    Ok(session)
}

pub(crate) fn build_session_auth(
    address: String,
    port: u16,
    username: String,
    auth_method: String,
    password: String,
    private_key: String,
    known_hosts_path: PathBuf,
    jump: Option<(String, u16, String, String, String, String)>,
) -> Result<SessionAuth, String> {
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

    let jump_auth = if let Some((
        jump_address,
        jump_port,
        jump_username,
        jump_auth_method,
        jump_password,
        jump_private_key,
    )) = jump
    {
        let jump_address = jump_address.trim().to_string();
        let jump_username = jump_username.trim().to_string();
        if jump_address.is_empty() || jump_username.is_empty() || jump_port == 0 {
            return Err("Jump host configuration is incomplete.".into());
        }
        Some(Box::new(SessionAuth {
            endpoint: format!("{jump_username}@{jump_address}:{jump_port}"),
            address: jump_address,
            port: jump_port,
            username: jump_username,
            auth_method: jump_auth_method,
            password: jump_password,
            private_key: jump_private_key,
            known_hosts_path: known_hosts_path.clone(),
            jump: None,
        }))
    } else {
        None
    };

    Ok(SessionAuth {
        endpoint: format!("{username}@{address}:{port}"),
        address,
        port,
        username,
        auth_method,
        password,
        private_key,
        known_hosts_path,
        jump: jump_auth,
    })
}

pub(crate) fn jump_tuple(
    jump_address: Option<String>,
    jump_port: Option<u16>,
    jump_username: Option<String>,
    jump_auth_method: Option<String>,
    jump_password: Option<String>,
    jump_private_key: Option<String>,
) -> Option<(String, u16, String, String, String, String)> {
    let address = jump_address?.trim().to_string();
    if address.is_empty() {
        return None;
    }
    Some((
        address,
        jump_port.unwrap_or(22),
        jump_username.unwrap_or_default(),
        jump_auth_method.unwrap_or_else(|| "password".into()),
        jump_password.unwrap_or_default(),
        jump_private_key.unwrap_or_default(),
    ))
}

pub(crate) fn establish_session(auth: &SessionAuth) -> Result<EstablishedSession, String> {
    if let Some(jump) = auth.jump.as_ref() {
        if jump.jump.is_some() {
            return Err("Nested jump hosts are not supported yet.".into());
        }
        let jump_session = connect_direct(jump)?;
        let tunnel = jump::start_jump_tunnel(
            jump_session,
            auth.address.clone(),
            auth.port,
        )?;
        let tcp = jump::connect_via_jump(&tunnel)?;
        let session = handshake_tcp(tcp)?;
        verify_host_key(
            &session,
            auth.address.as_str(),
            auth.port,
            &auth.known_hosts_path,
        )?;
        authenticate_session(&session, auth)?;
        session.set_keepalive(true, 30);
        return Ok(EstablishedSession {
            session,
            jump: Some(tunnel),
        });
    }

    Ok(EstablishedSession {
        session: connect_direct(auth)?,
        jump: None,
    })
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
) -> Result<EstablishedSession, String> {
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

pub(crate) fn checkin_transfer_session(
    state: &SftpState,
    endpoint: String,
    session: EstablishedSession,
) {
    const MAX_POOLED_PER_ENDPOINT: usize = 4;
    if let Ok(mut map) = state.transfer_sessions.lock() {
        let list = map.entry(endpoint).or_default();
        if list.len() < MAX_POOLED_PER_ENDPOINT {
            list.push(session);
        }
    }
}
