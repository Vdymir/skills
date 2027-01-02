# Skills

A collection of agent skills for Codex, Claude Code and Cursor. Each skill lives in its own folder under [skills/](skills/).

| Skill | What it does |
| --- | --- |
| [ReelKit](#reelkit) | Plans and renders vertical videos from product footage |
| [MotorKit](#motorkit) | Models cars and motorcycles as code for games |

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

## [MotorKit](skills/motorkit/)

**Model cars and motorcycles as code, close to a reference and light enough for phones.**

[Guía en español](README.es.md#motorkit) · [Bob](skills/motorkit/references/bob.md) · [Cars](skills/motorkit/references/car.md) · [Motorcycles](skills/motorkit/references/motorcycle.md) · [Levels of detail](skills/motorkit/references/finish.md) · [In the game](skills/motorkit/references/game.md)

The vehicle is a few text files that [Bob](https://github.com/bndrwe/bob) turns into solids in seconds. One page of sizes decides where everything goes, so nobody starts from nothing: copy an example, change its page, and there is a whole vehicle with other wheels, another length and another roof. Then an agent, or three at the same time, replaces what gives it its character. The skill brings the ready made pieces and the tools around them:

- a studio that lays your reference and your model side by side, from the same spot and with the same lens;
- a way to find where ordinary photos were taken from, so you can measure on them;
- a build that writes four levels of detail from one model, each one inside of its number of triangles;
- a check that finds open parts, pieces that hang in the air, flickering surfaces, holes, joints that hit something and how far a motorcycle can lean, with the camera that shows each problem;
- a loader for Three.js, with wheels, steering, fork and lamps that move and shine by their name.

The three vehicles below are included. They were modeled from scratch and have no image textures. An agent that had never used the skill got the hatchback out of the coupe in 14 minutes.

![A coupe, a hatchback and a roadster made with MotorKit](examples/motorkit.jpg)

### Try it

Install [Bun](https://bun.sh) and Chrome. Without Chrome run `bunx playwright-core install chromium`. Bob has builds for macOS, Windows and Linux on x86-64: the first run downloads version 1.3.3 and checks the file.

```sh
git clone https://github.com/Vdymir/skills.git
cd skills/skills/motorkit
bun install
bun run studio examples/coupe
bun run build examples/coupe
bun run measure examples/coupe
```

Open **studio/now/sheet.jpg**. Change a number in examples/coupe/parts/00-layout.pipe and run it again: the rest of the car follows. To compare with pictures of your own, save them as side.jpg, front34.jpg and so on, and add `--ref your-pictures/`. The files for the game are in **build/**.

### Install the agent skill

```sh
uv run python install.py claude motorkit
# Alternatives
uv run python install.py codex motorkit
uv run python install.py cursor motorkit
```

Start a fresh agent session and try this prompt.

> Use $motorkit to build a small wagon for my Three.js game from the pictures in my reference folder. On phones it has to stay under 25,000 triangles. Show me the list of differences before you model.

Use references that you may look at, leave logos and names out, and check the rights that apply before you ship a close likeness of a real vehicle.

## Contribute

Run the tests before submitting changes: `uv run python -m unittest discover -s tests -v` for ReelKit, and `bun test` and `bun run check` in skills/motorkit for MotorKit. Include a small reproducible case for renderer bugs. Use synthetic or redistributable media and keep private recordings, keys and account data out of issues and commits.

[MIT license](LICENSE). External programs, services and user media retain their own terms.
