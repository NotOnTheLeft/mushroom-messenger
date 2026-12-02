//! Protocol activation works from both the banner and Windows notification history.
use std::path::Path;
use windows::{
    core::{Error, Result, HRESULT, HSTRING},
    Data::Xml::Dom::XmlDocument,
    Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    UI::Notifications::{ToastNotification, ToastNotificationManager},
};

fn escape(value: &str) -> String {
    let mut out = String::new();
    for c in value
        .chars()
        .filter(|c| *c >= ' ' || ['\n', '\r', '\t'].contains(c))
    {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            '\u{fffe}' | '\u{ffff}' => {}
            _ => out.push(c),
        }
    }
    out
}
pub fn show(title: &str, body: &str, id: &str, profile: &Path) -> Result<()> {
    let registered = std::fs::read_to_string(profile.join("windows-notification-entry.json"))
        .ok()
        .and_then(|s| {
            serde_json::from_str::<serde_json::Value>(s.trim_start_matches('\u{feff}')).ok()
        })
        .map(|v| v["registered"] == true && v["protocolRegistered"] == true)
        .unwrap_or(false);
    if !registered {
        return Err(Error::new(
            HRESULT(0x80070005u32 as i32),
            "Notification activation is not registered",
        ));
    }
    unsafe {
        RoInitialize(RO_INIT_MULTITHREADED)?;
    }
    struct Runtime;
    impl Drop for Runtime {
        fn drop(&mut self) {
            unsafe {
                RoUninitialize();
            }
        }
    }
    let _runtime = Runtime;
    let xml=format!("<toast activationType=\"protocol\" launch=\"mushroom-messenger://inbox\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual><audio silent=\"true\"/></toast>",escape(title),escape(body));
    let document = XmlDocument::new()?;
    document.LoadXml(&HSTRING::from(xml))?;
    let toast = ToastNotification::CreateToastNotification(&document)?;
    let tag = id
        .strip_prefix("notification-")
        .unwrap_or(id)
        .chars()
        .take(16)
        .collect::<String>();
    toast.SetTag(&HSTRING::from(tag))?;
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from("local.mushroom.messenger"))?
        .Show(&toast)
}
