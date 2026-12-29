"""Exercise the build hook using a temporary local Git remote only."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "build"))
import gitlab_sync as hook


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True,
                                   stderr=subprocess.PIPE).strip()


class GitLabSyncTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        mirror = root / ".toolchain/intranet-v3"
        remote = root / "remote.git"
        mirror.mkdir(parents=True)
        git(root, "init", "--bare", str(remote))
        git(mirror, "init", "-b", "mushroom-town-v3")
        git(mirror, "config", "user.name", "Test")
        git(mirror, "config", "user.email", "test@example.invalid")
        git(mirror, "remote", "add", "origin", str(remote))
        git(mirror, "config", "mushroom.gitlabTarget", str(remote))
        (mirror / "deploy").mkdir()
        (mirror / "deploy/server").write_text("keep")
        git(mirror, "add", "deploy/server")
        git(mirror, "commit", "-m", "initial")
        git(mirror, "push", "origin", "HEAD:main", "HEAD:mushroom-town-v3")
        self.start = git(mirror, "rev-parse", "HEAD")
        (root / "build").mkdir()
        (root / hook.LIST).write_text(f"{hook.LIST}\npackage.json\nsrc/app.js\n")
        (root / "package.json").write_text('{"version":"1.0"}')
        (root / "src").mkdir()
        (root / "src/app.js").write_text("built")
        (root / "src/.env").write_text("private")
        self.root, self.mirror, self.remote = root, mirror, remote
        paths = patch.multiple(hook, ROOT=root, MIRROR=mirror)
        paths.start()
        self.addCleanup(paths.stop)

    def test_push_once_and_preserve_unmanaged_files(self):
        hook.sync()
        current = hook.remote_head()
        self.assertNotEqual(current, self.start)
        self.assertEqual(git(self.remote, "rev-parse", "main"), self.start)
        self.assertEqual(git(self.remote, "show", current + ":deploy/server"), "keep")
        self.assertEqual(git(self.remote, "ls-tree", "-r", "--name-only", current, "src"), "src/app.js")
        hook.sync()
        self.assertEqual(hook.remote_head(), current)
        self.assertFalse(git(self.mirror, "status", "--porcelain"))

    def test_retry_uses_only_built_sources(self):
        with patch.object(hook, "remote_head", side_effect=RuntimeError("offline")):
            with self.assertRaisesRegex(RuntimeError, "offline"):
                hook.sync()
        (self.root / "src/app.js").write_text("not built")
        hook.sync(retry=True)
        self.assertEqual(git(self.remote, "show", hook.BRANCH + ":src/app.js"), "built")

    def test_remote_change_is_not_overwritten(self):
        tree = git(self.mirror, "rev-parse", "HEAD^{tree}")
        other = git(self.mirror, "commit-tree", tree, "-p", "HEAD", "-m", "someone else")
        git(self.mirror, "push", "origin", other + ":" + hook.BRANCH)
        with self.assertRaisesRegex(RuntimeError, "other changes"):
            hook.sync()
        self.assertEqual(hook.remote_head(), other)

    def test_wrong_push_destination_is_blocked(self):
        git(self.mirror, "remote", "set-url", "--push", "origin", str(self.root / "wrong.git"))
        with self.assertRaisesRegex(RuntimeError, "Unexpected GitLab remote"):
            hook.sync()
        self.assertEqual(hook.remote_head(), self.start)


if __name__ == "__main__":
    unittest.main()
