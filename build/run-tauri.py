"""Forward Tauri CLI arguments and publish only completed local builds."""
import subprocess
import sys

from gitlab_sync import ROOT, after_build


if __name__ == "__main__":
    args = sys.argv[1:]
    cli = ROOT / "node_modules/@tauri-apps/cli/tauri.js"
    result = subprocess.run(["node", str(cli), *args], cwd=ROOT)
    if result.returncode:
        sys.exit(result.returncode)
    if args[:1] in (["build"], ["bundle"]) and not {"-h", "--help", "-V", "--version"}.intersection(args):
        after_build()
