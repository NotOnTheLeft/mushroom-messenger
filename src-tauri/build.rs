fn main() {
    println!("cargo:rerun-if-changed=src");
    println!("cargo:rerun-if-changed=../dist");
    println!("cargo:rerun-if-changed=resources/runtime-manifest.json");
    let manifest = std::fs::read("resources/runtime-manifest.json").ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
    let build_id = manifest.as_ref().and_then(|m| m["buildId"].as_str())
        .unwrap_or("development");
    println!("cargo:rustc-env=MUSHROOM_BUILD_ID={build_id}");
    tauri_build::build();
}
