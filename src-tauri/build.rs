fn main() {
    println!("cargo:rerun-if-changed=src");
    println!("cargo:rerun-if-changed=../dist");
    let build_id = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("build clock is before Unix epoch")
        .as_secs();
    println!("cargo:rustc-env=MUSHROOM_BUILD_ID={build_id}");
    tauri_build::build();
}
