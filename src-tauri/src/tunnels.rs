use crate::sftp::{build_session_auth, establish_session, jump_tuple, EstablishedSession};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;
use tauri::State;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TunnelStatus {
    pub id: String,
    pub kind: String,
    pub bind_host: String,
    pub bind_port: u16,
    pub dest_host: String,
    pub dest_port: u16,
    pub running: bool,
    pub error: Option<String>,
}

struct LiveTunnel {
    stop: Arc<AtomicBool>,
    join: Option<JoinHandle<()>>,
    status: TunnelStatus,
}

#[derive(Default)]
pub struct TunnelState {
    tunnels: Mutex<HashMap<String, LiveTunnel>>,
}

fn socks5_handshake(client: &mut TcpStream) -> Result<(String, u16), String> {
    let mut header = [0u8; 2];
    client
        .read_exact(&mut header)
        .map_err(|e| format!("SOCKS handshake failed: {e}"))?;
    if header[0] != 5 {
        return Err("Only SOCKS5 is supported.".into());
    }
    let mut methods = vec![0u8; header[1] as usize];
    client
        .read_exact(&mut methods)
        .map_err(|e| format!("SOCKS methods failed: {e}"))?;
    client
        .write_all(&[5, 0])
        .map_err(|e| format!("SOCKS reply failed: {e}"))?;

    let mut req = [0u8; 4];
    client
        .read_exact(&mut req)
        .map_err(|e| format!("SOCKS request failed: {e}"))?;
    if req[1] != 1 {
        return Err("Only SOCKS5 CONNECT is supported.".into());
    }
    let host = match req[3] {
        1 => {
            let mut addr = [0u8; 4];
            client
                .read_exact(&mut addr)
                .map_err(|e| format!("SOCKS address failed: {e}"))?;
            format!("{}.{}.{}.{}", addr[0], addr[1], addr[2], addr[3])
        }
        3 => {
            let mut len = [0u8; 1];
            client
                .read_exact(&mut len)
                .map_err(|e| format!("SOCKS host failed: {e}"))?;
            let mut name = vec![0u8; len[0] as usize];
            client
                .read_exact(&mut name)
                .map_err(|e| format!("SOCKS host failed: {e}"))?;
            String::from_utf8(name).map_err(|_| "SOCKS host is not UTF-8.".to_string())?
        }
        4 => {
            let mut addr = [0u8; 16];
            client
                .read_exact(&mut addr)
                .map_err(|e| format!("SOCKS IPv6 failed: {e}"))?;
            std::net::Ipv6Addr::from(addr).to_string()
        }
        _ => return Err("Unsupported SOCKS address type.".into()),
    };
    let mut port_buf = [0u8; 2];
    client
        .read_exact(&mut port_buf)
        .map_err(|e| format!("SOCKS port failed: {e}"))?;
    let port = u16::from_be_bytes(port_buf);
    client
        .write_all(&[5, 0, 0, 1, 0, 0, 0, 0, 0, 0])
        .map_err(|e| format!("SOCKS connect reply failed: {e}"))?;
    Ok((host, port))
}

fn run_local_or_dynamic(
    session: EstablishedSession,
    kind: String,
    bind_host: String,
    bind_port: u16,
    dest_host: String,
    dest_port: u16,
    stop: Arc<AtomicBool>,
) -> Result<(), String> {
    let listener = TcpListener::bind((bind_host.as_str(), bind_port))
        .map_err(|e| format!("Could not bind {bind_host}:{bind_port}: {e}"))?;
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Could not configure listener: {e}"))?;
    let session = Arc::new(Mutex::new(session));

    while !stop.load(Ordering::SeqCst) {
        match listener.accept() {
            Ok((mut client, _)) => {
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                let session = Arc::clone(&session);
                let kind = kind.clone();
                let dest_host = dest_host.clone();
                thread::spawn(move || {
                    let target = if kind == "dynamic" {
                        match socks5_handshake(&mut client) {
                            Ok(value) => value,
                            Err(_) => return,
                        }
                    } else {
                        (dest_host, dest_port)
                    };
                    let channel = {
                        let guard = match session.lock() {
                            Ok(guard) => guard,
                            Err(_) => return,
                        };
                        guard.channel_direct_tcpip(&target.0, target.1, None)
                    };
                    if let Ok(channel) = channel {
                        crate::sftp::jump::pipe_pair(client, channel);
                    }
                });
            }
            Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(30));
            }
            Err(_) => break,
        }
    }
    Ok(())
}

fn run_remote(
    session: EstablishedSession,
    bind_host: String,
    bind_port: u16,
    dest_host: String,
    dest_port: u16,
    stop: Arc<AtomicBool>,
) -> Result<(), String> {
    session.set_blocking(false);
    let (mut listener, _) = session
        .channel_forward_listen(bind_port, Some(bind_host.as_str()), None)
        .map_err(|e| format!("Remote forward failed: {e}"))?;

    while !stop.load(Ordering::SeqCst) {
        match listener.accept() {
            Ok(channel) => {
                let dest_host = dest_host.clone();
                thread::spawn(move || {
                    if let Ok(client) = TcpStream::connect((dest_host.as_str(), dest_port)) {
                        crate::sftp::jump::pipe_pair(client, channel);
                    }
                });
            }
            Err(_) => thread::sleep(Duration::from_millis(30)),
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn start_ssh_tunnel(
    app: tauri::AppHandle,
    state: State<'_, TunnelState>,
    id: String,
    kind: String,
    address: String,
    port: u16,
    username: String,
    auth_method: String,
    password: String,
    private_key: String,
    bind_host: String,
    bind_port: u16,
    dest_host: String,
    dest_port: u16,
    jump_address: Option<String>,
    jump_port: Option<u16>,
    jump_username: Option<String>,
    jump_auth_method: Option<String>,
    jump_password: Option<String>,
    jump_private_key: Option<String>,
) -> Result<TunnelStatus, String> {
    let kind = kind.trim().to_lowercase();
    if !matches!(kind.as_str(), "local" | "remote" | "dynamic") {
        return Err("Tunnel type must be local, remote, or dynamic.".into());
    }
    if bind_port == 0 {
        return Err("Bind port is required.".into());
    }
    if kind != "dynamic" && (dest_host.trim().is_empty() || dest_port == 0) {
        return Err("Destination host and port are required.".into());
    }

    {
        let map = state
            .tunnels
            .lock()
            .map_err(|_| "Tunnel lock poisoned.".to_string())?;
        if map.contains_key(&id) {
            return Err("This tunnel is already running.".into());
        }
    }

    let known_hosts_path = crate::app_known_hosts_path(&app)?;
    let auth = build_session_auth(
        address,
        port,
        username,
        auth_method,
        password,
        private_key,
        known_hosts_path,
        jump_tuple(
            jump_address,
            jump_port,
            jump_username,
            jump_auth_method,
            jump_password,
            jump_private_key,
        ),
    )?;

    let bind_host = if bind_host.trim().is_empty() {
        "127.0.0.1".to_string()
    } else {
        bind_host.trim().to_string()
    };
    let dest_host = dest_host.trim().to_string();

    let session = tauri::async_runtime::spawn_blocking(move || establish_session(&auth))
        .await
        .map_err(|e| format!("Tunnel task failed: {e}"))??;

    let stop = Arc::new(AtomicBool::new(false));
    let stop_thread = Arc::clone(&stop);
    let kind_thread = kind.clone();
    let bind_host_thread = bind_host.clone();
    let dest_host_thread = dest_host.clone();

    let join = thread::spawn(move || {
        let result = if kind_thread == "remote" {
            run_remote(
                session,
                bind_host_thread,
                bind_port,
                dest_host_thread,
                dest_port,
                stop_thread,
            )
        } else {
            run_local_or_dynamic(
                session,
                kind_thread,
                bind_host_thread,
                bind_port,
                dest_host_thread,
                dest_port,
                stop_thread,
            )
        };
        let _ = result;
    });

    let status = TunnelStatus {
        id: id.clone(),
        kind,
        bind_host,
        bind_port,
        dest_host,
        dest_port,
        running: true,
        error: None,
    };

    let mut map = state
        .tunnels
        .lock()
        .map_err(|_| "Tunnel lock poisoned.".to_string())?;
    map.insert(
        id,
        LiveTunnel {
            stop,
            join: Some(join),
            status: status.clone(),
        },
    );
    Ok(status)
}

#[tauri::command]
pub fn stop_ssh_tunnel(state: State<'_, TunnelState>, id: String) -> Result<(), String> {
    let mut map = state
        .tunnels
        .lock()
        .map_err(|_| "Tunnel lock poisoned.".to_string())?;
    if let Some(mut live) = map.remove(&id) {
        live.stop.store(true, Ordering::SeqCst);
        if live.status.kind != "remote" {
            let _ = TcpStream::connect((live.status.bind_host.as_str(), live.status.bind_port));
        }
        if let Some(join) = live.join.take() {
            let _ = join.join();
        }
    }
    Ok(())
}

#[tauri::command]
pub fn list_ssh_tunnels(state: State<'_, TunnelState>) -> Result<Vec<TunnelStatus>, String> {
    let map = state
        .tunnels
        .lock()
        .map_err(|_| "Tunnel lock poisoned.".to_string())?;
    Ok(map.values().map(|live| live.status.clone()).collect())
}
