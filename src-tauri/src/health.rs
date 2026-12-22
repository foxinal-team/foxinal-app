use crate::sftp::{build_session_auth, establish_session, exec_stdout, jump_tuple, EstablishedSession};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::State;

const HEALTH_PROBE_SCRIPT: &str = "echo \"===OS===\"; (grep -m1 '^PRETTY_NAME=' /etc/os-release 2>/dev/null | cut -d= -f2- | tr -d '\"') || true; uname -sr 2>/dev/null; echo \"===CLOUD===\"; cat /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/product_name 2>/dev/null; [ -f /.dockerenv ] && echo __DOCKER__; echo \"===LOAD===\"; cat /proc/loadavg 2>/dev/null || uptime 2>/dev/null; echo \"===CORES===\"; nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 1; echo \"===MEM===\"; cat /proc/meminfo 2>/dev/null || free -k 2>/dev/null || (echo \"HWMEM=$(sysctl -n hw.memsize 2>/dev/null)\"; vm_stat 2>/dev/null); echo \"===DISK===\"; (df -kP /System/Volumes/Data 2>/dev/null || df -kP / 2>/dev/null) | tail -n 1; echo \"===UPTIME===\"; cat /proc/uptime 2>/dev/null || (echo \"BOOT=$(sysctl -n kern.boottime 2>/dev/null)\"; echo \"NOW=$(date +%s 2>/dev/null)\")";
const HEALTH_PROBE_CMD: &str = "sh -c 'echo \"===OS===\"; (grep -m1 \"^PRETTY_NAME=\" /etc/os-release 2>/dev/null | cut -d= -f2- | tr -d \"\\\"\") || true; uname -sr 2>/dev/null; echo \"===CLOUD===\"; cat /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/product_name 2>/dev/null; [ -f /.dockerenv ] && echo __DOCKER__; echo \"===LOAD===\"; cat /proc/loadavg 2>/dev/null || uptime 2>/dev/null; echo \"===CORES===\"; nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 1; echo \"===MEM===\"; cat /proc/meminfo 2>/dev/null || free -k 2>/dev/null || (echo \"HWMEM=$(sysctl -n hw.memsize 2>/dev/null)\"; vm_stat 2>/dev/null); echo \"===DISK===\"; (df -kP /System/Volumes/Data 2>/dev/null || df -kP / 2>/dev/null) | tail -n 1; echo \"===UPTIME===\"; cat /proc/uptime 2>/dev/null || (echo \"BOOT=$(sysctl -n kern.boottime 2>/dev/null)\"; echo \"NOW=$(date +%s 2>/dev/null)\")'";

#[derive(Default)]
pub struct HealthState {
    sessions: Mutex<HashMap<String, EstablishedSession>>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HostHealthSnapshot {
    pub os_label: Option<String>,
    pub cloud_hint: Option<String>,
    pub load_1m: Option<f64>,
    pub load_5m: Option<f64>,
    pub load_15m: Option<f64>,
    pub cpu_cores: Option<u32>,
    pub mem_used_bytes: Option<u64>,
    pub mem_total_bytes: Option<u64>,
    pub disk_used_bytes: Option<u64>,
    pub disk_total_bytes: Option<u64>,
    pub uptime_seconds: Option<u64>,
}

fn split_sections(raw: &str) -> HashMap<&str, String> {
    let mut map: HashMap<&str, String> = HashMap::new();
    let mut current: Option<&str> = None;

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(name) = trimmed.strip_prefix("===").and_then(|s| s.strip_suffix("===")) {
            current = Some(name);
            map.entry(name).or_default();
        } else if let Some(sec) = current {
            if let Some(buf) = map.get_mut(sec) {
                if !buf.is_empty() {
                    buf.push('\n');
                }
                buf.push_str(line);
            }
        }
    }
    map
}

fn parse_load(section: &str) -> (Option<f64>, Option<f64>, Option<f64>) {
    let trimmed = section.trim();
    if trimmed.is_empty() {
        return (None, None, None);
    }

    // /proc/loadavg format: "0.42 0.35 0.28 1/234 5678"
    let parts: Vec<&str> = trimmed.split_whitespace().collect();
    if parts.len() >= 3 {
        if let (Ok(l1), Ok(l5), Ok(l15)) = (
            parts[0].parse::<f64>(),
            parts[1].parse::<f64>(),
            parts[2].parse::<f64>(),
        ) {
            return (Some(l1), Some(l5), Some(l15));
        }
    }

    // `uptime` fallback: "... load average: 0.42, 0.35, 0.28" or "load averages: 0.42 0.35 0.28"
    if let Some(idx) = trimmed.rfind("load average") {
        let after = &trimmed[idx..];
        if let Some(colon) = after.find(':') {
            let nums: Vec<f64> = after[colon + 1..]
                .split(|c: char| c == ',' || c.is_whitespace())
                .filter(|s| !s.is_empty())
                .filter_map(|s| s.parse::<f64>().ok())
                .collect();
            if nums.len() >= 3 {
                return (Some(nums[0]), Some(nums[1]), Some(nums[2]));
            }
        }
    }

    (None, None, None)
}

fn parse_mem_kb_line(line: &str) -> Option<u64> {
    let after_colon = line.split_once(':')?.1;
    after_colon
        .split_whitespace()
        .next()?
        .parse::<u64>()
        .ok()
        .map(|kb| kb * 1024)
}

fn parse_vm_stat_pages(line: &str) -> Option<u64> {
    let (_, rhs) = line.split_once(':')?;
    rhs.trim().trim_end_matches('.').parse::<u64>().ok()
}

fn parse_memory(section: &str) -> (Option<u64>, Option<u64>) {
    let mut total: Option<u64> = None;
    let mut available: Option<u64> = None;
    let mut free: Option<u64> = None;
    let mut buffers: u64 = 0;
    let mut cached: u64 = 0;

    // macOS sysctl + vm_stat state
    let mut hw_mem: Option<u64> = None;
    let mut page_size: u64 = 4096;
    let mut vm_active: Option<u64> = None;
    let mut vm_wired: Option<u64> = None;
    let mut vm_compressed: Option<u64> = None;

    for line in section.lines() {
        let t = line.trim();
        if t.starts_with("MemTotal:") {
            total = parse_mem_kb_line(t);
        } else if t.starts_with("MemAvailable:") {
            available = parse_mem_kb_line(t);
        } else if t.starts_with("MemFree:") {
            free = parse_mem_kb_line(t);
        } else if t.starts_with("Buffers:") {
            buffers = parse_mem_kb_line(t).unwrap_or(0);
        } else if t.starts_with("Cached:") {
            cached = parse_mem_kb_line(t).unwrap_or(0);
        } else if t.starts_with("Mem:") {
            // `free -k` fallback: "Mem:  total  used  free ..."
            let cols: Vec<&str> = t.split_whitespace().collect();
            if cols.len() >= 3 {
                if let (Ok(tot_kb), Ok(used_kb)) =
                    (cols[1].parse::<u64>(), cols[2].parse::<u64>())
                {
                    return (Some(used_kb * 1024), Some(tot_kb * 1024));
                }
            }
        } else if let Some(val) = t.strip_prefix("HWMEM=") {
            hw_mem = val.trim().parse::<u64>().ok().filter(|&v| v > 0);
        } else if t.contains("page size of ") {
            if let Some(after) = t.split("page size of ").nth(1) {
                if let Some(num) = after.split_whitespace().next() {
                    if let Ok(ps) = num.parse::<u64>() {
                        if ps > 0 {
                            page_size = ps;
                        }
                    }
                }
            }
        } else if t.starts_with("Pages active:") {
            vm_active = parse_vm_stat_pages(t);
        } else if t.starts_with("Pages wired down:") {
            vm_wired = parse_vm_stat_pages(t);
        } else if t.starts_with("Pages occupied by compressor:") {
            vm_compressed = parse_vm_stat_pages(t);
        }
    }

    if let Some(tot) = total {
        let avail = available
            .or_else(|| free.map(|f| f.saturating_add(buffers).saturating_add(cached)));
        if let Some(av) = avail {
            return (Some(tot.saturating_sub(av)), Some(tot));
        }
        return (None, Some(tot));
    }

    if let Some(tot) = hw_mem {
        if let (Some(active), Some(wired)) = (vm_active, vm_wired) {
            let used_pages = active
                .saturating_add(wired)
                .saturating_add(vm_compressed.unwrap_or(0));
            let used = used_pages.saturating_mul(page_size).min(tot);
            return (Some(used), Some(tot));
        }
        return (None, Some(tot));
    }

    (None, None)
}

fn parse_disk(section: &str) -> (Option<u64>, Option<u64>) {
    // `df -kP /` last line: "<fs> <1024-blocks> <used> <avail> <cap%> <mount>"
    let line = section.lines().last().unwrap_or("").trim();
    let cols: Vec<&str> = line.split_whitespace().collect();
    if cols.len() >= 4 {
        if let (Ok(total_kb), Ok(used_kb)) = (cols[1].parse::<u64>(), cols[2].parse::<u64>()) {
            return (Some(used_kb * 1024), Some(total_kb * 1024));
        }
    }
    (None, None)
}

fn parse_uptime(section: &str) -> Option<u64> {
    let trimmed = section.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(first) = trimmed.split_whitespace().next() {
        if let Ok(secs) = first.parse::<f64>() {
            return Some(secs.max(0.0) as u64);
        }
    }

    // macOS fallback: BOOT={ sec = 1732900000, usec = 0 } ... & NOW=1733000000
    let mut boot_sec: Option<u64> = None;
    let mut now_sec: Option<u64> = None;
    for line in trimmed.lines() {
        let t = line.trim();
        if let Some(boot) = t.strip_prefix("BOOT=") {
            if let Some(after_sec) = boot.split("sec =").nth(1) {
                let num = after_sec
                    .trim()
                    .trim_end_matches(|c: char| !c.is_ascii_digit())
                    .split(|c: char| !c.is_ascii_digit())
                    .next()
                    .unwrap_or("");
                boot_sec = num.parse::<u64>().ok();
            }
        } else if let Some(now) = t.strip_prefix("NOW=") {
            now_sec = now.trim().parse::<u64>().ok();
        }
    }

    match (boot_sec, now_sec) {
        (Some(b), Some(n)) if n >= b => Some(n - b),
        _ => None,
    }
}

pub fn parse_health_output(raw: &str) -> HostHealthSnapshot {
    let sections = split_sections(raw);

    let os_label = sections
        .get("OS")
        .and_then(|s| {
            s.lines()
                .map(|l| l.trim())
                .find(|l| !l.is_empty())
                .map(|l| l.to_string())
        });

    let cloud_hint = sections
        .get("CLOUD")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let (load_1m, load_5m, load_15m) = sections
        .get("LOAD")
        .map(|s| parse_load(s))
        .unwrap_or((None, None, None));

    let cpu_cores = sections
        .get("CORES")
        .and_then(|s| s.trim().parse::<u32>().ok())
        .filter(|&c| c > 0);

    let (mem_used_bytes, mem_total_bytes) = sections
        .get("MEM")
        .map(|s| parse_memory(s))
        .unwrap_or((None, None));

    let (disk_used_bytes, disk_total_bytes) = sections
        .get("DISK")
        .map(|s| parse_disk(s))
        .unwrap_or((None, None));

    let uptime_seconds = sections.get("UPTIME").and_then(|s| parse_uptime(s));

    HostHealthSnapshot {
        os_label,
        cloud_hint,
        load_1m,
        load_5m,
        load_15m,
        cpu_cores,
        mem_used_bytes,
        mem_total_bytes,
        disk_used_bytes,
        disk_total_bytes,
        uptime_seconds,
    }
}

#[tauri::command]
pub async fn host_health_snapshot(
    app: tauri::AppHandle,
    state: State<'_, HealthState>,
    session_id: String,
    address: String,
    port: u16,
    username: String,
    auth_method: String,
    password: String,
    private_key: String,
    jump_address: Option<String>,
    jump_port: Option<u16>,
    jump_username: Option<String>,
    jump_auth_method: Option<String>,
    jump_password: Option<String>,
    jump_private_key: Option<String>,
) -> Result<HostHealthSnapshot, String> {
    let existing = {
        let mut map = state
            .sessions
            .lock()
            .map_err(|_| "Health state lock poisoned.".to_string())?;
        map.remove(&session_id)
    };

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

    let (session, raw_output) = tauri::async_runtime::spawn_blocking(move || {
        if let Some(sess) = existing {
            if let Ok(out) = exec_stdout(&sess, HEALTH_PROBE_CMD) {
                return Ok((sess, out));
            }
        }
        let sess = establish_session(&auth)?;
        let out = exec_stdout(&sess, HEALTH_PROBE_CMD)?;
        Ok::<(EstablishedSession, String), String>((sess, out))
    })
    .await
    .map_err(|e| format!("Health probe task failed: {e}"))??;

    if let Ok(mut map) = state.sessions.lock() {
        map.insert(session_id, session);
    }

    Ok(parse_health_output(&raw_output))
}

#[tauri::command]
pub async fn local_health_snapshot() -> Result<HostHealthSnapshot, String> {
    let raw_output = tauri::async_runtime::spawn_blocking(move || {
        let output = std::process::Command::new("sh")
            .arg("-c")
            .arg(HEALTH_PROBE_SCRIPT)
            .output()
            .map_err(|e| format!("Local health probe failed: {e}"))?;
        Ok::<String, String>(String::from_utf8_lossy(&output.stdout).to_string())
    })
    .await
    .map_err(|e| format!("Local health probe task failed: {e}"))??;

    Ok(parse_health_output(&raw_output))
}

#[tauri::command]
pub fn host_health_disconnect(
    state: State<'_, HealthState>,
    session_id: String,
) -> Result<(), String> {
    if let Ok(mut map) = state.sessions.lock() {
        map.remove(&session_id);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_linux_proc_health_output() {
        let sample = "\
===OS===
Linux 6.8.0-45-generic
===LOAD===
0.42 0.35 0.28 1/234 5678
===CORES===
4
===MEM===
MemTotal:        8192000 kB
MemFree:         1024000 kB
MemAvailable:    3072000 kB
Buffers:          256000 kB
Cached:          1792000 kB
===DISK===
/dev/sda1       41943040  20971520  20971520      50% /
===UPTIME===
123456.78 234567.89
";
        let snap = parse_health_output(sample);
        assert_eq!(snap.os_label.as_deref(), Some("Linux 6.8.0-45-generic"));
        assert_eq!(snap.load_1m, Some(0.42));
        assert_eq!(snap.load_5m, Some(0.35));
        assert_eq!(snap.load_15m, Some(0.28));
        assert_eq!(snap.cpu_cores, Some(4));
        assert_eq!(snap.mem_total_bytes, Some(8_192_000 * 1024));
        assert_eq!(snap.mem_used_bytes, Some((8_192_000 - 3_072_000) * 1024));
        assert_eq!(snap.disk_total_bytes, Some(41_943_040 * 1024));
        assert_eq!(snap.disk_used_bytes, Some(20_971_520 * 1024));
        assert_eq!(snap.uptime_seconds, Some(123456));
    }

    #[test]
    fn parses_fallback_uptime_and_free_output() {
        let sample = "\
===OS===
Linux 5.15.0
===LOAD===
 12:34:56 up 5 days,  3:21,  1 user,  load average: 1.25, 0.90, 0.75
===CORES===
2
===MEM===
               total        used        free      shared  buff/cache   available
Mem:         2048000     1024000      512000       10000      512000      900000
===DISK===
overlay         10000000    2500000    7500000      25% /
===UPTIME===
";
        let snap = parse_health_output(sample);
        assert_eq!(snap.load_1m, Some(1.25));
        assert_eq!(snap.load_5m, Some(0.90));
        assert_eq!(snap.load_15m, Some(0.75));
        assert_eq!(snap.mem_total_bytes, Some(2_048_000 * 1024));
        assert_eq!(snap.mem_used_bytes, Some(1_024_000 * 1024));
        assert_eq!(snap.uptime_seconds, None);
    }

    #[test]
    fn handles_empty_output_gracefully() {
        let snap = parse_health_output("");
        assert_eq!(snap.os_label, None);
        assert_eq!(snap.load_1m, None);
        assert_eq!(snap.mem_total_bytes, None);
        assert_eq!(snap.disk_total_bytes, None);
    }

    #[test]
    fn parses_macos_sysctl_and_vm_stat_output() {
        let sample = "\
===OS===
Darwin 24.1.0
===LOAD===
 0:30  up 2 days,  4:15, 2 users, load averages: 2.15 1.98 1.85
===CORES===
10
===MEM===
HWMEM=17179869184
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               100000.
Pages active:                             300000.
Pages inactive:                           200000.
Pages wired down:                         150000.
Pages occupied by compressor:              50000.
===DISK===
/dev/disk3s1s1 482797652 241398826 241398826    50% /
===UPTIME===
BOOT={ sec = 1732800000, usec = 0 } Fri Nov 29 00:00:00 2024
NOW=1732988100
";
        let snap = parse_health_output(sample);
        assert_eq!(snap.os_label.as_deref(), Some("Darwin 24.1.0"));
        assert_eq!(snap.load_1m, Some(2.15));
        assert_eq!(snap.load_5m, Some(1.98));
        assert_eq!(snap.load_15m, Some(1.85));
        assert_eq!(snap.cpu_cores, Some(10));
        assert_eq!(snap.mem_total_bytes, Some(17_179_869_184));
        assert_eq!(snap.mem_used_bytes, Some(500_000 * 16_384));
        assert_eq!(snap.disk_total_bytes, Some(482_797_652 * 1024));
        assert_eq!(snap.uptime_seconds, Some(188_100));
    }
}
