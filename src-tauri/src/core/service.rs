use super::{integrations, tool_usage, portable, account, garden::Garden, hooks, models::*, usage, waiting};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc,
    },
    time::{Duration, Instant},
};
fn town_size(area:&Value,scale:f64,panel:bool)->(f64,f64){
    let width=area["width"].as_f64().unwrap_or(1280.);
    let height=area["height"].as_f64().unwrap_or(800.);
    let base=(width*0.21).clamp(350.,480.).min(width*0.27).min(height*0.48);
    let w=(if panel {760.}else{base*scale}).min(width-16.).min((height-12.)*760./300.).floor();
    (w,(w*300./760.).round())
}
fn send(v: Value) {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = LOCK.lock().unwrap();
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{v}");
    let _ = out.flush();
}
fn effect(op: &str, args: Value, window: &str) {
    if cfg!(windows) && op == "notification" {
        return;
    }
    send(json!({"type":"effect","op":op,"args":args,"window":window}));
}
fn event(name: &str, value: Value, window: &str) {
    send(json!({"type":"event","name":name,"value":value,"window":window}));
}
fn platform() -> &'static str {
    if cfg!(windows) {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "linux"
    }
}
// The pet always shows local totals, even when the inbox is closed or in account mode.
#[derive(Default)]
struct DesktopUsage {
    source: Option<(tool_usage::Sources, String, String)>, // bound sources, time zone, day
    generation: u64,
    next_check: i64,
    due: i64,
    busy: bool,
    today: Value,
}

pub struct Service {
    profile: PathBuf,
    post: Postbox,
    companion: Companion,
    policy: Policy,
    connection: Value,
    claude: PathBuf,
    exe: PathBuf,
    garden: Garden,
    weather: super::weather::Forecast,
    tx: mpsc::Sender<Value>,
    inbox: bool,
    inbox_focused: bool,
    panel_open:bool,
    inbox_visible: bool,
    bounds: Value,
    primary: Value,
    displays: Vec<Value>,
    area: Value,
    cursor: Value,
    inside: bool,
    drag: Option<Value>,
    edge: i32,
    // Automatic positioning never changes the user's saved drop position.
    auto_origin: Option<f64>,
    glide: Option<(Instant, f64, f64)>,
    work_keys: u64,
    work_distance: f64,
    last_menu: Value,
    navigation: Value,
    audio_restore: Option<Value>,
    pending: HashMap<u64, (Value, String)>,
    native_id: u64,
    hook_replies: Arc<std::sync::Mutex<HashMap<String, mpsc::Sender<u16>>>>,
    desktop: DesktopUsage,
    usage_settings: Value,
    usage_value: Value,
    scanner: Arc<std::sync::Mutex<tool_usage::ScanCache>>,
    dirty_tools: HashSet<String>,
    command_results: HashMap<(String,String,String),Instant>,
    detected: Value,
    bindings: Value,
    usage_active: bool,
    recovery: Vec<String>,
    usage_busy: bool,
    usage_queued: bool,
    usage_force: bool,
    usage_generation: u64,
    cancel: Option<Arc<AtomicBool>>,
    revision:u64,
    backup_day:String,
    auto_quiet:bool,
    missed: Vec<String>,
    last_delivery: i64,
    meeting:bool,
    local_busy:bool,
    last_local:i64,
    next_inbox_update:i64,
    last_usage: i64,
    last_prune: i64,
    opencode_last: i64,
    tools: Value,
    tool_last: HashMap<String,i64>,
    last_wait_reconcile: i64,
    wait_cursor: usize,
    watcher: Option<notify::RecommendedWatcher>,
    dirty: Option<Instant>,
}
impl Service {
    fn new(profile: PathBuf, tx: mpsc::Sender<Value>) -> Result<Self, String> {
        let at = now();
        let recovery = super::recovery::prepare(&profile)?;
        let mut post = Postbox::new(Some(profile.join("postbox.json")), at);
        let companion = Companion::new(Some(profile.join("companion.json")), at);
        // The old global "on" was the default. Keep an explicit "off" for the
        // last active mode, without carrying it over to newly selected modes.
        if let Some(old) = post.data["preferences"].as_object_mut().and_then(|p| p.remove("autoDock")) {
            if old == false && companion.data["town"]["mode"] == 0 {
                post.data["preferences"]["autoDockWork"] = json!(false);
            }
            post.save()?;
        }
        if cfg!(windows) && b(&post.data["preferences"], "notifications") {
            post.prefs(&json!({"notifications":false}), at)?;
        }
        let port = std::env::var("MUSHROOM_PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(18777);
        let token = read(&profile.join("connection.json"))
            .and_then(|v| {
                v["token"]
                    .as_str()
                    .filter(|s| {
                        s.len() == 64
                            && s.bytes()
                                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
                    })
                    .map(str::to_string)
            })
            .unwrap_or_else(super::garden::token);
        let connection = json!({"port":port,"token":token});
        let claude = std::env::var_os("MUSHROOM_SETTINGS")
            .map(PathBuf::from)
            .unwrap_or_else(||std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from)
                .filter(|path|path.is_absolute()).unwrap_or_else(||home().join(".claude")).join("settings.json"));
        let usage_settings = merge(
            json!({"root":std::env::var_os("CODEX_HOME").map(PathBuf::from).unwrap_or_else(||home().join(".codex")),"timeZone":usage::default_zone(),"mode":"device","binary":""}),
            &read(&profile.join("codex-usage-settings.json")).unwrap_or(Value::Null),
        );
        let primary = std::env::var("MUSHROOM_DISPLAY")
            .ok()
            .and_then(|v| serde_json::from_str(&v).ok())
            .unwrap_or_else(|| json!({"x":0,"y":0,"width":1280,"height":800}));
        let scale = post.data["preferences"]["scale"]
            .as_f64()
            .filter(|v| [0.8, 1., 1.2, 1.4].contains(v))
            .unwrap_or(1.);
        let (width,height)=town_size(&primary,scale,false);
        let bounds=json!({"x":0,"y":0,"width":width,"height":height});
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let mut out = Self {
            profile: profile.clone(),
            post,
            companion,
            policy: Policy::default(),
            connection,
            claude,
            exe,
            weather: super::weather::Forecast::new(profile.join("weather.json")),
            garden: Garden::new(profile, tx.clone()),
            tx,
            inbox: false,
            inbox_focused: false,
            panel_open:false,
            inbox_visible: false,
            bounds,
            displays:std::env::var("MUSHROOM_WORK_AREAS").ok()
                .and_then(|s|serde_json::from_str(&s).ok()).unwrap_or_default(),
            primary: primary.clone(),
            area: primary,
            cursor: json!({"x":0,"y":0}),
            inside: false,
            drag: None,
            edge: 0,
            auto_origin: None,
            glide: None,
            work_keys: 0,
            work_distance: 0.,
            last_menu: Value::Null,
            navigation: Value::Null,
            audio_restore: None,
            pending: HashMap::new(),
            native_id: 1,
            hook_replies: Arc::new(std::sync::Mutex::new(HashMap::new())),
            desktop: DesktopUsage::default(),
            usage_settings,
            usage_value: Value::Null,
            scanner: Default::default(),
            dirty_tools: HashSet::new(),
            command_results: HashMap::new(),
            detected: integrations::detected(),
            bindings: json!({}),
            usage_active: false,
            recovery,
            usage_busy: false,
            usage_queued: false,
            usage_force: false,
            usage_generation: 0,
            cancel: None,
            revision:0,backup_day:String::new(),auto_quiet:false,meeting:false,
            missed: Vec::new(), last_delivery: 0,
            local_busy:false,last_local:0,next_inbox_update:0,
            last_usage: 0,
            last_prune: 0,
            opencode_last: 0,
            tools: Value::Null,
            tool_last: HashMap::new(),
            last_wait_reconcile: 0,
            wait_cursor: 0,
            watcher: None,
            dirty: None,
        };
        if !["device", "account"].contains(&s(&out.usage_settings, "mode")) {
            out.usage_settings["mode"] = json!("device");
        }
        if usage::day(at, s(&out.usage_settings, "timeZone")).is_err() {
            out.usage_settings["timeZone"] = json!(usage::default_zone());
        }
        out.usage_value = out.empty_usage();
        out.sync_desktop_source();
        Ok(out)
    }
    fn codex_file(&self) -> PathBuf {
        PathBuf::from(s(&self.usage_settings, "root")).join("hooks.json")
    }
    fn dock_key(&self) -> &'static str {
        match self.companion.data["town"]["mode"].as_u64() {
            Some(0) => "autoDockWork",
            Some(2) => "autoDockTown",
            _ => "autoDockCompanion", // Also the initial mode before first selection.
        }
    }
    fn auto_dock_enabled(&self) -> bool {
        b(&self.post.data["preferences"], self.dock_key())
    }
    fn apply_preferences(&mut self, mut prefs: Value) -> Result<(), String> {
        if let Some(enabled) = prefs["autoDock"].as_bool() {
            prefs[self.dock_key()] = json!(enabled);
        }
        self.post.prefs(&prefs, now())?;
        if prefs.get("desktopTokens").is_some() {
            self.sync_desktop_source();
        }
        Ok(())
    }
    // Keep every letter unread in the inbox. Only the pet presentation changes.
    fn mail_view(&self)->Value {
        let mut view=self.post.snapshot();
        view["weather"]=self.weather.snapshot();
        view["preferences"]["autoDock"] = json!(self.auto_dock_enabled());
        // The inbox owns the unread flag. All desktop modes show the same mailbox immediately.
        let ids: Vec<_> = view["letters"].as_array().into_iter().flatten()
            .filter(|note| !b(note, "read"))
            .map(|note| note["id"].clone())
            .collect();
        view["mailboxIds"]=json!(ids);
        if s(&view,"pose")=="holding" {
            view["pose"]=json!("idle");
        }
        view
    }
    fn snapshot(&self) -> Value {
        let mut opencode=self.bindings["opencode"].clone();
        opencode["last"]=json!(self.opencode_last);
        let mut view = self.mail_view();
        view["toolHooks"]=self.tools.clone();
        view["toolLast"]=json!(self.tool_last);
        if b(&view["preferences"], "desktopTokens") && self.desktop.source.is_some() {
            view["desktopUsage"] = self.desktop.today.clone();
        }
        merge(
            view,
            &json!({"recovery":self.recovery,"meeting":self.meeting,"autoQuiet":self.auto_quiet,"backupDay":self.backup_day,"systemNotificationsAvailable":!cfg!(windows),"navigation":self.navigation,"companion":self.companion.snapshot(now()),"privacy":{"dataDirectory":self.profile,"phoneEnabled":self.garden.snapshot()["enabled"],"phoneConnected":self.garden.connected()},"opencodeHooks":opencode,"codexHooks":self.bindings["codex"],"hooks":self.bindings["claude"],"detectedTools":self.detected,"platform":platform(),"version":env!("CARGO_PKG_VERSION"),"buildId":env!("MUSHROOM_BUILD_ID"),"executablePath":std::env::current_exe().ok().map(|path| dunce::simplified(&path).to_string_lossy().into_owned())}),
        )
    }
    fn menu(&self, snapshot:&Value) -> Value {
        let p = &self.post.data["preferences"];
        let unread = n(snapshot, "unread");
        let available = s(&snapshot, "pose") == "idle"
            && s(&self.companion.data["focus"], "phase") != "running";
        let mut entries = json!([
            {"label":format!("蘑菇信使 · {}",if unread>0{format!("{unread} 封未读")}else if available{"闲下来啦".into()}else{"正在忙碌".into()}),"enabled":false},
            {"type":"separator"},
            {"id":"menu.town","label":"蘑菇小镇 · 玩法与模式"},{"id":"menu.0","label":"打开收件箱"},
            {"id":"menu.3","label":"全部标为已读","enabled":unread>0},
            {"id":"garden-menu","label":"浇水与咖啡","submenu":[{"id":"menu.1","label":"拿起水壶","enabled":available},{"id":"menu.coffee","label":"倒一杯咖啡","enabled":available},{"id":"menu.2","label":"结束互动"},{"id":"menu.garden","label":"手机互动与配对"}]},
            {"id":"menu.studio","label":"动作与声音预览"},
            {"id":"menu.meeting","label":"会议勿扰 · 隐藏并静音","type":"checkbox","checked":self.meeting},
            {"id":"menu.mute","label":"临时静音","type":"checkbox","checked":!b(p,"sound")},
            {"type":"separator"},
            {"id":"sound-menu","label":"声音与提醒","submenu":[{"id":"menu.5","label":"柔和提示音","type":"checkbox","checked":p["sound"]},{"id":"menu.7","label":"系统通知","type":"checkbox","checked":p["notifications"]},{"id":"menu.notification-test","label":"测试系统通知"},{"id":"menu.privacy","label":"安静时段与隐私"}]},
            {"id":"appearance-menu","label":"外观与待机","submenu":[{"id":"menu.8","label":"待机小动作","type":"checkbox","checked":p["idleMotion"]},{"id":"menu.autoDock","label":"自动贴边","type":"checkbox","checked":self.auto_dock_enabled()},{"id":"menu.9","label":"小镇大小","submenu":([0.8,1.,1.2,1.4].iter().enumerate().map(|(i,scale)|json!({"id":format!("menu.9.{i}"),"label":format!("{}%",(scale*100.)as i32),"type":"radio","checked":p["scale"].as_f64()==Some(*scale)})).collect::<Vec<_>>())},{"id":"menu.10","label":"恢复默认大小"},{"id":"menu.11","label":"回到屏幕角落"}]},
            {"id":"connection-menu","label":"连接与用量","submenu":[{"id":"menu.settings","label":"AI 工具连接设置"},{"id":"menu.tokens","label":"AI 用量统计"},{"id":"menu.companion","label":"专注与陪伴"}]},
            {"type":"separator"},{"id":"menu.13","label":"退出蘑菇信使"}
        ]);
        if cfg!(windows) {
            for entry in entries.as_array_mut().unwrap() {
                if entry["id"] == "sound-menu" {
                    entry["submenu"].as_array_mut().unwrap().retain(|item| {
                        item["id"] != "menu.7" && item["id"] != "menu.notification-test"
                    });
                }
            }
        }
        fn assign(items: &mut Value, prefix: &str) {
            for (i, item) in items.as_array_mut().unwrap().iter_mut().enumerate() {
                let id = item["id"]
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| format!("{prefix}.{i}"));
                item["id"] = json!(id);
                if item.get("submenu").is_some() {
                    assign(&mut item["submenu"], &id);
                }
                if item.get("enabled").is_none() {
                    item["enabled"] = json!(true);
                }
                if item.get("type").is_none() {
                    item["type"] = json!("normal");
                }
                if item.get("label").is_none() {
                    item["label"] = json!("");
                }
            }
        }
        assign(&mut entries, "tree");
        entries
    }
    fn broadcast(&mut self) {
        if !self.auto_dock_enabled() && self.auto_origin.is_some() {
            self.leave_auto_edge();
        }
        let state=self.snapshot();
        let unread=n(&state,"unread");
        let menu=self.menu(&state);
        event("state",state,"all");
        if menu != self.last_menu {
            effect("tray-menu", json!({"entries":menu}), "pet");
            self.last_menu = menu;
        }
        effect(
            "tooltip",
            json!({"text":format!("蘑菇信使 · {}",if unread>0{format!("{unread} 封未读")}else{"信还在路上".into()})}),
            "pet",
        );
    }
    fn alert(&mut self, note: &Value) {
        let decision = self
            .policy
            .decide(note, &self.post.data["preferences"], now());
        let mut safe = public_record(note, &self.post.data["preferences"]);
        if self.meeting || self.auto_quiet {
            if !b(&decision, "quiet") && !b(note,"demo") {
                if self.missed.len() >= 200 { self.missed.remove(0); }
                self.missed.push(s(note,"id").to_owned());
            }
            return;
        }
        if matches!(s(note,"kind"),"done"|"background") && !b(&decision,"quiet") {
            let at=now();
            if at-self.last_delivery < 8000 && self.post.data["letters"].as_array().into_iter().flatten()
                .any(|other| other["id"]!=note["id"] && !b(other,"read")
                    && matches!(s(other,"kind"),"done"|"background") && at-n(other,"createdAt")<8000) {
                safe["batched"]=json!(true);
            }
            self.last_delivery=at;
        }
        safe["quiet"] = decision["quiet"].clone();
        safe["silenced"] = json!(self.meeting||self.auto_quiet||b(&decision,"silent"));
        event("alert", safe.clone(), "pet");
        if !b(&safe,"batched") && b(&self.post.data["preferences"], "notifications") && b(&decision, "system") {
            effect(
                "notification",
                json!({"id":format!("notification-{}",now()%2147483647),"title":format!("蘑菇信使 · {}{}",format!("{} · ",integrations::label(s(note,"source"))),s(&safe,"project")),"body":format!("{}\n{}",s(&safe,"title"),short(s(&safe,"body"),140)),"silent":true}),
                "pet",
            );
        }
    }
    fn recap(&mut self) {
        if self.meeting || self.auto_quiet || self.missed.is_empty() { return }
        let ids = std::mem::take(&mut self.missed);
        let prefs = &self.post.data["preferences"];
        let mut unread: Vec<_> = self.post.data["letters"].as_array().unwrap().iter()
            .filter(|n| !b(n,"read") && ids.iter().any(|key| key==s(n,"id")))
            .filter(|n| !b(&Policy::default().decide(n,prefs,now()),"quiet"))
            .collect();
        unread.sort_by_key(|n| match s(n,"kind") {
            "waiting"=>0, "error"|"interrupted"=>1, _=>2
        });
        if let Some(first)=unread.first() {
            let mut note=public_record(first,prefs);
            note["recapCount"]=json!(unread.len());
            self.last_delivery=now();
            self.broadcast();
            event("alert",note,"pet");
        }
    }
    fn receive(&mut self, input: &Value) -> Result<(), String> {
        if s(input,"source")=="opencode" {
            if !b(&self.bindings["opencode"],"installed") { return Ok(()); }
            self.opencode_last=now();
            if s(input,"hook_event_name")=="OpenCodeReady" {
                self.broadcast();
                return Ok(());
            }
        }
        let tool=s(input,"source");
        if integrations::TOOLS.contains(&tool){
            if !b(&self.tools[tool],"installed"){return Ok(())}
            self.tool_last.insert(tool.into(),now());
        }else if matches!(tool,"aider"|"kiro"|"cline"){
            self.tool_last.insert(tool.into(),now());
        }
        let event=s(input,"hook_event_name");
        let command=s(input,"terminal_id");
        // A hook and shell exit are duplicates only for the same command and outcome.
        // Older integrations may lack an ID. In that case retain the shell notification.
        if !command.is_empty() && command.len()<=80 && matches!(event,"Stop"|"StopFailure") {
            self.command_results.retain(|_,at|at.elapsed()<Duration::from_secs(30));
            let label=if tool=="terminal"{s(input,"tool_name")}else{integrations::label(tool)};
            let key=(command.to_owned(),label.to_owned(),event.to_owned());
            if tool=="terminal" {
                if self.command_results.remove(&key).is_some(){return Ok(())}
            } else {self.command_results.insert(key,Instant::now());}
        }
        if (tool_usage::CACHE_TOOLS.contains(&tool) || tool=="opencode") &&
            matches!(event, "Stop" | "StopFailure" | "SessionEnd" | "Interrupt") {
            self.dirty_tools.insert(tool.into());
            self.desktop.due = now() + 1500;
            if self.usage_active && s(&self.usage_settings,"mode")=="device"{
                self.dirty=Some(Instant::now()+Duration::from_millis(1500));
            }
        }
        if let Some(note) = self.post.receive(input, now())? {
            if tool=="opencode"{
                let _=tool_usage::opencode_event(&self.profile,&note,input,s(&self.usage_settings,"timeZone"));
            }
            self.companion.mail(&note, now());
            self.broadcast();
            self.alert(&note);
        } else {
            self.broadcast();
        }
        Ok(())
    }
    fn position(&mut self, x: f64, y: f64) {
        self.bounds["x"] = json!(x);
        self.bounds["y"] = json!(y);
        effect("position", json!({"x":x,"y":y}), "pet");
    }
    fn position_key(&self) -> &'static str {
        match self.companion.data["town"]["mode"].as_u64() {
            Some(0) => "work", Some(2) => "town", _ => "companion"
        }
    }
    fn remember_position(&self) {
        let ratio = |axis: &str, size: &str| {
            let span = self.area[size].as_f64()? - self.bounds[size].as_f64()?;
            Some(((self.bounds[axis].as_f64()? - self.area[axis].as_f64()?) / span.max(1.)).clamp(0.,1.))
        };
        let v = json!({"area":self.area,"x":ratio("x","width"),"y":ratio("y","height"),"edge":self.edge});
        let path=self.profile.join("pet-position.json");
        let mut positions=read(&path).filter(|v|v["byMode"].is_object()).unwrap_or(json!({"byMode":{}}));
        positions["byMode"][self.position_key()] = v;
        if let Err(e) = write(&path, &positions) {
            eprintln!("Cannot save pet position: {e}");
        }
    }
    fn restore_position(&mut self) {
        self.drag=None;
        self.glide=None;
        self.auto_origin=None;
        self.area=self.primary.clone();
        let path=self.profile.join("pet-position.json");
        let mut positions=read(&path).unwrap_or_default();
        if positions["x"].is_number() && positions["y"].is_number() {
            let mut migrated=json!({"byMode":{}});
            migrated["byMode"][self.position_key()] = positions;
            let _=write(&path,&migrated);
            positions=migrated;
        }
        let v=&positions["byMode"][self.position_key()];
        let (Some(x),Some(y)) = (v["x"].as_f64(),v["y"].as_f64()) else {return self.home()};
        if let Some(area)=self.displays.iter().find(|a| *a==&v["area"]) {
            self.area=area.clone();
        }
        self.edge=match v["edge"].as_i64(){Some(-1)=>-1,Some(1)=>1,_=>0};
        let scale=self.post.data["preferences"]["scale"].as_f64().unwrap_or(1.);
        let (w,h)=town_size(&self.area,scale,false);
        let offset=|axis:&str,size:&str,extent:f64,f:f64|{
            self.area[axis].as_f64().unwrap_or(0.)+
            (self.area[size].as_f64().unwrap_or(extent)-extent).max(0.)*f.clamp(0.,1.)
        };
        self.bounds=json!({"x":offset("x","width",w,x),"y":offset("y","height",h,y),"width":w,"height":h});
        self.fit_town(scale,self.panel_open);
        if !self.panel_open {event("pet-edge",json!(self.edge),"pet");}
    }
    fn home(&mut self) {
        self.auto_origin = None;
        self.glide = None;
        self.edge=0;
        let scale=self.post.data["preferences"]["scale"].as_f64().unwrap_or(1.);
        let (w,h)=town_size(&self.primary,scale,self.panel_open);
        self.bounds["width"]=json!(w);
        self.bounds["height"]=json!(h);
        effect("size",json!({"width":w,"height":h}),"pet");
        self.position(
            self.primary["x"].as_f64().unwrap_or(0.)
                + (self.primary["width"].as_f64().unwrap_or(1280.)-w-24.).max(0.),
            self.primary["y"].as_f64().unwrap_or(0.)
                + (self.primary["height"].as_f64().unwrap_or(800.)-h-12.).max(0.),
        );
        event("pet-edge", json!(0), "pet");
    }
    fn resize(&mut self, scale: f64) {
        if ![0.8, 1., 1.2, 1.4].contains(&scale) {
            return;
        }
        self.fit_town(scale,false);
        let _ = self.post.prefs(&json!({"scale":scale}), now());
    }
    fn fit_town(&mut self,scale:f64,panel:bool){
        self.drag = None;
        if let Some((_, _, to)) = self.glide.take() {
            if self.edge != 0 {
                event("pet-edge", json!(self.edge), "pet");
            } else {
                self.bounds["x"] = json!(to);
            }
        }
        let (w,h)=town_size(&self.area,scale,panel);
        let x = (self.bounds["x"].as_f64().unwrap_or(0.)
            + self.bounds["width"].as_f64().unwrap_or(760.)
            - w)
            .min(
                self.area["x"].as_f64().unwrap_or(0.)
                    + self.area["width"].as_f64().unwrap_or(1280.)
                    - w,
            )
            .max(self.area["x"].as_f64().unwrap_or(0.));
        let x = match self.edge {
            -1 => self.area["x"].as_f64().unwrap_or(0.),
            1 => self.area["x"].as_f64().unwrap_or(0.) + self.area["width"].as_f64().unwrap_or(1280.) - w,
            _ => x,
        };
        let y = (self.bounds["y"].as_f64().unwrap_or(0.)
            + self.bounds["height"].as_f64().unwrap_or(300.)
            - h)
            .min(
                self.area["y"].as_f64().unwrap_or(0.)
                    + self.area["height"].as_f64().unwrap_or(800.)
                    - h,
            )
            .max(self.area["y"].as_f64().unwrap_or(0.));
        self.bounds["width"] = json!(w);
        self.bounds["height"] = json!(h);
        effect("size", json!({"width":w,"height":h}), "pet");
        self.position(x, y);
        // Resizing must not override the current garden or panel mouse policy.
    }
    fn can_auto_dock(&self) -> bool {
        self.auto_dock_enabled() && !self.meeting && !self.auto_quiet
            && self.drag.is_none() && !self.panel_open && self.edge == 0 && self.glide.is_none()
    }
    fn glide_to(&mut self, x: f64) {
        let from = self.bounds["x"].as_f64().unwrap_or(x);
        if b(&self.post.data["preferences"], "idleMotion") && (x-from).abs() > 1. {
            self.glide = Some((Instant::now(), from, x));
            if self.edge != 0 {
                event("pet-edge", json!({"sliding":self.edge}), "pet");
            }
        } else {
            self.position(x, self.bounds["y"].as_f64().unwrap_or(0.));
            if self.edge != 0 { event("pet-edge", json!(self.edge), "pet"); }
        }
    }
    fn dock_nearest(&mut self) -> bool {
        if !self.can_auto_dock() { return false; }
        let left = self.area["x"].as_f64().unwrap_or(0.);
        let width = self.area["width"].as_f64().unwrap_or(0.);
        let w = self.bounds["width"].as_f64().unwrap_or(0.);
        if w <= 0. || width <= w { return false; }
        let offset = self.bounds["x"].as_f64().unwrap_or(left) - left;
        // Match the resting sprite centre in town-ui.js, not the transparent window.
        let anchor = match n(&self.companion.data["town"],"mode") {
            0 => 630., 2 => 395., _ => 140.,
        };
        self.auto_origin = Some((offset / (width-w)).clamp(0.,1.));
        self.edge = if offset + w * anchor / 760. < width * 0.5 { -1 } else { 1 };
        self.glide_to(if self.edge < 0 { left } else { left + width - w });
        true
    }
    fn leave_auto_edge(&mut self) {
        let Some(ratio) = self.auto_origin.take() else { return };
        self.glide = None;
        self.edge = 0;
        event("pet-edge", json!(0), "pet");
        let span = self.area["width"].as_f64().unwrap_or(0.) - self.bounds["width"].as_f64().unwrap_or(0.);
        self.glide_to(self.area["x"].as_f64().unwrap_or(0.) + span.max(0.) * ratio);
    }
    fn navigate_inbox(&mut self, view: &str) {
        self.navigation = json!({"id":id(),"view":view});
        self.show_inbox_window();
        self.broadcast();
    }
    fn show_inbox(&mut self) {
        self.navigate_inbox("letters");
    }
    fn show_inbox_window(&mut self) {
        let existed = self.inbox;
        self.inbox = true;
        self.inbox_visible = true;
        if existed {
            effect("show", json!({"focus":true}), "inbox");
            effect("focus", json!({}), "inbox");
        } else {
            effect(
                "load",
                json!({"width":self.primary["width"].as_f64().unwrap_or(1280.).min(1020.)-40.,"height":self.primary["height"].as_f64().unwrap_or(800.).min(800.)-40.}),
                "inbox",
            );
        }
    }
    fn garden_start(&mut self, mode: &str) -> Value {
        let snapshot = self.mail_view();
        if s(&self.companion.data["focus"], "phase") == "running" {
            return json!({"ok":false,"message":"正在专注中，请先暂停专注，再拿起水壶。"});
        }
        if s(&snapshot, "pose") != "idle" {
            return json!({"ok":false,"message":"蘑菇正在送信或抱着未读信，请收好来信、等待空闲后再洒水。"});
        }
        self.drag = None;
        effect("ignore", json!({"value":false}), "pet");
        event(
            "garden-control",
            json!({"type":"start","mode":if mode=="coffee" {"coffee"} else {"water"}}),
            "pet",
        );
        json!({"ok":true,"message":if mode=="coffee" {"咖啡壶已拿起，点击桌宠开始或暂停倒咖啡。"} else {"水壶已拿起，移到蘑菇帽上方，按住鼠标洒水。"}})
    }
    fn empty_usage(&self) -> Value {
        merge(
            self.usage_settings.clone(),
            &json!({"status":"idle","busy":false,"days":[],"all":{"total":null},"today":{"total":null},"coverage":{"files":0}}),
        )
    }
    fn usage_publish(&mut self, value: Value) {
        self.usage_value = value.clone();
        if self.inbox {
            event("usage-update", value, "inbox");
        }
    }
    fn usage_change(&mut self, key: &str, value: Value) -> Result<Value, String> {
        if key == "mode" && !["device", "account"].contains(&text(&value).as_str()) {
            return Err("不支持的统计来源".into());
        }
        if key == "timeZone" {
            usage::day(now(), value.as_str().ok_or("不支持的时区")?)?;
        }
        if key == "mode" && self.usage_settings[key] == value {
            return Ok(self.usage_value.clone());
        }
        self.usage_generation += 1;
        if let Some(cancel) = &self.cancel {
            cancel.store(true, Ordering::Relaxed);
        }
        self.usage_settings[key] = value;
        write(
            &self.profile.join("codex-usage-settings.json"),
            &self.usage_settings,
        )?;
        self.usage_publish(self.empty_usage());
        if self.sync_desktop_source() {
            self.broadcast();
        } else {
            self.watch();
        }
        Ok(self.refresh(key == "root"))
    }
    fn local_sources(&self,manual:bool)->tool_usage::Sources{
        let mut sources=Vec::new();
        if b(&self.bindings["codex"],"installed"){
            sources.push(("codex".into(),PathBuf::from(s(&self.usage_settings,"root"))));
        }
        if b(&self.bindings["claude"],"installed"){
            if let Some(dir)=self.claude.parent(){sources.push(("claude".into(),dir.join("projects")))}
        }
        if b(&self.bindings["opencode"],"installed"){
            sources.push(("opencode".into(),self.profile.clone()));
        }
        for (id,dir) in [("gemini","tmp"),("qwen","projects"),("copilot","session-state"),("kimi","sessions")]{
            if b(&self.tools[id],"installed"){sources.push((id.into(),integrations::root(id).join(dir)))}
        }
        if b(&self.tools["cline"],"installed"){sources.push(("cline".into(),integrations::cline_root()))}
        // Keep the original manual Codex log reader available without a hook.
        if manual && sources.is_empty(){
            sources.push(("codex".into(),PathBuf::from(s(&self.usage_settings,"root"))));
        }
        sources
    }
    fn sync_desktop_source(&mut self) -> bool {
        let at = now();
        self.desktop.next_check = at + if self.inbox_visible {10000} else {30000};
        let zone = s(&self.usage_settings, "timeZone");
        let mut tools=integrations::statuses();
        tools["cline"]=json!({"installed":b(&self.post.data["preferences"],"clineUsage"),"file":integrations::cline_root()});
        let bindings=json!({"codex":hooks::status(&self.codex_file(),true),
            "claude":hooks::status(&self.claude,false),"opencode":super::opencode::status(0)});
        let changed=tools!=self.tools || bindings!=self.bindings;
        self.bindings=bindings;
        self.tools=tools;
        let source = if b(&self.post.data["preferences"], "desktopTokens") {
            let sources=self.local_sources(false);
            usage::day(at,zone).ok().filter(|_|!sources.is_empty()).map(|day|(sources,zone.to_owned(),day))
        } else {None};
        if source == self.desktop.source && !changed {
            return false;
        }
        self.dirty_tools.clear();
        self.desktop.source = source;
        self.desktop.today = Value::Null;
        self.desktop.generation += 1;
        self.desktop.due = at;
        self.watch();
        true
    }

    fn set_desktop_today(&mut self, today: &Value) {
        let Some((_, _, day)) = &self.desktop.source else { return };
        // Exclude session ids, paths and historical records.
        let summary = if s(today, "date") == day && n(today,"total")>0{
            today.clone()
        } else {Value::Null};
        if self.desktop.today != summary {
            self.desktop.today = summary;
            event("state", self.snapshot(), "pet");
        }
    }

    fn desktop_tick(&mut self) {
        let at = now();
        let rollover = self.desktop.source.as_ref().is_some_and(|(_, zone, day)| {
            usage::day(at, zone).ok().as_ref() != Some(day)
        });
        if (at >= self.desktop.next_check || rollover) && self.sync_desktop_source() {
            self.broadcast();
        }
        if self.desktop.source.is_none() || self.desktop.busy || self.local_busy ||
            (self.usage_busy && s(&self.usage_settings, "mode") == "device") ||
            at < self.desktop.due {
            return;
        }
        // The fallback covers a sessions directory created after watcher registration.
        self.desktop.due = at + 300000;
        self.desktop.busy = true;
        let generation = self.desktop.generation;
        let (sources,zone,_)=self.desktop.source.clone().unwrap();
        let dirty=std::mem::take(&mut self.dirty_tools);
        let profile=self.profile.clone();
        let scanner = self.scanner.clone();
        let tx = self.tx.clone();
        std::thread::spawn(move || {
            let today = scanner.lock().ok().and_then(|mut memory| {
                tool_usage::scan(&sources,&profile,&zone,false,at,&mut memory,&dirty,|_,_,_|{})
                    .ok().map(|result|tool_usage::meter(&result))
            });
            let _ = tx.send(json!({"type":"desktop-usage","generation":generation,"today":today}));
        });
    }
    fn trim_scanner(&self){
        // Keep only compact reports for per-tool updates while the panel is closed.
        if let Ok(mut memory)=self.scanner.try_lock(){ memory.compact(); }
    }
    fn watch(&mut self) {
        use notify::Watcher;
        self.watcher = None;
        self.dirty = None;
        self.dirty_tools.clear();
        if self.desktop.source.is_none() &&
            (!self.usage_active || !self.inbox || s(&self.usage_settings,"mode") != "device") {
            return;
        }
        let tx = self.tx.clone();
        let roots=self.local_sources(self.usage_active);
        let watched=roots.clone();
        if let Ok(mut watcher) =
            notify::recommended_watcher(move |event: Result<notify::Event, notify::Error>| {
                // Reading a rollout must not schedule another scan of itself.
                let Ok(v)=event else{return};
                if matches!(v.kind, notify::EventKind::Access(_)){return}
                for (tool,dir) in &watched {
                    if tool!="opencode" && v.paths.iter().any(|p|p.starts_with(dir)) {
                        let _=tx.send(json!({"type":"usage-dirty","tool":tool}));
                    }
                }
            })
        {
            for (tool,dir) in roots {
                if tool=="opencode"{continue}
                if tool=="codex"{
                    for sub in ["sessions","archived_sessions"] {
                        let _=watcher.watch(&dir.join(sub),notify::RecursiveMode::Recursive);
                    }
                }else{
                    let _=watcher.watch(&dir,notify::RecursiveMode::Recursive);
                }
            }
            self.watcher = Some(watcher);
        }
    }
    fn backup(&mut self){
        let day=date(now());
        if self.backup_day!=day && self.companion.data["town"].is_object() && portable::daily(&self.profile,&self.companion.data).is_ok(){
            self.backup_day=day;
        }
    }
    fn set_meeting(&mut self,enabled:bool){
        self.meeting=enabled;
        effect("meeting",json!({"enabled":enabled}),"pet");
        self.broadcast();
        if !enabled { self.recap(); }
    }
    fn local_today(&mut self){
        if !self.usage_active||!self.inbox_visible||self.local_busy||self.usage_busy||s(&self.usage_value,"mode")!="account"||
            s(&self.usage_value,"status")!="ready"||!self.usage_value["today"]["total"].is_null(){return}
        self.last_local=now();self.local_busy=true;
        let stamp=self.usage_value["scannedAt"].clone();
        let generation=self.usage_generation;
        let tx=self.tx.clone();
        let root=PathBuf::from(s(&self.usage_settings,"root"));
        let cache=self.profile.join("codex-usage-cache.json");
        let scanner=self.scanner.clone();
        let zone=s(&self.usage_value,"matchTimeZone").to_owned();
        std::thread::spawn(move||{
            let mut memory=scanner.lock().unwrap();
            memory.reports.remove("codex");
            let local=usage::scan(&root,&zone,&cache,false,now(),memory.files.entry("codex".into()).or_default(), |_, _, _| {})
                .ok().map(|v|v["today"].clone()).unwrap_or(Value::Null);
            let _=tx.send(json!({"type":"local-today","generation":generation,"stamp":stamp,"local":local}));
        });
    }
    fn refresh(&mut self, force: bool) -> Value {
        if !self.inbox || !self.usage_active {
            return self.usage_value.clone();
        }
        if self.usage_busy {
            self.usage_queued = true;
            self.usage_force |= force;
            return self.usage_value.clone();
        }
        self.usage_busy = true;
        self.last_usage = now();
        let generation = self.usage_generation;
        let settings = self.usage_settings.clone();
        let tx = self.tx.clone();
        let profile = self.profile.clone();
        let scanner = self.scanner.clone();
        let cancel = Arc::new(AtomicBool::new(false));
        self.cancel = Some(cancel.clone());
        let is_account = s(&settings, "mode") == "account";
        let sources=if is_account{vec![]}else{self.local_sources(true)};
        let meter_generation=self.desktop.generation;
        let dirty=if is_account {HashSet::new()}else{std::mem::take(&mut self.dirty_tools)};
        self.usage_publish(if is_account{merge(self.empty_usage(),&json!({"mode":"account","busy":true,"status":"scanning","stage":"connect","startedAt":self.last_usage}))}else{merge(self.usage_value.clone(),&json!({"mode":"device","busy":true,"startedAt":self.last_usage,"scanProgress":null,"status":if self.usage_value["days"].as_array().map(|a|!a.is_empty()).unwrap_or(false){"ready"}else{"scanning"}}))});
        std::thread::spawn(move || {
            let result = if is_account {
                account::read_account(&settings, cancel, |stage|{let _=tx.send(json!({"type":"usage-stage","generation":generation,"stage":stage}));})
            } else {
                tool_usage::scan(
                    &sources,&profile,
                    s(&settings, "timeZone"),
                    force,
                    now(),
                    &mut *scanner.lock().unwrap(), &dirty,
                    |checked, total, read| {
                        let _ = tx.send(json!({
                            "type":"usage-scan-progress","generation":generation,
                            "progress":{"checked":checked,"total":total,"read":read}
                        }));
                    },
                )
                .map(|v| merge(v, &json!({"mode":"device","busy":false})))
            };
            let message = match result {
                Ok(v) => json!({"type":"usage-result","generation":generation,"value":v,"meterGeneration":meter_generation}),
                Err(e) => json!({"type":"usage-result","generation":generation,"error":e}),
            };
            let _ = tx.send(message);
        });
        self.usage_value.clone()
    }
    fn native(&mut self, request: &Value, kind: &str, op: &str, args: Value) {
        let id = self.native_id;
        self.native_id += 1;
        self.pending.insert(id, (request.clone(), kind.into()));
        send(json!({"type":"native-request","id":id,"op":op,"args":args}));
    }
    fn reply(request: &Value, result: Result<Value, String>) {
        send(match result {
            Ok(value) => json!({"type":"reply","id":request["id"],"value":value}),
            Err(error) => json!({"type":"reply","id":request["id"],"error":error}),
        });
    }
    fn request(&mut self, m: &Value) -> Result<Option<Value>, String> {
        let window = s(m, "window");
        if window != "pet" && (window != "inbox" || !self.inbox) {
            return Err("窗口尚未准备好。".into());
        }
        let channel = s(m, "channel");
        let args = m["args"].as_array().cloned().unwrap_or_default();
        let a = args.first().cloned().unwrap_or(Value::Null);
        let p = args.get(1).cloned().unwrap_or_else(|| json!({}));
        let inbox = window == "inbox";
        let inbox_only = [
            "town-transfer","meeting-mode","weather-location",
            "town-control",
            "companion-focus",
            "companion-buy",
            "companion-options",
            "codex-install",
            "codex-uninstall",
            "privacy-action",
            "garden-snapshot",
            "garden-phone",
            "connection-check",
            "usage-active",
            "usage-snapshot",
            "usage-refresh",
            "usage-mode",
            "usage-binary",
            "usage-timezone",
            "usage-root",
            "read",
            "read-visible",
            "storage-info",
            "copy-diagnostics",
            "preferences",
            "opencode-setup",
            "integration-setup",
            "tool-notify",
            "terminal-setup",
            "install-hooks",
            "uninstall-hooks",
            "demo",
            "folder",
        ];
        if inbox_only.contains(&channel) && !inbox {
            return Ok(Some(Value::Null));
        }
        let value = match channel {
            "weather-location" => {
                self.weather.choose(&a)?;
                self.weather.refresh(&self.tx);
                self.broadcast();
                json!(true)
            }
            "meeting-mode" => {
                self.set_meeting(a.as_bool().ok_or("无效的模式")?);json!(self.meeting)
            }
            "town-transfer" => {
                match a.as_str(){
                    Some("export")=>self.native(m,"export","dialog-open",json!({"title":"选择小镇存档导出目录","properties":["openDirectory"]})),
                    Some("import")=>self.native(m,"import","dialog-open",json!({"title":"选择蘑菇小镇 JSON 存档","properties":["openFile"]})),
                    Some("folder")=>{
                        let dir=self.profile.join("town-backups");
                        std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
                        self.native(m,"open-data","open-path",json!({"path":dir}))
                    }
                    _=>return Err("无效操作".into()),
                }
                return Ok(None)
            }
            "town-control" => {
                let valid = match s(&a,"action") {
                    "open" => matches!(a["value"].as_u64(),Some(0..=7)),
                    "wardrobe" => matches!(s(&a,"value"),"skin"|"hat"),
                    "mode" => matches!(a["value"].as_u64(),Some(0..=2)),
                    "weather-preview" => matches!(s(&a,"value"),"rain"|"snow"|"heat"|"wind"|"storm"|"rainbow")
                        && !self.meeting && !self.auto_quiet && s(&self.mail_view(),"pose")=="idle"
                        && b(&self.post.data["preferences"],"idleMotion")
                        && s(&self.companion.data["focus"],"phase")!="running",
                    "bond" => matches!(a["value"].as_u64(),Some(5|15|30))
                        && n(&self.companion.data["town"],"love")>=n(&a,"value"),
                    "paused" | "visitors" => a["value"].is_boolean(),
                    _ => false,
                };
                if valid {event("town",a,"pet");}
                json!(valid)
            }
            "town-panel" if !inbox => {
                let scale=self.post.data["preferences"]["scale"].as_f64().unwrap_or(1.);
                self.panel_open=a.as_bool().unwrap_or(false);
                if self.panel_open && self.auto_origin.is_some(){ self.leave_auto_edge(); }
                self.fit_town(scale,self.panel_open);
                if !self.panel_open && self.edge!=0 { event("pet-edge",json!(self.edge),"pet"); }
                Value::Null
            }
            "town-load" if !inbox => {
                let d=&self.companion.data;
                let old=if d["town"].is_null() && std::env::var_os("MUSHROOM_PORT").is_none(){std::env::var_os("LOCALAPPDATA").and_then(|root|std::fs::read_to_string(PathBuf::from(root).join("MushroomFarm").join("garden.txt")).ok()).unwrap_or_default()}else{String::new()};
                json!({"edge":self.edge,"revision":self.revision,"legacy":old,"town":d["town"],"leaves":d["leaves"]})
            }
            "town-save" if !inbox => {
                if args.get(2).and_then(Value::as_u64).unwrap_or(0)!=self.revision{return Err("已切换存档，请等待桌面重新载入。".into())}
                let delta=p.as_i64().ok_or("invalid leaves")?;
                let mut d=self.companion.data.clone();
                let total=d["leaves"].as_i64().unwrap_or(0).checked_add(delta).ok_or("overflow")?;
                if total<0||a["beds"].as_array().map(Vec::len)!=Some(5){return Err("invalid farm".into())}
                let mode_changed=d["town"]["mode"]!=a["mode"];
                super::journal::growth(&mut d,&a,now());
                d["leaves"]=json!(total);d["town"]=a;
                d["earned"]=json!(d["earned"].as_i64().unwrap_or(0).saturating_add(delta.max(0)));
                let old=std::mem::replace(&mut self.companion.data,d);
                if let Err(e)=self.companion.save(){self.companion.data=old;return Err(e)}
                self.backup();
                self.next_inbox_update=0;
                if mode_changed{
                    self.restore_position();
                    self.broadcast()
                }
                json!(total)
            }
            "snapshot" => self.snapshot(),
            "mail-page" if inbox || b(&a,"unread") => self.post.mail_page(&a),
            "storage-info" => {
                let size=|file:&str|self.profile.join(file).symlink_metadata().ok()
                    .filter(|v|v.is_file()).map_or(0,|v|v.len());
                let mut cache=json!({});
                for tool in tool_usage::CACHE_TOOLS {
                    cache[tool]=json!(size(&format!("{tool}-usage-cache.json")));
                }
                json!({"cache":cache,"mail":size("postbox.json"),"counters":size("opencode-counters.json")})
            }
            "copy-diagnostics" => {
                let mut connected=Vec::new();
                for group in [&self.bindings,&self.tools] {
                    for (id,v) in group.as_object().into_iter().flatten() {
                        if b(v,"installed"){connected.push(id)}
                    }
                }
                let info=json!({"version":env!("CARGO_PKG_VERSION"),"build":env!("MUSHROOM_BUILD_ID"),
                    "platform":platform(),"arch":std::env::consts::ARCH,"width":self.area["width"],
                    "height":self.area["height"],"scale":self.post.data["preferences"]["scale"],
                    "mode":self.companion.data["town"]["mode"],"connected":connected,
                    "usageMode":self.usage_settings["mode"],"usageStatus":self.usage_value["status"]});
                effect("clipboard",json!({"text":serde_json::to_string_pretty(&info).unwrap()}),"pet");
                Value::Null
            }
            "inbox" => {
                match a.as_str() {
                    Some(view @ ("unread" | "tokens")) if !inbox => self.navigate_inbox(view),
                    _ => self.show_inbox(),
                }
                Value::Null
            }
            "menu" if !inbox => {
                effect("popup-menu", json!({"entries":self.menu(&self.mail_view())}), "pet");
                Value::Null
            }
            "ignore" if !inbox => {
                if self.drag.is_none() {
                    effect(
                        "ignore",
                        json!({"value":a.as_bool().unwrap_or(true)}),
                        "pet",
                    );
                }
                Value::Null
            }
            "auto-dock" if !inbox => json!(self.dock_nearest()),
            "undock" if !inbox => {
                if self.auto_origin.is_some() {
                    self.leave_auto_edge();
                } else if self.edge != 0 {
                    self.edge=0;
                    self.remember_position();
                }
                Value::Null
            }
            "drag-start" if !inbox => {
                self.glide = None;
                self.auto_origin = None;
                let mut bounds = self.bounds.clone();
                // When pulling the peeking courier out, put the normal sprite under the grip.
                if let Some(anchor) = a.as_f64().filter(|x| (0.0..=1.0).contains(x)) {
                    bounds["x"] = json!(self.cursor["x"].as_f64().unwrap_or(0.)
                        - anchor * bounds["width"].as_f64().unwrap_or(760.));
                }
                self.drag = Some(json!({"cursor":self.cursor,"bounds":bounds}));
                Value::Null
            }
            "drag-end" if !inbox => {
                if self.drag.is_some() {
                    // Logical work-area coordinates include secondary monitors with negative origins.
                    let left = self.area["x"].as_f64().unwrap_or(0.);
                    let right = left + self.area["width"].as_f64().unwrap_or(1280.);
                    let x = self.cursor["x"].as_f64().unwrap_or((left + right) / 2.);
                    let side = if self.panel_open { 0 }
                        else if (x - left).abs() <= 28. { -1 }
                        else if (x - right).abs() <= 28. { 1 }
                        else { 0 };
                    self.edge = side;
                    self.fit_town(self.post.data["preferences"]["scale"].as_f64().unwrap_or(1.), self.panel_open);
                    self.remember_position();
                    if side != 0 { event("pet-edge", json!(side), "pet"); }
                }
                Value::Null
            }
            "garden-start" => self.garden_start(s(&a, "mode")),
            "garden-stop" => {
                event("garden-control", json!({"type":"stop"}), "pet");
                Value::Null
            }
            "garden-state" if !inbox => {
                self.garden.set_scene(&a);
                Value::Null
            }
            "garden-snapshot" => self.garden.snapshot(),
            "garden-phone" => {
                if a == true {
                    self.garden.start()?
                } else {
                    self.garden.close()
                }
            }
            "companion-focus" => {
                let out = self.companion.focus(&text(&a), &p, now())?;
                self.broadcast();
                out
            }
            "companion-buy" => {
                let out = self.companion.buy(&text(&a), now())?;
                self.broadcast();
                out
            }
            "companion-options" => {
                self.companion.prefs(&a)?;
                self.broadcast();
                self.companion.snapshot(now())
            }
            "companion-action" => {
                let kind = text(&a);
                if kind == "water" {
                    if !inbox && self.companion.water(now()) {
                        self.broadcast();
                    }
                } else if ["pat", "bag", "cookie", "care"].contains(&kind.as_str())
                    && s(&self.mail_view(), "pose") == "idle"
                    && s(&self.companion.data["focus"], "phase") != "running"
                {
                    self.companion.touch(&kind, now());
                    event(
                        "companion-command",
                        json!({"type":"action","kind":kind}),
                        "pet",
                    );
                    self.broadcast();
                }
                Value::Null
            }
            "read" => {
                self.post.mark(a.as_str(), None);
                self.broadcast();
                Value::Null
            }
            "read-all" => {
                if a.is_null() || (!inbox && a["revision"]==self.post.version) {
                    self.post.mark(None, None);
                } else {
                    let ids = a
                        .as_array()
                        .filter(|ids| ids.len() <= 200 && ids.iter().all(Value::is_string))
                        .ok_or("无效的已读消息列表")?;
                    self.post.mark_selected(None, Some(ids));
                }
                self.broadcast();
                Value::Null
            }
            "read-visible" => {
                let ids = a.as_array().map(|a| {
                    a.iter()
                        .filter(|v| v.is_string())
                        .take(100)
                        .cloned()
                        .collect::<Vec<_>>()
                });
                let count = if self.inbox_focused && self.inbox_visible && ids.is_some() {
                    self.post.mark(None, ids.as_deref())
                } else {
                    0
                };
                if count > 0 {
                    self.broadcast();
                }
                json!(count)
            }
            "preferences" => {
                if !a.is_object() {
                    return Ok(Some(Value::Null));
                }
                if [7, 30, 90].contains(&n(&a, "retentionDays"))
                    && a["retentionDays"] != self.post.data["preferences"]["retentionDays"]
                {
                    self.native(m,"preferences","dialog-confirm",json!({"title":"设置历史保留期","message":format!("启用 {} 天自动清理？",n(&a,"retentionDays")),"detail":"保存后会立即清理已过期的信使来信和已结束会话，不影响原始对话。"}));
                    return Ok(None);
                }
                if let Some(scale) = a["scale"].as_f64() {
                    self.resize(scale);
                }
                let mut prefs = a.clone();
                if cfg!(windows) {
                    prefs["notifications"] = json!(false);
                }
                self.apply_preferences(prefs)?;
                self.broadcast();
                self.snapshot()
            }
            "connection-check" => {
                self.detected=integrations::detected();
                self.sync_desktop_source();
                self.broadcast();
                let root = PathBuf::from(s(&self.usage_settings, "root"));
                json!({
                    "connection":read(&self.profile.join("connection.json")).as_ref()==Some(&self.connection),
                    "cli":account::find(&self.usage_settings).is_ok(),
                    "logs":(["sessions","archived_sessions"].iter().any(|d| root.join(d).read_dir().is_ok())),
                    "codex":self.bindings["codex"],
                    "claude":self.bindings["claude"],
                    "extras":self.tools,
                    "opencode":super::opencode::status(self.opencode_last)
                })
            }
            "usage-active" => {
                let active = self.inbox && a == true;
                if active != self.usage_active {
                    self.usage_active = active;
                    self.watch();
                    if active {
                        if !self.usage_busy || self.cancel.as_ref().is_some_and(|c| c.load(Ordering::Relaxed)) {
                            self.refresh(false);
                        }
                    } else {
                        self.usage_queued = false;
                        self.usage_force = false;
                    }
                }
                self.usage_value.clone()
            }
            "usage-snapshot" => self.usage_value.clone(),
            "usage-refresh" => {
                if s(&self.usage_settings,"mode")=="device"{self.dirty_tools.clear()}
                self.refresh(a == true)
            }
            "usage-binary" if a == "auto" => self.usage_change("binary",json!(""))?,
            "usage-mode" => self.usage_change("mode", a)?,
            "usage-timezone" => self.usage_change("timeZone", a)?,
            "usage-root" | "usage-binary" => {
                self.native(m,channel,"dialog-open",json!({"title":if channel=="usage-root"{"选择 Codex 数据目录（通常为 .codex）"}else if cfg!(target_os="macos"){"选择 Codex.app 或 codex 命令行程序"}else{"选择 Codex 可执行文件"},"properties":[if channel=="usage-root"{"openDirectory"}else{"openFile"}]}));
                return Ok(None);
            }
            "integration-setup"=>{
                let tool=s(&a,"tool");
                let enabled=a["enabled"].as_bool().ok_or("请选择接入方式")?;
                if tool=="cline"{
                    self.post.prefs(&json!({"clineUsage":enabled}),now())?;
                }else{
                    integrations::setup(tool,enabled,&self.exe,&self.profile.join("connection.json"))?;
                }
                self.tool_last.remove(tool);
                if !enabled {
                    for session in self.post.data["sessions"].as_object_mut().unwrap().values_mut(){
                        if s(session,"source")==tool{session["status"]=json!("ended")}
                    }
                    self.post.trim_sessions();
                    self.post.version+=1;
                    self.post.save()?;
                }
                self.sync_desktop_source();
                self.broadcast();
                self.tools[tool].clone()
            }
            "tool-notify"=>{
                let tool=a.as_str().filter(|s|matches!(*s,"aider"|"kiro"|"cline")).ok_or("未知工具")?;
                let cmd=integrations::notify_command(tool,&self.exe,&self.profile.join("connection.json"))?;
                effect("clipboard",json!({"text":cmd}),"pet");
                Value::Null
            }
            "opencode-setup" => {
                let version=a.as_str().ok_or("请选择插件版本")?;
                super::opencode::update(&self.profile,version)?;
                self.opencode_last=0;
                if version=="off" {
                    for session in self.post.data["sessions"].as_object_mut().unwrap().values_mut() {
                        if s(session,"source")=="opencode" {session["status"]=json!("ended");}
                    }
                    self.post.trim_sessions();
                    self.post.version+=1;
                    self.post.save()?;
                }
                self.sync_desktop_source();
                self.broadcast();
                super::opencode::status(0)
            }
            "terminal-setup" => {
                let cmd=super::terminal::setup(s(&a,"shell"),s(&a,"mode"),&self.exe,&self.profile)?;
                effect("clipboard",json!({"text":cmd}),"pet");
                json!(cmd)
            }
            "install-hooks" | "uninstall-hooks" | "codex-install" | "codex-uninstall" => {
                let codex = channel.starts_with("codex-");
                let out = hooks::update(
                    &if codex {
                        self.codex_file()
                    } else {
                        self.claude.clone()
                    },
                    codex,
                    channel == "install-hooks" || channel == "codex-install",
                    &self.exe,
                    &self.connection,
                    &self.profile.join("connection.json"),
                )?;
                self.sync_desktop_source();
                self.broadcast();
                out
            }
            "privacy-action" => {
                let action = text(&a);
                match action.as_str() {
                    action if action.starts_with("cache/") => {
                        let tool=&action[6..];
                        if !tool_usage::CACHE_TOOLS.contains(&tool){return Err("未知缓存来源".into())}
                        self.native(m,action,"dialog-confirm",json!({"title":"清理用量缓存",
                            "message":format!("清理 {} 的本地统计缓存？",integrations::label(tool)),
                            "detail":"保留工具的原始日志、信件和存档。下次统计时将重建缓存。"}));
                        return Ok(None)
                    }
                    "revokePhone" => {
                        self.garden.close();
                        self.broadcast();
                        json!({"ok":true})
                    }
                    "openData" => {
                        self.native(m, "open-data", "open-path", json!({"path":self.profile}));
                        return Ok(None);
                    }
                    "clearMail" | "clearSummaries" | "clearFocus" => {
                        self.native(m,&action,"dialog-confirm",json!({"title":"清理本机记录","message":match action.as_str(){"clearMail"=>"清空信使的来信与会话记录？","clearFocus"=>"清除本机专注历史？当前计时和已获得的孢子会保留。",_=>"清除信使所有已保存的回复摘要？"},"detail":"仅处理信使自己的本机记录，不会删除原始对话。此操作不可撤销。"}));
                        return Ok(None);
                    }
                    _ => Value::Null,
                }
            }
            "demo" => {
                let id = format!("demo-{}", now());
                self.receive(&json!({"session_id":id,"cwd":if cfg!(windows){"D:\\演示项目"}else{"/演示项目"},"demo":true,"hook_event_name":"UserPromptSubmit"}))?;
                let mut input = json!({"session_id":id});
                match text(&a).as_str() {
                    "waiting" => {
                        input["hook_event_name"] = json!("Notification");
                        input["notification_type"] = json!("permission_prompt");
                        input["message"] = json!("演示：Claude 想运行测试，请回终端确认。");
                    }
                    "error" => {
                        input["hook_event_name"] = json!("StopFailure");
                        input["error"] = json!("演示：接口暂时不可用，请回终端查看。");
                    }
                    _ => {
                        input["hook_event_name"] = json!("Stop");
                        input["last_assistant_message"] =
                            json!("这是一封演示信。真实接入后，这里会显示 Claude 的本轮回复摘要。");
                    }
                }
                self.receive(&input)?;
                Value::Null
            }
            "folder" | "resume" | "open-session" => {
                let note = self.post.data["letters"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|v| v["id"] == a)
                    .cloned();
                if let Some(note) = note.filter(|v| !b(v, "demo")) {
                    if s(&note,"source")=="terminal" {return Ok(Some(Value::Null));}
                    if channel!="folder" && !matches!(s(&note,"source"),"claude"|"codex"|"opencode"){
                        return Err("请回到原工具继续会话".into())
                    }
                    if channel == "folder" {
                        let path = PathBuf::from(s(&note, "cwd"));
                        if !s(&note, "cwd").is_empty() && path.exists() {
                            self.native(m, "forward", "open-path", json!({"path":path}));
                            return Ok(None);
                        }
                    } else {
                        let native = if !s(&note, "nativeSessionId").is_empty() {
                            s(&note, "nativeSessionId")
                        } else {
                            s(&note, "sessionId")
                                .strip_prefix("codex:")
                                .unwrap_or(s(&note, "sessionId"))
                        };
                        if native.is_empty() || native.len()>160
                            || !native
                                .bytes()
                                .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b))
                        {
                            return Err("会话标识格式不支持复制恢复命令".into());
                        }
                        if channel=="open-session" {
                            let url=match s(&note,"source") {
                                "codex" if uuid::Uuid::parse_str(native).is_ok()=>format!("codex://threads/{native}"),
                                "opencode" if native.starts_with("ses_")=>format!("opencode://session/{native}"),
                                _=>return Err("请使用复制继续命令".into()),
                            };
                            self.native(m,"forward","open-session",json!({"url":url}));
                            return Ok(None);
                        }
                        let quote = |s: &str| {
                            if cfg!(windows) {
                                format!("'{}'", s.replace('\'', "''"))
                            } else {
                                format!("'{}'", s.replace('\'', "'\\''"))
                            }
                        };
                        let prefix = if s(&note, "cwd").is_empty() {
                            String::new()
                        } else {
                            format!(
                                "cd {}{}",
                                quote(s(&note, "cwd")),
                                if cfg!(windows) { "; " } else { " && " }
                            )
                        };
                        effect(
                            "clipboard",
                            json!({"text":format!("{prefix}{}{native}",if s(&note,"source")=="codex"{"codex resume "}else if s(&note,"source")=="opencode"{"opencode --session "}else{"claude --resume "})}),
                            "pet",
                        );
                    }
                }
                Value::Null
            }
            _ => {
                if s(m, "mode") == "send" {
                    Value::Null
                } else {
                    return Err("不支持的操作。".into());
                }
            }
        };
        Ok(Some(value))
    }
    fn native_reply(&mut self, m: &Value) {
        let Some((mut original, kind)) = m["id"].as_u64().and_then(|id| self.pending.remove(&id))
        else {
            return;
        };
        if m.get("error").is_some() {
            Self::reply(&original, Err(text(&m["error"])));
            return;
        }
        if kind=="import" && !b(&m["value"],"canceled"){
            let path=PathBuf::from(m["value"]["filePaths"][0].as_str().unwrap_or(""));
            match portable::read_portable(&path){
                Err(e)=>Self::reply(&original,Err(e)),
                Ok(data)=>{
                    let detail=format!("将替换当前小镇、盆栽与孢子余额（{} → {}）。导入前会自动备份当前进度。来信与账号设置保持不变。",self.companion.data["leaves"],data["leaves"]);
                    original["validated"]=data;
                    self.native(&original,"confirm-import","dialog-confirm",json!({"title":"导入小镇存档","message":"确定恢复这份存档吗？","detail":detail}));
                }
            }
            return
        }
        let result = (|| -> Result<Value, String> {
            let value = &m["value"];
            match kind.as_str() {
                "usage-root" | "usage-binary" => {
                    if !b(value, "canceled") {
                        if let Some(path) = value["filePaths"][0].as_str() {
                            let absolute = std::path::absolute(path).map_err(|e| e.to_string())?;
                            return self.usage_change(
                                if kind == "usage-root" {
                                    "root"
                                } else {
                                    "binary"
                                },
                                json!(absolute),
                            );
                        }
                    }
                    Ok(self.usage_value.clone())
                }
                "preferences" => {
                    if value["response"].as_i64() != Some(0) {
                        if let Some(p) = original["args"][0].as_object_mut() {
                            p.remove("retentionDays");
                        }
                    }
                    let mut prefs = original["args"][0].clone();
                    if cfg!(windows) && prefs.is_object() {
                        prefs["notifications"] = json!(false);
                    }
                    if let Some(scale) = prefs["scale"].as_f64() {
                        self.resize(scale);
                    }
                    self.apply_preferences(prefs)?;
                    self.broadcast();
                    Ok(self.snapshot())
                }
                action if action.starts_with("cache/") => {
                    if value["response"]!=0{return Ok(json!({"canceled":true}))}
                    let tool=&action[6..];
                    if !tool_usage::CACHE_TOOLS.contains(&tool){return Err("未知缓存来源".into())}
                    let mut memory=self.scanner.try_lock().map_err(|_|"统计进行中，请稍后重试")?;
                    let path=self.profile.join(format!("{tool}-usage-cache.json"));
                    match std::fs::remove_file(path) {
                        Err(e) if e.kind()!=std::io::ErrorKind::NotFound=>return Err(e.to_string()),
                        _=>{}
                    }
                    memory.clear(tool);
                    Ok(json!({"ok":true}))
                }
                "clearMail" | "clearFocus" | "clearSummaries" => {
                    if value["response"].as_i64() != Some(0) {
                        return Ok(json!({"canceled":true}));
                    }
                    match kind.as_str() {
                        "clearMail" => {
                            self.post.data["letters"] = json!([]);
                            self.post.data["sessions"] = json!({});
                            self.post.save()?;
                        }
                        "clearFocus" => {
                            self.companion.data["history"] = json!([]);
                            self.companion.save()?;
                        }
                        _ => {
                            for n in self.post.data["letters"].as_array_mut().unwrap() {
                                n["body"] = json!("");
                            }
                            self.post.save()?;
                        }
                    }
                    self.post.version+=1;
                    self.broadcast();
                    Ok(json!({"ok":true}))
                }
                "export" if !b(value,"canceled")=>{
                    let dir=PathBuf::from(value["filePaths"][0].as_str().ok_or("请选择目录")?);
                    let path=portable::export(&dir,&self.companion.data)?;
                    Ok(json!({"ok":true,"path":path}))
                }
                "confirm-import"=>{
                    if value["response"]!=0{return Ok(json!({"canceled":true}))}
                    let backup=portable::export(&self.profile.join("town-backups"),&self.companion.data)?;
                    let previous=self.companion.data.clone();
                    portable::apply(&mut self.companion.data,&original["validated"]);
                    if let Err(e)=self.companion.save(){self.companion.data=previous;return Err(e)}
                    self.revision+=1;
                    self.panel_open=false;
                    self.restore_position();
                    effect("reload-pet",json!({}),"pet");
                    self.broadcast();
                    Ok(json!({"ok":true,"backup":backup}))
                }
                "open-data" => Ok(json!({"ok":true})),
                _ => Ok(value.clone()),
            }
        })();
        Self::reply(&original, result);
    }
    fn message(&mut self, m: Value) -> bool {
        match s(&m, "type") {
            "shutdown" => return false,
            "weather-result" => {
                if self.weather.receive(&m){ self.broadcast(); }
            }
            "town-key" => {
                let town=&self.companion.data["town"];
                if self.can_auto_dock() && !b(town,"paused") {
                    self.work_keys += n(&m,"count").clamp(1,64) as u64;
                }
                if n(town,"mode")>0 && !b(town,"paused"){event("town",json!(n(&m,"count").clamp(1,64)),"pet");}
            },
            "request" => {
                let result = self.request(&m);
                match result {
                    Ok(Some(v)) => Self::reply(&m, Ok(v)),
                    Ok(None) => {}
                    Err(e) => Self::reply(&m, Err(e)),
                }
            }
            "native-reply" => self.native_reply(&m),
            "garden-command" => event("garden-control", m["value"].clone(), "pet"),
            "hook-event" => {
                let result = self.receive(&m["value"]);
                if let Some(reply) = self.hook_replies.lock().unwrap().remove(s(&m, "id")) {
                    let _ = reply.send(if result.is_ok() { 200 } else { 400 });
                }
            }
            "closed" if s(&m, "window") == "inbox" => {
                self.inbox = false;
                self.usage_active = false;
                self.usage_value=self.empty_usage();
                if !self.desktop.busy&&!self.local_busy&&!self.usage_busy{self.trim_scanner()}
                self.inbox_visible = false;
                self.inbox_focused = false;
                self.watch();
                self.usage_generation += 1;
                self.usage_queued = false;
                if let Some(cancel) = &self.cancel {
                    cancel.store(true, Ordering::Relaxed);
                }
            }
            "desktop-usage" => {
                self.desktop.busy = false;
                if m["generation"] == self.desktop.generation {
                    self.set_desktop_today(&m["today"]);
                }
                if !self.inbox && !self.usage_busy && !self.local_busy { self.trim_scanner(); }
            }
            "usage-dirty" => {
                self.dirty_tools.insert(s(&m,"tool").into());
                if self.desktop.source.is_some() {
                    self.desktop.due = self.desktop.due.min(now() + 4000);
                }
                if self.usage_active && s(&self.usage_settings, "mode") == "device" {
                    self.dirty = Some(Instant::now() + Duration::from_millis(1200));
                }
            }
            "auto-quiet" => {
                self.auto_quiet=b(&m,"enabled");self.next_inbox_update=0;
                if !self.auto_quiet { self.recap(); }
            }
            "local-today"=>{
                self.local_busy=false;
                if self.inbox && m["generation"]==self.usage_generation && m["stamp"]==self.usage_value["scannedAt"] && !self.usage_busy{
                    let mut out=self.usage_value.clone();
                    let local=&m["local"];
                    out["localToday"]=if local["date"]==out["todayDate"] && n(local,"records")>0{
                        json!({"total":local["total"],"at":now()})
                    }else{Value::Null};
                    self.usage_publish(out);
                }else{self.last_local=0}
                if !self.inbox&&!self.desktop.busy&&!self.usage_busy&&!self.local_busy{self.trim_scanner()}
            }
            "usage-scan-progress"
                if self.inbox && self.usage_busy
                    && m["generation"].as_u64() == Some(self.usage_generation)
                    && s(&self.usage_value, "mode") == "device" =>
            {
                let mut next = self.usage_value.clone();
                next["scanProgress"] = m["progress"].clone();
                self.usage_publish(next);
            }
            "usage-stage" if self.inbox && self.usage_busy && m["generation"].as_u64()==Some(self.usage_generation) => {
                let mut next=self.usage_value.clone();
                next["stage"]=m["stage"].clone();self.usage_publish(next);
            }
            "usage-result" => {
                self.usage_busy = false;
                self.cancel = None;
                if m["generation"].as_u64() == Some(self.usage_generation) && self.inbox {
                    if let Some(error) = m.get("error") {
                        let out = if s(&self.usage_settings, "mode") == "account" {
                            self.empty_usage()
                        } else {
                            self.usage_value.clone()
                        };
                        self.usage_publish(merge(
                            out,
                            &json!({"status":"error","busy":false,"error":error,"stage":self.usage_value["stage"],"elapsedMs":now()-self.last_usage}),
                        ));
                    } else {
                        if s(&m["value"], "mode") == "device" && self.desktop.source.is_some() && m["meterGeneration"]==self.desktop.generation {
                            self.set_desktop_today(&tool_usage::meter(&m["value"]));
                            if !self.desktop.busy && self.dirty_tools.is_empty() {
                                self.desktop.due = now() + 300000;
                            }
                        }
                        self.usage_publish(merge(
                            m["value"].clone(),
                            &json!({"root":m["value"].get("root").unwrap_or(&self.usage_settings["root"]),"elapsedMs":now()-self.last_usage}),
                        ));
                    }
                }
                if !self.inbox&&!self.desktop.busy&&!self.usage_busy&&!self.local_busy{self.trim_scanner()}
                if !self.usage_queued{self.local_today()}
                if self.usage_queued && self.inbox {
                    let force = self.usage_force;
                    self.usage_force = false;
                    self.usage_queued = false;
                    self.refresh(force);
                }
            }
            "display-change" => {
                if let Some(areas)=m["areas"].as_array().filter(|a|!a.is_empty()){
                    self.primary=m["primary"].clone();
                    self.displays=areas.clone();
                    if self.drag.is_none() && !self.displays.contains(&self.area) {
                        self.area=self.primary.clone();
                        self.fit_town(self.post.data["preferences"]["scale"].as_f64().unwrap_or(1.), self.panel_open);
                    }
                }
            }
            "native-state" => {
                if s(&m, "window") == "pet" {
                    if m["bounds"].is_object() {
                        self.bounds = m["bounds"].clone();
                    }
                    if m["workArea"].is_object() && self.area!=m["workArea"] {
                        self.area=m["workArea"].clone();
                        if self.drag.is_none(){self.fit_town(self.post.data["preferences"]["scale"].as_f64().unwrap_or(1.),self.panel_open);}
                    }
                    if m["cursor"].is_object() {
                        if self.can_auto_dock() {
                            let delta = |axis: &str| m["cursor"][axis].as_f64().unwrap_or(0.)
                                - self.cursor[axis].as_f64().unwrap_or(0.);
                            self.work_distance += delta("x").hypot(delta("y")).min(100.);
                        }
                        self.cursor = m["cursor"].clone();
                        if self.drag.is_none() {
                            let x = self.cursor["x"].as_f64().unwrap_or(0.)
                                - self.bounds["x"].as_f64().unwrap_or(0.);
                            let y = self.cursor["y"].as_f64().unwrap_or(0.)
                                - self.bounds["y"].as_f64().unwrap_or(0.);
                            let w = self.bounds["width"].as_f64().unwrap_or(760.);
                            let h = self.bounds["height"].as_f64().unwrap_or(300.);
                            let inside = x >= 0. && y >= 0. && x < w && y < h;
                            if inside || self.inside {
                                event(
                                    "pet-pointer",
                                    json!({"inside":inside,"x":x*1520./w,"y":y*600./h}),
                                    "pet",
                                );
                            }
                            self.inside = inside;
                        }
                    }
                } else if s(&m, "window") == "inbox" {
                    self.inbox_focused = b(&m, "focused");
                    self.inbox_visible = b(&m, "visible");
                }
            }
            "tray-event" => self.show_inbox(),
            "menu" => {
                let id = s(&m, "id");
                match id {
                    "menu.meeting"=>self.set_meeting(!self.meeting),
                    "menu.town" => event("town",json!("menu"),"pet"),
                    "menu.0" => self.show_inbox(),
                    "menu.notification-test" => effect(
                        "notification",
                        json!({"id":format!("notification-{}",now()%2147483647),"title":"蘑菇信使 · 通知测试","body":"点击这条测试通知，应打开当前版本的收件箱。此测试不会创建来信或调用模型。","silent":true}),
                        "pet",
                    ),
                    "menu.mute" => {
                        if b(&self.post.data["preferences"], "sound")
                            
                        {
                            self.audio_restore = Some(
                                json!({"sound":self.post.data["preferences"]["sound"],"voice":self.post.data["preferences"]["voice"]}),
                            );
                            let _ = self
                                .post
                                .prefs(&json!({"sound":false,"voice":false}), now());
                        } else {
                            let restore = self
                                .audio_restore
                                .take()
                                .unwrap_or_else(|| json!({"sound":true,"voice":false}));
                            let _ = self.post.prefs(&restore, now());
                        }
                        self.broadcast();
                    }
                    "menu.garden" => self.navigate_inbox("garden"),
                    "menu.studio" => self.navigate_inbox("studio"),
                    "menu.settings" => self.navigate_inbox("settings"),
                    "menu.tokens" => self.navigate_inbox("tokens"),
                    "menu.privacy" => self.navigate_inbox("privacy"),
                    "menu.companion" => self.navigate_inbox("companion"),
                    "menu.1" => {
                        self.garden_start("water");
                    }
                    "menu.coffee" => {
                        self.garden_start("coffee");
                    }
                    "menu.2" => event("garden-control", json!({"type":"stop"}), "pet"),
                    "menu.3" => {
                        self.post.mark(None, None);
                        self.broadcast();
                    }
                    "menu.7" if cfg!(windows) => {}
                    "menu.5" | "menu.6" | "menu.7" | "menu.8" | "menu.autoDock" => {
                        let key = match id {
                            "menu.5" => "sound",
                            "menu.6" => "voice",
                            "menu.7" => "notifications",
                            "menu.autoDock" => self.dock_key(),
                            _ => "idleMotion",
                        };
                        let mut p = json!({});
                        p[key] = json!(!b(&self.post.data["preferences"], key));
                        let _ = self.post.prefs(&p, now());
                        self.broadcast();
                    }
                    "menu.10" => {
                        self.resize(1.);
                        self.broadcast();
                    }
                    "menu.11" => {
                        self.area=self.primary.clone();
                        self.home();
                        self.remember_position();
                    },
                    "menu.13" => {
                        effect("exit", json!({}), "pet");
                        return false;
                    }
                    _ => {
                        if let Some(i) = id
                            .strip_prefix("menu.9.")
                            .and_then(|v| v.parse::<usize>().ok())
                        {
                            if let Some(scale) = [0.8, 1., 1.2, 1.4].get(i) {
                                self.resize(*scale);
                                self.broadcast();
                            }
                        }
                    }
                }
            }
            _ => {}
        }
        true
    }
    fn tick(&mut self, heartbeat: bool) {
        self.garden.tick();
        if let Some((start, from, to)) = self.glide {
            let t = (start.elapsed().as_secs_f64()/0.48).min(1.);
            let x = from + (to - from) * t*t*(3.-2.*t);
            self.position(x.round(), self.bounds["y"].as_f64().unwrap_or(0.));
            if t >= 1. {
                self.glide = None;
                if self.edge != 0 { event("pet-edge", json!(self.edge), "pet"); }
            }
        }
        if let Some(origin) = self.drag.clone() {
            let x = origin["bounds"]["x"].as_f64().unwrap_or(0.)
                + self.cursor["x"].as_f64().unwrap_or(0.)
                - origin["cursor"]["x"].as_f64().unwrap_or(0.);
            let y = origin["bounds"]["y"].as_f64().unwrap_or(0.)
                + self.cursor["y"].as_f64().unwrap_or(0.)
                - origin["cursor"]["y"].as_f64().unwrap_or(0.);
            if self.bounds["x"].as_f64()!=Some(x.round()) || self.bounds["y"].as_f64()!=Some(y.round()) {self.position(x.round(), y.round());}
        }
        if self.dirty.map(|at| Instant::now() >= at).unwrap_or(false) {
            self.dirty = None;
            self.refresh(false);
        }
        if !heartbeat {
            return;
        }
        self.desktop_tick();
        self.weather.refresh(&self.tx);
        // Only an activity flag is sent. No history of keys or cursor paths is kept.
        if self.can_auto_dock() && (self.work_keys >= 2 || self.work_distance >= 120.) {
            event("pet-activity", json!(true), "pet");
        }
        self.work_keys = 0;
        self.work_distance = 0.;
        if now() - self.last_wait_reconcile > 3000 {
            self.last_wait_reconcile = now();
            let sessions: Vec<_> = self.post.data["sessions"]
                .as_object()
                .unwrap()
                .values()
                .filter(|v| {
                    s(v, "status") == "waiting"
                        && s(v, "source") == "claude"
                        && s(&v["waitingTool"], "name") == "AskUserQuestion"
                })
                .cloned()
                .collect();
            let mut changed = false;
            if !sessions.is_empty() {
                for i in 0..sessions.len().min(4) {
                    let session = &sessions[(self.wait_cursor + i) % sessions.len()];
                    if !waiting::resolved_question(
                        self.claude.parent().unwrap_or(&self.profile),
                        session,
                    ) {
                        continue;
                    }
                    let sid = s(session, "id");
                    let current = &mut self.post.data["sessions"][sid];
                    current["status"] = json!("idle");
                    current["roundEnded"] = json!(true);
                    current.as_object_mut().unwrap().remove("waitingTool");
                    if b(&self.post.data["preferences"], "autoRead") {
                        for note in self.post.data["letters"].as_array_mut().unwrap() {
                            if s(note, "sessionId") == sid
                                && n(note, "round") == n(session, "round")
                                && s(note, "kind") == "waiting"
                            {
                                note["read"] = json!(true);
                            }
                        }
                    }
                    changed = true;
                }
                self.wait_cursor = (self.wait_cursor + 4) % sessions.len();
            }
            if changed {
                self.post.version += 1;
                let _ = self.post.save();
                self.broadcast();
            }
        }
        if self.backup_day!=date(now()) {self.backup()}
        if now()-self.last_local>=30000{self.local_today()}
        let mut changed=false;
        if let Some(kind) = self.companion.tick(now()) {
            changed=true;
            let message = if kind == "complete" {
                "专注完成啦，站起来喝口水吧。"
            } else {
                "休息结束，准备好再开始下一轮吧。"
            };
            let note = json!({"id":id(),"project":"专注陪伴","title":message,"body":"","kind":"focus","source":"focus"});
            let decision = self
                .policy
                .decide(&note, &self.post.data["preferences"], now());
            event(
                "companion-command",
                json!({"type":"notice","message":message,"action":if kind=="complete"{"stretch"}else{"nod"},"silenced":self.meeting||self.auto_quiet||b(&decision,"silent")}),
                "pet",
            );
            if !self.meeting && !self.auto_quiet && b(&self.post.data["preferences"], "notifications") && b(&decision, "system") {
                effect(
                    "notification",
                    json!({"title":"蘑菇信使 · 专注陪伴","body":message}),
                    "pet",
                );
            }
        }
        if now() - self.last_prune > 3600000 {
            self.last_prune = now();
            if self.post.prune(now()) {
                changed=true;self.post.version+=1;let _ = self.post.save();
            }
        }
        if changed {self.broadcast();}
        else if self.inbox_visible && now()>=self.next_inbox_update {
            self.next_inbox_update=now()+30000;
            event("state",self.snapshot(),"inbox");
        }
        if self.usage_active && self.inbox_visible
            && now() - self.last_usage
                >= if s(&self.usage_settings, "mode") == "account" {
                    300000
                } else {
                    30000
                }
        {
            self.refresh(false);
        }
    }
}
pub fn run() -> Result<(), String> {
    let profile = std::env::var_os("MUSHROOM_PROFILE")
        .map(PathBuf::from)
        .ok_or("缺少本机数据目录。")?;
    let (tx, rx) = mpsc::channel();
    let mut service = Service::new(profile, tx.clone())?;
    let server = Arc::new(
        tiny_http::Server::http(("127.0.0.1", n(&service.connection, "port") as u16))
            .map_err(|_| "通知端口被占用，请先退出其他信使实例。")?,
    );
    write(
        &service.profile.join("connection.json"),
        &service.connection,
    )?;
    let running = Arc::new(AtomicBool::new(true));
    let thread_server = server.clone();
    let live = running.clone();
    let token = s(&service.connection, "token").to_string();
    super::pulses::start(tx.clone());
    let hook_tx = tx.clone();
    let acknowledgements = service.hook_replies.clone();
    std::thread::spawn(move || {
        while live.load(Ordering::Relaxed) {
            if let Ok(Some(mut req)) = thread_server.recv_timeout(Duration::from_millis(200)) {
                let tx = hook_tx.clone();
                let token = token.clone();
                let acknowledgements = acknowledgements.clone();
                std::thread::spawn(move || {
                    let code = if super::garden::header(&req, "authorization")
                        != format!("Bearer {token}")
                    {
                        403
                    } else if req.method().as_str() != "POST" || req.url() != "/hook" {
                        404
                    } else {
                        let mut bytes = Vec::new();
                        if req
                            .as_reader()
                            .take(1048577)
                            .read_to_end(&mut bytes)
                            .is_err()
                            || bytes.len() > 1048576
                        {
                            400
                        } else {
                            match serde_json::from_slice::<Value>(&bytes) {
                                Ok(v) if v.is_object() && !text(&v["session_id"]).is_empty() => {
                                    let event_id = id();
                                    let (done, result) = mpsc::channel();
                                    acknowledgements
                                        .lock()
                                        .unwrap()
                                        .insert(event_id.clone(), done);
                                    let _ = tx
                                        .send(json!({"type":"hook-event","value":v,"id":event_id}));
                                    let code = result
                                        .recv_timeout(Duration::from_millis(2500))
                                        .unwrap_or(503);
                                    acknowledgements.lock().unwrap().remove(&event_id);
                                    code
                                }
                                _ => 400,
                            }
                        }
                    };
                    super::garden::respond(req, code, b"{}".to_vec(), "application/json", false);
                });
            }
        }
    });
    let input_tx = tx.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(std::io::stdin())
            .lines()
            .map_while(Result::ok)
        {
            if line.len() <= 2 * 1024 * 1024 {
                if let Ok(v) = serde_json::from_str(&line) {
                    if input_tx.send(v).is_err() {
                        return;
                    }
                }
            }
        }
        let _ = input_tx.send(json!({"type":"shutdown"}));
    });
    effect(
        "load",
        json!({"width":service.bounds["width"],"height":service.bounds["height"]}),
        "pet",
    );
    effect("top", json!({"value":true}), "pet");
    if cfg!(target_os = "macos") {
        effect("all-workspaces", json!({"value":true}), "pet");
    }
    service.restore_position();
    effect("show", json!({"focus":false}), "pet");
    effect("ignore", json!({"value":true}), "pet");
    service.broadcast();
    send(json!({"type":"ready"}));
    let mut last = Instant::now();
    loop {
        match rx.recv_timeout(Duration::from_millis(if service.drag.is_some() || service.glide.is_some() {16} else {100})) {
            Ok(message) => {
                if !service.message(message) {
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(_) => {}
        }
        let heartbeat = last.elapsed() >= Duration::from_secs(1);
        if heartbeat {
            last = Instant::now();
        }
        service.tick(heartbeat);
    }
    running.store(false, Ordering::Relaxed);
    server.unblock();
    if let Some(cancel) = service.cancel.take() {
        cancel.store(true, Ordering::Relaxed);
    }
    service.garden.close();
    service.inbox = false;
    service.usage_queued = false;
    service.watcher = None;
    let until = Instant::now() + Duration::from_millis(850);
    while (service.usage_busy || service.desktop.busy) && Instant::now() < until {
        if let Ok(message) = rx.recv_timeout(Duration::from_millis(25)) {
            if s(&message, "type") == "desktop-usage" {
                service.desktop.busy = false;
            } else if s(&message, "type") == "usage-result" {
                service.message(message);
            }
        }
    }
    Ok(())
}
