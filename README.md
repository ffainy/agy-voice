<div align="center">
  <img src="./assets/logo.svg" alt="AGY Voice Logo" width="112" height="112" />
  <h1>AGY Voice</h1>
  <p><em>本地零依赖 Antigravity 桌面端语音播报插件：复用本机 GPT-SoVITS 单例与声线包。</em></p>
  <p><strong>简体中文</strong> · <a href="./README.en.md">English</a></p>
</div>

**AGY Voice** 为 Antigravity 提供原生 MCP 语音播报与命令行工具。零外部 npm 依赖，直接复用本机监听在 `127.0.0.1:9880` 的 GPT-SoVITS `api_v2.py` 单例与声线包，避免重复启动多份模型进程吃爆内存；只在真正发声时按需拉起引擎（默认 CPU 模式），支持闲置自动回收与一键释放内存。

---

## 核心特性

- **单例复用 & 按需懒启动**：优先接入本机已运行的 `127.0.0.1:9880` GPT-SoVITS 服务；仅在未监听且需要合成时才按需启动，不常驻抢占显存与内存。
- **低内存与游戏友好**：由 AGY 拉起的引擎默认闲置 `15` 分钟自动退出（可设为 `0` 关闭），也可随时通过 `voice_release` 或 `--release` 立即优雅关闭并释放约 6 GB 内存。
- **口语净化与响度归一化**：合成前自动剥离 Markdown 标记、代码块、表格与 URL；对输出的 16-bit PCM WAV 自动做峰值归一化（默认 `targetPeakPct: 78`、`maxGain: 2.6`），音量稳定不削波。
- **零闪窗静默播放**：Windows 优先调用原生 `/target:winexe` 无窗口播放器 `native/play-wav.exe`（`System.Media.SoundPlayer`），并支持 `ffplay` / `mpv` 兜底，播完自动清理临时 WAV。
- **多目录声线复用**：同时扫描 `~/.agy-voice/voice-packs` 与 `~/.dsh/voice-packs`（同名时前者优先），不修改 `~/.dsh/voice/config.json`。

---

## MCP 工具与 CLI 用法

插件通过 `mcp_config.json` 暴露 5 个工具（运行时服务名 `agy-voice_voice`）：

| 工具名 | 加载方式 | 说明 |
| --- | --- | --- |
| `voice_speak` | `eager`（常驻直调） | 合成口语中文并播放，支持指定 `voice`、`speed` 与异步 `wait: false` |
| `voice_list` | lazy | 列出所有声线包、健康状态与当前默认声线 |
| `voice_set_default` | lazy | 设置默认声线、语速或闲置自动退出分钟数（写入 `~/.agy-voice/config.json`） |
| `voice_status` | lazy | 检查 `127.0.0.1:9880` 服务状态、当前声线与进程内存占用 |
| `voice_release` | lazy | 优雅关闭本机 GPT-SoVITS 引擎释放内存 |

命令行回退入口 `scripts/speak-cli.mjs` 共享同一套服务层：

```bash
node scripts/speak-cli.mjs --status
node scripts/speak-cli.mjs --list
node scripts/speak-cli.mjs --text "测试完成，全部通过" --voice doubao --speed 1.0
node scripts/speak-cli.mjs --text "导出语音文件" --save out.wav --no-wait
node scripts/speak-cli.mjs --set-default --voice doubao --idle-minutes 15
node scripts/speak-cli.mjs --release
```

---

## 安装、声线包与配置

- **前置要求**：Node.js 22+；本机已有 GPT-SoVITS（含 `api_v2.py` 与 `GPT_SoVITS/pretrained_models`）及至少一个声线包。
- **本地挂载**：在 `~/.gemini/config/plugins.json` 中直挂源码目录（或运行 `agy plugin install /path/to/agy-voice`）：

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

> Windows 下切勿使用 `mklink /J` 挂进 `~/.gemini/config/plugins/`，Antigravity Language Server 会跳过 NTFS Junction。

**声线包目录结构**（放在 `~/.agy-voice/voice-packs/<name>/` 或 `~/.dsh/voice-packs/<name>/`）：

```text
<name>/
├── pack.json   # 包含 version / gpt / sovits 权重路径（以及可选 notice）
├── ref.wav     # 参考音频 .wav
└── ref.txt     # 参考文本（或 prompt.txt）
```

**配置文件与临时目录**：
- 用户配置存放在 `~/.agy-voice/config.json`（缺失字段只读回退 `~/.dsh/voice/config.json`）。
- 临时文件（`runtime.json`、`gptsovits_api.yaml`、`gptsovits_api.log` 与瞬态 WAV）可通过 `AGY_VOICE_TEMP_DIR` 指定；Windows 若存在 `H:\` 盘则默认写入 `H:\_temp\agy-voice`（避免占用 C 盘空间），其余环境回退系统临时目录。

---

## 目录结构与校验

```text
agy-voice/
├── plugin.json             # 插件清单
├── mcp_config.json         # MCP Stdio 服务声明
├── rules/AGENTS.md         # 语音播报与内存释放引导规则
├── assets/logo.svg         # 插件图标
├── native/                 # Windows 无窗口 WAV 播放器源码与二进制
├── scripts/
│   ├── mcp-server.mjs      # MCP Server 入口
│   └── speak-cli.mjs       # 命令行工具入口
└── src/                    # 配置、声线加载、GPT-SoVITS 客户端与播放器
```

```bash
agy plugin validate --strict .   # 校验插件清单、Rules 与 MCP 配置
```
