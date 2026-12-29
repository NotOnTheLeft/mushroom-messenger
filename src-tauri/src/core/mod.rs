mod recovery;
pub mod pulses;
pub mod portable;
#[cfg(target_os="macos")]
mod mac_codex;
pub mod account;
pub mod garden;
pub mod hooks;
pub mod integrations;
pub mod tool_usage;
pub mod terminal;
pub mod opencode;
pub mod models;
pub mod service;
pub mod usage;
pub mod waiting;
pub mod weather;
mod journal;
use models::*;
use serde_json::{json, Value};
pub fn fixture(input: Value) -> Value {
    if s(&input, "model") == "waiting-reconcile" {
        return json!(waiting::question_finished(
            s(&input, "transcript"),
            s(&input, "toolId")
        ));
    }

    if s(&input, "model") == "garden-addresses" {
        if let Some(entries) = input["entries"].as_array() {
            let values: Vec<_> = entries
                .iter()
                .map(|v| (s(v, "name").to_string(), s(v, "ip").to_string()))
                .collect();
            return json!(garden::ordered_addresses(
                &values,
                input["preferred"].as_str()
            ));
        }
        return json!(garden::addresses());
    }
    if s(&input, "model") == "policy" {
        let mut policy = Policy::default();
        return json!(input["ops"]
            .as_array()
            .unwrap_or(&vec![])
            .iter()
            .map(|op| {
                policy.decide(
                    &op["note"],
                    &op["preferences"],
                    op["now"].as_i64().unwrap_or_else(now),
                )
            })
            .collect::<Vec<_>>());
    }
    if s(&input, "model") == "scan" {
        let root = std::path::PathBuf::from(s(&input, "root"));
        let valid = root
            .canonicalize()
            .ok()
            .zip(std::env::temp_dir().canonicalize().ok())
            .map(|(r, t)| {
                r != t
                    && r.starts_with(t)
                    && r.file_name()
                        .map(|n| n.to_string_lossy().starts_with("mushroom-"))
                        .unwrap_or(false)
            })
            .unwrap_or(false);
        if !valid {
            return json!({"error":"Fixture root must be an isolated temporary directory"});
        }
        return usage::scan(
            &root,
            s(&input, "timeZone"),
            &root.join("fixture-cache.json"),
            b(&input, "force"),
            input["now"].as_i64().unwrap_or_else(now),
            &mut None,
            |_, _, _| {},
        )
        .unwrap_or_else(|e| json!({"error":e}));
    }
    if s(&input, "model") == "usage" {
        let mut states = Vec::new();
        for file in input["files"].as_array().unwrap_or(&vec![]) {
            let mut state = usage::new_state(s(file, "name"));
            for event in file["events"].as_array().unwrap_or(&vec![]) {
                usage::consume(&mut state, event);
            }
            states.push(state);
        }
        return json!({"states":states,"aggregate":usage::aggregate(&states.iter().collect::<Vec<_>>(),s(&input,"timeZone"),input["now"].as_i64().unwrap_or_else(now)).unwrap()});
    }
    if s(&input, "model") == "account" {
        return usage::normalize_account(
            &input["raw"],
            &input["account"],
            input["now"].as_i64().unwrap_or_else(now),
            s(&input, "timeZone"),
        )
        .unwrap_or_else(|e| json!({"error":e}));
    }

    let at = input["now"].as_i64().unwrap_or_else(now);
    let dir = std::env::temp_dir().join(format!("mushroom-core-fixture-{}", id()));
    let file = dir.join("data.json");
    let _ = write(&file, &input["saved"]);
    let mut results = Vec::new();
    if s(&input, "model") == "postbox" {
        let mut state = Postbox::new(Some(file), at);
        for op in input["ops"].as_array().unwrap_or(&vec![]) {
            let time = op["now"].as_i64().unwrap_or(at);
            let r = match s(op, "op") {
                "receive" => state
                    .receive(&op["value"], time)
                    .map(|v| v.unwrap_or(Value::Null)),
                "preferences" => state.prefs(&op["value"], time).map(|_| Value::Null),
                "mark" => Ok(json!(state.mark(op["value"].as_str(), None))),
                "markAll" => Ok(json!(state.mark(None, None))),
                "markVisible" => Ok(json!(
                    state.mark(None, op["value"].as_array().map(|a| a.as_slice()))
                )),
                _ => Ok(Value::Null),
            };
            results.push(json!({"result":r.unwrap_or_else(|e|json!({"error":e})),"snapshot":state.snapshot()}));
        }
        let out = json!({"results":results,"data":state.data});
        let _ = std::fs::remove_dir_all(dir);
        out
    } else {
        let mut state = Companion::new(Some(file), at);
        for op in input["ops"].as_array().unwrap_or(&vec![]) {
            let time = op["now"].as_i64().unwrap_or(at);
            let r = match s(op, "op") {
                "focus" => state.focus(s(op, "action"), &op["value"], time),
                "buy" => state.buy(s(op, "value"), time),
                "water" => Ok(json!(state.water(time))),
                "touch" => {
                    state.touch(s(op, "value"), time);
                    Ok(Value::Null)
                }
                "mail" => {
                    state.mail(&op["value"], time);
                    Ok(Value::Null)
                }
                "tick" => Ok(json!(state.tick(time))),
                "preferences" => state.prefs(&op["value"]).map(|_| Value::Null),
                _ => Ok(Value::Null),
            };
            results.push(json!({"result":r.unwrap_or_else(|e|json!({"error":e})),"snapshot":state.snapshot(time)}));
        }
        let out = json!({"results":results,"data":state.data});
        let _ = std::fs::remove_dir_all(dir);
        out
    }
}
pub fn fixture_mode(args: &[String]) -> bool {
    if !args.iter().any(|a| a == "--core-fixture") {
        return false;
    }
    use std::io::{Read, Write};
    let mut bytes = Vec::new();
    if std::io::stdin()
        .take(4 * 1024 * 1024)
        .read_to_end(&mut bytes)
        .is_ok()
    {
        if let Ok(v) = serde_json::from_slice(&bytes) {
            let value = fixture(v);
            let _ = writeln!(std::io::stdout(), "{value}");
        }
    }
    true
}
