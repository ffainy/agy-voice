import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { readJsonSafe } from './config.mjs'

function listSubdirs(dir) {
  try {
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((entry) => {
        try {
          return statSync(join(dir, entry)).isDirectory()
        } catch {
          return false
        }
      })
      .sort()
  } catch {
    return []
  }
}

function listWavs(dir) {
  try {
    return readdirSync(dir)
      .filter((entry) => entry.toLowerCase().endsWith('.wav'))
      .sort()
  } catch {
    return []
  }
}

function readPromptText(dir) {
  for (const name of ['ref.txt', 'prompt.txt']) {
    const filePath = join(dir, name)
    if (!existsSync(filePath)) continue
    try {
      return readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim()
    } catch {
      return ''
    }
  }
  return ''
}

function parseVoicePack(name, dir, sourceDir) {
  const pack = readJsonSafe(join(dir, 'pack.json'))
  const wavs = listWavs(dir)
  const promptText = readPromptText(dir)
  const problems = []

  if (!pack) problems.push('pack.json missing or malformed')
  if (wavs.length === 0) problems.push('no .wav reference audio found')
  if (!promptText) problems.push('ref.txt/prompt.txt is missing or empty')
  if (pack && (!pack.gpt || !pack.sovits)) problems.push('pack.json missing gpt/sovits weights')

  return {
    name,
    dir,
    sourceDir,
    version: pack?.version || 'v2',
    gpt: pack?.gpt || '',
    sovits: pack?.sovits || '',
    reference: wavs.length > 0 ? join(dir, wavs[0]) : join(dir, 'ref.wav'),
    promptText,
    notice: pack?.notice || pack?.license || '',
    healthy: problems.length === 0,
    problem: problems.join('; '),
  }
}

/**
 * Discover all voice packs across configured voiceDirs. Earlier directories
 * take precedence on duplicate pack names.
 */
export function listVoicePacks(config) {
  const seen = new Set()
  const packs = []

  for (const voiceDir of config.voiceDirs || []) {
    for (const name of listSubdirs(voiceDir)) {
      if (seen.has(name)) continue
      seen.add(name)
      packs.push(parseVoicePack(name, join(voiceDir, name), voiceDir))
    }
  }

  return packs
}

/**
 * Resolve which voice pack to use: explicit voiceName -> AGY defaultVoice ->
 * DSH defaultVoice -> first healthy pack.
 */
export function resolveVoicePack(config, voiceName = '') {
  const packs = listVoicePacks(config)
  const requested = typeof voiceName === 'string' ? voiceName.trim() : ''

  if (requested) {
    const exact = packs.find((p) => p.name === requested)
    if (!exact) {
      const available = packs.map((p) => p.name).join(', ') || '(none)'
      throw new Error(`Voice pack "${requested}" not found. Available: ${available}`)
    }
    return { pack: exact, packs, effectiveDefault: config.defaultVoice || config.dshDefaultVoice || '' }
  }

  const preferred = config.defaultVoice || config.dshDefaultVoice || ''
  if (preferred) {
    const exact = packs.find((p) => p.name === preferred && p.healthy) || packs.find((p) => p.name === preferred)
    if (exact) return { pack: exact, packs, effectiveDefault: preferred }
  }

  const firstHealthy = packs.find((p) => p.healthy)
  if (!firstHealthy) {
    throw new Error('No healthy voice packs found in configured voice directories.')
  }
  return { pack: firstHealthy, packs, effectiveDefault: firstHealthy.name }
}
