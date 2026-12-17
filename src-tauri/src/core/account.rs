use super::{models::*, usage};
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc,
    },
    time::{Duration, Instant},
};
fn executable(path: &Path) -> bool {
    path.is_file()
        && if cfg!(windows) {
            path.extension()
                .map(|v| v.eq_ignore_ascii_case("exe"))
                .unwrap_or(false)
        } else {
            !path
                .extension()
                .map(|v| {
                    ["cmd", "bat", "ps1"].contains(&v.to_string_lossy().to_lowercase().as_str())
                })
                .unwrap_or(false)
        }
}
pub fn find(settings: &Value) -> Result<PathBuf, String> {
    let chosen = s(settings, "binary");
    #[cfg(target_os="macos")]
    {
        let mut paths=Vec::new();
        if let Some(bin)=std::env::var_os("CODEX_BIN"){paths.push(PathBuf::from(bin))}
        for dir in [PathBuf::from("/Applications"), home().join("Applications")] {
            for app in ["Codex.app","ChatGPT.app"] {paths.push(dir.join(app))}
        }
        paths.extend([PathBuf::from("/opt/homebrew/bin/codex"),PathBuf::from("/usr/local/bin/codex"),
            home().join(".local/bin/codex"),home().join(".npm-global/bin/codex")]);
        paths.extend(std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
            .filter(|dir|dir.is_absolute()).map(|dir|dir.join("codex")));
        return super::mac_codex::resolve(chosen,paths);
    }
    #[cfg(not(target_os="macos"))]
    find_other(chosen)
}
#[cfg(not(target_os="macos"))]
fn find_other(chosen: &str) -> Result<PathBuf,String> {
    if !chosen.is_empty() {
        let p = PathBuf::from(chosen);
        return if executable(&p) {
            Ok(p)
        } else {
            Err("选择的 Codex 程序不可用，请重新选择可执行文件。".into())
        };
    }
    let mut candidates = Vec::new();
    if let Some(p) = std::env::var_os("CODEX_BIN") {
        candidates.push(p.into());
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    let dirs: Vec<_> = std::env::split_paths(&path).collect();
    for dir in &dirs {
        candidates.push(dir.join(if cfg!(windows) { "codex.exe" } else { "codex" }));
    }
    if cfg!(windows) {
        fn scan(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
            if depth == 0 {
                return;
            }
            if let Ok(list) = fs::read_dir(dir) {
                for e in list.flatten() {
                    if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                        scan(&e.path(), depth - 1, out);
                    } else if e.file_name() == "codex.exe" {
                        out.push(e.path());
                    }
                }
            }
        }
        for dir in &dirs {
            scan(&dir.join("node_modules/@openai"), 7, &mut candidates);
        }
        let base = PathBuf::from(
            std::env::var_os("ProgramFiles").unwrap_or_else(|| "C:\\Program Files".into()),
        )
        .join("WindowsApps");
        if let Ok(list) = fs::read_dir(base) {
            let mut entries: Vec<_> = list
                .flatten()
                .filter(|e| e.file_name().to_string_lossy().starts_with("OpenAI.Codex_"))
                .collect();
            entries.sort_by_key(|e| std::cmp::Reverse(e.file_name()));
            for e in entries {
                candidates.push(e.path().join("app/resources/codex.exe"));
            }
        }
        candidates.push(
            PathBuf::from(
                std::env::var_os("LOCALAPPDATA").unwrap_or_else(|| home().into_os_string()),
            )
            .join("Programs/Codex/resources/codex.exe"),
        );
    } else {
        candidates.extend([
            PathBuf::from("/Applications/Codex.app/Contents/Resources/codex"),
            home().join("Applications/Codex.app/Contents/Resources/codex"),
            PathBuf::from("/opt/homebrew/bin/codex"),
            PathBuf::from("/usr/local/bin/codex"),
        ]);
    }
    candidates
        .into_iter()
        .find(|p| executable(p))
        .ok_or_else(|| "未找到 Codex 程序。请安装 Codex 并登录，或选择 Codex 可执行文件。".into())
}
struct Rpc {
    child: Child,
    input: ChildStdin,
    output: mpsc::Receiver<Value>,
    next: u64,
    cancel: Arc<AtomicBool>,
}
impl Drop for Rpc {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
impl Rpc {
    fn new(file: &Path, root: &str, cancel: Arc<AtomicBool>) -> Result<Self, String> {
        let mut cmd = Command::new(file);
        cmd.args(["app-server", "--stdio"])
            .env("CODEX_HOME", root)
            .current_dir(home())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        #[cfg(target_os = "macos")]
        {
            let path = std::env::var("PATH").unwrap_or_default();
            cmd.env("PATH", format!("{path}:/opt/homebrew/bin:/usr/local/bin"));
        }
        let mut child = cmd
            .spawn()
            .map_err(|_| "无法启动 Codex，请检查程序路径和运行权限。")?;
        let input = child.stdin.take().ok_or("Codex 查询连接已关闭。")?;
        let output = child.stdout.take().ok_or("Codex 查询连接已关闭。")?;
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                if line.len() > 8 * 1024 * 1024 {
                    continue;
                }
                if let Ok(v) = serde_json::from_str::<Value>(&line) {
                    if tx.send(v).is_err() {
                        break;
                    }
                }
            }
        });
        Ok(Self {
            child,
            input,
            output: rx,
            next: 0,
            cancel,
        })
    }
    fn request(&mut self, method: &str, params: Option<Value>) -> Result<Value, String> {
        self.next += 1;
        let mut m = json!({"id":self.next,"method":method});
        if let Some(p) = params {
            m["params"] = p;
        }
        writeln!(self.input, "{m}").map_err(|_| "Codex 查询连接已关闭。")?;
        let end = Instant::now() + Duration::from_secs(35);
        loop {
            if self.cancel.load(Ordering::Relaxed) {
                return Err("查询已取消。".into());
            }
            if Instant::now() > end {
                return Err("查询超时，请检查网络后重试。".into());
            }
            match self.output.recv_timeout(Duration::from_millis(50)) {
                Ok(v) if v["id"].as_u64() == Some(self.next) => {
                    if v.get("error").map(|e| !e.is_null()).unwrap_or(false) {
                        let error = &v["error"];
                        if error["code"].as_i64() == Some(-32601) {
                            return Err("此版本 Codex 不支持账号用量接口，请更新 Codex 或选择较新的 Codex 程序。".into());
                        }
                        let message = s(error, "message").to_lowercase();
                        return Err(if ["401", "unauthori", "authenticat", "login", "logged in"]
                            .iter()
                            .any(|x| message.contains(x))
                        {
                            "Codex 登录已失效或无法查询，请在 Codex 中重新登录后重试。"
                        } else if ["403", "forbidden", "permission"]
                            .iter()
                            .any(|x| message.contains(x))
                        {
                            "当前账号暂时没有查询该用量接口的权限。"
                        } else {
                            "账号用量接口暂时不可用，请稍后刷新。"
                        }
                        .into());
                    }
                    if let Some(result) = v.get("result") {
                        return Ok(result.clone());
                    }
                }
                Ok(_) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err("Codex 查询进程已退出。请检查 Codex 是否可正常启动。".into())
                }
                Err(_) => {}
            }
        }
    }
}
pub fn read_account(settings: &Value, cancel: Arc<AtomicBool>, stage:impl Fn(&str)) -> Result<Value, String> {
    let binary = find(settings)?;
    let mut rpc = Rpc::new(&binary, s(settings, "root"), cancel)?;
    rpc.request("initialize",Some(json!({"clientInfo":{"name":"mushroom_messenger","title":"蘑菇信使","version":env!("CARGO_PKG_VERSION")},"capabilities":{"experimentalApi":true,"requestAttestation":false}})))?;
    writeln!(rpc.input, "{}", json!({"method":"initialized"}))
        .map_err(|_| "Codex 查询连接已关闭。")?;
    stage("identity");let auth = rpc.request("account/read", Some(json!({"refreshToken":false})))?;
    if auth["account"].is_null() {
        return Err("尚未检测到 Codex 登录账号。请先在 Codex 中登录 ChatGPT 账号，再刷新。".into());
    }
    if s(&auth["account"], "type") != "chatgpt" {
        return Err("当前 Codex 使用 API Key 或其他登录方式。账号统计需要 ChatGPT 账号登录；当前设备统计仍可使用。".into());
    }
    stage("fetch");let raw = rpc.request("account/usage/read", None)?;
    stage("verify");let after = rpc.request("account/read", Some(json!({"refreshToken":false})))?;
    if auth["account"] != after["account"] {
        return Err("查询期间账号发生切换，请刷新后重试。".into());
    }
    let mut result =
        usage::normalize_account(&raw, &auth["account"], now(), &usage::default_zone())?;
    result["binary"] = json!(binary);
    Ok(result)
}
