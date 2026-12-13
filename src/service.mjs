import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadConfig, saveConfig } from './config.mjs'
import { getRuntimeInfo, getServerStatus, releaseServer, synthesize } from './gptsovits.mjs'
import { playWav } from './player.mjs'
import { listVoicePacks, resolveVoicePack } from './voice-store.mjs'

let idleTimer = null

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
}

function scheduleIdleShutdownIfOwned(config) {
  clearIdleTimer()
  const minutes = config.idleShutdownMinutes
  if (!Number.isFinite(minutes) || minutes <= 0) return

  const runtime = getRuntimeInfo()
  if (!runtime.startedByAgy) return

  idleTimer = setTimeout(async () => {
    const latestRuntime = getRuntimeInfo()
    if (!latestRuntime.startedByAgy) return
    const latestConfig = loadConfig()
    try {
      await releaseServer(latestConfig)
    } catch {
      /* best effort */
    }
  }, minutes * 60 * 1000)
  idleTimer.unref()
}

export async function actionSpeak({ text, voice = '', speed, wait = true, savePath = '' }) {
  const config = loadConfig()
  const { pack } = resolveVoicePack(config, voice)
  const synth = await synthesize({ text, pack, config, speed })
  scheduleIdleShutdownIfOwned(config)

  const trimmedSave = typeof savePath === 'string' ? savePath.trim() : ''
  if (trimmedSave) {
    mkdirSync(dirname(trimmedSave), { recursive: true })
    copyFileSync(synth.wavPath, trimmedSave)
  }

  const play = await playWav(synth.wavPath, { wait: wait !== false })
  return {
    ok: true,
    voice: synth.voice,
    spokenText: synth.cleanText,
    durationSeconds: synth.durationSeconds,
    synthSeconds: synth.synthSeconds,
    rawPeakPct: synth.rawPeakPct,
    peakPct: synth.peakPct,
    appliedGain: synth.appliedGain,
    bytes: synth.bytes,
    savedTo: trimmedSave || undefined,
    reusedServer: synth.reusedServer,
    startedByAgy: synth.startedByAgy,
    player: play.player,
    background: play.background,
  }
}

export async function actionList() {
  const config = loadConfig()
  const packs = listVoicePacks(config)
  const effectiveDefault = config.defaultVoice || config.dshDefaultVoice || ''
  return {
    ok: true,
    defaultVoice: effectiveDefault,
    agyDefaultVoice: config.defaultVoice || null,
    dshDefaultVoice: config.dshDefaultVoice || null,
    voiceDirs: config.voiceDirs,
    voices: packs.map((p) => ({
      name: p.name,
      version: p.version,
      healthy: p.healthy,
      problem: p.problem || undefined,
      isDefault: p.name === effectiveDefault,
      notice: p.notice || undefined,
      dir: p.dir,
    })),
  }
}

export async function actionSetDefault({ voice, speed, idleShutdownMinutes }) {
  const current = loadConfig()
  const patch = {}

  if (typeof voice === 'string' && voice.trim()) {
    resolveVoicePack(current, voice.trim())
    patch.defaultVoice = voice.trim()
  }
  if (speed !== undefined) {
    const num = Number(speed)
    if (!Number.isFinite(num) || num <= 0 || num > 3) {
      throw new Error('speed must be a positive number <= 3.')
    }
    patch.speed = num
  }
  if (idleShutdownMinutes !== undefined) {
    const mins = Number(idleShutdownMinutes)
    if (!Number.isFinite(mins) || mins < 0) {
      throw new Error('idleShutdownMinutes must be >= 0 (0 disables auto-shutdown).')
    }
    patch.idleShutdownMinutes = mins
  }

  const updated = saveConfig(patch)
  scheduleIdleShutdownIfOwned(updated)
  return {
    ok: true,
    defaultVoice: updated.defaultVoice || updated.dshDefaultVoice || '',
    speed: updated.speed,
    idleShutdownMinutes: updated.idleShutdownMinutes,
  }
}

export async function actionStatus() {
  const config = loadConfig()
  return {
    ok: true,
    ...(await getServerStatus(config)),
  }
}

export async function actionRelease() {
  clearIdleTimer()
  const config = loadConfig()
  return {
    ok: true,
    ...(await releaseServer(config)),
  }
}
