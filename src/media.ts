import { validQuestion, type Question, type Settings } from './game'
import { deleteMusic, readMusic, saveMusic } from './musicStore'
const cues = ['count', 'open', 'right', 'wrong', 'tick', 'reveal', 'win', 'mission', 'stamp'] as const
type Cue = (typeof cues)[number]
const maxMusicBytes = 20 * 1024 * 1024
const maxMusicSeconds = 10 * 60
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
  private customMusic?: AudioBuffer
  musicName = ''
  musicLoading = true
  musicWarning = ''
  hasStoredMusic = false
  constructor(
    cfg: Settings,
    private onMusicChange: () => void = () => {},
  ) {
    this.settings = cfg
    this.bg.connect(this.ctx.destination)
    void this.restoreMusic()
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
  private currentMusic() {
    return this.customMusic ?? this.buffers.get('/audio/river.wav')
  }
  private volume() {
    const s = this.settings,
      track = this.currentMusic()
    const play = this.enabled && s.music && this.unlocked
    if (this.music && this.music.buffer !== track) {
      this.music.stop()
      this.music.disconnect()
      this.music = undefined
    }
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
  private async decodeMusic(file: Blob) {
    if (!file.size || file.size > maxMusicBytes) throw Error('请选择不超过 20 MB 的非空音频文件')
    let buffer: AudioBuffer
    try {
      buffer = await this.ctx.decodeAudioData(await file.arrayBuffer())
    } catch {
      throw Error('无法解码该文件，请选择浏览器支持的音频格式')
    }
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 || buffer.duration > maxMusicSeconds)
      throw Error('背景音乐长度须在 10 分钟以内')
    return buffer
  }
  private async restoreMusic() {
    try {
      const stored = await readMusic()
      if (stored !== undefined) {
        this.hasStoredMusic = true
        if (!stored || typeof stored.name !== 'string' || !(stored.file instanceof Blob))
          throw Error('无效的音乐记录')
        this.customMusic = await this.decodeMusic(stored.file)
        this.musicName = stored.name
      }
    } catch {
      this.musicWarning = '已保存的音乐无法读取，正在使用默认音乐。请检查本机存储或重新导入。'
    } finally {
      this.musicLoading = false
      this.volume()
      this.onMusicChange()
    }
  }
  async importMusic(file: File, signal: AbortSignal) {
    const buffer = await this.decodeMusic(file)
    if (signal.aborted) throw new DOMException('操作已取消', 'AbortError')
    try {
      await saveMusic({ name: file.name || '已导入音乐', file }, signal)
    } catch (e) {
      if (signal.aborted) throw e
      throw Error('音乐保存失败，请检查浏览器站点存储和剩余空间')
    }
    this.stop()
    this.customMusic = buffer
    this.musicName = file.name || '已导入音乐'
    this.hasStoredMusic = true
    this.musicWarning = ''
    this.volume()
    this.onMusicChange()
  }
  async resetMusic(signal: AbortSignal) {
    try {
      await deleteMusic(signal)
    } catch (e) {
      if (signal.aborted) throw e
      throw Error('无法恢复默认音乐，请检查浏览器站点存储')
    }
    this.stop()
    this.customMusic = undefined
    this.musicName = ''
    this.hasStoredMusic = false
    this.musicWarning = ''
    this.volume()
    this.onMusicChange()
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
  private playBuffer(b: AudioBuffer | undefined, vol: number) {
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
  private play(path: string, vol: number) {
    return this.playBuffer(this.buffers.get(path), vol)
  }
  fx(name: Cue) {
    if (this.settings.sound && this.enabled) this.play('/audio/' + name + '.wav', this.settings.fxVol)
  }
  preview(track: 'musicVol' | 'fxVol' | 'voiceVol', level: number) {
    this.stop()
    const buffer =
      track === 'musicVol'
        ? this.currentMusic()
        : this.buffers.get('/audio/' + (track === 'fxVol' ? 'right' : 'vi1') + '.wav')
    const node = this.playBuffer(buffer, level)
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
