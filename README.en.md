<div align="center">
  <img src="./assets/logo.svg" alt="AGY Voice Logo" width="112" height="112" />
  <h1>AGY Voice</h1>
  <p><em>Zero-dependency local TTS plugin for Antigravity desktop, reusing your GPT-SoVITS singleton and voice packs.</em></p>
  <p><a href="./README.md">简体中文</a> · <strong>English</strong></p>
</div>

**AGY Voice** brings native MCP speech synthesis and a matching CLI to Antigravity desktop. With zero external npm dependencies, it reuses a single local GPT-SoVITS `api_v2.py` instance (`127.0.0.1:9880`) and existing voice packs without spawning duplicate model processes; it starts the engine lazily on demand (in CPU mode by default), auto-releases idle memory, and supports one-click shutdown before gaming.

---

## Features

- **Singleton Reuse & Lazy Launch**: Connects to an already-listening `127.0.0.1:9880` GPT-SoVITS server whenever present; spawns one on demand only when speech is requested and no server is running.
- **Low-Memory & Gaming Friendly**: An engine started by AGY automatically shuts down after `15` minutes of inactivity by default (`0` disables), or you can call `voice_release` / `--release` anytime to immediately reclaim ~6 GB of RAM.
- **Spoken-Prose Sanitization & Loudness Normalization**: Strips Markdown syntax, fenced code blocks, tables, and URLs before synthesis, then applies peak normalization (`targetPeakPct: 78`, `maxGain: 2.6`) to 16-bit PCM WAV output without clipping.
- **Windowless Playback**: Uses a native `/target:winexe` `System.Media.SoundPlayer` wrapper (`native/play-wav.exe`) on Windows for zero console/SDL window flash, falling back to `ffplay` / `mpv`, and cleans up temporary WAV files automatically.
- **Multi-Directory Voice Packs**: Scans both `~/.agy-voice/voice-packs` and `~/.dsh/voice-packs` (earlier directory wins on name collisions) while never mutating `~/.dsh/voice/config.json`.

---

## MCP Tools & CLI

Configured via `mcp_config.json` (runtime server name: `agy-voice_voice`):

| Tool | Loading | Purpose |
| --- | --- | --- |
| `voice_speak` | `eager` | Synthesize spoken Chinese and play it aloud (`voice`, `speed`, `wait`) |
| `voice_list` | lazy | List discovered voice packs, health status, and active default |
| `voice_set_default` | lazy | Persist default voice, speed, or idle auto-release minutes to `~/.agy-voice/config.json` |
| `voice_status` | lazy | Inspect `127.0.0.1:9880` status, active voice, and memory footprint |
| `voice_release` | lazy | Gracefully shut down the local GPT-SoVITS server to free RAM |

The CLI entrypoint `scripts/speak-cli.mjs` shares the exact same service layer:

```bash
node scripts/speak-cli.mjs --status
node scripts/speak-cli.mjs --list
node scripts/speak-cli.mjs --text "All checks passed." --voice doubao --speed 1.0
node scripts/speak-cli.mjs --text "Export audio" --save out.wav --no-wait
node scripts/speak-cli.mjs --set-default --voice doubao --idle-minutes 15
node scripts/speak-cli.mjs --release
```

---

## Installation, Voice Packs & Config

- **Prerequisites**: Node.js 22+; a local GPT-SoVITS setup (`api_v2.py` + `GPT_SoVITS/pretrained_models`) and at least one voice pack.
- **Local Mounting**: Register the source directory in `~/.gemini/config/plugins.json` (or run `agy plugin install /path/to/agy-voice`):

```json
{
  "entries": [
    {
      "path": "G:/_dev",
      "include_only": ["agy-voice"]
    }
  ]
}
```

> On Windows, do not use `mklink /J` inside `~/.gemini/config/plugins/`: Antigravity's plugin scanner skips NTFS Junctions.

**Voice pack structure** (under `~/.agy-voice/voice-packs/<name>/` or `~/.dsh/voice-packs/<name>/`):

```text
<name>/
├── pack.json   # version, gpt and sovits weight paths (plus optional notice)
├── ref.wav     # reference .wav audio
└── ref.txt     # reference transcript (or prompt.txt)
```

**Config & Temporary Files**:
- Settings live in `~/.agy-voice/config.json` (read-only fallback to `~/.dsh/voice/config.json` for unset fields).
- Temporary runtime files (`runtime.json`, `gptsovits_api.yaml`, `gptsovits_api.log`, transient WAVs) respect `AGY_VOICE_TEMP_DIR`; on Windows they default to `H:\_temp\agy-voice` when `H:\` exists to keep the `C:` drive clean, falling back to the OS temp directory otherwise.

---

## Structure & Validation

```text
agy-voice/
├── plugin.json             # Plugin manifest
├── mcp_config.json         # MCP stdio server definition
├── rules/AGENTS.md         # Guidance for spoken responses & memory release
├── assets/logo.svg         # Plugin emblem
├── native/                 # Windowless Windows WAV player source & binary
├── scripts/
│   ├── mcp-server.mjs      # MCP server entrypoint
│   └── speak-cli.mjs       # CLI wrapper entrypoint
└── src/                    # Config, voice store, GPT-SoVITS client & player
```

```bash
agy plugin validate --strict .   # Validate manifest, rules, and MCP config
```
