---
name: reelkit
description: Produce vertical short videos for app demos, game trailers, launches and tutorials. Use for Reels, Shorts or TikTok when the user needs a script, shot list, product footage, voiceover, storyboard, subtitles or an exported MP4.
---

# ReelKit

Work in the user's language. Preserve approved copy, voice and product facts. Reuse the context already supplied. Distinguish a request for ideas from approval to produce a video. Never publish a video or upload private material without authorization.

## Plan the cut

1. Identify audience, intended action, runtime and the one thing people should remember. Confirm only missing facts that would change the video. Check dates, claims and features against the current build or supplied brief.
2. Inspect available clips, brand assets and capture tools. Use [the shot guide](references/shots.md) to select a structure. Write a timed shot list pairing each spoken line with visible proof. When the user wants options, offer short contrasting hooks before producing a full cut.
3. Run the helper using its absolute path beside this file. Replace RK below with `uv run --script /path/to/reelkit/scripts/reelkit.py` or the installed `reelkit` command. Check `RK doctor`. For missing dependencies see [the workflow](references/workflow.md).
4. Create a new project with `RK init videos/name --preset gameplay`. Keep source files unchanged. Copy approved media into that folder and edit reel.json. Replace every placeholder. Keep credentials, private dashboards and personal data out of captures.
5. Record real interactions with available browser or device tools when requested and supported. Use native in-engine camera moves for flyovers. Ask for missing footage if capture is unavailable. Label mockups and never pass synthetic scenes off as product footage.
6. Time the cut to the narration. Use local audio by default. Use online voice synthesis only for text approved for that service. Use original or authorized music. Follow [the workflow](references/workflow.md) for voice, mixing, file formats and caption timing.
7. Run `RK board videos/name` and inspect renders/board.jpg. Check cropping, contrast, typography and visual changes. Render a draft, watch transitions and listen to the mix with available tools. Fix issues and run `RK render videos/name --full`. Verify with `RK verify videos/name/renders/final.mp4`.
8. Deliver the MP4, cover and SRT with duration and any unverified checks. Clearly identify silent cuts or missing assets. Keep project files for revisions.
