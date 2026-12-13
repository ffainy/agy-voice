#!/usr/bin/env node
/**
 * AGY Voice MCP Server (stdio JSON-RPC 2.0).
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpStdioServer } from '../src/mcp-stdio.mjs'
import {
  actionList,
  actionRelease,
  actionSetDefault,
  actionSpeak,
  actionStatus,
} from '../src/service.mjs'

const ROOT_DIR = dirname(dirname(fileURLToPath(import.meta.url)))

let version = '0.1.0'
try {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'))
  if (typeof pkg.version === 'string') version = pkg.version
} catch {
  /* ignore */
}

const tools = [
  {
    name: 'voice_speak',
    description: 'Synthesize concise spoken Chinese via local GPT-SoVITS singleton and play it aloud on the desktop speakers.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Spoken text to synthesize (Markdown will be stripped automatically).' },
        voice: { type: 'string', description: 'Optional voice pack name (defaults to configured defaultVoice).' },
        speed: { type: 'number', description: 'Optional speed factor (default 1.0).' },
        wait: { type: 'boolean', description: 'Wait for audio playback to finish before returning (default true).' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    execute: async (args) => JSON.stringify(await actionSpeak(args), null, 2),
  },
  {
    name: 'voice_list',
    description: 'List all available GPT-SoVITS voice packs across ~/.agy-voice/voice-packs and ~/.dsh/voice-packs.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    execute: async () => JSON.stringify(await actionList(), null, 2),
  },
  {
    name: 'voice_set_default',
    description: 'Set default voice pack, speech speed, or idle auto-shutdown minutes in ~/.agy-voice/config.json.',
    inputSchema: {
      type: 'object',
      properties: {
        voice: { type: 'string', description: 'Voice pack name to set as AGY default.' },
        speed: { type: 'number', description: 'Default playback speed factor (e.g. 1.0).' },
        idleShutdownMinutes: { type: 'number', description: 'Auto-release minutes when AGY spawned the server (0 disables).' },
      },
      additionalProperties: false,
    },
    execute: async (args) => JSON.stringify(await actionSetDefault(args), null, 2),
  },
  {
    name: 'voice_status',
    description: 'Inspect GPT-SoVITS server status on 127.0.0.1:9880, active voice, and memory footprint.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    execute: async () => JSON.stringify(await actionStatus(), null, 2),
  },
  {
    name: 'voice_release',
    description: 'Gracefully shut down the local GPT-SoVITS server to immediately free ~6 GB RAM before gaming.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    execute: async () => JSON.stringify(await actionRelease(), null, 2),
  },
]

const server = new McpStdioServer({
  name: 'agy-voice',
  version,
  tools,
})

process.on('SIGINT', () => process.exit(0))
process.on('SIGTERM', () => process.exit(0))
process.stdin.on('end', () => process.exit(0))

server.start()
