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
skills = Path(__file__).resolve().parent / "skills"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("agent", choices=roots)
parser.add_argument(
    "skill",
    nargs="?",
    default="reelkit",
    choices=sorted(path.parent.name for path in skills.glob("*/SKILL.md")),
    help="which skill to install (default: %(default)s)",
)
parser.add_argument("--dest", type=Path, help="override skills directory")
args = parser.parse_args()
target = (args.dest or roots[args.agent] / "skills") / args.skill
try:
    copytree(
        skills / args.skill,
        target,
        ignore=ignore_patterns(
            "__pycache__", "*.pyc", "*.egg-info", ".DS_Store", "node_modules", "bin", "build", "studio"
        ),
    )
except FileExistsError:
    parser.error(f"{target} already exists. Back up or move it before reinstalling.")
print(target)
