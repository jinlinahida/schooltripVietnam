import { validQuestion, type Question, type Settings } from './game'
const cues = [
  'count',
  'open',
  'buzz',
  'right',
  'wrong',
  'tick',
  'reveal',
  'win',
  'mission',
  'stamp',
] as const
type Cue = (typeof cues)[number]
export class Media {
  private ctx = new AudioContext()
  private buffers = new Map<string, AudioBuffer>()
  private music?: AudioBufferSourceNode
  private voice?: AudioBufferSourceNode
  private sample?: AudioBufferSourceNode
  private bg = this.ctx.createGain()
  private unlocked = false
  private settings: Settings
  private enabled = false
  private home = false
  constructor(cfg: Settings) {
    this.settings = cfg
    this.bg.connect(this.ctx.destination)
  }
  unlock() {
    if (this.unlocked && this.ctx.state === 'running') return
    this.unlocked = true
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
    this.volume()
  }
  sync(s: Settings, enabled: boolean, home: boolean) {
    this.settings = s
    this.enabled = enabled
    this.home = home
    this.volume()
  }
  private volume() {
    const s = this.settings,
      track = this.buffers.get('/audio/river.wav')
    const play = this.enabled && s.music && this.unlocked
    if (play && track && !this.music) {
      this.music = this.ctx.createBufferSource()
      this.music.buffer = track
      this.music.loop = true
      this.music.connect(this.bg)
      this.music.start()
    }
    this.bg.gain.setTargetAtTime(
      play && !this.voice ? (s.musicVol / 100) * (this.home ? 1 : 0.35) : 0,
      this.ctx.currentTime,
      0.06,
    )
  }
  private async load(path: string) {
    const bytes = await fetch(path, { signal: AbortSignal.timeout(8000) }).then((r) => r.arrayBuffer())
    this.buffers.set(path, await this.ctx.decodeAudioData(bytes))
  }
  async prepare() {
    const bank: unknown = await fetch('/questions.json', {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    }).then((r) => r.json())
    if (!Array.isArray(bank)) throw Error('题库根节点应为数组')
    const valid: Question[] = bank.filter(validQuestion)
    const failed = new Set<string>()
    const paths = new Set([
      ...valid.flatMap((q) => [q.audio, q.image]),
      ...cues.map((c) => '/audio/' + c + '.wav'),
      '/audio/river.wav',
      ...['bay', 'market', 'hoian', 'guide', 'wave', 'quiz'].map((n) => '/art/' + n + '.png'),
    ])
    await Promise.all(
      [...paths].map(async (p) => {
        if (!p) return
        try {
          if (p.startsWith('/audio/')) await this.load(p)
          else {
            const img = new Image()
            img.src = p
            await img.decode()
          }
        } catch {
          failed.add(p)
        }
      }),
    )
    this.volume()
    const usable = valid.filter(
      (q) =>
        !((q.audio && failed.has(q.audio)) || (q.image && failed.has(q.image))) &&
        valid.filter((v) => v.id === q.id).length === 1,
    )
    return { usable, failed: [...failed], skipped: bank.length - usable.length }
  }
  private play(path: string, vol: number) {
    const b = this.buffers.get(path)
    if (!b || !vol || this.ctx.state !== 'running') return
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain()
    source.buffer = b
    gain.gain.value = vol / 100
    source.connect(gain)
    gain.connect(this.ctx.destination)
    source.start()
    return source
  }
  fx(name: Cue) {
    if (this.settings.sound && this.enabled) this.play('/audio/' + name + '.wav', this.settings.fxVol)
  }
  preview(track: 'musicVol' | 'fxVol' | 'voiceVol', level: number) {
    this.stop()
    const path = { musicVol: 'river', fxVol: 'right', voiceVol: 'vi1' }[track]
    const node = this.play('/audio/' + path + '.wav', level)
    if (!node) return false
    this.sample = node
    node.stop(this.ctx.currentTime + 3)
    node.onended = () => {
      if (this.sample === node) this.sample = undefined
    }
    return true
  }
  stop() {
    if (this.sample) {
      this.sample.onended = null
      this.sample.stop()
      this.sample = undefined
    }
    if (this.voice) {
      this.voice.onended = null
      this.voice.stop()
      this.voice = undefined
      this.volume()
    }
  }
  speak(q: Question, done?: (ok: boolean) => void) {
    this.stop()
    const node = q.audio && this.play(q.audio, this.settings.voiceVol)
    if (!node) {
      done?.(false)
      return
    }
    this.voice = node
    this.volume()
    node.onended = () => {
      if (this.voice === node) {
        this.voice = undefined
        this.volume()
        done?.(true)
      }
    }
  }
}
