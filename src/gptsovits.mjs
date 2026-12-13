import { spawn } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getTempDir, readJsonSafe } from './config.mjs'

const RUNTIME_PATH = () => join(getTempDir(), 'runtime.json')
const API_YAML_PATH = () => join(getTempDir(), 'gptsovits_api.yaml')
const API_LOG_PATH = () => join(getTempDir(), 'gptsovits_api.log')

function readRuntimeState() {
  return readJsonSafe(RUNTIME_PATH()) || {}
}

function writeRuntimeState(patch) {
  const next = { ...readRuntimeState(), ...patch }
  writeFileSync(RUNTIME_PATH(), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

function clearRuntimeState() {
  try {
    rmSync(RUNTIME_PATH(), { force: true })
  } catch {
    /* ignore */
  }
}

/** Probe whether GPT-SoVITS api_v2.py is listening on serverUrl. */
export async function probeServer(serverUrl, timeoutMs = 2000) {
  const base = String(serverUrl || 'http://127.0.0.1:9880').replace(/\/+$/, '')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    await fetch(`${base}/control`, { method: 'GET', signal: controller.signal })
    return { listening: true, serverUrl: base }
  } catch (err) {
    // Any HTTP error response still proves the socket is listening; fetch only throws on network/abort
    return { listening: false, serverUrl: base, reason: String(err?.message || err) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Strip Markdown syntax, code blocks, URLs and tables into clean spoken prose
 * while keeping natural Chinese punctuation.
 */
export function sanitizeSpokenText(input) {
  if (typeof input !== 'string') return ''
  let text = input
    // Remove fenced code blocks
    .replace(/```[\s\S]*?```/g, ' ')
    // Remove inline code backticks while keeping short identifier text
    .replace(/`([^`\n]+)`/g, '$1')
    // Convert markdown links [label](url) -> label
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove raw URLs
    .replace(/https?:\/\/\S+/gi, ' ')
    // Remove markdown headings, blockquotes, list markers, emphasis
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    // Remove markdown table separator lines and pipes
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, ' ')
    .replace(/\|/g, '，')
    // Collapse whitespace and newlines into natural pauses
    .replace(/\r?\n+/g, '。')
    .replace(/\s{2,}/g, ' ')
    .replace(/[。]{2,}/g, '。')
    .trim()

  return text
}

/** Read WAV duration in seconds from RIFF/WAVE header. */
export function wavDuration(filePath) {
  let buf
  try {
    buf = readFileSync(filePath)
  } catch {
    return 0
  }
  if (buf.length < 44) return 0
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return 0

  let offset = 12
  let byteRate = 0
  let dataSize = 0
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ' && body + 16 <= buf.length) {
      byteRate = buf.readUInt32LE(body + 8)
    } else if (id === 'data') {
      dataSize = Math.min(size, buf.length - body)
    }
    offset = body + size + (size % 2)
  }
  if (byteRate <= 0 || dataSize <= 0) return 0
  return Math.round((dataSize / byteRate) * 100) / 100
}

/**
 * Normalize 16-bit signed PCM WAV peak loudness in-place without clipping.
 * Returns { rawPeakPct, peakPct, appliedGain }.
 */
export function normalizeWavPeak(buf, { targetPeakPct = 78, maxGain = 2.6 } = {}) {
  let pos = 12
  let dataOff = -1
  let dataLen = 0
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4)
    const size = buf.readUInt32LE(pos + 4)
    const body = pos + 8
    if (id === 'data') {
      dataOff = body
      dataLen = Math.min(size, buf.length - body)
      break
    }
    pos = body + size + (size % 2)
  }
  if (dataOff < 0 || dataLen < 2) {
    return { rawPeakPct: 0, peakPct: 0, appliedGain: 1 }
  }

  let rawPeak = 0
  for (let i = 0; i + 1 < dataLen; i += 2) {
    const abs = Math.abs(buf.readInt16LE(dataOff + i))
    if (abs > rawPeak) rawPeak = abs
  }

  const rawPeakPct = Math.round((rawPeak / 32768) * 1000) / 10
  if (targetPeakPct <= 0 || rawPeak <= 0 || rawPeakPct >= targetPeakPct) {
    return { rawPeakPct, peakPct: rawPeakPct, appliedGain: 1 }
  }

  const gain = Math.min(targetPeakPct / rawPeakPct, maxGain)
  let newPeak = 0
  for (let i = 0; i + 1 < dataLen; i += 2) {
    let sample = Math.round(buf.readInt16LE(dataOff + i) * gain)
    if (sample > 32767) sample = 32767
    else if (sample < -32768) sample = -32768
    buf.writeInt16LE(sample, dataOff + i)
    const abs = Math.abs(sample)
    if (abs > newPeak) newPeak = abs
  }

  return {
    rawPeakPct,
    peakPct: Math.round((newPeak / 32768) * 1000) / 10,
    appliedGain: Math.round(gain * 100) / 100,
  }
}

function parsePort(serverUrl) {
  try {
    const u = new URL(serverUrl)
    return u.port || (u.protocol === 'https:' ? '443' : '80')
  } catch {
    return '9880'
  }
}

function writeApiYaml(pack, config) {
  const lines = [
    'custom:',
    '  bert_base_path: GPT_SoVITS/pretrained_models/chinese-roberta-wwm-ext-large',
    '  cnhuhbert_base_path: GPT_SoVITS/pretrained_models/chinese-hubert-base',
    `  device: ${config.device || 'cpu'}`,
    `  is_half: ${config.isHalf ? 'true' : 'false'}`,
    `  t2s_weights_path: "${pack.gpt}"`,
    `  version: ${pack.version || 'v2'}`,
    `  vits_weights_path: "${pack.sovits}"`,
  ]
  writeFileSync(API_YAML_PATH(), `${lines.join('\n')}\n`, 'utf8')
}

async function switchWeightsIfNeeded(pack, config, runtime) {
  const base = config.serverUrl
  const knownGpt = runtime.gpt || ''
  const knownSovits = runtime.sovits || ''

  // If runtime state has no weight record yet (externally launched server),
  // avoid triggering an unnecessary reload when using DSH's default voice or
  // identical weights.
  if (!knownGpt && !knownSovits) {
    if (!config.dshDefaultVoice || pack.name === config.dshDefaultVoice) {
      return
    }
  }

  if (knownGpt === pack.gpt && knownSovits === pack.sovits) {
    return
  }

  if (pack.gpt && pack.gpt !== knownGpt) {
    const res = await fetch(`${base}/set_gpt_weights?weights_path=${encodeURIComponent(pack.gpt)}`)
    if (!res.ok) {
      const msg = await res.text().catch(() => '')
      throw new Error(`Failed to switch GPT weights (${res.status}): ${msg.slice(0, 200)}`)
    }
  }

  if (pack.sovits && pack.sovits !== knownSovits) {
    const res = await fetch(`${base}/set_sovits_weights?weights_path=${encodeURIComponent(pack.sovits)}`)
    if (!res.ok) {
      const msg = await res.text().catch(() => '')
      throw new Error(`Failed to switch SoVITS weights (${res.status}): ${msg.slice(0, 200)}`)
    }
  }

  writeRuntimeState({
    gpt: pack.gpt,
    sovits: pack.sovits,
    version: pack.version,
    voice: pack.name,
  })
}

async function spawnServer(pack, config) {
  if (!config.engineRoot || !existsSync(join(config.engineRoot, 'api_v2.py'))) {
    throw new Error(`GPT-SoVITS api_v2.py not found under engineRoot: ${config.engineRoot || '(unset)'}`)
  }

  writeApiYaml(pack, config)
  const port = parsePort(config.serverUrl)
  const logFd = openSync(API_LOG_PATH(), 'a')
  try {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const child = spawn(
      config.python,
      ['api_v2.py', '-c', API_YAML_PATH(), '-a', '127.0.0.1', '-p', String(port)],
      {
        cwd: config.engineRoot,
        detached: true,
        windowsHide: true,
        stdio: ['ignore', logFd, logFd],
        env,
      },
    )
    child.unref()
  } finally {
    closeSync(logFd)
  }

  const deadline = Date.now() + 180_000
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500))
    const status = await probeServer(config.serverUrl, 2000)
    if (status.listening) {
      return writeRuntimeState({
        startedByAgy: true,
        gpt: pack.gpt,
        sovits: pack.sovits,
        version: pack.version,
        voice: pack.name,
        startedAt: new Date().toISOString(),
        lastUsedAt: Date.now(),
      })
    }
  }
  throw new Error(`Timed out waiting for GPT-SoVITS on ${config.serverUrl}; inspect ${API_LOG_PATH()}`)
}

/**
 * Ensure GPT-SoVITS singleton is available. Never spawns a duplicate process
 * when serverUrl is already listening.
 */
export async function ensureRunning(pack, config) {
  const probe = await probeServer(config.serverUrl, 2000)
  if (probe.listening) {
    const runtime = readRuntimeState()
    await switchWeightsIfNeeded(pack, config, runtime)
    return { reused: true, startedByAgy: Boolean(runtime.startedByAgy) }
  }

  await spawnServer(pack, config)
  return { reused: false, startedByAgy: true }
}

/** Synthesize speech to a temporary WAV file and return metadata. */
export async function synthesize({ text, pack, config, speed }) {
  if (!pack?.healthy) {
    throw new Error(`Voice pack "${pack?.name || 'unknown'}" is incomplete: ${pack?.problem || 'missing fields'}`)
  }

  const cleanText = sanitizeSpokenText(text)
  if (!cleanText) {
    throw new Error('No speakable text remained after sanitization.')
  }

  const serverInfo = await ensureRunning(pack, config)
  const startedAt = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 300_000)

  try {
    const response = await fetch(`${config.serverUrl}/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        text: cleanText,
        text_lang: config.textLang || 'zh',
        ref_audio_path: pack.reference,
        prompt_text: pack.promptText,
        prompt_lang: config.promptLang || 'zh',
        top_k: 15,
        top_p: 1,
        temperature: 1,
        text_split_method: 'cut5',
        batch_size: 1,
        speed_factor: Number.isFinite(Number(speed)) && Number(speed) > 0 ? Number(speed) : config.speed,
        seed: -1,
        media_type: 'wav',
        streaming_mode: false,
        parallel_infer: true,
        repetition_penalty: 1.35,
        sample_steps: 32,
        super_sampling: false,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`GPT-SoVITS /tts HTTP ${response.status}: ${detail.slice(0, 300)}`)
    }

    const wavBytes = Buffer.from(await response.arrayBuffer())
    if (wavBytes.length < 44 || wavBytes.toString('ascii', 0, 4) !== 'RIFF') {
      throw new Error('GPT-SoVITS /tts returned invalid or empty WAV payload.')
    }

    const loudness = normalizeWavPeak(wavBytes, {
      targetPeakPct: config.targetPeakPct,
      maxGain: config.maxGain,
    })

    const wavPath = join(getTempDir(), `tts-${Date.now()}-${process.pid}.wav`)
    writeFileSync(wavPath, wavBytes)
    const durationSeconds = wavDuration(wavPath)
    const synthSeconds = Math.round(((Date.now() - startedAt) / 1000) * 100) / 100

    writeRuntimeState({
      startedByAgy: serverInfo.startedByAgy,
      lastUsedAt: Date.now(),
      voice: pack.name,
      gpt: pack.gpt,
      sovits: pack.sovits,
      version: pack.version,
    })

    return {
      wavPath,
      cleanText,
      voice: pack.name,
      bytes: wavBytes.length,
      durationSeconds,
      synthSeconds,
      rawPeakPct: loudness.rawPeakPct,
      peakPct: loudness.peakPct,
      appliedGain: loudness.appliedGain,
      reusedServer: serverInfo.reused,
      startedByAgy: serverInfo.startedByAgy,
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Gracefully shut down GPT-SoVITS via /control to free memory. */
export async function releaseServer(config) {
  const before = await probeServer(config.serverUrl, 1500)
  if (!before.listening) {
    clearRuntimeState()
    return { released: false, alreadyStopped: true, serverUrl: config.serverUrl }
  }

  try {
    await fetch(`${config.serverUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'exit' }),
    }).catch(() => {})
  } catch {
    /* ignore */
  }

  await fetch(`${config.serverUrl}/control?command=exit`).catch(() => {})

  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 400))
    const check = await probeServer(config.serverUrl, 800)
    if (!check.listening) {
      clearRuntimeState()
      return { released: true, alreadyStopped: false, serverUrl: config.serverUrl }
    }
  }

  return { released: false, alreadyStopped: false, serverUrl: config.serverUrl, warning: 'Server still responding after 8s' }
}

/**
 * Query PID & memory usage of the listening port on demand (never polled in background).
 */
export async function getServerStatus(config) {
  const probe = await probeServer(config.serverUrl, 1500)
  const runtime = readRuntimeState()
  const port = Number(parsePort(config.serverUrl)) || 9880
  let processInfo = null

  if (probe.listening && process.platform === 'win32') {
    processInfo = await queryWindowsPortProcess(port)
  }

  return {
    listening: probe.listening,
    serverUrl: config.serverUrl,
    startedByAgy: Boolean(runtime.startedByAgy),
    activeVoice: runtime.voice || config.defaultVoice || config.dshDefaultVoice || '',
    lastUsedAt: runtime.lastUsedAt ? new Date(runtime.lastUsedAt).toISOString() : null,
    idleShutdownMinutes: config.idleShutdownMinutes,
    engineRoot: config.engineRoot,
    device: config.device,
    process: processInfo,
  }
}

function queryWindowsPortProcess(port) {
  return new Promise((resolve) => {
    const ps = `
      $conn = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($conn) {
        $p = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
        if ($p) {
          [PSCustomObject]@{
            pid = $p.Id
            name = $p.ProcessName
            workingSetMB = [math]::Round($p.WorkingSet64 / 1MB, 1)
            privateMemoryMB = [math]::Round($p.PrivateMemorySize64 / 1MB, 1)
          } | ConvertTo-Json -Compress
        }
      }
    `
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    let out = ''
    const timer = setTimeout(() => {
      try { child.kill() } catch {}
      resolve(null)
    }, 4000)

    child.stdout.on('data', (chunk) => { out += chunk.toString('utf8') })
    child.on('error', () => { clearTimeout(timer); resolve(null) })
    child.on('close', () => {
      clearTimeout(timer)
      const trimmed = out.trim()
      if (!trimmed) return resolve(null)
      try {
        resolve(JSON.parse(trimmed))
      } catch {
        resolve(null)
      }
    })
  })
}

export function getRuntimeInfo() {
  return readRuntimeState()
}
