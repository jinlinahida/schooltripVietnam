import {
  defaults,
  validSettings,
  whole,
  live,
  phases,
  validQuestion,
  reduce,
  type Game,
  type Settings,
} from './game'
import { initial, transact, validLedger, type Operation } from './stock'

const prefix = 'vq:',
  configKey = prefix + 'settings',
  ledgerKey = prefix + 'stock',
  matchKey = prefix + 'match:',
  sessionKey = prefix + 'round'
export interface Match {
  id: string
  time: number
  players: number
  ms: number
  questions: string[]
  winners: (number | null)[]
  scores: number[]
}
const validMatch = (m: Match) =>
  !!m &&
  typeof m.id === 'string' &&
  whole(m.time, Number.MAX_SAFE_INTEGER) &&
  whole(m.players, 4, 2) &&
  Number.isFinite(m.ms) &&
  m.ms >= 0 &&
  Array.isArray(m.questions) &&
  whole(m.questions.length, 30) &&
  m.questions.every((q) => typeof q === 'string') &&
  Array.isArray(m.winners) &&
  m.questions.length === m.winners.length &&
  m.winners.every((w) => w === null || whole(w, m.players - 1)) &&
  Array.isArray(m.scores) &&
  m.scores.length === m.players &&
  m.scores.every((n) => whole(n))
export function validGame(g: Game) {
  if (
    !g ||
    !phases.includes(g.phase) ||
    !validSettings(g.config) ||
    !Array.isArray(g.deck) ||
    !Array.isArray(g.winners) ||
    !Array.isArray(g.scores) ||
    !Array.isArray(g.answers) ||
    typeof g.paused !== 'boolean' ||
    !Array.isArray(g.ready) ||
    new Set(g.ready).size !== g.ready.length ||
    !g.ready.every((i) => whole(i, g.config.players - 1)) ||
    ![g.elapsed, g.since, g.deadline, g.remaining].every((n) => Number.isFinite(n) && n >= 0)
  )
    return false
  if (['IDLE', 'PLAYER_SETUP', 'RULES'].includes(g.phase)) return !g.paused && g.deck.length === 0
  if (
    g.ready.length !== g.config.players ||
    typeof g.heldReveal !== 'boolean' ||
    typeof g.audioFailed !== 'boolean' ||
    (g.paused && g.phase === 'MISSION_CARD')
  )
    return false
  const { players, points, count } = g.config
  const winner = g.winners[g.index]
  const q = g.deck[g.index]
  return (
    typeof g.id === 'string' &&
    /^[0-9a-f-]{36}$/.test(g.id) &&
    g.deck.length === count &&
    g.deck.every(validQuestion) &&
    new Set(g.deck.map((q) => q.id)).size === count &&
    whole(g.index, count - 1) &&
    g.scores.length === players &&
    (live(g)
      ? g.winners.length === g.index + Number(g.phase === 'ANSWER_REVEAL')
      : g.winners.length === g.index || g.winners.length === g.index + 1) &&
    g.winners.every((n) => n === null || n === 'skip' || whole(n, players - 1)) &&
    g.scores.every((n, i) => n === g.winners.filter((w) => w === i).length * points) &&
    (!['COUNTDOWN', 'QUESTION_INTRO'].includes(g.phase) || g.answers.length === 0) &&
    (g.phase !== 'ANSWERING_OPEN' || g.answers.length < players) &&
    g.answers.every((answer) => !!answer && whole(answer.playerId, players - 1)) &&
    new Set(g.answers.map((a) => a.playerId)).size === g.answers.length &&
    g.answers.every(
      ({ playerId, optionId }) =>
        (optionId === null || q.options.some((o) => o.id === optionId)) &&
        (optionId === q.correctOptionId) === (playerId === winner),
    ) &&
    (typeof winner !== 'number' || g.answers.at(-1)?.playerId === winner)
  )
}
export interface Problem {
  key: string
  raw: string
  local: boolean
}
// Upgrade in memory only. Existing v1 operational records and their keys are untouched.
type LegacySettings = Omit<Settings, 'countdown' | 'resultSeconds'> & {
  keys?: string[]
  countdown?: number
  resultSeconds?: number
  manual?: boolean
  answerSeconds?: number
  totalSeconds?: number
}
type LegacyRound = Omit<Game, 'config' | 'phase' | 'answers' | 'ready'> & {
  config: LegacySettings
  phase: Exclude<Game['phase'], 'ANSWERING_OPEN'> | 'BUZZER_OPEN' | 'ANSWERING'
  ready?: number[]
  banned: number[]
  active: number | null
  assigned?: boolean
  failure?: string | null
  buzzRemaining?: number
  totalRemaining?: number
  totalDeadline?: number
}
export function migrateSettings(old: LegacySettings): Settings {
  const { keys, manual, answerSeconds, totalSeconds, ...settings } = old
  return { countdown: defaults.countdown, resultSeconds: defaults.resultSeconds, ...settings }
}
export function migrateRound(old: LegacyRound): Game {
  const { active, assigned, failure, banned, buzzRemaining, totalRemaining, totalDeadline, ...round } =
    old
  const config = migrateSettings(old.config)
  const { phase, index, winners, deck } = old
  const open = phase === 'BUZZER_OPEN' || phase === 'ANSWERING'
  const answers: Game['answers'] = banned.map((playerId) => ({ playerId, optionId: null }))
  const winner = winners[index]
  if (typeof winner === 'number')
    answers.push({ playerId: winner, optionId: deck[index].correctOptionId })
  // Resume the shared budget only. No pending exclusive turn carries over.
  const budget = phase === 'ANSWERING' ? (buzzRemaining ?? old.remaining) : old.remaining
  return {
    ...round,
    config,
    phase: open ? 'ANSWERING_OPEN' : phase,
    ready: old.ready ?? Array.from({ length: Math.min(4, config.players) }, (_, i) => i),
    answers,
    remaining: open ? Math.min(budget, totalRemaining ?? budget, config.seconds * 1000) : old.remaining,
  }
}
function pack(data: unknown, version = 1) {
  return JSON.stringify({ version, data })
}
export function download(data: unknown, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
export class Records {
  config = defaults
  ledger = initial()
  matches: Match[] = []
  problems: Problem[] = []
  master = false
  claiming = true
  private release?: () => void
  private active = true
  private rawLedger: string | null = null
  private notify: () => void
  constructor(notify: () => void) {
    this.notify = notify
    this.reload()
    window.addEventListener('pagehide', () => {
      this.active = false
      this.yield()
    })
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        this.active = true
        this.reload()
        this.claim()
      }
    })
  }
  onError: (e: unknown) => void = () => {}
  onAcquired = () => {}
  private read<T>(key: string, validate: (x: T) => boolean, storage = localStorage): T | null {
    const raw = storage.getItem(key)
    if (raw === null) return null
    try {
      const doc = JSON.parse(raw)
      const newer = key === sessionKey || key === configKey
      if (newer && (doc?.version === 1 || doc?.version === 2)) {
        const data = key === sessionKey ? migrateRound(doc.data) : migrateSettings(doc.data)
        if (validate(data as T)) return data as T
      } else if (doc?.version === (newer ? 3 : 1) && validate(doc.data)) return doc.data
    } catch {
      /* leave the original bytes untouched */
    }
    this.problems.push({ key, raw, local: storage === localStorage })
    return null
  }
  private reload() {
    this.problems = this.problems.filter((p) => !p.local)
    this.config = this.read(configKey, validSettings) ?? defaults
    this.rawLedger = localStorage.getItem(ledgerKey)
    this.ledger = this.read(ledgerKey, validLedger) ?? initial()
    this.matches = []
    for (const k of Object.keys(localStorage))
      if (k.startsWith(matchKey)) {
        const m = this.read<Match>(k, (m) => validMatch(m) && k === matchKey + m.id)
        if (m) this.matches.push(m)
      }
    this.matches.sort((a, b) => b.time - a.time)
  }
  restore() {
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined
    // Duplicated tabs inherit a copy of sessionStorage. Only reload resumes play.
    if (navigation?.type !== 'reload') {
      sessionStorage.removeItem(sessionKey)
      return null
    }
    return this.read<Game>(
      sessionKey,
      (g) => validGame(g) && (g.paused || g.phase === 'MISSION_CARD'),
      sessionStorage,
    )
  }
  checkpoint(g: Game, now: number) {
    if (!this.master || this.problems.length) return
    if (!g.id) {
      sessionStorage.removeItem(sessionKey)
      return
    }
    const saved = reduce(g, { type: 'PAUSE' }, now)
    sessionStorage.setItem(sessionKey, pack(saved, 3))
  }
  settings(c: Settings) {
    if (!validSettings(c)) throw Error('请检查参数范围与题库类别')
    if (!this.master || this.problems.length) throw Error('请先处理损坏的数据')
    localStorage.setItem(configKey, pack(c, 3))
    this.config = c
    this.notify()
  }
  save(g: Game) {
    if (!this.master || this.problems.length || !g.id) return
    const key = matchKey + g.id
    if (localStorage.getItem(key) === null) {
      const played = g.winners.flatMap((winner, i) =>
        winner === 'skip' ? [] : [{ winner, id: g.deck[i].id }],
      )
      const m: Match = {
        id: g.id,
        time: Date.now(),
        ms: g.elapsed,
        players: g.config.players,
        questions: played.map((q) => q.id),
        winners: played.map((q) => q.winner),
        scores: g.scores,
      }
      if (!validMatch(m)) throw Error('比赛记录不完整')
      localStorage.setItem(key, pack(m))
      this.matches = [m, ...this.matches]
    }
    if (g.phase === 'MISSION_CARD' && !this.ledger.balance.tickets[g.id]) {
      this.commit({ type: 'issue', order: g.id, players: g.config.players }, 'order-' + g.id)
    }
  }
  // Older installations may have stopped between producing the result and allocating the ticket.
  // Only settle a v1 request backed by a validated local result. Do not create new queue entries.
  private recoverTickets() {
    if (!this.master || this.problems.length) return
    for (const match of this.matches.slice().reverse()) {
      const key = prefix + 'request:' + match.id
      if (localStorage.getItem(key) !== '1') continue
      if (!Object.hasOwn(this.ledger.balance.tickets, match.id)) {
        this.commit({ type: 'issue', order: match.id, players: match.players }, 'order-' + match.id)
      }
      localStorage.removeItem(key)
    }
  }
  claim() {
    if (this.master || !this.active) return
    this.claiming = true
    if (!navigator.locks) {
      this.onError(Error('当前浏览器无法锁定比赛页，请用新版 Edge 或 Chrome 打开本机服务地址'))
      return
    }
    void navigator.locks
      .request('vq-stock-owner', { ifAvailable: true }, async (lock) => {
        if (!lock || !this.active) {
          this.claiming = false
          this.notify()
          return
        }
        const pending = new Promise<void>((resolve) => {
          this.release = resolve
        })
        this.master = true
        this.claiming = false
        try {
          this.reload()
          this.recoverTickets()
          this.onAcquired()
        } catch (e) {
          this.onError(e)
        }
        this.notify()
        await pending
      })
      .catch((e) => this.onError(e))
  }
  yield() {
    this.master = false
    this.release?.()
    this.release = undefined
    this.notify()
  }
  commit(op: Operation, id = String(crypto.randomUUID())) {
    if (!this.master || this.problems.length) throw Error('请在正在运行的游戏页修改')
    if (localStorage.getItem(ledgerKey) !== this.rawLedger) {
      this.reload()
      this.notify()
      throw Error('库存已更新，请核对后重试')
    }
    const next = transact(this.ledger, op, id)
    if (next === this.ledger) return
    const raw = pack(next)
    localStorage.setItem(ledgerKey, raw)
    this.rawLedger = raw
    this.ledger = next
    this.notify()
  }
  isolate() {
    if (!this.master && this.problems.some((p) => p.local)) throw Error('请在正在运行的游戏页处理数据')
    for (const p of this.problems) {
      const area = p.local ? localStorage : sessionStorage
      if (area.getItem(p.key) !== p.raw) throw Error('数据已更新，请刷新复核')
      localStorage.setItem('quarantine:' + Date.now() + ':' + p.key, p.raw)
      area.removeItem(p.key)
    }
    location.reload()
  }
}
