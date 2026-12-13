#!/usr/bin/env node
/**
 * CLI wrapper for agy-voice sharing the exact same service layer as mcp-server.mjs.
 */

import {
  actionList,
  actionRelease,
  actionSetDefault,
  actionSpeak,
  actionStatus,
} from '../src/service.mjs'

function parseArgs(argv) {
  const opts = {
    text: '',
    voice: '',
    speed: undefined,
    savePath: '',
    wait: true,
    list: false,
    status: false,
    release: false,
    setDefault: false,
    idleMinutes: undefined,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--text' || arg === '-t') {
      opts.text = argv[++i] ?? ''
    } else if (arg === '--voice' || arg === '-v') {
      opts.voice = argv[++i] ?? ''
    } else if (arg === '--speed' || arg === '-s') {
      opts.speed = Number(argv[++i])
    } else if (arg === '--save' || arg === '-o') {
      opts.savePath = argv[++i] ?? ''
    } else if (arg === '--no-wait') {
      opts.wait = false
    } else if (arg === '--list') {
      opts.list = true
    } else if (arg === '--status') {
      opts.status = true
    } else if (arg === '--release') {
      opts.release = true
    } else if (arg === '--set-default') {
      opts.setDefault = true
    } else if (arg === '--idle-minutes') {
      opts.idleMinutes = Number(argv[++i])
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true
    }
  }
  return opts
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('Usage: speak-cli.mjs [--text "..." [--voice name] [--speed 1.0] [--no-wait]] [--list] [--status] [--release] [--set-default --voice name]')
    return
  }

  if (opts.status) {
    console.log(JSON.stringify(await actionStatus(), null, 2))
    return
  }
  if (opts.list) {
    console.log(JSON.stringify(await actionList(), null, 2))
    return
  }
  if (opts.release) {
    console.log(JSON.stringify(await actionRelease(), null, 2))
    return
  }
  if (opts.setDefault) {
    console.log(JSON.stringify(await actionSetDefault({
      voice: opts.voice || undefined,
      speed: opts.speed,
      idleShutdownMinutes: opts.idleMinutes,
    }), null, 2))
    return
  }
  if (!opts.text) {
    console.error('Error: --text is required when not using --list, --status, --release, or --set-default.')
    process.exitCode = 1
    return
  }

  const res = await actionSpeak({
    text: opts.text,
    voice: opts.voice,
    speed: opts.speed,
    wait: opts.wait,
    savePath: opts.savePath,
  })
  console.log(JSON.stringify(res, null, 2))
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }))
  process.exitCode = 1
})
