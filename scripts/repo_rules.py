#!/usr/bin/env python3
"""Checks the rules in CLAUDE.md that a machine can check. CI runs it on every pull request.

Run: python3 scripts/repo_rules.py
"""
import re
import subprocess
import sys
from pathlib import Path

PINNED = re.compile(r"uses:\s*(\./\S*|\S+@[0-9a-f]{40}\s+#\s*v\d\S*)\s*$")
SKIPS = re.compile(r"\.(skip|only|todo)\(|\b(xit|xdescribe)\(|mark\.(skip|xfail)|pytest\.(skip|xfail|importorskip)\(|unittest\.skip|skipTest\(")
TEST_FILE = re.compile(r"(^|/)test_[^/]*\.py$|(^|/)conftest\.py$|\.(test|spec)\.[jt]sx?$")
SECRET_FILE = re.compile(r"(^|/)\.env(\.(?!example$)[^/]+)?$|\.tfstate|\.tfvars$|\.pem$")


def problems(root: Path) -> list[str]:
    tracked = subprocess.run(["git", "ls-files"], cwd=root, check=True, capture_output=True, text=True).stdout.splitlines()
    found = []
    if "CLAUDE.md" not in tracked:
        found.append("CLAUDE.md is not tracked, so clones and worktrees get no brief")
    if subprocess.run(["git", "check-ignore", "-q", ".claude/worktrees/probe"], cwd=root).returncode:
        found.append(".claude/worktrees/ is not ignored")
    for name in tracked:
        if SECRET_FILE.search(name):
            found.append(f"{name}: this kind of file can hold secrets and must not be tracked")
        is_workflow = name.startswith(".github/workflows/")
        # The rules' own tests hold samples of what they forbid
        is_test = TEST_FILE.search(name) and not name.startswith("scripts/tests/")
        if not (is_workflow or is_test):
            continue
        for number, line in enumerate((root / name).read_text(encoding="utf-8").splitlines(), 1):
            where = f"{name}:{number}"
            if is_workflow and re.search(r"^\s*(-\s*)?uses:", line) and not PINNED.search(line):
                found.append(f"{where}: pin the action to a full SHA with a version comment")
            if is_workflow and re.search(r"continue-on-error:\s*true", line):
                found.append(f"{where}: continue-on-error hides a failing gate")
            if is_test and SKIPS.search(line):
                found.append(f"{where}: a skipped or focused test. Make it run, or remove it and open an issue")
    return found


if __name__ == "__main__":
    result = problems(Path(__file__).resolve().parents[1])
    print("\n".join(result) or "Repo rules: all pass")
    sys.exit(bool(result))
