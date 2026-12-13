import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export const AGY_VOICE_DIR = join(homedir(), '.agy-voice')
export const AGY_VOICE_CONFIG_PATH = join(AGY_VOICE_DIR, 'config.json')
export const DSH_VOICE_CONFIG_PATH = join(homedir(), '.dsh', 'voice', 'config.json')

const DEFAULT_CONFIG = {
  serverUrl: 'http://127.0.0.1:9880',
  defaultVoice: '',
  speed: 1.0,
  targetPeakPct: 78,
  maxGain: 2.6,
  textLang: 'zh',
  promptLang: 'zh',
  idleShutdownMinutes: 15,
  voiceDirs: ['~/.agy-voice/voice-packs', '~/.dsh/voice-packs'],
  engineRoot: '',
  python: '',
  device: '',
  isHalf: null,
}

/** Expand leading `~/` or `~\` to the user home directory. */
export function expandHome(targetPath) {
  if (typeof targetPath !== 'string') return ''
  const trimmed = targetPath.trim()
  if (trimmed === '~') return homedir()
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return join(homedir(), trimmed.slice(2))
  }
  return trimmed
}

/** Read JSON file stripping any UTF-8 BOM; return undefined on absence or parse error. */
export function readJsonSafe(filePath) {
  try {
    if (!existsSync(filePath)) return undefined
    const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/** Return the temporary working directory for agy-voice, creating it on demand. */
export function getTempDir() {
  const override = process.env.AGY_VOICE_TEMP_DIR?.trim()
  let dir = ''
  if (override) {
    dir = expandHome(override)
  } else if (process.platform === 'win32' && (existsSync('H:\\_temp') || existsSync('H:\\'))) {
    dir = join('H:\\_temp', 'agy-voice')
  } else {
    dir = join(tmpdir(), 'agy-voice')
  }
  mkdirSync(dir, { recursive: true })
  return dir
}

function looksLikeEngineRoot(dir) {
  if (!dir) return false
  try {
    return existsSync(join(dir, 'api_v2.py')) && existsSync(join(dir, 'GPT_SoVITS', 'pretrained_models'))
  } catch {
    return false
  }
}

function resolvePythonPath(engineRoot, configuredPython) {
  const candidates = [
    configuredPython ? expandHome(configuredPython) : '',
    engineRoot ? join(engineRoot, 'runtime', 'python.exe') : '',
    engineRoot ? join(engineRoot, '.venv', 'Scripts', 'python.exe') : '',
    engineRoot ? join(engineRoot, 'venv', 'Scripts', 'python.exe') : '',
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return 'python'
}

/**
 * Load effective configuration by merging defaults, ~/.agy-voice/config.json,
 * and read-only fallbacks from ~/.dsh/voice/config.json.
 */
export function loadConfig() {
  const userCfg = readJsonSafe(AGY_VOICE_CONFIG_PATH) || {}
  const dshCfg = readJsonSafe(DSH_VOICE_CONFIG_PATH) || {}
  const dshGpt = dshCfg?.engines?.gptSovits || {}

  const merged = { ...DEFAULT_CONFIG, ...userCfg }
  const rawEngineCandidates = [
    userCfg.engineRoot,
    dshGpt.engineRoot,
    join(homedir(), '_dev', 'GPT-SoVITS'),
    'G:/_dev/GPT-SoVITS',
  ]
    .map(expandHome)
    .filter(Boolean)

  const engineRoot = rawEngineCandidates.find(looksLikeEngineRoot) || rawEngineCandidates[0] || ''
  const python = resolvePythonPath(engineRoot, userCfg.python || dshGpt.python)
  const device = userCfg.device || dshGpt.device || 'cpu'
  const isHalf = typeof userCfg.isHalf === 'boolean'
    ? userCfg.isHalf
    : typeof dshGpt.isHalf === 'boolean'
      ? dshGpt.isHalf
      : false

  const voiceDirs = Array.isArray(merged.voiceDirs) && merged.voiceDirs.length > 0
    ? merged.voiceDirs.map(expandHome).filter(Boolean)
    : DEFAULT_CONFIG.voiceDirs.map(expandHome)

  return {
    serverUrl: String(merged.serverUrl || DEFAULT_CONFIG.serverUrl).replace(/\/+$/, ''),
    defaultVoice: typeof merged.defaultVoice === 'string' ? merged.defaultVoice.trim() : '',
    dshDefaultVoice: typeof dshCfg.defaultVoice === 'string' ? dshCfg.defaultVoice.trim() : '',
    speed: Number.isFinite(Number(merged.speed)) && Number(merged.speed) > 0 ? Number(merged.speed) : 1.0,
    targetPeakPct: Number.isFinite(Number(merged.targetPeakPct)) && Number(merged.targetPeakPct) >= 0
      ? Number(merged.targetPeakPct)
      : 78,
    maxGain: Number.isFinite(Number(merged.maxGain)) && Number(merged.maxGain) > 0
      ? Number(merged.maxGain)
      : 2.6,
    textLang: String(merged.textLang || 'zh'),
    promptLang: String(merged.promptLang || 'zh'),
    idleShutdownMinutes: Number.isFinite(Number(merged.idleShutdownMinutes)) && Number(merged.idleShutdownMinutes) >= 0
      ? Number(merged.idleShutdownMinutes)
      : 15,
    voiceDirs,
    engineRoot,
    python,
    device,
    isHalf,
  }
}

/**
 * Persist partial configuration updates into ~/.agy-voice/config.json without
 * ever modifying ~/.dsh/voice/config.json.
 */
export function saveConfig(patch) {
  mkdirSync(AGY_VOICE_DIR, { recursive: true })
  const current = readJsonSafe(AGY_VOICE_CONFIG_PATH) || {}
  const next = { ...current }
  for (const [key, value] of Object.entries(patch || {})) {
    if (value !== undefined) next[key] = value
  }
  writeFileSync(AGY_VOICE_CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return loadConfig()
}
