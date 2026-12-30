// The music and the small sounds, made here: nothing is taken from anywhere.
import { writeFileSync } from 'node:fs'
const RATE = 48000

export function writeSound(path, seconds, sounds) {
  const n = Math.ceil(seconds * RATE)
  const left = new Float32Array(n), right = new Float32Array(n)
  const add = (at, pan, make, length) => {
    const from = Math.round(at * RATE), many = Math.min(n - from, Math.round(length * RATE))
    const [l, r] = [Math.cos((pan + 1) * Math.PI / 4), Math.sin((pan + 1) * Math.PI / 4)]
    for (let i = Math.max(0, -from); i < many; i++) { const v = make(i / RATE); left[from + i] += v * l; right[from + i] += v * r }
  }
  const hz = (note) => 440 * 2 ** ((note - 69) / 12)
  const sin = (f, t) => Math.sin(2 * Math.PI * f * t)
  const end = seconds - 0.2
  // An electric piano over a quiet chord. 80 beats for each minute, four for each chord.
  const beat = 60 / 80
  const chords = [[41, 57, 60, 64, 67], [45, 55, 60, 64, 67], [38, 53, 57, 60, 64], [43, 53, 57, 59, 64], [41, 57, 60, 64, 69], [40, 55, 59, 62, 67], [45, 55, 60, 64, 71], [43, 55, 59, 62, 69]]
  const pattern = [1, 3, 2, 4, 3, 2, 4, 3]
  for (let bar = 0; bar * 4 * beat < end; bar++) {
    const chord = chords[bar % chords.length], at = bar * 4 * beat, last = at + 4 * beat >= end
    for (const [k, note] of chord.slice(1).entries()) {
      const f = hz(note), long = 4 * beat + 1.2
      add(at, (k - 1.5) * 0.35, (t) => 0.016 * Math.min(1, t / 0.9) * Math.min(1, (long - t) / 1.2) * (sin(f, t) + sin(f * 1.003, t) + 0.25 * sin(f * 2, t)), long)
    }
    add(at, 0, (t) => 0.1 * Math.min(1, t / 0.01) * Math.exp(-t * 1.1) * (sin(hz(chord[0]), t) + 0.2 * sin(hz(chord[0]) * 2, t)), 3)
    if (last) continue
    for (let i = 0; i < 8; i++) {
      const f = hz(chord[pattern[(i + bar) % 8]] + 12), loud = i % 4 === 0 ? 0.05 : 0.032
      const late = i % 2 ? 0.035 : 0
      add(at + i * beat / 2 + late, i % 2 ? 0.4 : -0.4, (t) => loud * Math.min(1, t / 0.004) * Math.exp(-t * 3.4) * (sin(f, t) + 0.35 * Math.exp(-t * 9) * sin(f * 3, t) + 0.12 * Math.exp(-t * 14) * sin(f * 7, t)), 1.8)
    }
  }
  // Keys and buttons: a tap, never twice the same.
  let seed = 7
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const s of sounds) {
    const click = s.kind === 'click', f = click ? 1500 : 850 + chance() * 500, loud = click ? 0.11 : 0.045 + chance() * 0.02
    let low = 0
    add(s.at, (chance() - 0.5) * 0.3, (t) => { low += (chance() * 2 - 1 - low) * 0.35; return loud * Math.exp(-t * (click ? 170 : 210)) * (low * 1.6 + 0.5 * sin(f, t)) }, 0.05)
  }
  for (let i = 0; i < n; i++) {
    const t = i / RATE, fade = Math.min(1, t / 0.6, Math.max(0, seconds - 0.15 - t) / 3)
    left[i] = Math.tanh(left[i] * 1.25 * fade); right[i] = Math.tanh(right[i] * 1.25 * fade)
  }
  const data = Buffer.alloc(44 + n * 4)
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 4, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22)
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 4, 40)
  for (let i = 0; i < n; i++) { data.writeInt16LE(Math.round(left[i] * 32000), 44 + i * 4); data.writeInt16LE(Math.round(right[i] * 32000), 46 + i * 4) }
  writeFileSync(path, data)
}
