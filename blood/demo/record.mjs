// Plays the scenes of scenes.mjs on the program, without a window, and keeps what it shows: for each scene
// a movie, and in a JSON what the film adds to it (the mouse, the camera, the captions, the sounds).
//   node demo/record.mjs [scene…]
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { SCENES } from './scenes.mjs'

const run = promisify(execFile)
const here = fileURLToPath(new URL('.', import.meta.url))
const program = join(here, '../out/momark')
export const FPS = 60
const out = join(here, 'out')

/** What a scene is made of. Times are in seconds, places in the points of the window (1240 by 800). */
export class Scene {
  constructor(folder) {
    Object.assign(this, { folder, script: [], shots: [], frame: 0, mouse: [], camera: [], captions: [], keys: [], sounds: [], at: [620, 420], shown: false })
  }
  raw(...steps) { this.script.push(...steps); return this }
  shot() {
    const name = `${String(this.shots.length).padStart(5, '0')}.png`
    this.script.push(`shot ${this.folder}/frames/${name}`)
    this.shots.push({ name, frame: this.frame })
    return this
  }
  hold(seconds) { this.frame += Math.round(seconds * FPS); return this }
  sound(kind) { this.sounds.push({ kind, frame: this.frame }); return this }
  /** Letters at the speed of a quick hand, never quite even. */
  type(text, speed = 17) {
    for (const [i, c] of [...text].entries()) {
      this.raw(c === ' ' ? 'key Space' : `type ${c}`).shot().sound('key')
      this.frame += Math.max(2, Math.round((FPS / speed) * (0.75 + 0.5 * Math.abs(Math.sin(i * 12.9898)))))
    }
    return this
  }
  /** `name` as the program calls it; `show` to put it on the screen. */
  key(name, { show = true, wait = 0.35 } = {}) {
    if (show) this.keys.push({ text: typeof show === 'string' ? show : name.split('+').map((k) => (k.length === 1 ? k.toUpperCase() : k)).join(' + '), frame: this.frame })
    this.raw(`key ${name}`, 'wait 20', 'wait 5').sound('key').shot()
    return this.hold(wait)
  }
  move(x, y, seconds = 0.55) {
    if (!this.shown) { this.mouse.push({ frame: this.frame, x: this.at[0], y: this.at[1], show: true }); this.shown = true }
    else this.mouse.push({ frame: this.frame, x: this.at[0], y: this.at[1] })
    this.hold(seconds)
    this.at = [x, y]
    this.mouse.push({ frame: this.frame, x, y })
    this.raw(`move ${x} ${y}`, 'wait 5').shot()
    return this
  }
  press() { this.sounds.push({ kind: 'click', frame: this.frame, x: this.at[0], y: this.at[1] }); return this }
  click(x, y, { kind = 'click', seconds, wait = 0.35 } = {}) {
    this.move(x, y, seconds).hold(0.12).press().raw(`${kind} ${x} ${y}`, 'wait 20', 'wait 20').shot()
    return this.hold(wait)
  }
  drag(x1, y1, x2, y2, seconds = 0.8) {
    this.move(x1, y1).hold(0.1).press().raw(`down ${x1} ${y1}`)
    const steps = Math.round((seconds * FPS) / 2)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = t * t * (3 - 2 * t), x = Math.round(x1 + (x2 - x1) * e), y = Math.round(y1 + (y2 - y1) * e)
      this.frame += 2
      this.at = [x, y]
      this.mouse.push({ frame: this.frame, x, y, straight: true })
      this.raw(`move ${x} ${y}`).shot()
    }
    this.raw(`up ${x2} ${y2}`, 'wait 20').shot()
    return this.hold(0.3)
  }
  scroll(by, seconds = 1, x = 560, y = 500) {
    const steps = Math.round((seconds * FPS) / 2)
    let done = 0
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = t * t * (3 - 2 * t), to = Math.round(by * e)
      this.frame += 2
      if (to !== done) this.raw(`wheel ${x} ${y} ${to - done}`).shot()
      done = to
    }
    return this
  }
  hide() { this.mouse.push({ frame: this.frame, x: this.at[0], y: this.at[1], show: false }); this.shown = false; return this }
  /** The camera goes there while the rest goes on. */
  zoom(x, y, z, seconds = 1) { this.camera.push({ frame: this.frame, to: this.frame + Math.round(seconds * FPS), x, y, z }); return this }
  wide(seconds = 1) { return this.zoom(620, 400, 1, seconds) }
  say(title, detail = '') { this.captions.push({ title, detail, frame: this.frame }); return this }
}

async function record(name) {
  const { docs = [], dark = false, folders = true, play, session = {} } = SCENES[name]
  const folder = join(out, name)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(join(folder, 'frames'), { recursive: true })
  const work = mkdtempSync(join(tmpdir(), 'momark-demo-'))
  if (folders) cpSync(join(here, 'docs'), join(work, 'docs'), { recursive: true })
  mkdirSync(join(work, 'data'))
  writeFileSync(join(work, 'data/session.json'), JSON.stringify({ tabs: [], active: 0, recent: [], language: 'en', contents_open: true, imports_open: true, autosave: 1, zoom: 0, ...session }))
  const scene = new Scene(folder)
  scene.raw('wait 60', 'wait 60').shot()
  play(scene, join(work, 'docs'))
  writeFileSync(join(work, 'steps'), scene.script.join('\n'))
  // Nothing may reach the screen of whoever makes the film.
  mkdirSync(join(work, 'fake'))
  for (const c of ['zenity', 'xdg-open', 'wl-paste', 'xclip']) writeFileSync(join(work, 'fake', c), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  const { DISPLAY, WAYLAND_DISPLAY, ...rest } = process.env
  const env = { ...rest, PATH: `${work}/fake:${rest.PATH}`, MOMARK_USER_DATA: join(work, 'data'), MOMARK_DARK: dark ? '1' : '0' }
  await run(program, ['--headless-daemon', '--script', join(work, 'steps'), ...docs.map((d) => join(work, 'docs', d))], { env, timeout: 280000 })
  rmSync(work, { recursive: true })
  const missing = scene.shots.find((s) => !existsSync(join(folder, 'frames', s.name)))
  if (missing) throw new Error(`${name}: ${missing.name} was not made`)
  // Each picture as long as it stays.
  const kept = scene.shots.filter((s, i) => scene.shots[i + 1]?.frame !== s.frame)
  const lines = kept.map((s, i) => `file 'frames/${s.name}'\nduration ${(((kept[i + 1]?.frame ?? scene.frame) - s.frame) / FPS).toFixed(6)}`)
  writeFileSync(join(folder, 'list.txt'), `ffconcat version 1.0\n${lines.join('\n')}\nfile 'frames/${kept.at(-1).name}'\n`)
  await run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', join(folder, 'list.txt'), '-vf', `fps=${FPS},scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv`, '-frames:v', String(scene.frame), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-g', '60', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', join(folder, 'ui.mp4')])
  const { script, shots, folder: _, at, shown, frame, ...told } = scene
  writeFileSync(join(folder, 'scene.json'), JSON.stringify({ frames: frame, ...told }))
  return `${name}: ${(frame / FPS).toFixed(1)} s, ${shots.length} pictures`
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES)
const queue = [...names]
const work = async () => { while (queue.length) { const n = queue.shift(); console.log(await record(n)) } }
await Promise.all(Array.from({ length: Math.min(6, availableParallelism() >> 2, names.length) }, work))
