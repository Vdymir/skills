# /// script
# requires-python = ">=3.10"
# dependencies = ["Pillow>=10.4,<14"]
# ///
"""ReelKit — storyboard and render local vertical video projects."""

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

FPS = 30
PRESETS = {
    "launch": ["The question", "Show the product", "Launch date"],
    "gameplay": ["The challenge", "The decisive move", "Who would you race?"],
    "cinematic": ["The stakes", "The reveal", "The title"],
    "tutorial": ["The problem", "Show one action", "The result"],
}
STILLS = {".jpg", ".jpeg", ".png", ".webp"}
MOVIES = {".mp4", ".mov", ".webm", ".mkv"}
AUDIO = {".wav", ".mp3", ".m4a", ".flac", ".ogg"}


def run(*args):
    return subprocess.run(
        [str(a) for a in args], check=True, stdout=subprocess.PIPE
    ).stdout


def ff(*args):
    return run("ffmpeg", "-nostdin", "-v", "error", "-y", *args)


def probe(path):
    return json.loads(
        run(
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            path,
        )
    )


def doctor():
    checks = {
        k: shutil.which(k)
        for k in ["ffmpeg", "ffprobe", "uvx", "edge-tts", "playwright", "blender"]
    }
    for name, path in checks.items():
        print(
            name, path or ("missing" if name in ("ffmpeg", "ffprobe") else "optional")
        )
    if not checks["ffmpeg"] or not checks["ffprobe"]:
        raise ValueError("Install FFmpeg with ffprobe, libx264 and AAC.")
    encoders = run("ffmpeg", "-hide_banner", "-encoders").decode()
    for codec in ["libx264", " aac "]:
        if codec not in encoders:
            raise ValueError("Missing encoder " + codec)


def asset(root, name, extensions):
    if not isinstance(name, str) or Path(name).is_absolute():
        raise ValueError("Use relative media paths")
    path = (root / name).resolve()
    if (
        not path.is_relative_to(root)
        or path.suffix.lower() not in extensions
        or not path.is_file()
    ):
        raise ValueError(f"Missing or unsupported project media: {name}")
    return path


def font(size):
    for face in [
        os.getenv("REELKIT_FONT"),
        "DejaVuSans-Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "arialbd.ttf",
    ]:
        if not face:
            continue
        try:
            return ImageFont.truetype(face, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def overlay(label, accent, w, h):
    layer = Image.new("RGBA", (w, h))
    draw = ImageDraw.Draw(layer)
    lines = label.splitlines()
    if not 1 <= len(lines) <= 3 or any(not line.strip() for line in lines):
        raise ValueError("Use 1–3 nonempty title lines")
    for y in range(int(h * 0.44)):
        draw.line(
            (0, y, w, y), fill=(6, 10, 23, int(196 * min(1, (0.44 - y / h) / 0.17)))
        )
    for size in range(int(0.108 * w), int(0.039 * w), -1):
        face = font(size)
        if max(face.getlength(line) for line in lines) < 0.79 * w:
            break
    else:
        raise ValueError(f"Shorten the title: {label}")
    for j, line in enumerate(lines):
        draw.text(
            (w * 0.47, h * 0.18 + j * size * 1.14),
            line,
            font=face,
            anchor="mm",
            fill=accent if j == len(lines) - 1 else "white",
            stroke_width=max(1, w // 450),
            stroke_fill="#101320",
        )
    return layer


def stamp(frames):
    ms = round(frames * 1000 / FPS)
    return (
        f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
    )


def plan(root):
    cfg = json.loads((root / "reel.json").read_text(encoding="utf-8"))
    shots = cfg["shots"]
    if not isinstance(shots, list) or not 1 <= len(shots) <= 60:
        raise ValueError("Use 1–60 shots")
    cursor = 0
    for shot in shots:
        shot["path"] = asset(root, shot["file"], STILLS | MOVIES)
        frames = round(float(shot["seconds"]) * FPS)
        start = float(shot.get("start", 0))
        if not 1 <= frames <= 1800 or not 0 <= start < 86400:
            raise ValueError("Invalid shot timing")
        if shot["path"].suffix.lower() in MOVIES:
            info = probe(shot["path"])
            video = next(
                (s for s in info["streams"] if s["codec_type"] == "video"), None
            )
            if (
                not video
                or float(video.get("duration") or info["format"]["duration"]) + 1 / FPS
                < start + frames / FPS
            ):
                raise ValueError(f"Clip too short: {shot['file']}")
        shot.update(start=start, frames=frames, at=cursor)
        cursor += frames
    if cursor > 180 * FPS:
        raise ValueError("Maximum reel duration is 180 seconds")
    return cfg, cursor


def build(root, render=False, full=False):
    cfg, count = plan(root)
    shots = cfg["shots"]
    w, h = (1080, 1920) if full else (540, 960)
    out = root / "renders"
    out.mkdir(exist_ok=True)
    cols = min(4, len(shots))
    sheet = Image.new(
        "RGB", (cols * 279, math.ceil(len(shots) / cols) * 504), "#111522"
    )
    subs = []
    with tempfile.TemporaryDirectory(dir=out) as folder:
        tmp = Path(folder)
        for j, s in enumerate(shots):
            media = s["path"]
            still = media.suffix.lower() in STILLS
            source = tmp / f"source{j}.png"
            if still:
                with Image.open(media) as pic:
                    ImageOps.fit(
                        ImageOps.exif_transpose(pic).convert("RGB"), (w, h)
                    ).save(source)
            else:
                ff(
                    "-ss",
                    s["start"],
                    "-protocol_whitelist",
                    "file,pipe",
                    "-i",
                    media,
                    "-frames:v",
                    "1",
                    "-vf",
                    f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1",
                    source,
                )
            layer = overlay(s["title"], cfg.get("accent", "#FFDC54"), w, h)
            poster = Image.open(source).convert("RGB")
            poster.paste(layer, mask=layer.getchannel("A"))
            if j == 0:
                poster.save(tmp / "cover.jpg", quality=96)
            x, y = (j % cols) * 279, (j // cols) * 504
            sheet.paste(poster.resize((270, 480)), (x, y))
            ImageDraw.Draw(sheet).text(
                (x + 5, y + 481),
                f"{j + 1:02}   {s['at'] / FPS:.2f}s",
                font=font(15),
                fill="white",
            )
            caption = s.get("caption", s["title"].replace("\n", " "))
            if caption:
                subs.append(
                    f"{len(subs) + 1}\n{stamp(s['at'])} --> {stamp(s['at'] + s['frames'])}\n{caption}\n\n"
                )
            if not render:
                continue
            layer.save(tmp / "label.png")
            inputs = (
                ["-loop", "1", "-framerate", FPS, "-i", source]
                if still
                else [
                    "-ss",
                    s["start"],
                    "-protocol_whitelist",
                    "file,pipe",
                    "-i",
                    media,
                ]
            )
            vf = f"[0:v]fps={FPS},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,tpad=stop_mode=clone:stop_duration=0.1[v];[v][1:v]overlay=0:0,format=yuv420p"
            ff(
                *inputs,
                "-i",
                tmp / "label.png",
                "-filter_complex",
                vf,
                "-frames:v",
                s["frames"],
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                18,
                tmp / f"{j}.mp4",
            )
        sheet.save(tmp / "board.jpg", quality=94)
        (tmp / "captions.srt").write_text("".join(subs), encoding="utf-8")
        if render:
            (tmp / "list.txt").write_text(
                "".join(f"file '{j}.mp4'\n" for j in range(len(shots)))
            )
            mux(root, tmp, cfg, count, bool(subs))
            verify(tmp / "final.mp4", count)
        for name in ["cover.jpg", "board.jpg", "captions.srt"] + (
            ["final.mp4"] if render else []
        ):
            (tmp / name).replace(out / name)
    print(out / ("final.mp4" if render else "board.jpg"))


def mux(root, tmp, cfg, count, subtitles):
    args = ["-f", "concat", "-safe", 1, "-i", tmp / "list.txt"]
    filters = []
    for key, target in [("voice", -15), ("music", -25 if cfg.get("voice") else -16)]:
        if not cfg.get(key):
            continue
        path = asset(root, cfg[key], AUDIO)
        if (
            key == "voice"
            and float(probe(path)["format"]["duration"]) > count / FPS + 0.05
        ):
            raise ValueError("Narration exceeds timeline. Extend the shots.")
        args += ["-protocol_whitelist", "file,pipe", "-i", path]
        n = len(filters) + 1
        filters.append(
            f"[{n}:a]loudnorm=I={target}:TP=-2:LRA=7,aresample=48000,aformat=channel_layouts=stereo,apad[a{n}]"
        )
    n = len(filters)
    if subtitles:
        args += ["-i", tmp / "captions.srt"]
    args += ["-map", "0:v", "-c:v", "copy"]
    if n:
        mix = (
            "".join(f"[a{i + 1}]" for i in range(n))
            + f"amix=inputs={n}:normalize=0,alimiter=limit=0.8:level=0:latency=1[a]"
        )
        args += [
            "-filter_complex",
            ";".join(filters + [mix]),
            "-map",
            "[a]",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
        ]
    if subtitles:
        args += ["-map", f"{n + 1}:s", "-c:s", "mov_text"]
    ff(*args, "-t", count / FPS, "-movflags", "+faststart", tmp / "final.mp4")


def verify(path, count=None):
    streams = probe(path)["streams"]
    v = next(s for s in streams if s["codec_type"] == "video")
    frames = int(v["nb_frames"])
    if (
        v["width"] * 16 != v["height"] * 9
        or v["codec_name"] != "h264"
        or (count is not None and frames != count)
        or abs(float(v["duration"]) - frames / FPS) > 0.04
    ):
        raise ValueError("Unexpected video format, timing or frame count")
    for s in streams:
        if (
            s["codec_type"] == "audio"
            and abs(float(s["duration"]) - frames / FPS) > 0.1
        ):
            raise ValueError("Audio length mismatch")
    ff("-xerror", "-i", path, "-f", "null", "-")
    print(f"{frames} frames • {frames / FPS:.2f}s • {v['width']}x{v['height']}")


def init(root, preset, demo):
    root.mkdir(parents=True, exist_ok=False)
    titles = (
        ["One orbit.\nThree views.", "Follow\nthe light.", "Your turn.\nMake a reel."]
        if demo
        else PRESETS[preset]
    )
    shots = []
    for i, title in enumerate(titles):
        name = f"shot-{i + 1}." + ("png" if demo else "mp4")
        shots.append({"file": name, "title": title, "seconds": 2})
        if demo:
            im = Image.new("RGB", (1080, 1920), "#090D20")
            d = ImageDraw.Draw(im)
            for j in range(130):
                x, y = j * 7919 % 1080, j * j * 71 % 1920
                d.ellipse((x, y, x + 3, y + 3), fill="#BACAFB")
            x, y = [(520, 1140), (195, 1180), (820, 1060)][i]
            for r in range(370, 30, -2):
                t = (370 - r) / 340
                d.ellipse(
                    (x - r, y - r, x + r, y + r),
                    fill=(int(72 + 150 * t), int(47 + 150 * t), 241),
                )
            for r in range(490, 1000, 85):
                d.ellipse(
                    (x - r, y - r // 3, x + r, y + r // 3), outline="#9EAAFF", width=3
                )
            d.ellipse((x + 290, y + 70, x + 413, y + 193), fill="#FFDC54")
            im.save(root / name)
    (root / "reel.json").write_text(
        json.dumps({"shots": shots}, indent=2) + "\n", encoding="utf-8"
    )
    if demo:
        build(root, True)
    else:
        print(root / "reel.json")


def speech(args):
    cmd = ["edge-tts"] if shutil.which("edge-tts") else ["uvx", "edge-tts"]
    if args.action == "voices":
        for line in run(*cmd, "--list-voices").decode().splitlines():
            if line.startswith(args.prefix):
                print(line)
        return
    dest = args.output.resolve()
    if dest.suffix != ".mp3" or dest.exists() or dest.with_suffix(".srt").exists():
        raise ValueError("Choose a new .mp3 path and unused companion .srt path")
    with tempfile.TemporaryDirectory(dir=dest.parent) as folder:
        media = Path(folder) / "voice.mp3"
        subtitles = media.with_suffix(".srt")
        run(
            *cmd,
            "--voice",
            args.voice,
            "--rate=" + args.rate,
            "--file",
            args.script.resolve(),
            "--write-media",
            media,
            "--write-subtitles",
            subtitles,
        )
        print(probe(media)["format"]["duration"], "seconds")
        media.replace(dest)
        subtitles.replace(dest.with_suffix(".srt"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("doctor", help="check dependencies")
    for key, help_text in [
        ("init", "create a storyboard template"),
        ("demo", "create a local sample and render it"),
        ("board", "preview the first frame of each shot"),
        ("render", "export MP4, cover, storyboard and captions"),
        ("verify", "check and decode an MP4"),
    ]:
        p = sub.add_parser(key, help=help_text)
        p.add_argument("path", type=Path)
        if key == "init":
            p.add_argument("--preset", choices=PRESETS, default="launch")
        if key == "render":
            p.add_argument("--full", action="store_true", help="1080x1920")
    p = sub.add_parser("voices", help="list Edge voices online")
    p.add_argument("prefix", nargs="?", default="")
    p = sub.add_parser("voice", help="send a text file to Edge TTS")
    p.add_argument("script", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--voice", required=True)
    p.add_argument("--rate", default="+0%")
    args = parser.parse_args()
    try:
        if args.action == "doctor":
            doctor()
        elif args.action in ("voice", "voices"):
            speech(args)
        elif args.action == "verify":
            verify(args.path.resolve())
        elif args.action in ("init", "demo"):
            init(
                args.path.resolve(),
                getattr(args, "preset", "launch"),
                args.action == "demo",
            )
        else:
            build(
                args.path.resolve(),
                args.action == "render",
                getattr(args, "full", False),
            )
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
        OverflowError,
        StopIteration,
        subprocess.CalledProcessError,
    ) as exc:
        sys.exit(f"ReelKit: {exc or 'invalid media'}")


if __name__ == "__main__":
    main()
