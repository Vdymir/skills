# Project and media guide

Use Python 3.10+ and FFmpeg with ffprobe, libx264 and AAC on PATH. Install uv or install Pillow 10.4 through 13 in a Python environment. Run the bundled script with uv run --script or Python. Examples use the optional installed CLI.

## Create a project

```sh
reelkit init videos/race --preset gameplay
```

Copy the media into videos/race and edit reel.json. Example for two clips and a still, with optional audio tracks:

```json
{
  "accent": "#FFDC54",
  "voice": "voice.mp3",
  "music": "bed.wav",
  "shots": [
    {"file":"track.mp4","start":1.5,"seconds":3,"title":"¿Conoces\nesta curva?","caption":"¿Conoces esta curva?"},
    {"file":"turn.mov","seconds":4,"title":"Frena aquí","caption":"Frena antes de entrar en la curva."},
    {"file":"result.png","seconds":2,"title":"¿Tu récord?"}
  ]
}
```

- All paths are relative to the project. Use trusted local files. Supported extensions include MP4, MOV, MKV, WebM, JPEG, PNG and WebP. Audio accepts WAV, MP3, M4A, FLAC and OGG.
- Use 1–60 shots, up to 60 seconds per shot and 180 seconds total. Times are seconds quantized to 30 fps. The optional start offsets a video source. Stills are static. The renderer center-crops and uses hard cuts. Prepare transitions and special effects in source clips.
- Titles are burned in. Use one to three short lines. Set REELKIT_FONT to a local font path for additional scripts. Check glyph coverage visually.
- Captions are optional per shot and default to the title. An empty caption skips that cue. A separate SRT and a selectable MP4 subtitle track follow shot boundaries. They do not automatically follow individual spoken words.
- Original clip audio is muted. Omit unused audio fields. Both separate tracks begin at zero. Shorter audio gets silence padding. Longer music is trimmed and long narration is rejected. The mixer targets lower music loudness when narration is present. Listen before delivery.

## Optional speech

Use an existing recording or export from any TTS tool. For Edge speech, install edge-tts on PATH or use uvx. This sends the script to an external service. Confirm the text is suitable for sharing and check provider terms for the intended use. Availability may change.

```sh
reelkit voices es-
reelkit voice videos/race/script.txt videos/race/voice.mp3 --voice es-VE-SebastianNeural --rate=+4%
```

Use a UTF-8 plain text script. The companion voice.srt contains provider timings. Align shots and caption text using those timings. Add voice.mp3 to the voice field. Keep the provider SRT separate from the shot captions.

## Export

```sh
reelkit board videos/race
reelkit render videos/race
reelkit render videos/race --full
reelkit verify videos/race/renders/final.mp4
```

Board writes board.jpg, cover.jpg and captions.srt inside renders. Rendering refreshes those files and replaces final.mp4. Save a copy before revising. Draft size is 540×960. Full size is 1080×1920. Verify decodes the file and checks aspect ratio, codec, average frame timing and audio duration. Check legibility and synchronization manually.
