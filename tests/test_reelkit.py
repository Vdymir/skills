import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import reelkit as rk


class Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "project with spaces"

    def test_demo(self):
        rk.init(self.root, "launch", True)
        out = self.root / "renders"
        rk.verify(out / "final.mp4", 180)
        self.assertIn("00:00:06,000", (out / "captions.srt").read_text())
        self.assertTrue((out / "board.jpg").is_file())
        with self.assertRaises(FileExistsError):
            rk.init(self.root, "tutorial", False)

    def test_clip_mix(self):
        self.root.mkdir()
        rk.ff(
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x240:rate=24:duration=2",
            "-c:v",
            "libx264",
            self.root / "clip.mp4",
        )
        rk.ff("-f", "lavfi", "-i", "anullsrc=d=0.6", self.root / "sound.wav")
        shot = {"file": "clip.mp4", "seconds": 0.7, "start": 0.4, "title": "¿Listos?"}
        cfg = {"shots": [shot, shot], "voice": "sound.wav", "music": "sound.wav"}
        f = self.root / "reel.json"
        f.write_text(json.dumps(cfg))
        rk.build(self.root, True)
        out = self.root / "renders" / "final.mp4"
        rk.verify(out, 42)
        self.assertEqual(
            [s["codec_name"] for s in rk.probe(out)["streams"]],
            ["h264", "aac", "mov_text"],
        )
        shot["seconds"] = 5
        f.write_text(json.dumps(cfg))
        with self.assertRaisesRegex(ValueError, "too short"):
            rk.plan(self.root)

    def test_paths(self):
        self.root.mkdir()
        outside = self.root.parent / "other.jpg"
        outside.touch()
        for name in ("../other.jpg", str(outside), "https://example.org/test.png"):
            with self.assertRaises(ValueError):
                rk.asset(self.root, name, rk.STILLS)

    def test_timing(self):
        self.assertEqual(rk.stamp(1799), "00:00:59,967")
        self.assertEqual(rk.stamp(1800), "00:01:00,000")

    def test_install(self):
        cmd = [sys.executable, "install.py", "codex", "--dest", str(self.root)]
        subprocess.run(cmd, check=True)
        self.assertTrue((self.root / "reelkit" / "SKILL.md").is_file())
        self.assertNotEqual(
            subprocess.run(cmd, check=False, capture_output=True).returncode, 0
        )
