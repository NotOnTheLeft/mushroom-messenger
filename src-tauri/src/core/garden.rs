use super::models::*;
use rand::Rng;
use rcgen::{
    BasicConstraints, CertificateParams, DnType, ExtendedKeyUsagePurpose, IsCa, Issuer, KeyPair,
    KeyUsagePurpose, PublicKeyData,
};
use rsa::pkcs8::EncodePrivateKey;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::Read,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tiny_http::{Header, Request, Response, Server, SslConfig, StatusCode};
use x509_parser::prelude::FromDer;
pub fn token() -> String {
    use rand::RngCore;
    let mut v = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut v);
    v.iter().map(|b| format!("{b:02x}")).collect()
}
pub fn ordered_addresses(entries: &[(String, String)], preferred: Option<&str>) -> Vec<String> {
    let mut scored: Vec<_> = entries
        .iter()
        .filter_map(|(name, value)| {
            let ip = value.parse::<std::net::Ipv4Addr>().ok()?;
            if ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() || ip.is_broadcast() {
                return None;
            }
            let name = name.to_lowercase();
            let virtual_link = [
                "vethernet",
                "wsl",
                "hyper-v",
                "vmware",
                "virtualbox",
                "vbox",
                "docker",
                "bridge",
                "utun",
                "wireguard",
                "tailscale",
                "zerotier",
                "vpn",
            ]
            .iter()
            .any(|v| name.contains(*v));
            let physical = ["wlan", "wi-fi", "wifi", "ethernet"]
                .iter()
                .any(|v| name.contains(*v))
                || name.starts_with("en")
                || name.starts_with("eth")
                || name.starts_with("wl");
            let score: u16 = (if virtual_link { 1000 } else { 0 })
                + (if ip.is_link_local() { 500 } else { 0 })
                + (if preferred == Some(value.as_str()) {
                    0
                } else {
                    100
                })
                + (if physical { 0 } else { 10 });
            Some((score, ip))
        })
        .collect();
    scored.sort();
    let mut seen = std::collections::HashSet::new();
    scored
        .into_iter()
        .filter_map(|(_, ip)| {
            if seen.insert(ip) {
                Some(ip.to_string())
            } else {
                None
            }
        })
        .collect()
}
pub fn addresses() -> Vec<String> {
    // UDP connect selects the active IPv4 route locally; no datagram is sent.
    let preferred = std::net::UdpSocket::bind("0.0.0.0:0")
        .and_then(|socket| {
            socket.connect("1.1.1.1:9")?;
            socket.local_addr()
        })
        .ok()
        .map(|address| address.ip().to_string());
    let entries: Vec<_> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|a| match a.ip() {
            std::net::IpAddr::V4(ip) => Some((a.name, ip.to_string())),
            _ => None,
        })
        .collect();
    ordered_addresses(&entries, preferred.as_deref())
}
pub struct Tls {
    pub cert: Vec<u8>,
    pub key: Vec<u8>,
    pub der: Vec<u8>,
    pub name: String,
}
pub fn tls(dir: &Path, ips: &[String]) -> Result<Tls, String> {
    let ca_path = dir.join("garden-ca.pem");
    let key_path = dir.join("garden-ca-key.pem");
    let load = (|| -> Option<(String, KeyPair, Vec<u8>, String)> {
        let ca = std::fs::read_to_string(&ca_path).ok()?;
        let key = KeyPair::from_pem(&std::fs::read_to_string(&key_path).ok()?).ok()?;
        let (_, pem) = x509_parser::pem::parse_x509_pem(ca.as_bytes()).ok()?;
        let (_, cert) = x509_parser::certificate::X509Certificate::from_der(&pem.contents).ok()?;
        if cert.validity().not_after.timestamp() < now() / 1000 + 366 * 86400
            || cert.public_key().raw != key.subject_public_key_info().as_slice()
        {
            return None;
        }
        let name = cert
            .subject()
            .iter_common_name()
            .next()?
            .as_str()
            .ok()?
            .to_string();
        Some((ca, key, pem.contents, name))
    })();
    let (ca, ca_key, der, name) = if let Some(v) = load {
        v
    } else {
        // Retain RSA CA compatibility with the previous Node release so that
        // both upgrade and rollback can reuse the phone's trusted root.
        let rsa_key =
            <rsa::PrivateKey as rsa::Generate>::try_generate().map_err(|e| e.to_string())?;
        let pem = rsa_key
            .to_pkcs8_pem(rsa::pkcs8::LineEnding::LF)
            .map_err(|e| e.to_string())?;
        let key = KeyPair::from_pem(&pem).map_err(|e| e.to_string())?;
        let name = format!("Mushroom Messenger Local {}", &token()[..6]);
        let mut params = CertificateParams::new(Vec::<String>::new()).map_err(|e| e.to_string())?;
        params
            .distinguished_name
            .push(DnType::CommonName, name.clone());
        params.is_ca = IsCa::Ca(BasicConstraints::Unconstrained);
        params.key_usages = vec![KeyUsagePurpose::KeyCertSign, KeyUsagePurpose::CrlSign];
        params.not_before = time::OffsetDateTime::now_utc() - time::Duration::days(1);
        params.not_after = time::OffsetDateTime::now_utc() + time::Duration::days(3650);
        let cert = params.self_signed(&key).map_err(|e| e.to_string())?;
        let ca = cert.pem();
        let der = cert.der().to_vec();
        write_bytes(&ca_path, ca.as_bytes())?;
        write_bytes(&key_path, key.serialize_pem().as_bytes())?;
        (ca, key, der, name)
    };
    let issuer = Issuer::from_ca_cert_pem(&ca, ca_key).map_err(|e| e.to_string())?;
    let key = KeyPair::generate().map_err(|e| e.to_string())?;
    let mut names = vec!["localhost".into(), "127.0.0.1".into()];
    names.extend_from_slice(ips);
    names.sort();
    names.dedup();
    let mut params = CertificateParams::new(names).map_err(|e| e.to_string())?;
    params
        .distinguished_name
        .push(DnType::CommonName, "Mushroom Messenger Watering");
    params.not_before = time::OffsetDateTime::now_utc() - time::Duration::days(1);
    params.not_after = time::OffsetDateTime::now_utc() + time::Duration::days(365);
    params.key_usages = vec![
        KeyUsagePurpose::DigitalSignature,
        KeyUsagePurpose::KeyEncipherment,
    ];
    params.extended_key_usages = vec![ExtendedKeyUsagePurpose::ServerAuth];
    params.use_authority_key_identifier_extension = true;
    let cert = params.signed_by(&key, &issuer).map_err(|e| e.to_string())?;
    Ok(Tls {
        cert: cert.pem().into_bytes(),
        key: key.serialize_pem().into_bytes(),
        der,
        name,
    })
}
pub fn header(req: &Request, key: &str) -> String {
    req.headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(key))
        .map(|h| h.value.to_string())
        .unwrap_or_default()
}
pub fn respond(req: Request, code: u16, bytes: Vec<u8>, mime: &str, certificate: bool) {
    let mut response = Response::from_data(bytes).with_status_code(StatusCode(code));
    for (k,v)in [("Content-Type",mime),("Cache-Control","no-store"),("X-Content-Type-Options","nosniff"),("Referrer-Policy","no-referrer"),("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'"),("Permissions-Policy","gyroscope=(self), accelerometer=(self)")]{if let Ok(h)=Header::from_bytes(k,v){response.add_header(h);}}
    if certificate {
        response.add_header(
            Header::from_bytes(
                "Content-Disposition",
                "attachment; filename=\"MushroomMessenger-Local.cer\"",
            )
            .unwrap(),
        );
    }
    let _ = req.respond(response);
}
fn end(req: Request, code: u16, value: Value) {
    respond(
        req,
        code,
        value.to_string().into_bytes(),
        "application/json",
        false,
    )
}
#[derive(Clone)]
struct Session {
    token: String,
    expires: i64,
}
pub struct Scene {
    pub running: bool,
    pin: String,
    expires: i64,
    session: Option<Session>,
    pub value: Value,
    last_flow: i64,
    attempts: HashMap<String, (i64, u32)>,
}
pub struct Garden {
    pub shared: Arc<Mutex<Scene>>,
    servers: Vec<Arc<Server>>,
    threads: Vec<thread::JoinHandle<()>>,
    stop: Arc<AtomicBool>,
    pub ips: Vec<String>,
    pub name: String,
    der: Vec<u8>,
    root: PathBuf,
    tx: mpsc::Sender<Value>,
    ports: (u16, u16),
}
impl Garden {
    pub fn new(root: PathBuf, tx: mpsc::Sender<Value>) -> Self {
        Self {
            shared: Arc::new(Mutex::new(Scene {
                running: false,
                pin: String::new(),
                expires: 0,
                session: None,
                value: json!({"available":true,"phase":"off","total":0}),
                last_flow: 0,
                attempts: HashMap::new(),
            })),
            servers: vec![],
            threads: vec![],
            stop: Arc::new(AtomicBool::new(false)),
            ips: vec![],
            name: String::new(),
            der: vec![],
            root,
            tx,
            ports: (0, 0),
        }
    }
    pub fn connected(&self) -> bool {
        self.shared
            .lock()
            .unwrap()
            .session
            .as_ref()
            .map(|s| s.expires > now())
            .unwrap_or(false)
    }
    pub fn snapshot(&self) -> Value {
        let state = self.shared.lock().unwrap();
        if !state.running {
            return json!({"enabled":false});
        }
        json!({"enabled":true,"pin":state.pin,"expires":state.expires,"httpUrls":self.ips.iter().map(|ip|format!("http://{ip}:{}",self.ports.0)).collect::<Vec<_>>(),"httpsUrls":self.ips.iter().map(|ip|format!("https://{ip}:{}",self.ports.1)).collect::<Vec<_>>(),"connected":state.session.as_ref().map(|s|s.expires>now()).unwrap_or(false),"certificateName":self.name})
    }
    pub fn set_scene(&self, v: &Value) {
        let phase = if [
            "off",
            "ready",
            "rain",
            "drink",
            "rainbow",
            "slide",
            "wave",
            "coffee-pour",
            "fetch",
            "return",
            "coffee-drink",
            "coffee-thanks",
        ]
        .contains(&s(v, "phase"))
        {
            s(v, "phase")
        } else {
            "off"
        };
        self.shared.lock().unwrap().value = json!({"mode":if s(v,"mode")=="coffee" {"coffee"} else {"water"},"fill":v["fill"].as_f64().filter(|v|v.is_finite()).unwrap_or(0.).clamp(0.,1.),"receiveEffect":v["receiveEffect"].as_bool().unwrap_or(true),"available":b(v,"available"),"rainbowReady":b(v,"rainbowReady"),"phase":phase,"total":v["total"].as_f64().filter(|v|v.is_finite()).unwrap_or(0.).clamp(0.,8.)});
    }
    fn renew(&self) {
        let mut state = self.shared.lock().unwrap();
        state.pin = rand::thread_rng().gen_range(100000..1000000).to_string();
        state.expires = now() + 600000;
        state.session = None;
        state.last_flow = 0;
        let _ = self
            .tx
            .send(json!({"type":"garden-command","value":{"type":"flow","rate":0}}));
    }
    pub fn start(&mut self) -> Result<Value, String> {
        if self.shared.lock().unwrap().running {
            self.renew();
            return Ok(self.snapshot());
        }
        self.ips = addresses();
        if self.ips.is_empty() {
            return Err("未找到局域网 IPv4 地址，请连接 Wi-Fi 后重试。".into());
        }
        let cert = tls(&self.root.join("garden-tls"), &self.ips)?;
        self.name = cert.name;
        self.der = cert.der;
        let port = |key: &str, default| {
            std::env::var(key)
                .ok()
                .and_then(|v| v.parse::<u16>().ok())
                .unwrap_or(default)
        };
        let http = Arc::new(
            Server::http(("0.0.0.0", port("MUSHROOM_GARDEN_HTTP_PORT", 18778)))
                .map_err(|_| "手机连接端口被占用，请关闭其他信使实例后重试。")?,
        );
        let https = Arc::new(
            Server::https(
                ("0.0.0.0", port("MUSHROOM_GARDEN_HTTPS_PORT", 18779)),
                SslConfig {
                    certificate: cert.cert,
                    private_key: cert.key,
                },
            )
            .map_err(|e| format!("无法开启手机 HTTPS 连接：{e}"))?,
        );
        self.ports = (
            http.server_addr().to_ip().unwrap().port(),
            https.server_addr().to_ip().unwrap().port(),
        );
        self.stop = Arc::new(AtomicBool::new(false));
        self.shared.lock().unwrap().running = true;
        self.renew();
        for (server, secure) in [(http.clone(), false), (https.clone(), true)] {
            let shared = self.shared.clone();
            let stop = self.stop.clone();
            let tx = self.tx.clone();
            let der = self.der.clone();
            let inflight = Arc::new(AtomicUsize::new(0));
            self.threads.push(thread::spawn(move || {
                while !stop.load(Ordering::Relaxed) {
                    if let Ok(Some(req)) = server.recv_timeout(Duration::from_millis(200)) {
                        let state = shared.clone();
                        let tx = tx.clone();
                        let der = der.clone();
                        let count = inflight.clone();
                        if count.fetch_add(1, Ordering::Relaxed) >= 16 {
                            count.fetch_sub(1, Ordering::Relaxed);
                            end(req, 429, json!({}));
                            continue;
                        }
                        thread::spawn(move || {
                            handle(req, secure, state, tx, &der);
                            count.fetch_sub(1, Ordering::Relaxed);
                        });
                    }
                }
            }));
        }
        self.servers = vec![http, https];
        Ok(self.snapshot())
    }
    pub fn tick(&self) {
        let mut state = self.shared.lock().unwrap();
        if state.last_flow > 0 && now() - state.last_flow > 1200 {
            state.last_flow = 0;
            let _ = self
                .tx
                .send(json!({"type":"garden-command","value":{"type":"flow","rate":0}}));
        }
    }
    pub fn close(&mut self) -> Value {
        self.stop.store(true, Ordering::Relaxed);
        {
            let mut state = self.shared.lock().unwrap();
            state.running = false;
            state.session = None;
            state.last_flow = 0;
        }
        for server in &self.servers {
            server.unblock();
        }
        for handle in self.threads.drain(..) {
            let _ = handle.join();
        }
        self.servers.clear();
        let _ = self
            .tx
            .send(json!({"type":"garden-command","value":{"type":"flow","rate":0}}));
        json!({"enabled":false})
    }
}
impl Drop for Garden {
    fn drop(&mut self) {
        self.close();
    }
}
fn handle(
    mut req: Request,
    secure: bool,
    shared: Arc<Mutex<Scene>>,
    tx: mpsc::Sender<Value>,
    der: &[u8],
) {
    let remote = req.remote_addr().map(|a| a.ip());
    let local = remote
        .map(|ip| match ip {
            std::net::IpAddr::V4(v) => v.is_loopback() || v.is_private(),
            std::net::IpAddr::V6(v) => v
                .to_ipv4_mapped()
                .map(|v| v.is_loopback() || v.is_private())
                .unwrap_or(false),
        })
        .unwrap_or(false);
    if !local {
        return end(req, 403, json!({}));
    }
    let url = req.url().split('?').next().unwrap_or("").to_string();
    if req.method().as_str() == "GET" {
        let file = match url.as_str() {
            "/" => Some((
                include_bytes!("../../../src/garden-phone.html") as &[u8],
                "text/html; charset=utf-8",
            )),
            "/phone.js" => Some((
                include_bytes!("../../../src/garden-phone.js") as &[u8],
                "text/javascript; charset=utf-8",
            )),
            "/phone.css" => Some((
                include_bytes!("../../../src/garden-phone.css") as &[u8],
                "text/css; charset=utf-8",
            )),
            "/garden-motion.js" => Some((
                include_bytes!("../../../src/garden-motion.js") as &[u8],
                "text/javascript; charset=utf-8",
            )),
            "/water-art.js" => Some((
                include_bytes!("../../../src/water-art.js") as &[u8],
                "text/javascript; charset=utf-8",
            )),
            "/coffee-art.js" => Some((
                include_bytes!("../../../src/coffee-art.js") as &[u8],
                "text/javascript; charset=utf-8",
            )),
            "/watering-can.js" => Some((
                include_bytes!("../../../src/watering-can.js") as &[u8],
                "text/javascript; charset=utf-8",
            )),
            _ => None,
        };
        if let Some((bytes, mime)) = file {
            return respond(req, 200, bytes.to_vec(), mime, false);
        }
        if url == "/certificate.cer" {
            return respond(req, 200, der.to_vec(), "application/x-x509-ca-cert", true);
        }
    }
    if req.method().as_str() != "POST" || !["/pair", "/control", "/state"].contains(&url.as_str()) {
        return end(req, 404, json!({}));
    }
    let origin = header(&req, "origin");
    let expected = format!(
        "{}://{}",
        if secure { "https" } else { "http" },
        header(&req, "host")
    );
    if !origin.is_empty() && origin != expected {
        return end(req, 403, json!({}));
    }
    if !header(&req, "content-type").starts_with("application/json") {
        return end(req, 415, json!({}));
    }
    let auth = header(&req, "authorization");
    let ip = remote.map(|v| v.to_string()).unwrap_or_default();
    let mut bytes = Vec::new();
    if req.as_reader().take(4097).read_to_end(&mut bytes).is_err() || bytes.len() > 4096 {
        return end(req, 400, json!({}));
    }
    let Some(value) = serde_json::from_slice::<Value>(&bytes)
        .ok()
        .filter(Value::is_object)
    else {
        return end(req, 400, json!({}));
    };
    let mut state = shared.lock().unwrap();
    if !state.running {
        return end(req, 403, json!({}));
    }
    if url == "/pair" {
        let at = now();
        if state.attempts.len() > 256 {
            state.attempts.retain(|_, (at, _)| now() - *at < 60000);
            if state.attempts.len() > 256 {
                state.attempts.clear();
            }
        }
        let attempt = state.attempts.entry(ip).or_insert((at, 0));
        if at - attempt.0 > 60000 {
            *attempt = (at, 0);
        }
        attempt.1 += 1;
        if attempt.1 > 5 {
            return end(req, 429, json!({"error":"尝试过于频繁，请一分钟后再试。"}));
        }
        if at > state.expires || s(&value, "pin") != state.pin {
            return end(
                req,
                403,
                json!({"error":"配对码错误或已过期，请在电脑上刷新配对码。"}),
            );
        }
        let session = Session {
            token: token(),
            expires: at + 7200000,
        };
        let response = json!({"token":session.token,"scene":state.value});
        state.session = Some(session);
        return end(req, 200, response);
    }
    let incoming = auth.strip_prefix("Bearer ").unwrap_or("");
    let valid = state
        .session
        .as_ref()
        .map(|v| {
            now() <= v.expires
                && incoming.len() == 64
                && incoming
                    .bytes()
                    .zip(v.token.bytes())
                    .fold(0u8, |acc, (a, b)| acc | (a ^ b))
                    == 0
        })
        .unwrap_or(false);
    if !valid {
        return end(req, 403, json!({"error":"连接已失效，请重新配对。"}));
    }
    if url == "/state" {
        return end(req, 200, json!({"scene":state.value}));
    }
    if value.get("mode").is_some() && !["water", "coffee"].contains(&s(&value, "mode")) {
        return end(req, 400, json!({}));
    }
    let mut control = match s(&value, "type") {
        "mode" => {
            if !["water", "coffee"].contains(&s(&value, "mode"))
                || value["receiveEffect"].as_bool().is_none()
            {
                return end(req, 400, json!({}));
            }
            state.last_flow = 0;
            json!({"type":"mode","mode":value["mode"],"receiveEffect":value["receiveEffect"]})
        }
        "position" => {
            let Some(x) = value["x"]
                .as_f64()
                .filter(|v| v.is_finite() && (0.0..=1.0).contains(v))
            else {
                return end(req, 400, json!({}));
            };
            let Some(y) = value["y"]
                .as_f64()
                .filter(|v| v.is_finite() && (0.0..=1.0).contains(v))
            else {
                return end(req, 400, json!({}));
            };
            json!({"type":"position","x":x,"y":y})
        }
        "flow" => {
            let Some(rate) = value["rate"]
                .as_f64()
                .filter(|r| r.is_finite() && (0.0..=1.0).contains(r))
            else {
                return end(req, 400, json!({}));
            };
            state.last_flow = if rate > 0. { now() } else { 0 };
            json!({"type":"flow","rate":rate})
        }
        "stop" | "slide" => json!({"type":value["type"]}),
        _ => return end(req, 400, json!({})),
    };
    if value.get("mode").is_some() {
        control["mode"] = value["mode"].clone();
    }
    let _ = tx.send(json!({"type":"garden-command","value":control}));
    end(req, 200, json!({"scene":state.value}));
}
