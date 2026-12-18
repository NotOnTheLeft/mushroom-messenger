use std::path::{Path, PathBuf};

fn usable(path: &Path) -> bool {
    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;
    let Ok(meta) = path.metadata() else { return false };
    #[cfg(unix)]
    if meta.permissions().mode() & 0o111 == 0 { return false; }
    meta.is_file() && path.file_name() == Some(std::ffi::OsStr::new("codex"))
}

fn bundled(app: &Path) -> Option<PathBuf> {
    // Never run the GUI binary or search arbitrary application resources.
    ["Contents/Resources/codex-cli/bin/codex",
     "Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
     "Contents/Resources/codex", "Contents/Resources/codex/bin/codex",
     "Contents/Resources/codex/codex", "Contents/Resources/app.asar.unpacked/codex",
     "Contents/Resources/Codex.app/Contents/Resources/codex",
     "Contents/Helpers/Codex.app/Contents/Resources/codex"]
        .iter().map(|rel| app.join(rel)).find(|p| usable(p))
}

fn bundle(path: &Path) -> bool {
    path.extension().is_some_and(|s| s.eq_ignore_ascii_case("app"))
}

pub fn resolve(chosen: &str, candidates: impl IntoIterator<Item=PathBuf>) -> Result<PathBuf,String> {
    let path=Path::new(chosen);
    if !chosen.is_empty() {
        if bundle(path) {
            if let Some(bin)=bundled(path){return Ok(bin)}
        } else if usable(path) {
            return Ok(path.to_owned())
        } else if path.file_name() == Some(std::ffi::OsStr::new("codex")) && !path.exists() {
            // A saved app-internal path or Homebrew link can go stale after an update.
            for app in path.ancestors().filter(|p| bundle(p)) {
                if let Some(bin) = bundled(app) { return Ok(bin) }
            }
        } else {
            return Err("所选文件无法运行。请选择 Codex.app、可执行的 codex 文件，或点「自动查找」。".into())
        }
    }
    for p in candidates {
        if !p.is_absolute(){continue}
        if bundle(&p) {
            if let Some(bin)=bundled(&p){return Ok(bin)}
        } else if usable(&p){return Ok(p)}
    }
    let why=if chosen.is_empty(){"未找到可运行的 Codex 程序。"}else{"所选路径和常用位置都没有找到可运行的 Codex。"};
    Err(format!("{why}请安装 Codex 桌面版或 CLI，登录后点「自动查找」。也可切换到「本机日志」。"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    fn fixture(name:&str)->PathBuf {
        let dir=std::env::temp_dir().join(format!("town-{}-{}-{}",name,std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir(&dir).unwrap();
        dir
    }
    fn file(p:&Path){
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p,b"fixture").unwrap();
        #[cfg(unix)]{
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(p,fs::Permissions::from_mode(0o755)).unwrap();
        }
    }
    #[test]
    fn modern_chatgpt_package_and_stale_paths() {
        let root=fixture("modern");
        let app=root.join("Applications/ChatGPT.app");
        let resources=app.join("Contents/Resources");
        let nested=resources.join("codex-cli/CodexCLI.app/Contents/MacOS/codex");
        let launcher=resources.join("codex-cli/bin/codex");
        let old=resources.join("codex");
        file(&nested);
        assert_eq!(resolve(app.to_str().unwrap(),[]).unwrap(),nested);
        assert_eq!(resolve(old.to_str().unwrap(),[]).unwrap(),nested);
        file(&launcher);
        assert_eq!(resolve(app.to_str().unwrap(),[]).unwrap(),launcher);
        assert_eq!(resolve("",[app.clone()]).unwrap(),launcher);
        let broken=root.join("homebrew/bin/codex");
        assert_eq!(resolve(broken.to_str().unwrap(),[app.clone()]).unwrap(),launcher);
        #[cfg(unix)] {
            use std::os::unix::fs::{PermissionsExt,symlink};
            fs::set_permissions(&launcher,fs::Permissions::from_mode(0o644)).unwrap();
            fs::create_dir_all(broken.parent().unwrap()).unwrap();
            symlink(&old,&broken).unwrap();
            assert_eq!(resolve(broken.to_str().unwrap(),[app]).unwrap(),nested);
        }
        fs::remove_dir_all(root).unwrap()
    }

    #[test]
    fn selected_app_and_direct_cli(){
        let root=fixture("selected");
        for app in ["ChatGPT.app","Codex.app"] {
            let p=root.join(app);
            let bin=p.join("Contents/Resources/codex");file(&bin);
            assert_eq!(resolve(p.to_str().unwrap(),[]).unwrap(),bin);
            assert_eq!(resolve("",[p]).unwrap(),bin);
            assert_eq!(resolve(bin.to_str().unwrap(),[]).unwrap(),bin);
        }
        fs::remove_dir_all(root).unwrap()
    }
    #[test]
    fn chatgpt_gui_is_not_a_cli_and_missing_bundle_falls_back(){
        let root=fixture("fallback");
        let app=root.join("ChatGPT.app");let gui=app.join("Contents/MacOS/ChatGPT");file(&gui);
        let cli=root.join("Codex.app/Contents/Resources/codex");file(&cli);
        assert_eq!(resolve(app.to_str().unwrap(),[cli.clone()]).unwrap(),cli);
        assert!(resolve(gui.to_str().unwrap(),[]).is_err());
        assert!(resolve(app.to_str().unwrap(),[]).unwrap_err().contains("自动查找"));
        #[cfg(unix)]{
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&cli,fs::Permissions::from_mode(0o644)).unwrap();
            assert!(resolve("",[cli]).is_err());
        }
        fs::remove_dir_all(root).unwrap()
    }
}
