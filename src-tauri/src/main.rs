#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod core;
mod hook_bridge;
#[cfg(any(target_os = "macos", test))]
mod mac_geometry;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc, Arc, Condvar, Mutex,
    },
    time::Duration,
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

struct Backend {
    log: PathBuf,
    input: Mutex<Option<ChildStdin>>,
    child: Mutex<Child>,
    pending: Mutex<HashMap<u64, mpsc::Sender<Result<Value, String>>>>,
    sequence: AtomicU64,
    ready: Mutex<bool>,
    signal: Condvar,
}
impl Backend {
    fn send(&self, value: Value) -> Result<(), String> {
        let mut lock = self.input.lock().map_err(|_| "后端连接不可用")?;
        let pipe = lock.as_mut().ok_or("后台服务已退出")?;
        writeln!(pipe, "{}", value)
            .and_then(|_| pipe.flush())
            .map_err(|_| "无法连接后台服务".to_string())
    }
    fn request(
        &self,
        window: &str,
        channel: String,
        args: Vec<Value>,
        mode: String,
    ) -> Result<Value, String> {
        let mut ready = self.ready.lock().map_err(|_| "后台服务不可用")?;
        if !*ready {
            let (r, _) = self
                .signal
                .wait_timeout_while(ready, Duration::from_secs(15), |v| !*v)
                .map_err(|_| "后台启动失败")?;
            ready = r;
        }
        if !*ready {
            return Err("后台服务还没准备好，请稍后再试。".into());
        }
        drop(ready);
        let id = self.sequence.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = mpsc::channel();
        self.pending.lock().unwrap().insert(id, tx);
        self.send(json!({"type":"request","id":id,"window":window,"channel":channel,"args":args,"mode":mode}))?;
        match rx.recv_timeout(Duration::from_secs(130)) {
            Ok(result) => result,
            Err(_) => {
                self.pending.lock().unwrap().remove(&id);
                Err("操作超时，请重试。".into())
            }
        }
    }
    fn stop(&self) {
        let _ = self.send(json!({"type":"shutdown"}));
        self.input.lock().unwrap().take();
        for _ in 0..20 {
            if self
                .child
                .lock()
                .unwrap()
                .try_wait()
                .ok()
                .flatten()
                .is_some()
            {
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.lock().unwrap().kill();
    }
}
struct NativeState {
    backend: Arc<Backend>,
    meeting: AtomicBool,
    dragging: AtomicBool,
    drag_origin: Mutex<Option<(f64, f64)>>,
    menu: Mutex<Option<Menu<tauri::Wry>>>,
    smoke: bool,
    smoke_output: PathBuf,
    smoke_reports: Mutex<HashMap<String, Value>>,
}
fn string<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}
fn number(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(Value::as_f64).unwrap_or(0.)
}

fn menu_item(app: &tauri::AppHandle, v: &Value) -> tauri::Result<MenuItemKind<tauri::Wry>> {
    let id = string(v, "id");
    let label = string(v, "label");
    let enabled = v["enabled"].as_bool().unwrap_or(true);
    if let Some(children) = v["submenu"].as_array() {
        let submenu = Submenu::with_id(app, id, label, enabled)?;
        for item in children {
            submenu.append(&menu_item(app, item)?)?;
        }
        return Ok(MenuItemKind::Submenu(submenu));
    }
    match string(v, "type") {
        "separator" => Ok(MenuItemKind::Predefined(PredefinedMenuItem::separator(
            app,
        )?)),
        "checkbox" | "radio" => Ok(MenuItemKind::Check(CheckMenuItem::with_id(
            app,
            id,
            label,
            enabled,
            v["checked"].as_bool().unwrap_or(false),
            None::<&str>,
        )?)),
        _ => Ok(MenuItemKind::MenuItem(MenuItem::with_id(
            app,
            id,
            label,
            enabled,
            None::<&str>,
        )?)),
    }
}
fn make_menu(app: &tauri::AppHandle, entries: &Value) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    if let Some(items) = entries.as_array() {
        for item in items {
            menu.append(&menu_item(app, item)?)?;
        }
    }
    Ok(menu)
}
fn menu_checked(menu: &Menu<tauri::Wry>, id: &str) -> bool {
    fn find(items: Vec<MenuItemKind<tauri::Wry>>, id: &str) -> Option<bool> {
        for item in items {
            if let Some(check) = item.as_check_menuitem() {
                if check.id().as_ref() == id {
                    return check.is_checked().ok();
                }
            }
            if let MenuItemKind::Submenu(submenu) = item {
                if let Ok(children) = submenu.items() {
                    if let Some(value) = find(children, id) {
                        return Some(value);
                    }
                }
            }
        }
        None
    }
    menu.items()
        .ok()
        .and_then(|items| find(items, id))
        .unwrap_or(false)
}
fn native_effect(app: tauri::AppHandle, message: Value) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let op = string(&message, "op");
        let label = string(&message, "window");
        let args = &message["args"];
        let win = handle.get_webview_window(label);
        match op {
            "reload-pet"=>{if let Some(w)=win{let _=w.reload();}}
            "meeting"=>{handle.state::<NativeState>().meeting.store(args["enabled"]==true,Ordering::Relaxed);}
            "load" if label == "pet" => {
                if let Some(w) = win {
                    let _ = w.set_size(LogicalSize::new(
                        number(args, "width"),
                        number(args, "height"),
                    ));
                }
            }
            "load" if label == "inbox" => {
                if handle.get_webview_window("inbox").is_none() {
                    let _ = WebviewWindowBuilder::new(
                        &handle,
                        "inbox",
                        WebviewUrl::App("inbox.html".into()),
                    )
                    .title("蘑菇信使 · 收件箱")
                    .inner_size(number(args, "width"), number(args, "height"))
                    .min_inner_size(number(args,"width").min(680.), number(args,"height").min(520.))
                    .visible(true)
                    .build();
                }
            }
            "show" => {
                if let Some(w) = win {
                    let _ = w.show();
                    if args["focus"].as_bool().unwrap_or(false) {
                        let _ = w.set_focus();
                    }
                }
            }
            "focus" => {
                if let Some(w) = win {
                    let _ = w.set_focus();
                }
            }
            "hide" => {
                if let Some(w) = win {
                    let _ = w.hide();
                }
            }
            "position" => {
                if let Some(w) = win {
                    let pos = LogicalPosition::new(number(args, "x"), number(args, "y"));
                    #[cfg(target_os = "macos")]
                    let pos = if w.label() == "pet" {
                        bound_single_screen(&w, pos)
                    } else { pos };
                    let _ = w.set_position(pos);
                }
            }
            "size" => {
                if let Some(w) = win {
                    let _ = w.set_size(LogicalSize::new(
                        number(args, "width"),
                        number(args, "height"),
                    ));
                }
            }
            "resizable" => {
                if let Some(w) = win {
                    let _ = w.set_resizable(args["value"].as_bool().unwrap_or(false));
                }
            }
            "top" => {
                if let Some(w) = win {
                    let _ = w.set_always_on_top(args["value"].as_bool().unwrap_or(true));
                }
            }
            "ignore" => {
                if let Some(w) = win {
                    let _ = w.set_ignore_cursor_events(args["value"].as_bool().unwrap_or(true));
                }
            }
            "all-workspaces" => {
                if let Some(w) = win {
                    let visible = args["value"].as_bool().unwrap_or(false);
                    let _ = w.set_visible_on_all_workspaces(visible);
                    #[cfg(target_os = "macos")]
                    if visible && w.label() == "pet" {
                        keep_pet_on_desktop(&w);
                    }
                }
            }
            "clipboard" => {
                let _ = handle.clipboard().write_text(string(args, "text"));
            }
            "tooltip" => {
                if let Some(tray) = handle.tray_by_id("messenger") {
                    let _ = tray.set_tooltip(Some(string(args, "text")));
                }
            }
            "tray-menu" | "popup-menu" => {
                if let Ok(menu) = make_menu(&handle, &args["entries"]) {
                    if let Some(state) = handle.try_state::<NativeState>() {
                        *state.menu.lock().unwrap() = Some(menu.clone());
                    }
                    if op == "tray-menu" {
                        if let Some(tray) = handle.tray_by_id("messenger") {
                            let _ = tray.set_menu(Some(menu));
                        }
                    } else if let Some(w) = win {
                        let _ = w.popup_menu(&menu);
                    }
                }
            }
            "notification" => {
                #[cfg(not(windows))]
                let _ = handle
                    .notification()
                    .builder()
                    .id(string(args, "id")
                        .strip_prefix("notification-")
                        .and_then(|v| v.parse::<i32>().ok())
                        .unwrap_or(0))
                    .title(string(args, "title"))
                    .body(string(args, "body"))
                    .show();
            }
            "error-dialog" => {
                handle
                    .dialog()
                    .message(string(args, "message"))
                    .title(string(args, "title"))
                    .kind(MessageDialogKind::Error)
                    .show(|_| {});
            }
            "exit" => handle.exit(0),
            _ => {}
        }
    });
}
fn native_request(app: tauri::AppHandle, backend: Arc<Backend>, m: Value) {
    std::thread::spawn(move || {
        let args = &m["args"];
        let result: Result<Value, String> = match string(&m, "op") {
            "open-session" => app.opener()
                .open_url(string(args, "url"), None::<&str>)
                .map(|_| json!(true))
                .map_err(|_| "未找到可打开此会话的桌面应用".to_string()),
            "open-path" => app
                .opener()
                .open_path(string(args, "path"), None::<&str>)
                .map(|_| json!(""))
                .map_err(|e| e.to_string()),
            "dialog-open" => {
                let builder = app.dialog().file().set_title(string(args, "title"));
                let selection = if args["properties"]
                    .as_array()
                    .map(|p| p.iter().any(|v| v == "openDirectory"))
                    .unwrap_or(false)
                {
                    builder.blocking_pick_folder()
                } else {
                    builder.blocking_pick_file()
                };
                let paths: Vec<String> = selection
                    .and_then(|p| p.into_path().ok())
                    .map(|p| vec![p.to_string_lossy().into_owned()])
                    .unwrap_or_default();
                Ok(json!({"canceled":paths.is_empty(),"filePaths":paths}))
            }
            "dialog-confirm" => {
                let text = format!("{}\n\n{}", string(args, "message"), string(args, "detail"));
                let confirmed = app
                    .dialog()
                    .message(text)
                    .title(string(args, "title"))
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancel)
                    .blocking_show();
                Ok(json!({"response":if confirmed{0}else{1}}))
            }
            _ => Err("未知的系统操作".into()),
        };
        let message = match result {
            Ok(value) => json!({"type":"native-reply","id":m["id"],"value":value}),
            Err(error) => json!({"type":"native-reply","id":m["id"],"error":error}),
        };
        let _ = backend.send(message);
    });
}

#[tauri::command]
async fn messenger_request(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, NativeState>,
    channel: String,
    args: Vec<Value>,
    mode: String,
) -> Result<Value, String> {
    let label = window.label().to_owned();
    if !["pet", "inbox"].contains(&label.as_str()) || !["invoke", "send"].contains(&mode.as_str()) {
        return Err("无效的请求来源".into());
    }
    if channel=="weather-search" && label=="inbox" && mode=="invoke" {
        return tauri::async_runtime::spawn_blocking(move ||
            core::weather::search(args.first().and_then(Value::as_str).unwrap_or("")))
            .await.map_err(|_|"城市查询失败".to_owned())?;
    }
    if channel == "usage-pricing" {
        if label != "inbox" || mode != "invoke" {
            return Err("无效的请求来源".into());
        }
        let url = match args.first().and_then(Value::as_str) {
            Some("docs") => "https://developers.openai.com/api/docs/pricing.md?latest-pricing=standard&latest-pricing-expanded=true",
            Some("public") => "https://openai.com/business/pricing/",
            _ => return Err("无效的价目来源".into()),
        };
        return tauri::async_runtime::spawn_blocking(move || {
            #[cfg(windows)]
            let mut command = {
                use std::os::windows::process::CommandExt;
                let system = std::env::var_os("SystemRoot").ok_or("找不到 Windows 系统目录")?;
                let mut curl = std::process::Command::new(PathBuf::from(system).join("System32/curl.exe"));
                curl.creation_flags(0x08000000);
                curl
            };
            #[cfg(not(windows))]
            let mut command = std::process::Command::new("/usr/bin/curl");
            let output = command.args([
                "-q", "--fail", "--silent", "--proto", "=https", "--max-time", "12",
                "--max-filesize", "3000000", "--", url,
            ]).output().map_err(|_| "无法连接官方价目")?;
            if !output.status.success() || output.stdout.len() > 3_000_000 {
                return Err("无法读取官方价目".into());
            }
            String::from_utf8(output.stdout).map(Value::String).map_err(|_| "价目格式无效".into())
        }).await.map_err(|_| "价目同步失败".to_owned())?;
    }
    if channel == "drag-start" && label == "pet" {
        state.dragging.store(true, Ordering::Relaxed);
        if let Ok(p) = window.cursor_position() {
            *state.drag_origin.lock().unwrap() = Some((p.x, p.y));
        }
    }
    if channel == "drag-end" && label == "pet" {
        state.dragging.store(false, Ordering::Relaxed);
        // Pointer-up can beat the next 16 ms sample on a quick flick to the edge.
        if let (Ok(p), Ok(scale)) = (window.cursor_position(), window.scale_factor()) {
            #[cfg(target_os = "macos")]
            let scale = window.primary_monitor().ok().flatten().map(|m| m.scale_factor()).unwrap_or(scale);
            let _ = state.backend.send(json!({"type":"native-state","window":"pet",
                "cursor":{"x":p.x/scale,"y":p.y/scale}}));
        }
    }
    let backend = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || backend.request(&label, channel, args, mode))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
fn native_smoke_result(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: tauri::State<NativeState>,
    mut report: Value,
) -> Result<(), String> {
    if !state.smoke {
        return Err("测试模式未开启".into());
    }
    if let Some(stage) = report["checkpoint"].as_str() {
        let progress = json!({"window":window.label(),"stage":stage});
        std::fs::write(
            state.smoke_output.with_extension("progress.json"),
            serde_json::to_vec(&progress).unwrap(),
        )
        .map_err(|e| e.to_string())?;
        eprintln!("Mushroom smoke checkpoint: {stage}");
        return Ok(());
    }
    if report["ok"] != true {
        report["backendError"] =
            json!(std::fs::read_to_string(&state.backend.log).unwrap_or_default());
    }
    let mut reports = state.smoke_reports.lock().unwrap();
    reports.insert(window.label().to_string(), report);
    if reports.len() >= 2 {
        let value = json!({"reports":*reports});
        std::fs::write(
            &state.smoke_output,
            serde_json::to_vec_pretty(&value).unwrap(),
        )
        .map_err(|e| e.to_string())?;
        let failed = reports.values().any(|r| r["ok"] != true);
        app.exit(if failed { 1 } else { 0 });
    }
    Ok(())
}
fn legacy_profile() -> PathBuf {
    if let Some(p) = std::env::var_os("MUSHROOM_PROFILE") {
        return p.into();
    }
    #[cfg(windows)]
    {
        PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("蘑菇信使")
    }
    #[cfg(target_os = "macos")]
    {
        PathBuf::from(std::env::var_os("HOME").unwrap_or_default())
            .join("Library/Application Support/蘑菇信使")
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".config/蘑菇信使")
    }
}
#[cfg(windows)]
fn repair_notification_entry(profile: &std::path::Path) {
    use base64::Engine;
    use std::os::windows::process::CommandExt;
    let _ = std::fs::write(
        profile.join("windows-notification-entry.json"),
        "{\"registered\":false,\"protocolRegistered\":false}",
    );
    let script = include_str!("../notification-entry.ps1");
    let bytes: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let Ok(mut child) = std::process::Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into()))
            .join("System32/WindowsPowerShell/v1.0/powershell.exe"),
    )
    .args([
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        &base64::engine::general_purpose::STANDARD.encode(bytes),
    ])
    .env("MUSHROOM_CURRENT_EXE", dunce::simplified(&exe))
    .env("MUSHROOM_PROFILE", dunce::simplified(profile))
    .stdin(std::process::Stdio::null())
    .stdout(std::process::Stdio::null())
    .stderr(std::process::Stdio::null())
    .creation_flags(0x08000000)
    .spawn() else {
        return;
    };
    for _ in 0..100 {
        if child.try_wait().ok().flatten().is_some() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let _ = child.kill();
    let _ = child.wait();
}
fn spawn_backend(
    app: &tauri::AppHandle,
    profile: &PathBuf,
) -> Result<Arc<Backend>, Box<dyn std::error::Error>> {
    let native_exe = std::env::current_exe()?;
    let mut command = Command::new(dunce::simplified(&native_exe));
    command.arg("--rust-service");
    if std::env::var("MUSHROOM_BACKEND").as_deref() == Ok("node") {
        let node = std::env::var_os("MUSHROOM_NODE_BIN").ok_or("Missing development Node path")?;
        let script =
            std::env::var_os("MUSHROOM_NODE_SERVICE").ok_or("Missing development service path")?;
        command = Command::new(node);
        command.arg(script);
    }
    command.env("MUSHROOM_NATIVE_EXE", dunce::simplified(&native_exe));
    std::fs::create_dir_all(profile)?;
    let log = profile.join("native-backend-startup.log");
    let error_file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log)?;
    command
        .env("MUSHROOM_PROFILE", dunce::simplified(profile))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::from(error_file));
    if let Some(w) = app.get_webview_window("pet") {
        if let Ok(screens) = w.available_monitors() {
            let areas: Vec<_> = screens.iter().map(|m| {
                let a = m.work_area();
                let k = m.scale_factor();
                json!({"x":a.position.x as f64/k,"y":a.position.y as f64/k,
                       "width":a.size.width as f64/k,"height":a.size.height as f64/k})
            }).collect();
            command.env("MUSHROOM_WORK_AREAS", json!(areas).to_string());
        }
        if let Ok(Some(m)) = w.primary_monitor() {
            let scale = m.scale_factor();
            let area = m.work_area();
            command.env("MUSHROOM_DISPLAY",json!({"x":area.position.x as f64/scale,"y":area.position.y as f64/scale,"width":area.size.width as f64/scale,"height":area.size.height as f64/scale}).to_string());
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command.spawn()?;
    let input = child.stdin.take();
    let output = child.stdout.take().ok_or("Missing backend pipe")?;
    let backend = Arc::new(Backend {
        log,
        input: Mutex::new(input),
        child: Mutex::new(child),
        pending: Mutex::new(HashMap::new()),
        sequence: AtomicU64::new(1),
        ready: Mutex::new(false),
        signal: Condvar::new(),
    });
    let clone = backend.clone();
    let handle = app.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(output).lines().map_while(Result::ok) {
            if line.len() > 4 * 1024 * 1024 {
                continue;
            }
            let Ok(m) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            match string(&m, "type") {
                "reply" => {
                    if let Some(id) = m["id"].as_u64() {
                        if let Some(sender) = clone.pending.lock().unwrap().remove(&id) {
                            let value = if let Some(error) = m["error"].as_str() {
                                Err(error.to_owned())
                            } else {
                                Ok(m["value"].clone())
                            };
                            let _ = sender.send(value);
                        }
                    }
                }
                "ready" => {
                    *clone.ready.lock().unwrap() = true;
                    clone.signal.notify_all();
                }
                "event" => {
                    let name = string(&m, "name");
                    if string(&m, "window") == "all" {
                        let _ = handle.emit(name, m["value"].clone());
                    } else {
                        let _ = handle.emit_to(string(&m, "window"), name, m["value"].clone());
                    }
                }
                "effect" => native_effect(handle.clone(), m),
                "native-request" => native_request(handle.clone(), clone.clone(), m),
                "fatal" => {
                    let message = string(&m, "error").to_string();
                    let _ = handle.emit("backend-error", json!({"message":message}));
                    let app = handle.clone();
                    let _ = handle.run_on_main_thread(move || {
                        let exit = app.clone();
                        app.dialog()
                            .message(message)
                            .title("蘑菇信使无法启动")
                            .kind(MessageDialogKind::Error)
                            .show(move |_| exit.exit(1));
                    });
                }
                _ => {}
            }
        }
        let mut pending = clone.pending.lock().unwrap();
        for (_, sender) in pending.drain() {
            let _ = sender.send(Err("后台服务已断开，请重启蘑菇信使。".into()));
        }
    });
    Ok(backend)
}
#[cfg(windows)]
fn mouse_down() -> bool {
    unsafe { windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(1) < 0 }
}
#[cfg(target_os = "macos")]
fn mouse_down() -> bool {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceButtonState(state: i32, button: u32) -> bool;
    }
    unsafe { CGEventSourceButtonState(0, 0) }
}
#[cfg(not(any(windows, target_os = "macos")))]
fn mouse_down() -> bool {
    true
}
#[cfg(windows)]
fn power_state(m: &tauri::Monitor) -> (bool,bool) {
    use windows_sys::Win32::{System::SystemInformation::GetTickCount,UI::{Input::KeyboardAndMouse::*,WindowsAndMessaging::*}};
    unsafe {
        let mut input = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        let idle = GetLastInputInfo(&mut input)!=0 && GetTickCount().wrapping_sub(input.dwTime)>=60000;
        let h = GetForegroundWindow();
        let mut rect = std::mem::zeroed();
        let mut class = [0u16;128];
        if h.is_null() || h==GetShellWindow() || h==GetDesktopWindow() || GetWindowRect(h,&mut rect)==0 {
            return (idle,false);
        }
        let n=GetClassNameW(h,class.as_mut_ptr(),128);
        if matches!(String::from_utf16_lossy(&class[..n as usize]).as_str(),"Progman"|"WorkerW"|"Shell_TrayWnd") {
            return (idle,false);
        }
        // Check only foreground meeting labels locally. Never store or forward window titles.
        let mut buf=[0u16;256];
        let len=GetWindowTextW(h,buf.as_mut_ptr(),256);
        let title=String::from_utf16_lossy(&buf[..len as usize]);
        let meeting=["Zoom Meeting","Zoom 会议","腾讯会议 - 会议中","正在开会 | Microsoft Teams","Meeting | Microsoft Teams","Meet - "]
            .iter().any(|prefix|title.starts_with(prefix));
        let (p,s)=(m.position(),m.size());
        if meeting{return (idle,true)}
        (idle,rect.left<=p.x && rect.top<=p.y && rect.right>=p.x+s.width as i32 && rect.bottom>=p.y+s.height as i32)
    }
}
#[cfg(target_os="macos")]
fn power_state(m: &tauri::Monitor) -> (bool,bool) {
    #[link(name="CoreGraphics",kind="framework")]
    extern "C" { fn CGEventSourceSecondsSinceLastEventType(state:i32,kind:u32)->f64; }
    let scale = m.scale_factor();
    let screen = mac_geometry::Area {
        x: m.position().x as f64 / scale, y: m.position().y as f64 / scale,
        width: m.size().width as f64 / scale, height: m.size().height as f64 / scale,
    };
    (unsafe { CGEventSourceSecondsSinceLastEventType(0,u32::MAX) } >=60.,mac_geometry::fullscreen(screen))
}
#[cfg(not(any(windows,target_os="macos")))]
fn power_state(_: &tauri::Monitor) -> (bool,bool) { (false,false) }

#[cfg(target_os = "macos")]
fn keep_pet_on_desktop(w: &tauri::WebviewWindow) {
    if let Ok(raw) = w.ns_window() {
        // SAFETY: native_effect runs on the main thread while w owns the window.
        unsafe { mac_geometry::pin_to_desktop(raw) };
    }
}

#[cfg(target_os = "macos")]
fn bound_single_screen(w: &tauri::WebviewWindow, pos: LogicalPosition<f64>) -> LogicalPosition<f64> {
    let (Ok(monitors), Ok(size)) = (w.available_monitors(), w.outer_size()) else { return pos };
    let [monitor] = monitors.as_slice() else { return pos };
    let scale = monitor.scale_factor();
    let pet = mac_geometry::Area {
        x:pos.x, y:pos.y, width:size.width as f64 / scale, height:size.height as f64 / scale,
    };
    let (x,y) = pet.fit(&mac_work_area(monitor));
    LogicalPosition::new(x,y)
}

#[cfg(target_os = "macos")]
fn mac_work_area(monitor: &tauri::Monitor) -> mac_geometry::Area {
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    mac_geometry::Area {
        x: area.position.x as f64 / scale, y: area.position.y as f64 / scale,
        width: area.size.width as f64 / scale, height: area.size.height as f64 / scale,
    }
}

fn logical_area(m:&tauri::Monitor)->Value{
    let a=m.work_area();
    let k=m.scale_factor();
    json!({"x":a.position.x as f64/k,"y":a.position.y as f64/k,
           "width":a.size.width as f64/k,"height":a.size.height as f64/k})
}

fn track_pointer(app: tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    let mut mac_display = None;
    let mut last_bounds=None;
    let mut last_area=None;
    let mut topology=Value::Null;
    let mut displays_due=std::time::Instant::now();
    let mut resume_at=None;
    let mut last_inbox=None;
    let mut power=(false,false);
    let mut hidden_for_fullscreen=false;
    let mut last_monitor=None;
    let mut checked=std::time::Instant::now();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(
            if app.state::<NativeState>().dragging.load(Ordering::Relaxed) {
                16
            } else if power.0 || power.1 {
                300
            } else {
                100
            },
        ));
        let Some(w) = app.get_webview_window("pet") else {
            break;
        };
        let (Ok(cursor), Ok(position), Ok(size), Ok(scale)) = (
            w.cursor_position(),
            w.inner_position(),
            w.inner_size(),
            w.scale_factor(),
        ) else {
            continue;
        };
        let state = app.state::<NativeState>();
        let dragging = state.dragging.load(Ordering::Relaxed);
        let backend = state.backend.clone();
        #[cfg(target_os = "macos")]
        if mac_display.is_none() || (!dragging && checked.elapsed() >= Duration::from_millis(400)) {
            if let Ok(Some(primary)) = w.primary_monitor() {
                mac_display = Some(primary.scale_factor());
                // AppKit can briefly return no current screen when a display is disconnected.
                if !dragging && w.is_visible().unwrap_or(false) {
                    let pet = mac_geometry::Area {
                        x:position.x as f64/scale, y:position.y as f64/scale,
                        width:size.width as f64/scale, height:size.height as f64/scale,
                    };
                    if !pet.center_on(&mac_work_area(&primary)) {
                        if let Ok(screens) = w.available_monitors() {
                            if !screens.is_empty() && !screens.iter().any(|m| pet.center_on(&mac_work_area(m))) {
                                let (x,y) = pet.fit(&mac_work_area(&primary));
                                let _ = w.set_position(LogicalPosition::new(x,y));
                                checked = std::time::Instant::now();
                                continue;
                            }
                        }
                    }
                }
            }
        }
        if !dragging && std::time::Instant::now()>=displays_due {
            displays_due=std::time::Instant::now()+Duration::from_secs(2);
            if let (Ok(Some(primary)),Ok(screens))=(w.primary_monitor(),w.available_monitors()) {
                if !screens.is_empty(){
                    let areas:Vec<_>=screens.iter().map(logical_area).collect();
                    let current=json!({"type":"display-change","primary":logical_area(&primary),"areas":areas});
                    if topology!=current {
                        last_monitor=Some(primary.clone());
                        last_area=None;
                        topology=current;
                        let _=backend.send(topology.clone());
                    }
                    #[cfg(windows)]
                    {
                        // Compare only physical pixels across mixed-DPI displays.
                        let cx=position.x as i64+size.width as i64/2;
                        let cy=position.y as i64+size.height as i64/2;
                        let visible=screens.iter().any(|m|{
                            let x=m.position().x as i64;
                            let y=m.position().y as i64;
                            cx>=x && cy>=y && cx<x+m.size().width as i64 && cy<y+m.size().height as i64
                        });
                        if !visible && w.is_visible().unwrap_or(false){
                            let a=primary.work_area();
                            let x=a.position.x + a.size.width.saturating_sub(size.width+24) as i32;
                            let y=a.position.y + a.size.height.saturating_sub(size.height+12) as i32;
                            let _=w.set_position(tauri::PhysicalPosition::new(x,y));
                            last_area=None;
                            last_bounds=None;
                            continue
                        }
                    }
                }
            }
        }
        let raw_cursor = (cursor.x,cursor.y);
        #[cfg(target_os = "macos")]
        let cursor_scale = mac_display.unwrap_or(scale);
        #[cfg(not(target_os = "macos"))]
        let cursor_scale = scale;
        #[cfg(target_os = "macos")]
        let cursor = {
            let (x,y) = mac_geometry::relative_to_window(raw_cursor,cursor_scale,scale);
            tauri::PhysicalPosition::new(x,y)
        };
        let key=(cursor.x,cursor.y,position,size,scale);
        let inside=cursor.x>=position.x as f64 && cursor.y>=position.y as f64
            && cursor.x<(position.x as f64+size.width as f64) && cursor.y<(position.y as f64+size.height as f64);
        if (inside && !power.0 && !power.1) || dragging || last_bounds!=Some(key) {
        last_bounds=Some(key);
        let _=backend.send(json!({"type":"native-state","window":"pet","bounds":{"x":position.x as f64/scale,"y":position.y as f64/scale,"width":size.width as f64/scale,"height":size.height as f64/scale},"cursor":{"x":cursor.x/scale,"y":cursor.y/scale}}));
        }
        if dragging && !mouse_down() {
            state.dragging.store(false, Ordering::Relaxed);
            let origin = state
                .drag_origin
                .lock()
                .unwrap()
                .take()
                .unwrap_or(raw_cursor);
            let moved = (raw_cursor.0 - origin.0).hypot(raw_cursor.1 - origin.1) >= 5. * cursor_scale;
            let _=backend.send(json!({"type":"request","id":0,"window":"pet","channel":"drag-end","mode":"send","args":[]}));
            let _=app.emit_to("pet","native-drag-end",json!({"moved":moved,"clientX":(cursor.x-position.x as f64)/scale,"clientY":(cursor.y-position.y as f64)/scale}));
        }
        if !dragging && checked.elapsed()<Duration::from_millis(400) {continue;}
        checked=std::time::Instant::now();
        // AppKit can report no monitor after hide(). Keep checking the same
        // display so exiting full screen can bring the courier back.
        if let Ok(Some(m)) = w.current_monitor() { last_monitor=Some(m); }
        if let Some(m) = last_monitor.as_ref() {
            let mut next=power_state(m);
            next.1|=state.meeting.load(Ordering::Relaxed);
            // Brief foreground changes during a presentation must not flash the pet.
            if next.1 {resume_at=None}
            else if power.1 && !state.meeting.load(Ordering::Relaxed) {
                let deadline=resume_at.get_or_insert_with(||std::time::Instant::now()+Duration::from_millis(650));
                next.1=std::time::Instant::now()<*deadline;
            }
            if next.1!=power.1{
                let _=backend.send(json!({"type":"auto-quiet","enabled":next.1}));
            }
            if next!=power {
                power=next;
                let _=app.emit_to("pet","town-power",json!({"idle":power.0,"quiet":power.1}));
            }
            if power.1 && !dragging && !hidden_for_fullscreen && w.is_visible().unwrap_or(false) {
                hidden_for_fullscreen=w.hide().is_ok();
            } else if !power.1 && hidden_for_fullscreen && w.show().is_ok() {
                hidden_for_fullscreen=false;
                last_bounds=None;
            }
            let area = m.work_area();
            let scale = m.scale_factor();
            let area_key=(area.position,area.size,scale);
            if last_area!=Some(area_key) {
            last_area=Some(area_key);
            let _=backend.send(json!({"type":"native-state","window":"pet","workArea":{"x":area.position.x as f64/scale,"y":area.position.y as f64/scale,"width":area.size.width as f64/scale,"height":area.size.height as f64/scale}}));
        }
        }
        if let Some(inbox) = app.get_webview_window("inbox") {
            let flags=(inbox.is_focused().unwrap_or(false),inbox.is_visible().unwrap_or(false));
            if last_inbox!=Some(flags) {
                last_inbox=Some(flags);
                let _=backend.send(json!({"type":"native-state","window":"inbox","focused":flags.0,"visible":flags.1}));
            }
        } else {last_inbox=None;
        }
    });
}
fn main() {
    let args: Vec<String> = std::env::args().collect();
    if hook_bridge::run(&args) || core::fixture_mode(&args) {
        return;
    }
    if args.iter().any(|a| a == "--rust-service") {
        if let Err(error) = core::service::run() {
            use std::io::Write;
            let _ = writeln!(
                std::io::stdout(),
                "{}",
                json!({"type":"fatal","error":error})
            );
        }
        return;
    }
    if args.iter().any(|a| a == "--notification-test") {
        let _ = writeln!(
            std::io::stdout(),
            "{{\"notificationTest\":false,\"disabled\":true}}"
        );
        return;
    }
    let smoke = args.iter().any(|a| a == "--smoke");
    let open_inbox_requested = args.iter().any(|a| a == "--open-inbox");
    let output = args
        .windows(2)
        .find(|a| a[0] == "--smoke-output")
        .map(|a| PathBuf::from(&a[1]))
        .unwrap_or_else(|| std::env::temp_dir().join("mushroom-native-smoke.json"));
    let builder=tauri::Builder::default();
    let builder=if smoke {builder} else {builder.plugin(tauri_plugin_single_instance::init(|app,_,_|{if let Some(state)=app.try_state::<NativeState>(){let _=state.backend.send(json!({"type":"request","id":0,"window":"pet","channel":"inbox","args":[],"mode":"send"}));}}))};
    let builder=builder.plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()).plugin(tauri_plugin_clipboard_manager::init()).plugin(tauri_plugin_notification::init()).invoke_handler(tauri::generate_handler![messenger_request,native_smoke_result])
 .on_page_load(move|webview,payload|{if smoke&&payload.event()==tauri::webview::PageLoadEvent::Finished{let script=if webview.label()=="pet"{include_str!("../native-smoke-pet.js")}else{include_str!("../native-smoke-inbox.js")};let _=webview.eval(script);}})
 .setup(move|app|{#[cfg(target_os="macos")]app.set_activation_policy(tauri::ActivationPolicy::Accessory);let profile=if smoke{let p=std::env::temp_dir().join(format!("mushroom-smoke-{}",std::process::id()));std::fs::create_dir_all(p.join("empty-codex"))?;std::fs::write(p.join("codex-usage-settings.json"),json!({"root":p.join("empty-codex"),"mode":"device"}).to_string())?;std::fs::write(p.join("postbox.json"),json!({"sessions":{},"letters":[],"preferences":{"sound":false,"voice":false,"notifications":false}}).to_string())?;let listener=std::net::TcpListener::bind("127.0.0.1:0")?;std::env::set_var("MUSHROOM_PORT",listener.local_addr()?.port().to_string());p}else{legacy_profile()};#[cfg(windows)]if !smoke{std::fs::create_dir_all(&profile)?;repair_notification_entry(&profile);}let backend=spawn_backend(app.handle(),&profile)?;app.manage(NativeState{backend,meeting:AtomicBool::new(false),dragging:AtomicBool::new(false),drag_origin:Mutex::new(None),menu:Mutex::new(None),smoke,smoke_output:output.clone(),smoke_reports:Mutex::new(HashMap::new())});
 let notification_app=app.handle().clone();let _=app.notification().on_action(move|action|{if action.action_id()=="tap"{if let Some(state)=notification_app.try_state::<NativeState>(){let _=state.backend.send(json!({"type":"request","id":0,"window":"pet","channel":"inbox","args":[],"mode":"send"}));}}});
 TrayIconBuilder::with_id("messenger").icon(tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))?).tooltip("蘑菇信使").on_tray_icon_event(|tray,event|{if matches!(event,tauri::tray::TrayIconEvent::DoubleClick{..}){let app=tray.app_handle();if let Some(state)=app.try_state::<NativeState>(){let _=state.backend.send(json!({"type":"tray-event","event":"double-click"}));}}}).on_menu_event(|app,event|{let state=app.state::<NativeState>();let checked=state.menu.lock().unwrap().as_ref().map(|m|menu_checked(m,event.id.as_ref())).unwrap_or(false);let _=state.backend.send(json!({"type":"menu","id":event.id.as_ref(),"checked":checked}));}).build(app)?;
 if open_inbox_requested&&!smoke{let state=app.state::<NativeState>();let _=state.backend.send(json!({"type":"request","id":0,"window":"pet","channel":"inbox","args":[],"mode":"send"}));}track_pointer(app.handle().clone());if smoke{let handle=app.handle().clone();std::thread::spawn(move||{std::thread::sleep(Duration::from_secs(45));let state=handle.state::<NativeState>();let reports=state.smoke_reports.lock().unwrap();if reports.len()<2{let _=std::fs::write(&state.smoke_output,json!({"timeout":true,"reports":*reports}).to_string());handle.exit(2);}});}Ok(())})
 .on_window_event(|window,event|{if matches!(event,tauri::WindowEvent::Destroyed){if let Some(state)=window.app_handle().try_state::<NativeState>(){let _=state.backend.send(json!({"type":"closed","window":window.label()}));}}});
    let app = builder
        .build(tauri::generate_context!())
        .expect("Unable to initialize Mushroom Messenger");
    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            if let Some(state) = app.try_state::<NativeState>() {
                state.backend.stop();
            }
        }
    });
}
