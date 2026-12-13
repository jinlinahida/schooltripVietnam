export const categories = [
  '地理与城市',
  '饮食文化',
  '传统服饰与民俗',
  '越南语言',
  '旅游景点',
  '自然生态与趣味知识',
]
export const defaults = {
  players: 4,
  count: 5,
  seconds: 10,
  points: 100,
  delay: 2,
  answerSeconds: 5,
  totalSeconds: 20,
  countdown: 3,
  resultSeconds: 12,
  manual: false,
  auto: true,
  categories,
  shuffle: true,
  idle: 90,
  music: true,
  sound: true,
  musicVol: 25,
  fxVol: 65,
  voiceVol: 95,
}
export type Settings = typeof defaults
export const ranges = {
  players: [2, 4],
  count: [1, 30],
  seconds: [3, 90],
  points: [1, 1000],
  delay: [1, 60],
  answerSeconds: [1, 60],
  totalSeconds: [1, 180],
  countdown: [1, 10],
  resultSeconds: [1, 90],
  idle: [0, 3600],
  musicVol: [0, 100],
  fxVol: [0, 100],
  voiceVol: [0, 100],
}
export const whole = (n: number, max = 1000000, min = 0) =>
  Number.isSafeInteger(n) && n >= min && n <= max
export function validSettings(s: Settings) {
  return (
    !!s &&
    Object.entries(ranges).every(([k, [min, max]]) => whole(s[k as keyof typeof ranges], max, min)) &&
    ['auto', 'manual', 'shuffle', 'music', 'sound'].every(
      (k) => typeof s[k as keyof Settings] === 'boolean',
    ) &&
    Array.isArray(s.categories) &&
    s.categories.length > 0 &&
    new Set(s.categories).size === s.categories.length &&
    s.categories.every((c) => categories.includes(c))
  )
}
export interface Question {
  id: string
  category: string
  difficulty: 'easy' | 'medium'
  type: 'text' | 'image' | 'audio' | 'boolean'
  question: string
  options: { id: string; text: string }[]
  correctOptionId: string
  explanation: string
  image: string | null
  audio: string | null
  source: string
  verified: boolean
}
export function validQuestion(q: Question) {
  const label = (t: unknown, max: number) => typeof t === 'string' && !!t.trim() && t.length <= max
  return (
    !!q &&
    q.verified === true &&
    label(q.id, 64) &&
    categories.includes(q.category) &&
    ['easy', 'medium'].includes(q.difficulty) &&
    ['text', 'image', 'audio', 'boolean'].includes(q.type) &&
    label(q.question, 70) &&
    label(q.explanation, 90) &&
    /^https:\/\//.test(q.source) &&
    Array.isArray(q.options) &&
    q.options.length === (q.type === 'boolean' ? 2 : 4) &&
    q.options.every((o) => o && label(o.id, 12) && label(o.text, 30)) &&
    new Set(q.options.map((o) => o.id)).size === q.options.length &&
    new Set(q.options.map((o) => o.text)).size === q.options.length &&
    q.options.some((o) => o.id === q.correctOptionId) &&
    (q.type !== 'image' || !!q.image) &&
    ((q.type !== 'audio' && q.category !== categories[3]) || !!q.audio) &&
    [q.audio, q.image].every(
      (p) => p === null || (typeof p === 'string' && /^\/(art|audio)\/[\w.-]+$/.test(p)),
    )
  )
}
function shuffled<T>(a: T[]) {
  const b = a.slice()
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}
export function draw(bank: Question[], s: Settings, recent: string[] = []) {
  const pool = shuffled(bank.filter((q) => s.categories.includes(q.category) && validQuestion(q)))
  const picked: Question[] = []
  while (picked.length < s.count && pool.length) {
    const used = new Set(picked.map((q) => q.category))
    function cost(q: Question) {
      return (
        (picked.length === 0 && q.category === categories[3] ? -100 : 0) +
        (used.has(q.category) ? 50 : 0) +
        Math.max(0, 30 - recent.indexOf(q.id)) * (recent.includes(q.id) ? 1 : 0)
      )
    }
    pool.sort((a, b) => cost(a) - cost(b))
    const q = pool.shift()!
    if (!picked.some((p) => p.id === q.id))
      picked.push({ ...q, options: s.shuffle && q.type !== 'boolean' ? shuffled(q.options) : q.options })
  }
  return shuffled(picked)
}
export const phases = [
  'IDLE',
  'PLAYER_SETUP',
  'RULES',
  'COUNTDOWN',
  'QUESTION_INTRO',
  'BUZZER_OPEN',
  'ANSWERING',
  'ANSWER_REVEAL',
  'FINAL_RESULT',
  'MISSION_CARD',
] as const
export type Phase = (typeof phases)[number]
export interface Game {
  id: string
  phase: Phase
  paused: boolean
  config: Settings
  deck: Question[]
  index: number
  scores: number[]
  banned: number[]
  active: number | null
  // Index stays aligned with the shuffled deck. null is unanswered, 'skip' is excluded from statistics.
  winners: (number | null | 'skip')[]
  // Absolute deadlines use performance.now(). Only the two frozen budgets survive a pause.
  totalDeadline: number
  totalRemaining: number
  buzzRemaining: number
  assigned: boolean
  failure: 'wrong' | 'timeout' | null
  ready: number[]
  deadline: number
  remaining: number
  elapsed: number
  since: number
  heldReveal: boolean
  audioFailed: boolean
}
export function fresh(config = defaults): Game {
  return {
    id: '',
    phase: 'IDLE',
    paused: false,
    config,
    deck: [],
    index: 0,
    scores: [],
    banned: [],
    active: null,
    winners: [],
    totalDeadline: 0,
    totalRemaining: 0,
    buzzRemaining: 0,
    assigned: false,
    failure: null,
    ready: [],
    deadline: 0,
    remaining: 0,
    elapsed: 0,
    since: 0,
    heldReveal: false,
    audioFailed: false,
  }
}
export type Event =
  | { type: 'SETUP'; config: Settings }
  | { type: 'PLAYERS'; n: number }
  | { type: 'START'; deck: Question[]; id: string }
  | { type: 'BUZZ' | 'ANSWER' | 'READY' | 'ASSIGN' | 'PRESET'; n: number }
  | {
      type:
        | 'RULES'
        | 'READY_ALL'
        | 'FINISH'
        | 'TICK'
        | 'END'
        | 'SKIP'
        | 'NEXT'
        | 'PAUSE'
        | 'RESUME'
        | 'HOLD'
        | 'MISSION'
        | 'RESET'
        | 'AUDIO_END'
        | 'AUDIO_FAIL'
        | 'BACK'
    }
export const live = (g: Game) =>
  ['COUNTDOWN', 'QUESTION_INTRO', 'BUZZER_OPEN', 'ANSWERING', 'ANSWER_REVEAL'].includes(g.phase)
export const left = (g: Game, now: number) => (g.paused ? g.remaining : Math.max(0, g.deadline - now))
export const duration = (g: Game, now: number) =>
  g.elapsed + (live(g) && !g.paused ? Math.max(0, now - g.since) : 0)
export const totalLeft = (g: Game, now: number) =>
  g.paused ? g.totalRemaining : Math.max(0, g.totalDeadline - now)
export const readyToStart = (g: Game) => g.ready.length === g.config.players
export function rank(g: Game) {
  return g.scores
    .map((score, i) => ({
      i,
      score,
      rank: 1 + g.scores.filter((s) => s > score).length,
      champ: score > 0 && score === Math.max(...g.scores),
    }))
    .sort((a, b) => b.score - a.score)
}
export function reduce(g: Game, e: Event, now: number): Game {
  const p = g.phase,
    c = g.config,
    q = g.deck[g.index]
  const answering = p === 'ANSWERING' || p === 'BUZZER_OPEN'
  const open = (): Game => ({
    ...g,
    phase: 'BUZZER_OPEN',
    deadline: now + Math.min(c.totalSeconds, c.seconds) * 1000,
    totalDeadline: now + c.totalSeconds * 1000,
  })
  const intro = (index: number): Game => ({
    ...g,
    index,
    phase: 'QUESTION_INTRO',
    deadline: now + (g.deck[index].type === 'audio' ? 15000 : 650),
    banned: [],
    active: null,
    assigned: false,
    failure: null,
    buzzRemaining: 0,
    totalDeadline: 0,
    totalRemaining: 0,
    audioFailed: false,
    heldReveal: false,
  })
  const reveal = (winner: number | null): Game => ({
    ...g,
    phase: 'ANSWER_REVEAL',
    active: winner,
    scores: g.scores.map((s, i) => (i === winner ? s + c.points : s)),
    winners: [...g.winners, winner],
    deadline: now + c.delay * 1000,
    heldReveal: !c.auto,
  })
  const finish = (): Game => ({
    ...g,
    paused: false,
    phase: 'FINAL_RESULT',
    elapsed: duration(g, now),
    deadline: now + c.resultSeconds * 1000,
  })
  const advance = (): Game => (g.index + 1 < g.deck.length ? intro(g.index + 1) : finish())
  const failed = (reason: 'wrong' | 'timeout', at: number): Game => {
    const banned = [...g.banned, g.active!]
    // A delayed timer callback must not donate extra buzzer time after a timeout.
    const deadline = Math.min(g.totalDeadline, at + g.buzzRemaining)
    if (banned.length === c.players || now >= deadline)
      return { ...reveal(null), banned, failure: reason }
    return { ...g, banned, failure: reason, active: null, phase: 'BUZZER_OPEN', deadline }
  }
  if (e.type === 'RESET') return fresh(c)
  if (e.type === 'FINISH' && live(g)) return finish()
  if (g.paused) {
    if (!['RESUME', 'ASSIGN', 'END', 'SKIP', 'NEXT'].includes(e.type)) return g
    if (
      e.type === 'ASSIGN' &&
      (p !== 'BUZZER_OPEN' || g.banned.includes(e.n) || !whole(e.n, c.players - 1))
    )
      return g
    if (
      ((e.type === 'END' || e.type === 'SKIP') && !answering && p !== 'QUESTION_INTRO') ||
      (e.type === 'NEXT' && p !== 'ANSWER_REVEAL')
    )
      return g
    const resumed = {
      ...g,
      paused: false,
      deadline: now + g.remaining,
      totalDeadline: now + g.totalRemaining,
      since: now,
    }
    return e.type === 'RESUME' ? resumed : reduce(resumed, e, now)
  }
  if (e.type === 'PAUSE' && (live(g) || p === 'FINAL_RESULT'))
    return {
      ...g,
      paused: true,
      remaining: left(g, now),
      totalRemaining: totalLeft(g, now),
      elapsed: duration(g, now),
    }
  if (answering && now >= g.deadline)
    return p === 'ANSWERING' ? failed('timeout', g.deadline) : reveal(null)
  switch (e.type) {
    case 'SETUP':
      if (p === 'IDLE' && validSettings(e.config)) return { ...fresh(e.config), phase: 'PLAYER_SETUP' }
      break
    case 'PLAYERS':
      if (p === 'PLAYER_SETUP' && whole(e.n, 4, 2))
        return { ...g, ready: e.n === c.players ? g.ready : [], config: { ...c, players: e.n } }
      break
    case 'READY':
      if (p === 'PLAYER_SETUP' && whole(e.n, c.players - 1) && !g.ready.includes(e.n))
        return { ...g, ready: [...g.ready, e.n] }
      break
    case 'READY_ALL':
      if (p === 'PLAYER_SETUP') return { ...g, ready: Array.from({ length: c.players }, (_, i) => i) }
      break
    case 'PRESET':
      if (p === 'PLAYER_SETUP' && [3, 5, 8].includes(e.n)) return { ...g, config: { ...c, count: e.n } }
      break
    case 'RULES':
      if (p === 'PLAYER_SETUP' && readyToStart(g)) return { ...g, phase: 'RULES' }
      break
    case 'BACK':
      if (p === 'RULES') return { ...g, phase: 'PLAYER_SETUP' }
      break
    case 'START':
      if (
        (p === 'RULES' || p === 'PLAYER_SETUP') &&
        readyToStart(g) &&
        e.id &&
        e.deck.length === c.count &&
        new Set(e.deck.map((v) => v.id)).size === c.count &&
        e.deck.every(validQuestion)
      )
        return {
          ...g,
          phase: 'COUNTDOWN',
          id: e.id,
          deck: e.deck,
          scores: Array(c.players).fill(0),
          deadline: now + c.countdown * 1000,
          since: now,
        }
      break
    case 'TICK':
      if (now < g.deadline) break
      if (p === 'COUNTDOWN') return intro(0)
      if (p === 'QUESTION_INTRO') return { ...open(), audioFailed: q.type === 'audio' }
      if (p === 'ANSWER_REVEAL' && !g.heldReveal) return advance()
      if (p === 'FINAL_RESULT') return { ...g, phase: 'MISSION_CARD' }
      break
    case 'AUDIO_END':
    case 'AUDIO_FAIL':
      if (p === 'QUESTION_INTRO' && q.type === 'audio')
        return { ...open(), audioFailed: e.type === 'AUDIO_FAIL' }
      break
    case 'BUZZ':
    case 'ASSIGN':
      if (
        p === 'BUZZER_OPEN' &&
        (!c.manual || e.type === 'ASSIGN') &&
        whole(e.n, c.players - 1) &&
        !g.banned.includes(e.n)
      )
        return {
          ...g,
          phase: 'ANSWERING',
          active: e.n,
          assigned: e.type === 'ASSIGN',
          failure: null,
          buzzRemaining: left(g, now),
          deadline: Math.min(g.totalDeadline, now + c.answerSeconds * 1000),
        }
      break
    case 'ANSWER':
      if (p === 'ANSWERING' && g.active !== null && whole(e.n, q.options.length - 1)) {
        if (q.options[e.n].id === q.correctOptionId) return reveal(g.active)
        return failed('wrong', now)
      }
      break
    case 'SKIP':
      if (answering || p === 'QUESTION_INTRO')
        return { ...advance(), active: null, winners: [...g.winners, 'skip'] }
      break
    case 'END':
      if (answering || p === 'QUESTION_INTRO') return reveal(null)
      break
    case 'NEXT':
      if (p === 'ANSWER_REVEAL') return advance()
      break
    case 'HOLD':
      if (p === 'ANSWER_REVEAL')
        return { ...g, heldReveal: !g.heldReveal, deadline: now + c.delay * 1000 }
      break
    case 'MISSION':
      if (p === 'FINAL_RESULT') return { ...g, phase: 'MISSION_CARD' }
      break
  }
  return g
}
