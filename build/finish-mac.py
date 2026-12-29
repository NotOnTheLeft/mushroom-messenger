"""Finish a downloaded pair of GitHub Actions DMGs on the Windows build host."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import zipfile

from gitlab_sync import ROOT, after_build, source_files


def check_sources(revision):
    repo = ROOT / ".toolchain/v3-source"
    archive = subprocess.check_output(["git", "-C", str(repo), "archive", "--format=zip", revision])
    with zipfile.ZipFile(io.BytesIO(archive)) as built:
        paths = {name for name in built.namelist() if not name.endswith("/")}
        local = source_files()
        runtime = {name for name in paths | local if name.startswith(("src/", "src-tauri/"))}
        for name in sorted(runtime | {"package-lock.json", "build/prepare-native.py", "build/mac-entitlements.plist"}):
            if (name not in paths or name not in local or
                    built.read(name).replace(b"\r\n", b"\n") != (ROOT / name).read_bytes().replace(b"\r\n", b"\n")):
                raise SystemExit(f"Local sources differ from the Mac build at {name}. GitLab sync stopped.")


def finish(folder):
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    match = re.fullmatch(rf"macOS-{re.escape(version)}-([0-9a-f]{{7,40}})", folder.name)
    if not match:
        raise SystemExit("Expected release/macOS-<version>-<GitHub commit>.")
    check_sources(match.group(1))
    seven = shutil.which("7z") or shutil.which("7z.exe")
    if not seven:
        for drive in (ROOT.drive, "C:"):
            candidate = Path(drive + "/Program Files/7-Zip/7z.exe")
            if candidate.is_file():
                seven = str(candidate)
                break
    if not seven:
        raise SystemExit("Install 7-Zip to verify Mac images.")
    checksums = []
    feature_ids=set()
    for arch, cpu, target in [("arm64", 0x100000C, "aarch64"), ("x86_64", 0x1000007, "x86_64")]:
        dmg = folder / f"Mushroom-Town-{version}-macOS-{arch}.dmg"
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run([seven, "x", str(dmg), "-o" + tmp, "-y", "-xr!Applications"],
                           check=True, stdout=subprocess.DEVNULL)
            exe, = Path(tmp).rglob("mushroom-messenger")
            manifest, = Path(tmp).rglob("runtime-manifest.json")
            meta = json.loads(manifest.read_bytes())
            if not meta.get('buildId') or not meta.get('features'):
                raise SystemExit("Missing native build identity")
            feature_ids.add(meta['features'])
            if len(feature_ids)!=1: raise SystemExit("Mac desktop sources differ across architectures.")
            with exe.open("rb") as binary:
                if (struct.unpack("<II", binary.read(8)) != (0xfeedfacf, cpu) or
                        meta["target"] != target + "-apple-darwin" or meta["version"] != version):
                    raise SystemExit(f"Wrong version or architecture: {dmg.name}")
        checksums.append(f"{hashlib.sha256(dmg.read_bytes()).hexdigest()}  {dmg.name}\n")
        print(f"Verified {dmg.name}", flush=True)
    sums = folder / "SHA256SUMS.txt"
    if sums.exists() and sums.read_text("ascii") != "".join(checksums):
        raise SystemExit("Mac checksums changed. Verify the download before syncing.")
    if not sums.exists():
        sums.write_text("".join(checksums), "ascii")
    after_build()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    finish(parser.parse_args().folder.resolve())
