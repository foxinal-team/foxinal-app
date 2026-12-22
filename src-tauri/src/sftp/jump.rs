use ssh2::{Channel, Session};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

pub(crate) struct JumpTunnel {
    stop: Arc<AtomicBool>,
    local_port: u16,
    join: Option<JoinHandle<()>>,
}

impl JumpTunnel {
    pub(crate) fn local_port(&self) -> u16 {
        self.local_port
    }
}

impl Drop for JumpTunnel {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(("127.0.0.1", self.local_port));
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}

pub(crate) fn pipe_pair(mut client: TcpStream, mut channel: Channel) {
    let _ = client.set_nodelay(true);
    let _ = client.set_read_timeout(Some(Duration::from_secs(60)));
    let _ = client.set_write_timeout(Some(Duration::from_secs(60)));

    let mut client_reader = match client.try_clone() {
        Ok(stream) => stream,
        Err(_) => return,
    };
    let mut channel_writer = channel.clone();

    let upstream = thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        loop {
            match client_reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if channel_writer.write_all(&buf[..n]).is_err() {
                        break;
                    }
                    let _ = channel_writer.flush();
                }
                Err(_) => break,
            }
        }
        let _ = channel_writer.close();
    });

    let mut buf = [0u8; 16 * 1024];
    loop {
        match channel.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                if client.write_all(&buf[..n]).is_err() {
                    break;
                }
                let _ = client.flush();
            }
            Err(_) => break,
        }
    }
    let _ = client.shutdown(std::net::Shutdown::Both);
    let _ = upstream.join();
}

/// Listen on localhost and forward each accepted socket through the jump session.
pub(crate) fn start_jump_tunnel(
    jump_session: Session,
    dest_address: String,
    dest_port: u16,
) -> Result<JumpTunnel, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("Could not open jump tunnel: {e}"))?;
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Could not configure jump tunnel: {e}"))?;
    let local_port = listener
        .local_addr()
        .map_err(|e| format!("Could not read jump tunnel port: {e}"))?
        .port();

    let stop = Arc::new(AtomicBool::new(false));
    let stop_thread = Arc::clone(&stop);
    let session = Arc::new(Mutex::new(jump_session));

    let join = thread::spawn(move || {
        while !stop_thread.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((client, _)) => {
                    if stop_thread.load(Ordering::SeqCst) {
                        break;
                    }
                    let session = Arc::clone(&session);
                    let dest_address = dest_address.clone();
                    thread::spawn(move || {
                        let channel = {
                            let guard = match session.lock() {
                                Ok(guard) => guard,
                                Err(_) => return,
                            };
                            guard.channel_direct_tcpip(&dest_address, dest_port, None)
                        };
                        if let Ok(channel) = channel {
                            pipe_pair(client, channel);
                        }
                    });
                }
                Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(20));
                }
                Err(_) => break,
            }
        }
    });

    Ok(JumpTunnel {
        stop,
        local_port,
        join: Some(join),
    })
}

pub(crate) fn connect_via_jump(tunnel: &JumpTunnel) -> Result<TcpStream, String> {
    let tcp = TcpStream::connect(("127.0.0.1", tunnel.local_port()))
        .map_err(|e| format!("Jump tunnel connection failed: {e}"))?;
    let _ = tcp.set_nodelay(true);
    let _ = tcp.set_read_timeout(Some(Duration::from_secs(60)));
    let _ = tcp.set_write_timeout(Some(Duration::from_secs(60)));
    Ok(tcp)
}
