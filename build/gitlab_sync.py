"""Publish successful desktop builds through the dedicated local GitLab clone."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MIRROR = ROOT / ".toolchain/intranet-v3"
BRANCH = "refs/heads/mushroom-town-v3"
READY = "refs/mushroom/last-build"
LIST = "build/gitlab-files.txt"


def git(*args, index=None):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never")
    cwd = MIRROR
    command = ["git", "--literal-pathspecs"]
    if index:
        # Build a tree without staging anything in the user's checkout.
        cwd = ROOT
        env["GIT_INDEX_FILE"] = str(index)
        command += [f"--git-dir={MIRROR / '.git'}", f"--work-tree={ROOT}"]
    result = subprocess.run(command + list(args), cwd=cwd, env=env, timeout=60,
                            capture_output=True, encoding="utf-8", errors="replace")
    if result.returncode:
        raise RuntimeError(f"git {args[0]} failed ({result.returncode}). Check the GitLab clone, network and credentials.")
    return result.stdout.strip()


def source_files():
    files = set((ROOT / LIST).read_text("utf-8").splitlines())
    for name in files:
        path = ROOT / name
        if (not name.startswith(("src/", "src-tauri/", "tests/", "build/"))
                and name not in {"package.json", "package-lock.json", "README.md", ".github/workflows/native.yml"}):
            raise RuntimeError(f"Unexpected source path: {name}")
        if not path.is_file() or path.resolve() != path or ".." in path.parts or ".env" in name:
            raise RuntimeError(f"Missing or unsafe source path: {name}")
    # New app files should never be silently omitted, or automatically uploaded.
    required = {"src/" + p.name for p in (ROOT / "dist").glob("*") if p.is_file()}
    required.update(p.relative_to(ROOT).as_posix() for p in (ROOT / "src-tauri/src").rglob("*.rs"))
    if required - files:
        raise RuntimeError(f"Review new sources and update {LIST}: {sorted(required - files)}")
    return files


def snapshot(base, preview=False):
    files = source_files()
    previous = set()
    if git("ls-tree", "--name-only", base, "--", LIST):
        previous = set(git("show", f"{base}:{LIST}").splitlines())
    with tempfile.TemporaryDirectory() as tmp:
        index = Path(tmp) / "index"
        git("read-tree", base, index=index)
        if previous - files:
            git("update-index", "--force-remove", "--", *sorted(previous - files), index=index)
        git("add", "-f", "--", *sorted(files), index=index)
        tree = git("write-tree", index=index)
    if git("diff", "--name-only", base, tree, "--", "deploy", ".gitignore"):
        raise RuntimeError("Unexpected changes outside desktop sources.")
    if preview:
        print(git("diff", "--stat", base, tree) or "GitLab: no source changes.")
        return
    if tree == git("rev-parse", f"{base}^{{tree}}"):
        return base
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    commit = git("commit-tree", tree, "-p", base, "-m", f"Sync Mushroom Town {version} desktop sources after build")
    git("update-ref", READY, commit)
    return commit


def remote_head():
    return git("ls-remote", "--exit-code", "--refs", "origin", BRANCH).split()[0]


def sync(retry=False, preview=False):
    target = git("config", "--local", "--get", "mushroom.gitlabTarget")
    if not target or any(git("remote", "get-url", *opts, "--all", "origin") != target
                         for opts in ([], ["--push"])):
        raise RuntimeError("Unexpected GitLab remote. Check the configured origin.")
    if git("symbolic-ref", "HEAD") != BRANCH or git("status", "--porcelain"):
        raise RuntimeError("The dedicated clone must be clean and on mushroom-town-v3.")
    head = git("rev-parse", "HEAD")
    pending = git("for-each-ref", "--format=%(objectname)", READY)
    base = pending or head
    if base != head and git("merge-base", head, base) != head:
        raise RuntimeError("The local GitLab branch changed. Review it before syncing.")
    commit = base if retry else snapshot(base, preview)
    if preview:
        return
    remote = remote_head()
    if remote != commit:
        if remote not in (head, base):
            raise RuntimeError("GitLab has other changes. Reconcile mushroom-town-v3 before retrying.")
        git("push", "--no-follow-tags", "--recurse-submodules=no", "origin", f"{commit}:{BRANCH}")
        if remote_head() != commit:
            raise RuntimeError("GitLab did not confirm the expected commit.")
    if commit != head:
        git("merge", "--ff-only", commit)
    if pending or commit != head:
        git("update-ref", "-d", READY, commit)
    action = "updated" if remote != commit else "already current"
    print(f"GitLab mushroom-town-v3 {action} ({commit[:10]})")


def after_build(retry=False, preview=False):
    if not retry and not preview and (os.getenv("CI") or not (MIRROR / ".git").is_dir()):
        print("GitLab: local sync disabled on CI or without the dedicated clone.")
        return
    try:
        sync(retry, preview)
    except (RuntimeError, OSError, subprocess.TimeoutExpired) as error:
        raise SystemExit(f"GitLab sync failed: {error}\nFor a network failure, retry with npm run sync:gitlab.") from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--retry", action="store_true")
    mode.add_argument("--preview", action="store_true")
    args = parser.parse_args()
    after_build(args.retry, args.preview)
