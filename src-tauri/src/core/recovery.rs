use super::{models::*, portable};
use serde_json::{json, Value};
use std::{fs, io::ErrorKind, path::Path};

fn valid(data: &Value, mail: bool) -> bool {
    if mail {
        data["sessions"].is_object() && data["letters"].is_array()
    } else {
        data.is_object()
            && (data["town"].is_object() || data["leaves"].is_number() || data["focus"].is_object())
            && (data["town"].is_null() || data["town"].is_object())
    }
}

// Run before model constructors can prune, migrate or write defaults.
pub fn prepare(profile: &Path) -> Result<Vec<String>, String> {
    let mut notes = Vec::new();
    for (name, label, mail) in [
        ("postbox.json", "收件箱", true),
        ("companion.json", "小镇", false),
    ] {
        let file = profile.join(name);
        let bytes = match fs::read(&file) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == ErrorKind::NotFound => continue,
            Err(e) => return Err(format!("无法读取{label}，已停止写入。{e}")),
        };
        if std::str::from_utf8(&bytes).ok()
            .and_then(|s| serde_json::from_str(s.trim_start_matches('\u{feff}')).ok())
            .is_some_and(|v| valid(&v, mail)) {
            continue;
        }
        let copy = format!("{name}.{}.damaged", uuid::Uuid::new_v4());
        write_bytes(&profile.join(&copy), &bytes)
            .map_err(|e| format!("无法保留{label}原件，已停止写入。{e}"))?;
        let pending = read(&profile.join(format!("{name}.tmp"))).filter(|v| valid(v, mail));
        let (replacement, info) = if let Some(v) = pending {
            (v, "已从临时文件恢复".to_owned())
        } else if mail {
            (json!({"sessions":{},"letters":[]}), "无法自动恢复历史信件，已启用空收件箱".to_owned())
        } else {
            let mut files: Vec<_> = fs::read_dir(profile.join("town-backups"))
                .into_iter().flatten().flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
                .filter(|e| {
                    let n = e.file_name();
                    n.to_string_lossy().strip_prefix("daily-").and_then(|x| x.strip_suffix(".json"))
                        .is_some_and(|d| chrono::NaiveDate::parse_from_str(d,"%Y-%m-%d").is_ok())
                }).map(|e| e.path()).collect();
            files.sort();
            let mut out = json!({"leaves":0});
            let mut msg = "未找到可用备份，已启用新存档".to_owned();
            for path in files.iter().rev() {
                if let Ok(pack) = portable::read_portable(path) {
                    portable::apply(&mut out, &pack);
                    msg = format!("已从 {} 恢复小镇进度，不含专注历史", path.file_name().unwrap().to_string_lossy());
                    break;
                }
            }
            (out, msg)
        };
        write(&file, &replacement)?;
        notes.push(format!("{label}存档异常，{info}。原件已保留在数据目录的 {copy}。"));
    }
    Ok(notes)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserve_corrupt_and_restore_pending() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let file = dir.join("postbox.json");
        fs::write(&file,b"{broken").unwrap();
        write(&dir.join("postbox.json.tmp"), &json!({"sessions":{},"letters":[{"title":"ok"}]})).unwrap();
        assert_eq!(prepare(&dir).unwrap().len(), 1);
        assert_eq!(read(&file).unwrap()["letters"][0]["title"],"ok");
        assert!(fs::read_dir(&dir).unwrap().flatten().any(|e| fs::read(e.path()).unwrap()==b"{broken"));
        assert!(prepare(&dir).unwrap().is_empty());
        fs::create_dir(dir.join("companion.json")).unwrap();
        assert!(prepare(&dir).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
