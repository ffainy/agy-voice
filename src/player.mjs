import { spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const WINEXE_PLAYER_PATH = fileURLToPath(new URL('../native/play-wav.exe', import.meta.url))

function removeQuiet(filePath) {
  if (!filePath) return
  try {
    rmSync(filePath, { force: true })
  } catch {
    /* ignore */
  }
}

function spawnPlayer(cmd, args, { wait, wavPath, playerName, env }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      stdio: 'ignore',
      env,
    })

    let settled = false
    child.once('error', (err) => {
      if (settled) return
      settled = true
      reject(err)
    })

    if (!wait) {
      child.once('spawn', () => {
        if (settled) return
        settled = true
        child.once('close', () => removeQuiet(wavPath))
        child.unref()
        resolve({ played: true, background: true, player: playerName })
      })
      return
    }

    child.once('close', (code) => {
      if (settled) return
      settled = true
      if (code === 0) {
        resolve({ played: true, background: false, player: playerName })
      } else {
        reject(new Error(`${playerName} exited with code ${code}`))
      }
    })
  })
}

/**
 * Play a WAV file silently using the native /target:winexe SoundPlayer on
 * Windows (zero console/SDL window flash), falling back to ffplay/mpv when
 * unavailable, and clean up the temporary audio file once done.
 */
export async function playWav(wavPath, { wait = true } = {}) {
  const candidates = []

  if (process.platform === 'win32' && existsSync(WINEXE_PLAYER_PATH)) {
    candidates.push({
      cmd: WINEXE_PLAYER_PATH,
      args: [wavPath],
      playerName: 'winexe-soundplayer',
      env: process.env,
    })
  }

  candidates.push({
    cmd: 'ffplay',
    args: ['-nodisp', '-autoexit', '-loglevel', 'error', wavPath],
    playerName: 'ffplay',
    env: { ...process.env, SDL_VIDEODRIVER: 'dummy' },
  })

  candidates.push({
    cmd: 'mpv',
    args: ['--no-video', '--really-quiet', wavPath],
    playerName: 'mpv',
    env: process.env,
  })

  let lastError = null
  for (const cand of candidates) {
    try {
      const result = await spawnPlayer(cand.cmd, cand.args, {
        wait,
        wavPath,
        playerName: cand.playerName,
        env: cand.env,
      })
      if (wait) removeQuiet(wavPath)
      return result
    } catch (err) {
      lastError = err
    }
  }

  removeQuiet(wavPath)
  throw new Error(`Audio playback failed: ${lastError?.message || 'no player succeeded'}`)
}
