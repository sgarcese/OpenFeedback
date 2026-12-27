"""Each rule must catch the fault it exists for. Run: python3 -m unittest discover -s scripts/tests"""
import subprocess, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import repo_rules  # noqa: E402

GOOD = {
    "CLAUDE.md": "brief\n",
    ".gitignore": ".claude/worktrees/\n",
    ".github/workflows/ci.yml": "steps:\n  - uses: actions/checkout@" + "a" * 40 + " # v4.4.0\n",
    "backend/tests/test_x.py": "def test_x():\n    assert True\n",
}

class Rules(unittest.TestCase):
    def found(self, **changes):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run(["git", "init", "-q", d], check=True)
            for path, text in {**GOOD, **{k.replace("__", "/"): v for k, v in changes.get("files", {}).items()}}.items():
                if text is None: continue
                p = Path(d, path); p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
            subprocess.run(["git", "-C", d, "add", "-f", "."], check=True)
            return repo_rules.problems(Path(d))

    def test_clean_repo(self): self.assertEqual(self.found(), [])
    def test_action_pinned_by_tag(self): self.assertIn("full SHA", self.found(files={".github/workflows/ci.yml": "  - uses: actions/checkout@v4\n"})[0])
    def test_unpinned_action_in_other_yaml_shapes(self):
        for line in ('  - {uses: actions/checkout@v4}', '  - "uses": actions/checkout@v4', '  - name: "uses: ./x"\n    uses:\n      actions/checkout@v4', "  - 'uses' : actions/checkout@v4",
                     "  - ? uses\n    : actions/checkout@v4", '  - "\\x75ses": actions/checkout@v4', "  - {uses: actions/checkout@v4, name: 'uses: ./x'}"):
            with self.subTest(line): self.assertTrue(self.found(files={".github/workflows/ci.yml": line + "\n"}))
    def test_gate_disabled_by_expression_or_shell(self):
        for line in ("    continue-on-error: ${{ true }}", "    'continue-on-error': true", "  - run: npm test || true"):
            with self.subTest(line): self.assertTrue(self.found(files={".github/workflows/x.yml": line + "\n"}))
    def test_secret_file_with_an_unusual_name(self): self.assertTrue(self.found(files={"données/.env": "A=1\n"}))
    def test_pin_without_version_comment(self): self.assertTrue(self.found(files={".github/workflows/ci.yml": "  - uses: actions/checkout@" + "a" * 40 + "\n"}))
    def test_disabled_gate(self): self.assertTrue(self.found(files={".github/workflows/x.yml": "    continue-on-error: true\n"}))
    def test_skipped_tests(self):
        for path, text in {"backend/tests/test_a.py": "@pytest.mark.skip\n", "backend/tests/test_b.py": "    pytest.skip('no db')\n", "backend/tests/test_c.py": "@pytest.mark.skipif(True, reason='x')\n",
                           "frontend/tests/a.test.tsx": "it.skip('x')\n", "frontend/tests/b.spec.ts": "test.only('x')\n"}.items():
            with self.subTest(path): self.assertIn(path, self.found(files={path: text})[0])
    def test_brief_not_tracked(self): self.assertIn("CLAUDE.md", self.found(files={"CLAUDE.md": None})[0])
    def test_worktrees_not_ignored(self): self.assertTrue(self.found(files={".gitignore": "x\n"}))
    def test_secret_file_tracked(self): self.assertTrue(self.found(files={"backend/.env.local": "A=1\n"}))
    def test_env_example_is_fine(self): self.assertEqual(self.found(files={"backend/.env.example": "A=\n"}), [])

if __name__ == "__main__": unittest.main()
