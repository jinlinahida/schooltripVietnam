import { draw, fresh, readyToStart, left, live, reduce, type Event, type Question } from './game'
import { TouchGate, contact, capture } from './touch'
import { staffKey } from './staffPin'
import { Records } from './storage'
import { Media } from './media'
export class Controller {
  private listeners = new Set<() => void>()
  private version = 0
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  snapshot = () => this.version
  update = () => {
    this.version++
    this.listeners.forEach((f) => f())
  }
  records = new Records(this.update)
  game = this.records.restore() ?? fresh(this.records.config)
  audio = new Media(this.records.config, this.update)
  bank: Question[] = []
  failed: string[] = []
  skipped = 0
  loaded = false
  admin = false
  resetting = false
  muted = false
  finishing = false
  attract = -1
  error = ''
  notice = ''
  private noticeUntil = 0
  readonly gate = new TouchGate()
  private lastAction = performance.now()
  private lastSave = 0
  private previousSecond = -1
  private configAtOpen = this.records.config
  private visible = true
  private busy = false

  constructor() {
    this.records.onError = this.fail
    this.records.onAcquired = () => {
      this.trySave()
      this.sync()
    }
    this.records.claim()
    this.sync()
    this.load()
    window.addEventListener('pointerdown', this.down, true)
    window.addEventListener('pointerup', this.release, true)
    window.addEventListener('pointercancel', this.release, true)
    window.addEventListener('contextmenu', (e) => {
      if (e.target instanceof Element && e.target.closest('main,.touch-lab')) e.preventDefault()
    })
    window.addEventListener('blur', this.blur)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.closeManagement()
        this.blur()
      }
    })
    window.addEventListener('pagehide', this.closeManagement)
    window.addEventListener('storage', (event) => {
      if (event.key === staffKey || event.key === null) this.closeManagement()
    })
    window.addEventListener('focus', () => {
      this.visible = true
      this.sync()
    })
    document.addEventListener('fullscreenchange', this.update)
    setInterval(this.tick, 40)
  }
  private load = async () => {
    try {
      const data = await this.audio.prepare()
      this.bank = data.usable
      this.failed = data.failed
      this.skipped = data.skipped
      this.loaded = true
      if (this.skipped || this.failed.length)
        this.toast('已排除 ' + this.skipped + ' 道异常题，请到管理页检查资源')
      if (!this.bank.length) throw Error('无可用题目，请检查 questions.json 及媒体文件')
      this.update()
    } catch (e) {
      this.fail(e)
    }
  }
  private sync() {
    this.audio.sync(
      this.records.config,
      this.records.master && this.visible && !this.muted && !this.game.paused && !this.admin,
      this.game.phase === 'IDLE',
    )
  }
  private blur = () => {
    this.visible = false
    this.gate.clear()
    this.send({ type: 'PAUSE' })
    this.audio.stop()
    this.sync()
  }
  private interact() {
    this.audio.unlock()
    this.lastAction = performance.now()
    if (this.attract >= 0) {
      this.attract = -1
      this.update()
      return true
    }
    return false
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0 || !this.records.master) return
    // Timestamp at receipt, before media unlock, pointer capture or any layout work.
    const received = performance.now()
    if (this.interact() || this.admin || this.error || this.records.problems.length || this.game.paused)
      return
    if (!(e.target instanceof Element) || !e.target.closest('main')) return
    const p = contact(e),
      g = this.game
    if (p.zone !== 'outside') capture(e)
    if (this.gate.begin(p)) {
      if (p.zone === 'ready') this.send({ type: 'READY', n: p.playerId })
      if (p.zone === 'answer' && g.phase === 'ANSWERING_OPEN')
        this.send({
          type: 'ANSWER',
          playerId: p.playerId,
          optionId: p.optionId,
          questionId: p.questionId,
          pointerId: p.id,
          timestamp: received,
        })
    }
    if (p.zone !== 'outside' && this.game === g) this.update()
  }
  private release = (e: PointerEvent) => {
    const p = this.gate.end(e.pointerId)
    if (p && p.zone !== 'outside') this.update()
  }
  private tick = () => {
    const now = performance.now(),
      g = this.game
    if (this.notice && now > this.noticeUntil) {
      this.notice = ''
      this.update()
    }
    if (this.admin && now - this.lastAction >= 120_000) {
      this.closeManagement()
      this.toast('长时间未操作，已退出管理')
      return
    }
    if (!this.records.master || this.error || this.admin || g.paused || this.records.problems.length)
      return
    if (g.phase === 'IDLE') {
      const idle = this.records.config.idle
      const elapsed = now - this.lastAction - idle * 1000
      const slide = idle && elapsed >= 0 ? Math.floor(elapsed / 6500) % 5 : -1
      if (slide !== this.attract) {
        this.attract = slide
        this.update()
      }
      return
    }
    if (g.phase === 'RULES' && g.deadline && this.visible && this.loaded && now >= g.deadline) {
      this.start()
      return
    }
    if (!live(g) && g.phase !== 'FINAL_RESULT' && !(g.phase === 'RULES' && g.deadline)) return
    if (now >= g.deadline) this.send({ type: 'TICK' })
    if (g !== this.game) return
    const second = Math.ceil(left(g, now) / 1000)
    if (this.previousSecond !== second) {
      this.previousSecond = second
      if (second > 0 && (second <= 3 || g.phase === 'COUNTDOWN')) {
        if (g.phase === 'COUNTDOWN') this.audio.fx('count')
        if (g.phase === 'ANSWERING_OPEN') this.audio.fx('tick')
      }
      this.update()
    }
    if (now - this.lastSave > 500 && live(g)) {
      this.lastSave = now
      this.trySave()
    }
  }
  private fail = (e: unknown) => {
    this.game = reduce(this.game, { type: 'PAUSE' }, performance.now())
    this.error = e instanceof Error ? e.message : String(e)
    this.audio.stop()
    this.sync()
    this.update()
  }
  private trySave() {
    try {
      const g = this.game
      this.records.checkpoint(g, performance.now())
      if (['FINAL_RESULT', 'MISSION_CARD'].includes(g.phase)) this.records.save(g)
    } catch (e) {
      this.fail(e)
    }
  }
  retry() {
    this.error = ''
    if (!this.records.master) this.records.claim()
    if (!this.loaded || !this.bank.length) this.load()
    this.trySave()
    this.update()
  }
  toast(message: string) {
    this.notice = message
    this.noticeUntil = performance.now() + 3000
    this.update()
  }
  fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      this.toast('浏览器未允许全屏，请检查浏览器菜单')
    }
  }
  mute = () => {
    this.muted = !this.muted
    this.sync()
    this.audio.fx('open')
    this.update()
  }
  private closeManagement = () => {
    if (this.admin) this.manage()
  }
  manage = () => {
    this.lastAction = performance.now()
    this.audio.stop()
    if (!this.admin) {
      this.configAtOpen = this.records.config
      this.send({ type: 'PAUSE' })
    }
    this.admin = !this.admin
    if (!this.admin && ['IDLE', 'PLAYER_SETUP', 'RULES'].includes(this.game.phase)) {
      const config = this.records.config
      this.game = {
        ...this.game,
        config:
          this.game.phase === 'IDLE'
            ? config
            : {
                ...config,
                count: this.configAtOpen.count === config.count ? this.game.config.count : config.count,
                players: this.game.config.players,
              },
      }
    }
    this.sync()
    this.update()
  }
  setup = () => {
    this.send({ type: 'SETUP', config: this.records.config })
  }
  start = () => {
    if (!this.loaded) {
      this.toast('正在检查题库与语音，请稍候')
      return
    }
    if (!readyToStart(this.game)) return
    const s = this.game.config
    const deck = draw(
      this.bank,
      s,
      this.records.matches.slice(0, 30).flatMap((m) => m.questions),
    )
    if (deck.length < s.count) {
      this.send({ type: 'BACK' })
      this.toast('当前类别仅有 ' + deck.length + ' 道可用题，请调整题量或类别')
      return
    }
    this.send({ type: 'START', deck, id: crypto.randomUUID() })
  }
  pause = () => {
    if (this.game.paused && !this.loaded) {
      this.toast('正在检查本地资源，请稍候')
      return
    }
    this.send({ type: this.game.paused ? 'RESUME' : 'PAUSE' })
  }
  finish = () => {
    this.finishing = false
    this.send({ type: 'FINISH' })
  }
  askReset = () => {
    this.send({ type: 'PAUSE' })
    this.resetting = true
    this.update()
  }
  reset = (next = false) => {
    this.resetting = false
    this.notice = ''
    this.lastAction = performance.now()
    this.send({ type: 'RESET' })
    if (next) this.setup()
  }
  send = (event: Event) => {
    if (!this.records.master || this.error || this.records.problems.length || this.admin || this.busy)
      return
    const old = this.game

    const g = reduce(old, event, event.type === 'ANSWER' ? event.timestamp : performance.now())
    if (g === old) return
    // The reducer and this assignment are synchronous. Any later pointer sees the new phase.
    this.game = g
    if (old.phase !== g.phase) this.previousSecond = -1
    this.busy = true
    this.trySave()
    this.busy = false
    if (this.error) return
    this.sync()
    const q = g.deck[g.index]
    if (g.paused || old.phase !== g.phase) this.audio.stop()
    if (!g.paused) {
      if (g.phase === 'QUESTION_INTRO' && q.type === 'audio') {
        this.audio.speak(q, (ok) => {
          if (this.game === g) this.send({ type: ok ? 'AUDIO_END' : 'AUDIO_FAIL' })
        })
      }
      if (g.ready.length > old.ready.length && old.phase === 'PLAYER_SETUP') this.audio.fx('open')
      if (g.answers.length > old.answers.length && g.winners[g.index] == null) {
        this.audio.fx('wrong')
      }
      if (old.phase !== g.phase) {
        switch (g.phase) {
          case 'PLAYER_SETUP':
            this.audio.fx('stamp')
            break
          case 'COUNTDOWN':
            this.previousSecond = -1
            break
          case 'ANSWERING_OPEN':
            this.audio.fx('open')
            break
          case 'ANSWER_REVEAL':
            this.audio.fx(g.winners[g.index] === null ? 'reveal' : 'right')
            if (q.audio) this.audio.speak(q)
            break
          case 'FINAL_RESULT':
            this.audio.fx('win')
            break
          case 'MISSION_CARD':
            this.audio.fx('mission')
            setTimeout(() => {
              if (this.game === g) this.audio.fx('stamp')
            }, 480)
            break
        }
      }
    }
    this.update()
  }
}
