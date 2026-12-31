# Skills

A collection of agent skills for Codex, Claude Code and Cursor. Each skill lives in its own folder under [skills/](skills/).

## [ReelKit](skills/reelkit/)

**Turn product footage into a vertical video with an AI coding agent or a local CLI.**

[Guía en español](README.es.md) · [Project format](skills/reelkit/references/workflow.md) · [Shot recipes](skills/reelkit/references/shots.md)

ReelKit pairs a reusable agent skill with a Python and FFmpeg renderer. Plan a hook, pair each line with a real product action, preview the cut as a storyboard and export a 9:16 MP4. The included six-second demo generates its artwork locally.

![Three storyboard frames from the Orbit demo](examples/orbit.jpg)

### Try it

Install Git, Python 3.10+, [uv](https://docs.astral.sh/uv/) and [FFmpeg](https://ffmpeg.org/download.html) with ffprobe, libx264 and AAC. The first run downloads Python dependencies. The demo needs no API keys, voice service or source footage.

```sh
git clone https://github.com/Vdymir/skills.git
cd skills
uv run reelkit doctor
uv run reelkit demo videos/orbit
uv run reelkit render videos/orbit --full
```

Open **videos/orbit/renders/final.mp4**. The same folder contains a JPEG cover, storyboard and SRT subtitles. The demo is silent. Edit videos/orbit/reel.json and rerun render to change the cut. Use a fresh directory for each demo or init.

### Install the agent skill

Choose one target. The installer copies the standalone skill and refuses to overwrite an existing installation.

```sh
uv run python install.py codex
# Alternatives
uv run python install.py claude
uv run python install.py cursor
```

The targets are ~/.codex/skills, ~/.claude/skills and ~/.cursor/skills. The Codex target respects CODEX_HOME. Use `--dest .agents/skills` for a custom skills directory. Start a fresh agent session and try this prompt.

> Use $reelkit to make a 15-second launch reel from the clips in my footage folder. Open with the result, show the two actions that got us there, and end with the launch date in the brief. Show me the storyboard first.

The skill guides the agent through planning, capture and review. Actual capture depends on your agent's browser, device or game tools. The CLI works independently with local files.

### Make your own cut

```sh
uv run reelkit init videos/launch --preset launch
# Edit videos/launch/reel.json and add the referenced clips first.
uv run reelkit board videos/launch
uv run reelkit render videos/launch --full
uv run reelkit verify videos/launch/renders/final.mp4
```

Choose **launch**, **gameplay**, **cinematic** or **tutorial** for a three-beat writing template. Add shots as needed. All presets use the same center crop, static titles and hard cuts. Source audio is muted. Supply separate narration and music to mix them. Rendering stays local. Optional Edge TTS sends your script to an online service.

See the [media guide](skills/reelkit/references/workflow.md) for a complete JSON example, Spanish voice commands and export settings. Prefer pip? Run `python -m pip install .` inside a virtual environment and use `reelkit` directly.

### Contribute

Run `uv run python -m unittest discover -s tests -v` before submitting changes. Include a small reproducible case for renderer bugs. Use synthetic or redistributable media and keep private recordings, keys and account data out of issues and commits.

[MIT license](LICENSE). External programs, services and user media retain their own terms.
