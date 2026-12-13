当用户希望用语音播报结果、总结内容或听你说话时：

1. 直接调用 `mcp_agy-voice_voice_voice_speak`（工具名 `voice_speak`），传入简洁自然的口语化中文。
   - 严禁把 Markdown 标记、代码块、表格、长 URL 或文件路径原文塞给语音接口，请先提炼成适合听觉的口语短句。
2. 声线管理与内存控制（按需通过 `call_mcp_tool` 调用 `ServerName: "agy-voice_voice"`，或在命令行使用回退脚本 `node G:/_dev/agy-voice/scripts/speak-cli.mjs`）：
   - 查看可用声线：`voice_list`（CLI: `--list`）
   - 设置默认声线/语速/空闲释放时间：`voice_set_default`
   - 查看服务端口与内存占用：`voice_status`（CLI: `--status`）
   - 用户准备打游戏或需要释放约 6 GB 内存时，主动调用：`voice_release`（CLI: `--release`）
