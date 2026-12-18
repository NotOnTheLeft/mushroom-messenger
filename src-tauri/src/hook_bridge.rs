//! Small, bounded lifecycle-event relay. It never returns approval decisions.
use serde_json::{json, Map, Value};
use std::{
    fs,
    io::{Read, Write},
    net::{Ipv4Addr, SocketAddrV4, TcpStream},
    path::Path,
    sync::mpsc,
    time::Duration,
};
const MAX_INPUT: usize = 1_048_576;

fn body(raw: Value, source: &str) -> Option<Vec<u8>> {
    let raw = raw.as_object()?;
    let mut filtered = Map::new();
    for key in [
        "hook_event_name",
        "turn_id",
        "session_id",
        "cwd",
        "notification_type",
        "message",
        "title",
        "tool_name",
        "tool_use_id",
        "is_interrupt",
        "last_assistant_message",
        "error",
        "background_tasks",
    ] {
        if let Some(value) = raw.get(key) {
            filtered.insert(key.into(), value.clone());
        }
    }
    filtered.insert("source".into(), json!(source));
    serde_json::to_vec(&filtered).ok()
}

fn relay(input: &[u8], connection: &Path, source: &str) -> Option<()> {
    if input.len() > MAX_INPUT || fs::metadata(connection).ok()?.len() > 16_384 {
        return None;
    }
    let config: Value = serde_json::from_slice(&fs::read(connection).ok()?).ok()?;
    let port = config["port"]
        .as_u64()
        .filter(|v| (1024..=65535).contains(v))? as u16;
    let token = config["token"].as_str().filter(|t| {
        !t.is_empty()
            && t.len() <= 256
            && t.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
    })?;
    let data = body(serde_json::from_slice(input).ok()?, source)?;
    let address = SocketAddrV4::new(Ipv4Addr::LOCALHOST, port);
    let mut stream =
        TcpStream::connect_timeout(&address.into(), Duration::from_millis(300)).ok()?;
    stream
        .set_write_timeout(Some(Duration::from_millis(300)))
        .ok()?;
    stream
        .set_read_timeout(Some(Duration::from_millis(300)))
        .ok()?;
    let header = format!("POST /hook HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", data.len());
    stream.write_all(header.as_bytes()).ok()?;
    stream.write_all(&data).ok()?;
    let mut response = [0u8; 128];
    let _ = stream.read(&mut response);
    Some(())
}

/// Runs before creating any application/window/single-instance state.
pub fn run(args: &[String]) -> bool {
    if !args.iter().any(|a| a == "--hook") {
        return false;
    }
    let option = |name: &str| {
        args.windows(2)
            .find(|p| p[0] == name)
            .map(|p| p[1].as_str())
    };
    let source = option("--source").unwrap_or("claude");
    if source == "terminal" {
        if let (Some(path),Some(tool),Some(secs),Some(code)) = (
            option("--connection"), option("--tool"),
            option("--seconds").and_then(|s|s.parse().ok()),
            option("--result").and_then(|s| if s=="failed" {Some(-1)} else {s.parse().ok()})
        ) {
            let data = crate::core::terminal::event(tool,secs,code);
            let _ = relay(data.to_string().as_bytes(),Path::new(path),source);
        }
        return true;
    }
    if matches!(source, "claude" | "codex") {
        if let Some(connection) = option("--connection") {
            let (tx, rx) = mpsc::channel();
            std::thread::spawn(move || {
                let mut bytes = Vec::new();
                if std::io::stdin()
                    .take((MAX_INPUT + 1) as u64)
                    .read_to_end(&mut bytes)
                    .is_ok()
                {
                    let _ = tx.send(bytes);
                }
            });
            if let Ok(input) = rx.recv_timeout(Duration::from_millis(650)) {
                let _ = relay(&input, Path::new(connection), source);
            }
        }
    }
    // An empty object is the complete Codex response, including on failure.
    // No input field is ever echoed as a tool permission or approval response.
    if source == "codex" {
        let _ = std::io::stdout().write_all(b"{}\n");
    }
    true
}
