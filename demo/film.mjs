// Puts the recorded scenes together as a project of Bloodshot: demo/out/film.json and its sound.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SCENES } from './scenes.mjs'
import { writeSound } from './sound.mjs'

const out = fileURLToPath(new URL('./out/', import.meta.url))
const FPS = 60, OVERLAP = 16
const FONTS = process.env.DEMO_FONTS ?? '/usr/share/fonts/TTF'
const FONT = { bold: `${FONTS}/segoeuib.ttf`, semibold: `${FONTS}/seguisb.ttf`, regular: `${FONTS}/segoeui.ttf` }
// Where the window is in the film, and how large each of its points.
const X = 220, Y = 34, W = 1480, H = 954, K = W / 1240
const even = (n) => Math.round(n / 2) * 2
const widths = new Map()
function width(text, font, size) {
  const key = `${font} ${size} ${text}`
  if (!widths.has(key)) widths.set(key, Number(execFileSync('magick', ['-font', font, '-pointsize', String(size), `label:${text.replace(/[\\%@]/g, '\\$&')}`, '-format', '%w', 'info:'])))
  return widths.get(key)
}
const OUT = { ease: 'bezier', bezier: [0.16, 1, 0.3, 1] }, MOVE = { ease: 'bezier', bezier: [0.45, 0, 0.15, 1] }, HAND = { ease: 'bezier', bezier: [0.35, 0, 0.2, 1] }

const media = {}, groups = {}, clips = []
let count = 0
const clip = (track, src, at, duration, more) => { clips.push({ id: `c${count++}`, track, src, at, in: 0, duration, ...more }) }
const text = (track, words, { size, font = 'semibold', color = '#FFFFFF', align = 'center', rect }, at, duration, more) => {
  const id = `t${count}`
  media[id] = { type: 'text', text: words, size, font: FONT[font], color, align }
  clip(track, id, at, duration, { rect: rect.map(even), ...more })
}
const solid = (track, color, radius, rect, at, duration, more) => {
  const id = `s${color}${radius}`.replace('#', '')
  media[id] = { type: 'solid', color, radius }
  clip(track, id, at, duration, { rect: rect.map(even), ...more })
}
/** Comes up a little while it appears. */
const rise = (id, at, by = 26, frames = 34) => { groups[id] = { transform: { ty: [{ at, value: by, ...OUT }, { at: at + frames, value: 0 }] } }; return id }

const sounds = []
const INTRO = Math.round(3.3 * FPS)
let now = INTRO
const names = Object.keys(SCENES)
for (const [i, name] of names.entries()) {
  const scene = JSON.parse(readFileSync(`${out}${name}/scene.json`))
  const start = now, long = scene.frames, last = i === names.length - 1
  const visible = long + (last ? 0 : OVERLAP)
  media[`ui_${name}`] = `${name}/ui.mp4`
  // The camera: what is looked at goes to the middle, and the window always fills its place.
  const cam = `cam_${name}`, keys = { scale: [], tx: [], ty: [] }
  const keep = (value, side, from, size, z) => Math.min(from - side - z * (from - side), Math.max(from + size - side - z * (from + size - side), value))
  let state = { scale: 1, tx: 0, ty: 0 }, free = start - 1
  const put = (at, ease) => { for (const k of ['scale', 'tx', 'ty']) keys[k].push({ at, value: +state[k].toFixed(4), ...ease }) }
  for (const c of scene.camera) {
    const from = Math.max(free + 1, start + c.frame), to = Math.max(from + 1, start + c.to)
    put(from, MOVE)
    const z = c.z
    state = { scale: z, tx: keep(-z * (X + c.x * K - 960), 960, X, W, z), ty: keep(-40 - z * (Y + c.y * K - 540), 540, Y, H, z) }
    put(to, {})
    free = to
  }
  groups[cam] = { transform: keys.scale.length ? { scale_x: keys.scale, scale_y: keys.scale, tx: keys.tx, ty: keys.ty } : {} }
  if (i === 0) { groups.enter = { transform: { ty: [{ at: start, value: 70, ...OUT }, { at: start + 46, value: 0 }] } }; groups[cam].parent = 'enter' }
  clip(1 + i, `ui_${name}`, start, long, {
    rect: [X, Y, W, H], fit: 'stretch', parent: cam, audio: false, fade_in: OVERLAP,
    effects: [{ type: 'frame', radius: 13 }, { type: 'drop_shadow', radius: 44, dx: 0, dy: 20, tint: [0, 0, 0, 0.55] }],
  })
  // The mouse, from when it appears.
  let begin = null, track = []
  const done = (end) => {
    if (begin === null || !track.length) return
    const tx = [], ty = []
    for (const p of track) {
      const at = p.frame - begin
      if (tx.length && at <= tx.at(-1).at) { tx.pop(); ty.pop() }
      const ease = p.straight ? {} : HAND
      tx.push({ at, value: +(X + p.x * K).toFixed(2), ...ease }); ty.push({ at, value: +(Y + p.y * K).toFixed(2), ...ease })
    }
    media.mouse ??= { type: 'path', viewbox: [30, 44], commands: [['M', 3, 2], ['L', 3, 33], ['L', 10.5, 26.5], ['L', 15.5, 38.5], ['L', 21, 36], ['L', 16, 24.5], ['L', 26, 24], ['Z']], fill: '#15181C', stroke: '#FFFFFF', stroke_width: 2.4 }
    if (end > begin) clip(20 + i, 'mouse', start + begin, end - begin, { rect: [0, 0, 30, 44], parent: cam, transform: { tx, ty }, fade_in: 8 })
    begin = null; track = []
  }
  for (const m of scene.mouse) {
    if (m.show === false) { done(m.frame); continue }
    if (begin === null) begin = m.frame
    track.push(m)
  }
  done(long)
  let ring = 0
  for (const s of scene.sounds) {
    sounds.push({ kind: s.kind, at: (start + s.frame) / FPS })
    if (s.kind !== 'click') continue
    const x = X + s.x * K, y = Y + s.y * K, grow = [{ at: 0, value: 0.15, ...OUT }, { at: 24, value: 1 }]
    solid(40 + (ring++ % 3), '#2FA18E', 36, [x - 36, y - 36, 72, 72], start + s.frame, 24, { parent: cam, transform: { scale_x: grow, scale_y: grow, opacity: [{ at: 0, value: 0.5 }, { at: 24, value: 0 }] } })
  }
  for (const [k, c] of scene.captions.entries()) {
    const at = start + c.frame + (c.frame === 0 ? 12 : 0), end = start + (scene.captions[k + 1]?.frame ?? long - 4), more = { fade_in: 14, fade_out: 10, parent: rise(`say_${name}_${k}`, at) }
    const w = Math.max(width(c.title, FONT.semibold, 38), width(c.detail, FONT.regular, 24)) + 88
    solid(60, '#0B1514', 24, [960 - w / 2, 936, w, 116], at, end - at, { ...more, effects: [{ type: 'drop_shadow', radius: 26, dy: 8, tint: [0, 0, 0, 0.45] }] })
    text(61, c.title, { size: 38, rect: [960 - w / 2, 946, w, 54] }, at, end - at, more)
    text(62, c.detail, { size: 24, font: 'regular', color: '#9ADBCD', rect: [960 - w / 2, 1000, w, 40] }, at, end - at, more)
  }
  for (const [k, c] of scene.keys.entries()) {
    const at = start + c.frame, end = Math.min(start + long, start + (scene.keys[k + 1]?.frame ?? Infinity), at + 72), more = { fade_out: 10, parent: rise(`key_${name}_${k}`, at, 10, 14) }
    const w = width(c.text, FONT.semibold, 34) + 56
    solid(64, '#6CC7B6', 16, [1700 - w, 958, w, 72], at, end - at, { ...more, effects: [{ type: 'drop_shadow', radius: 18, dy: 6, tint: [0, 0, 0, 0.4] }] })
    text(65, c.text, { size: 34, color: '#0B1514', rect: [1700 - w, 969, w, 50] }, at, end - at, more)
  }
  now = start + long - (last ? 0 : OVERLAP)
}
// The beginning.
{
  const at = 14, end = INTRO + 6 - at
  text(70, 'MoMark', { size: 168, font: 'bold', rect: [160, 380, 1600, 230] }, at, end, { fade_in: 22, fade_out: 16, parent: rise('hello', at, 34, 50) })
  text(71, 'Markdown that already looks like the document', { size: 42, font: 'regular', color: '#9ADBCD', rect: [160, 620, 1600, 64] }, at + 22, end - 22, { fade_in: 22, fade_out: 16, parent: rise('hello2', at + 22, 24, 50) })
}
// The end: what there was no time for.
const OUTRO = Math.round(7.2 * FPS)
{
  const at = now - 10
  clip(50, 'ground', at, OUTRO + 10, { fade_in: 22 })
  text(70, 'And there is more', { size: 64, font: 'semibold', rect: [160, 150, 1600, 90] }, at + 16, OUTRO - 6, { fade_in: 18, parent: rise('more', at + 16) })
  const more = ['Tabs that come back as you left them', 'Documents that save themselves', 'Export to one single file', 'A terminal in the document’s folder', 'Footnotes across all chapters', 'Undo across tabs and files', 'Pictures dragged between documents', 'Tables wider than the page', 'English and Italian']
  for (const [k, words] of more.entries()) {
    const x = 170 + (k % 3) * 536, y = 320 + Math.floor(k / 3) * 130, t = at + 34 + k * 7, parent = rise(`more${k}`, t)
    solid(72 + k * 2, '#14332E', 18, [x, y, 508, 98], t, now + OUTRO - t, { fade_in: 14, parent })
    text(73 + k * 2, words, { size: 25, font: 'regular', rect: [x, y + 31, 508, 40] }, t, now + OUTRO - t, { fade_in: 14, parent })
  }
  const t = at + 120
  text(98, 'Every document is still a plain .md file', { size: 40, color: '#6CC7B6', rect: [160, 790, 1600, 60] }, t, now + OUTRO - t, { fade_in: 20, parent: rise('bye', t) })
  text(99, 'MoMark, written in Blood  ·  film made with Bloodshot', { size: 24, font: 'regular', color: '#7C9A94', rect: [160, 880, 1600, 40] }, t + 20, now + OUTRO - t - 20, { fade_in: 20, parent: rise('bye2', t + 20) })
}
const total = now + OUTRO
media.ground = { type: 'gradient', from: '#12423B', to: '#0A1413', angle: 60 }
clip(0, 'ground', 0, total)
writeSound(`${out}sound.wav`, total / FPS, sounds)
media.sound = 'sound.wav'
clip(100, 'sound', 0, total, { video: false })
clips.sort((a, b) => a.track - b.track || a.at - b.at)
writeFileSync(`${out}film.json`, JSON.stringify({ version: 1, rate: String(FPS), size: [1920, 1080], media, markers: {}, groups, clips }))
console.log(`${(total / FPS).toFixed(1)} s, ${total} frames, ${clips.length} clips`)
