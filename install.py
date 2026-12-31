"""Install one standalone skill without overwriting local changes."""

import argparse
import os
from pathlib import Path
from shutil import copytree, ignore_patterns

home = Path.home()
roots = {
    "codex": Path(os.environ.get("CODEX_HOME") or home / ".codex"),
    "claude": home / ".claude",
    "cursor": home / ".cursor",
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("agent", choices=roots)
parser.add_argument("--dest", type=Path, help="override skills directory")
args = parser.parse_args()
target = (args.dest or roots[args.agent] / "skills") / "reelkit"
try:
    copytree(
        Path(__file__).resolve().parent / "skills" / "reelkit",
        target,
        ignore=ignore_patterns("__pycache__", "*.pyc", "*.egg-info", ".DS_Store"),
    )
except FileExistsError:
    parser.error(f"{target} already exists. Back up or move it before reinstalling.")
print(target)
