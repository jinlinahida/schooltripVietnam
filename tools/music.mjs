// Original pentatonic theme and cues. Render PCM once so field devices only decode WAV.
import { writeFileSync } from 'node:fs'
const hz = 22050,
  tau = 2 * Math.PI
let samples
function begin(seconds) {
  samples = new Float32Array(Math.round(seconds * hz))
}
function note(when, midi, duration, volume = 0.25, tone = 'pluck') {
  const f = 440 * 2 ** ((midi - 69) / 12)
  for (let j = 0; j < duration * hz; j++) {
    const t = j / hz,
      x = t / duration,
      p = t * tau * f
    let a =
      Math.sin(p) + 0.35 * Math.sin(2.003 * p) + 0.16 * Math.sin(p * 3.01) + 0.05 * Math.sin(p * 5.03)
    if (tone === 'bell') a = Math.sin(p) + 0.35 * Math.sin(p * 2.71) + 0.17 * Math.sin(p * 4.2)
    if (tone === 'drum') a = Math.sin(p * (1 + 0.75 * Math.exp(-35 * t))) + 0.12 * Math.random() - 0.06
    if (tone === 'bass') a = Math.sin(p) + 0.2 * Math.sin(2 * p)
    const envelope = Math.min(1, t / 0.005) * Math.exp(-5 * x) * (1 - x ** 6)
    samples[(Math.round(when * hz) + j) % samples.length] += volume * a * envelope
  }
}
function save(name) {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(hz, 24)
  b.writeUInt32LE(hz * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => b.writeInt16LE(Math.round(32000 * Math.tanh(s)), 44 + 2 * i))
  writeFileSync('public/audio/' + name + '.wav', b)
}
const beat = 0.57
begin(64 * beat)
const tune = [
  [74, 76, 78, , 81, , 78, 76],
  [74, , , 69, , 71, 74],
  [76, , 78, 76, 74, , 71],
  [69, , , , , 71, 69],
  [74, 76, 78, , 81, , 83],
  [86, , , 83, 81, , 78],
  [76, 78, 76, 74, 71, , 69],
  [74, , , , , , ,],
]
for (let bar = 0; bar < 16; bar++) {
  const root = [50, 47, 43, 45, 50, 47, 43, 50][bar % 8],
    start = beat * 4 * bar
  note(start, root - 12, 2.3, 0.35, 'bass')
  note(start + beat * 2, root - 5, 1.6, 0.23, 'bass')
  for (let i = 0; i < 8; i++) {
    const time = start + (i * beat) / 2
    note(time, root + [12, 19, 24, 19, 12, 19, 26, 19][i], 0.65, 0.085)
    const pitch = tune[bar % 8][i]
    if (pitch) {
      note(time, pitch, 1.6, 0.24)
      if (bar >= 8) note(time + 0.025, pitch + 12, 1, 0.07, 'bell')
    }
    if (i === 0 || i === 4) note(time, 45, 0.32, 0.17, 'drum')
    if (i === 2 || i === 6) note(time, 78, 0.11, 0.085, 'drum')
  }
}
save('river')
for (const [name, melody, step, tone] of [
  ['count', [69], 0.16, 'bell'],
  ['open', [76, 81], 0.075],
  ['buzz', [69, 74, 86], 0.055, 'bell'],
  ['right', [74, 78, 81, 86], 0.095],
  ['wrong', [67, 62], 0.105, 'bass'],
  ['tick', [86], 0.04, 'drum'],
  ['reveal', [71, 74, 78], 0.09],
  ['win', [62, 66, 69, 74, 78, 81, 86, 81, 86], 0.13, 'bell'],
  ['mission', [74, 71, 74, 81], 0.14],
  ['stamp', [42, 55], 0.03, 'drum'],
]) {
  const len = name === 'tick' ? 0.11 : name === 'win' ? 0.95 : 0.48
  begin(step * melody.length + len)
  melody.forEach((p, i) => note(i * step, p, len, 0.47, tone))
  save(name)
}
