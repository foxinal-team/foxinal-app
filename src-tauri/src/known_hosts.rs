//! Foxinal app-data `ssh_known_hosts` parse / list / remove helpers.

use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD};
use base64::Engine;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct KnownHostEntry {
    pub id: String,
    pub hosts: Vec<String>,
    pub hashed: bool,
    pub port: Option<u16>,
    pub key_type: String,
    pub fingerprint: String,
}

#[derive(Debug, Clone)]
struct ParsedLine {
    id: String,
    hosts: Vec<String>,
    hashed: bool,
    port: Option<u16>,
    key_type: String,
    fingerprint: String,
}

fn entry_id_for_line(line: &str) -> String {
    let digest = Sha256::digest(line.as_bytes());
    hex_encode(&digest)
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0xf) as usize] as char);
    }
    out
}

/// OpenSSH-style `SHA256:` fingerprint (unpadded Base64 of SHA-256 over key blob).
pub fn fingerprint_sha256(key_bytes: &[u8]) -> String {
    let digest = Sha256::digest(key_bytes);
    format!("SHA256:{}", STANDARD_NO_PAD.encode(digest))
}

fn decode_key_blob(key_b64: &str) -> Option<Vec<u8>> {
    STANDARD
        .decode(key_b64.trim())
        .or_else(|_| STANDARD_NO_PAD.decode(key_b64.trim()))
        .ok()
}

fn parse_port_from_marker(marker: &str) -> Option<u16> {
    // [host]:port
    if let Some(rest) = marker.strip_prefix('[') {
        if let Some((host_part, port_part)) = rest.rsplit_once("]:") {
            if !host_part.is_empty() {
                return port_part.parse().ok();
            }
        }
    }
    None
}

fn host_display_from_marker(marker: &str) -> String {
    if let Some(rest) = marker.strip_prefix('[') {
        if let Some((host_part, _)) = rest.rsplit_once("]:") {
            return host_part.to_string();
        }
        if let Some(host_part) = rest.strip_suffix(']') {
            return host_part.to_string();
        }
    }
    marker.to_string()
}

/// Parse a single known_hosts line. Returns None for blanks, comments, and
/// `@cert-authority` / `@revoked` markers (v1 UI ignores those).
pub fn parse_known_hosts_line(line: &str) -> Option<ParsedLine> {
    let raw = line.trim();
    if raw.is_empty() || raw.starts_with('#') {
        return None;
    }

    let mut parts = raw.split_whitespace();
    let first = parts.next()?;

    let (marker_field, key_type, key_b64) = if first.starts_with('@') {
        // Skip cert-authority / revoked for v1.
        return None;
    } else {
        let key_type = parts.next()?;
        let key_b64 = parts.next()?;
        (first, key_type, key_b64)
    };

    let key_bytes = decode_key_blob(key_b64)?;
    let fingerprint = fingerprint_sha256(&key_bytes);

    let hashed = marker_field.starts_with("|1|");
    let markers: Vec<&str> = if hashed {
        vec![marker_field]
    } else {
        marker_field.split(',').filter(|s| !s.is_empty()).collect()
    };

    let mut port: Option<u16> = None;
    let mut hosts: Vec<String> = Vec::new();
    if hashed {
        hosts.clear();
    } else {
        for m in &markers {
            if port.is_none() {
                port = parse_port_from_marker(m);
            }
            let display = host_display_from_marker(m);
            if !hosts.iter().any(|h| h == &display) {
                hosts.push(display);
            }
        }
    }

    Some(ParsedLine {
        id: entry_id_for_line(raw),
        hosts,
        hashed,
        port,
        key_type: key_type.to_string(),
        fingerprint,
    })
}

pub fn parse_known_hosts_file(contents: &str) -> Vec<KnownHostEntry> {
    contents
        .lines()
        .filter_map(parse_known_hosts_line)
        .map(|p| KnownHostEntry {
            id: p.id,
            hosts: p.hosts,
            hashed: p.hashed,
            port: p.port,
            key_type: p.key_type,
            fingerprint: p.fingerprint,
        })
        .collect()
}

fn read_file_or_empty(path: &Path) -> Result<String, String> {
    if !path.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(path).map_err(|e| format!("Could not read known_hosts: {e}"))
}

fn write_known_hosts(path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create app data dir: {e}"))?;
    }
    fs::write(path, contents).map_err(|e| format!("Could not write known_hosts: {e}"))
}

fn drop_old_backup(path: &Path) {
    let old = Path::new(&format!("{}.old", path.display())).to_path_buf();
    if old.exists() {
        let _ = fs::remove_file(&old);
    }
}

pub fn list_entries(path: &Path) -> Result<Vec<KnownHostEntry>, String> {
    let contents = read_file_or_empty(path)?;
    Ok(parse_known_hosts_file(&contents))
}

pub fn remove_entry_by_id(path: &Path, id: &str) -> Result<bool, String> {
    let id = id.trim();
    if id.is_empty() {
        return Err("Entry id is required.".into());
    }
    let contents = read_file_or_empty(path)?;
    if contents.is_empty() {
        return Ok(false);
    }

    let mut found = false;
    let mut out_lines: Vec<&str> = Vec::new();
    for line in contents.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out_lines.push(line);
            continue;
        }
        if trimmed.starts_with('#') {
            out_lines.push(line);
            continue;
        }
        if entry_id_for_line(trimmed) == id {
            found = true;
            continue;
        }
        out_lines.push(line);
    }

    if !found {
        return Ok(false);
    }

    let mut body = out_lines.join("\n");
    if !body.is_empty() && !body.ends_with('\n') {
        body.push('\n');
    }
    write_known_hosts(path, &body)?;
    drop_old_backup(path);
    Ok(true)
}

pub fn clear_all_entries(path: &Path) -> Result<(), String> {
    write_known_hosts(path, "")?;
    drop_old_backup(path);
    Ok(())
}

/// Whether a known_hosts host marker matches any of the OpenSSH -R style patterns.
pub fn marker_matches_patterns(marker: &str, patterns: &[String]) -> bool {
    patterns.iter().any(|p| marker == p.as_str())
}

/// Remove lines whose host markers intersect `patterns` (used by clear_ssh_host_key).
pub fn remove_entries_matching_patterns(path: &Path, patterns: &[String]) -> Result<(), String> {
    if patterns.is_empty() {
        return Ok(());
    }
    let contents = read_file_or_empty(path)?;
    if contents.is_empty() {
        return Ok(());
    }

    let mut out_lines: Vec<&str> = Vec::new();
    for line in contents.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            out_lines.push(line);
            continue;
        }
        if let Some(parsed) = parse_known_hosts_line(trimmed) {
            let markers: Vec<&str> = if parsed.hashed {
                // Hashed markers can't be matched by address patterns reliably.
                Vec::new()
            } else {
                // Re-split marker field from raw line.
                trimmed
                    .split_whitespace()
                    .next()
                    .unwrap_or("")
                    .split(',')
                    .collect()
            };
            if markers
                .iter()
                .any(|m| marker_matches_patterns(m, patterns))
            {
                continue;
            }
        }
        out_lines.push(line);
    }

    let mut body = out_lines.join("\n");
    if !body.is_empty() && !body.ends_with('\n') {
        body.push('\n');
    }
    write_known_hosts(path, &body)?;
    drop_old_backup(path);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmp_file(name: &str) -> PathBuf {
        let mut path = std::env::temp_dir();
        path.push(format!(
            "foxinal-kh-{}-{}",
            name,
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        path
    }

    // Valid ed25519 key blob (32-byte key) as OpenSSH wire format base64 —
    // minimal synthetic: decode of a short valid-looking blob for fingerprint only.
    // Use a fixed random-looking blob so fingerprint is stable.
    const SAMPLE_KEY_B64: &str =
        "AAAAC3NzaC1lZDI1NTE5AAAAIDummyKeyMaterialForUnitTestsOnly012345678";

    #[test]
    fn fingerprint_is_sha256_unpadded() {
        let bytes = STANDARD.decode("AQIDBAUGBwg=").unwrap();
        let fp = fingerprint_sha256(&bytes);
        assert!(fp.starts_with("SHA256:"));
        assert!(!fp.ends_with('='));
    }

    #[test]
    fn parse_plain_host_port_22() {
        // Use a decodable key: pad SAMPLE if needed
        let key = "AAAA"; // too short may fail — use proper length
        let key = STANDARD.encode([0u8; 51]); // arbitrary blob
        let line = format!("192.168.1.10 ssh-ed25519 {key}");
        let parsed = parse_known_hosts_line(&line).expect("parse");
        assert!(!parsed.hashed);
        assert_eq!(parsed.hosts, vec!["192.168.1.10".to_string()]);
        assert_eq!(parsed.port, None);
        assert_eq!(parsed.key_type, "ssh-ed25519");
        assert!(parsed.fingerprint.starts_with("SHA256:"));
        let _ = SAMPLE_KEY_B64;
    }

    #[test]
    fn parse_bracket_port() {
        let key = STANDARD.encode([1u8; 40]);
        let line = format!("[example.com]:2222 ssh-ed25519 {key}");
        let parsed = parse_known_hosts_line(&line).expect("parse");
        assert_eq!(parsed.hosts, vec!["example.com".to_string()]);
        assert_eq!(parsed.port, Some(2222));
    }

    #[test]
    fn parse_multi_host_markers() {
        let key = STANDARD.encode([2u8; 40]);
        let line = format!("host-a,host-b,[host-a]:22 ssh-rsa {key}");
        let parsed = parse_known_hosts_line(&line).expect("parse");
        assert!(parsed.hosts.contains(&"host-a".to_string()));
        assert!(parsed.hosts.contains(&"host-b".to_string()));
        assert_eq!(parsed.port, Some(22));
        assert_eq!(parsed.key_type, "ssh-rsa");
    }

    #[test]
    fn parse_hashed_host() {
        let key = STANDARD.encode([3u8; 40]);
        let line = format!("|1|abc|def ssh-ed25519 {key}");
        let parsed = parse_known_hosts_line(&line).expect("parse");
        assert!(parsed.hashed);
        assert!(parsed.hosts.is_empty());
        assert!(parsed.fingerprint.starts_with("SHA256:"));
    }

    #[test]
    fn skips_comments_and_cert_authority() {
        assert!(parse_known_hosts_line("# comment").is_none());
        assert!(parse_known_hosts_line("").is_none());
        let key = STANDARD.encode([4u8; 40]);
        let line = format!("@cert-authority example.com ssh-ed25519 {key}");
        assert!(parse_known_hosts_line(&line).is_none());
    }

    #[test]
    fn remove_by_id_leaves_siblings() {
        let key_a = STANDARD.encode([10u8; 40]);
        let key_b = STANDARD.encode([11u8; 40]);
        let line_a = format!("alpha.example ssh-ed25519 {key_a}");
        let line_b = format!("beta.example ssh-ed25519 {key_b}");
        let path = tmp_file("remove");
        fs::write(&path, format!("{line_a}\n{line_b}\n")).unwrap();

        let entries = list_entries(&path).unwrap();
        assert_eq!(entries.len(), 2);
        let id_a = entries[0].id.clone();

        assert!(remove_entry_by_id(&path, &id_a).unwrap());
        let left = list_entries(&path).unwrap();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0].hosts, vec!["beta.example".to_string()]);

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn clear_all_empties_file() {
        let key = STANDARD.encode([12u8; 40]);
        let path = tmp_file("clear");
        fs::write(&path, format!("host ssh-ed25519 {key}\n")).unwrap();
        clear_all_entries(&path).unwrap();
        assert!(list_entries(&path).unwrap().is_empty());
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn remove_by_patterns_matches_bracket_forms() {
        let key = STANDARD.encode([13u8; 40]);
        let path = tmp_file("patterns");
        fs::write(
            &path,
            format!("[bastion.example]:22 ssh-ed25519 {key}\nother ssh-ed25519 {key}\n"),
        )
        .unwrap();
        let patterns = vec![
            "bastion.example".into(),
            "[bastion.example]:22".into(),
            "[bastion.example]".into(),
        ];
        remove_entries_matching_patterns(&path, &patterns).unwrap();
        let left = list_entries(&path).unwrap();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0].hosts, vec!["other".to_string()]);
        let _ = fs::remove_file(&path);
    }
}
