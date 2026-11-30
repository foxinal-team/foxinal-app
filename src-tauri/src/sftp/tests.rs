use super::helpers::{
    assert_safe_remote_delete, detect_is_binary, detect_line_ending, format_bytes_label,
    format_mode_octal, format_mode_symbolic, format_modified_label, guess_image_mime,
    is_hidden_name, join_remote, parent_remote, shell_quote, sort_entries,
};
use super::local::{
    fs_create_file, fs_get_properties, fs_home_dir, fs_list_dir, fs_mkdir, fs_parent_dir,
    fs_read_text_file, fs_remove, fs_rename, fs_write_text_file,
};
use super::types::FsEntry;
use std::fs;

#[test]
fn test_format_bytes_label() {
    assert_eq!(format_bytes_label(0), "0 B");
    assert_eq!(format_bytes_label(512), "512 B");
    assert_eq!(format_bytes_label(1024), "1.0 KB");
    assert_eq!(format_bytes_label(1536), "1.5 KB");
    assert_eq!(format_bytes_label(1024 * 1024), "1.0 MB");
    assert_eq!(format_bytes_label(1024 * 1024 * 1024), "1.00 GB");
    assert_eq!(format_bytes_label(5 * 1024 * 1024 * 1024), "5.00 GB");
}

#[test]
fn test_is_hidden_name() {
    assert!(is_hidden_name(".bashrc"));
    assert!(is_hidden_name(".config"));
    assert!(!is_hidden_name("."));
    assert!(!is_hidden_name(".."));
    assert!(!is_hidden_name("document.pdf"));
    assert!(!is_hidden_name("folder"));
}

#[test]
fn test_format_modified_label() {
    assert_eq!(format_modified_label(None), "—");
    // 0 secs = 1970-01-01 00:00 UTC
    assert_eq!(format_modified_label(Some(0)), "1970-01-01 00:00");
    // 1700000000 = 2023-11-14 22:13 UTC
    assert_eq!(format_modified_label(Some(1700000000)), "2023-11-14 22:13");
}

#[test]
fn test_join_remote() {
    assert_eq!(join_remote("/var", "log"), "/var/log");
    assert_eq!(join_remote("/var/", "log"), "/var/log");
    assert_eq!(join_remote("/", "etc"), "/etc");
    assert_eq!(join_remote("", "root"), "/root");
}

#[test]
fn test_parent_remote() {
    assert_eq!(parent_remote("/var/log/nginx"), "/var/log");
    assert_eq!(parent_remote("/var/log"), "/var");
    assert_eq!(parent_remote("/var"), "/");
    assert_eq!(parent_remote("/"), "/");
    assert_eq!(parent_remote(""), "/");
}

#[test]
fn test_shell_quote() {
    assert_eq!(shell_quote("simple"), "'simple'");
    assert_eq!(shell_quote("file with spaces.txt"), "'file with spaces.txt'");
    assert_eq!(shell_quote("it's"), "'it'\\''s'");
}

#[test]
fn test_assert_safe_remote_delete() {
    assert!(assert_safe_remote_delete("/").is_err());
    assert!(assert_safe_remote_delete("///").is_err());
    assert!(assert_safe_remote_delete("  ").is_err());
    assert!(assert_safe_remote_delete(".").is_err());
    assert!(assert_safe_remote_delete("..").is_err());
    assert!(assert_safe_remote_delete("   /   ").is_err());
    assert!(assert_safe_remote_delete("/tmp/test_dir").is_ok());
    assert!(assert_safe_remote_delete("/tmp/test_dir/").is_ok());
    assert!(assert_safe_remote_delete("/home/user/file.txt").is_ok());
}

#[test]
fn test_sort_entries() {
    let mut entries = vec![
        FsEntry {
            name: "zebra.txt".into(),
            path: "/zebra.txt".into(),
            kind: "file".into(),
            size: 100,
            modified: None,
            hidden: false,
            size_label: "100 B".into(),
            modified_label: "—".into(),
        },
        FsEntry {
            name: "alpha_dir".into(),
            path: "/alpha_dir".into(),
            kind: "dir".into(),
            size: 0,
            modified: None,
            hidden: false,
            size_label: "—".into(),
            modified_label: "—".into(),
        },
        FsEntry {
            name: "apple.txt".into(),
            path: "/apple.txt".into(),
            kind: "file".into(),
            size: 50,
            modified: None,
            hidden: false,
            size_label: "50 B".into(),
            modified_label: "—".into(),
        },
        FsEntry {
            name: "beta_dir".into(),
            path: "/beta_dir".into(),
            kind: "dir".into(),
            size: 0,
            modified: None,
            hidden: false,
            size_label: "—".into(),
            modified_label: "—".into(),
        },
    ];

    sort_entries(&mut entries);

    // Directories first (alpha_dir, beta_dir), then files (apple.txt, zebra.txt)
    assert_eq!(entries[0].name, "alpha_dir");
    assert_eq!(entries[1].name, "beta_dir");
    assert_eq!(entries[2].name, "apple.txt");
    assert_eq!(entries[3].name, "zebra.txt");
}

#[test]
fn test_detect_is_binary() {
    let text_bytes = b"Hello, world!\nLine 2 with utf8: \xc3\xa9\n";
    assert!(!detect_is_binary(text_bytes));

    let binary_null = b"Hello\x00World";
    assert!(detect_is_binary(binary_null));

    let invalid_utf8 = b"Hello \xff\xfe World";
    assert!(detect_is_binary(invalid_utf8));
}

#[test]
fn test_detect_line_ending() {
    assert_eq!(detect_line_ending("line 1\r\nline 2"), "CRLF");
    assert_eq!(detect_line_ending("line 1\nline 2"), "LF");
    assert_eq!(detect_line_ending("single line"), "LF");
}

#[test]
fn test_fs_read_write_text_file() {
    tauri::async_runtime::block_on(async {
        let temp_dir = std::env::temp_dir().join(format!(
            "foxinal-editor-test-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::create_dir_all(&temp_dir);
        let test_file = temp_dir.join("test_config.env");

        let content_to_write = "PORT=8080\nHOST=0.0.0.0\n# comment\n";
        fs_write_text_file(
            test_file.to_string_lossy().to_string(),
            content_to_write.to_string(),
        )
        .await
        .expect("fs_write_text_file should succeed");

        let read_result = fs_read_text_file(test_file.to_string_lossy().to_string(), None)
            .await
            .expect("fs_read_text_file should succeed");

        assert_eq!(read_result.content, content_to_write);
        assert!(!read_result.is_binary);
        assert_eq!(read_result.line_ending, "LF");
        assert!(!read_result.truncated);
        assert_eq!(read_result.size, content_to_write.len() as u64);

        let _ = fs::remove_dir_all(&temp_dir);
    });
}

#[test]
fn test_format_mode_octal() {
    assert_eq!(format_mode_octal(0o755), "0755");
    assert_eq!(format_mode_octal(0o644), "0644");
    assert_eq!(format_mode_octal(0o700), "0700");
    assert_eq!(format_mode_octal(0o777), "0777");
}

#[test]
fn test_format_mode_symbolic() {
    assert_eq!(format_mode_symbolic(0o755, true, false), "drwxr-xr-x");
    assert_eq!(format_mode_symbolic(0o644, false, false), "-rw-r--r--");
    assert_eq!(format_mode_symbolic(0o777, false, true), "lrwxrwxrwx");
    assert_eq!(format_mode_symbolic(0o600, false, false), "-rw-------");
}

#[test]
fn test_guess_image_mime() {
    assert_eq!(guess_image_mime("photo.png"), "image/png");
    assert_eq!(guess_image_mime("pic.jpg"), "image/jpeg");
    assert_eq!(guess_image_mime("PIC.JPEG"), "image/jpeg");
    assert_eq!(guess_image_mime("icon.svg"), "image/svg+xml");
    assert_eq!(guess_image_mime("anim.gif"), "image/gif");
    assert_eq!(guess_image_mime("hero.webp"), "image/webp");
    assert_eq!(guess_image_mime("favicon.ico"), "image/x-icon");
    assert_eq!(guess_image_mime("image.avif"), "image/avif");
    assert_eq!(guess_image_mime("file.pdf"), "application/octet-stream");
}

#[test]
fn test_fs_local_crud_workflow() {
    tauri::async_runtime::block_on(async {
        let temp_dir = std::env::temp_dir().join(format!(
            "foxinal-fs-test-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::create_dir_all(&temp_dir);

        // 1. fs_home_dir
        let home = fs_home_dir();
        assert!(home.is_ok());
        assert!(!home.unwrap().is_empty());

        // 2. fs_mkdir
        let sub_dir = temp_dir.join("subfolder");
        let mkdir_res = fs_mkdir(sub_dir.to_string_lossy().to_string()).await;
        assert!(mkdir_res.is_ok());
        assert!(sub_dir.is_dir());

        // 3. fs_create_file
        let file_path = sub_dir.join("empty.txt");
        let create_res = fs_create_file(file_path.to_string_lossy().to_string()).await;
        assert!(create_res.is_ok());
        assert!(file_path.is_file());

        // 4. fs_list_dir
        let list = fs_list_dir(sub_dir.to_string_lossy().to_string())
            .await
            .expect("list should succeed");
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "empty.txt");
        assert_eq!(list[0].kind, "file");

        // 5. fs_rename
        let renamed_path = sub_dir.join("renamed.txt");
        let rename_res = fs_rename(
            file_path.to_string_lossy().to_string(),
            renamed_path.to_string_lossy().to_string(),
        )
        .await;
        assert!(rename_res.is_ok());
        assert!(!file_path.exists());
        assert!(renamed_path.exists());

        // 6. fs_get_properties
        let props = fs_get_properties(renamed_path.to_string_lossy().to_string())
            .await
            .expect("props should succeed");
        assert_eq!(props.name, "renamed.txt");
        assert!(!props.is_dir);

        // 7. fs_parent_dir
        let parent =
            fs_parent_dir(sub_dir.to_string_lossy().to_string()).expect("parent should succeed");
        assert_eq!(std::path::PathBuf::from(&parent), temp_dir);

        // 8. fs_remove
        let remove_file_res = fs_remove(renamed_path.to_string_lossy().to_string()).await;
        assert!(remove_file_res.is_ok());
        assert!(!renamed_path.exists());

        let remove_dir_res = fs_remove(sub_dir.to_string_lossy().to_string()).await;
        assert!(remove_dir_res.is_ok());
        assert!(!sub_dir.exists());

        let _ = fs::remove_dir_all(&temp_dir);
    });
}

#[test]
fn test_shell_quote_special_characters() {
    assert_eq!(shell_quote(""), "''");
    assert_eq!(shell_quote("var$FOO"), "'var$FOO'");
    assert_eq!(shell_quote("\"quoted\""), "'\"quoted\"'");
    assert_eq!(shell_quote("a\\b"), "'a\\b'");
}
