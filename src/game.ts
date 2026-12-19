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
  countdown: 3,
  resultSeconds: 12,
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
    ['auto', 'shuffle', 'music', 'sound'].every((k) => typeof s[k as keyof Settings] === 'boolean') &&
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
  'ANSWERING_OPEN',
  'ANSWER_REVEAL',
  'FINAL_RESULT',
  'MISSION_CARD',
] as const
export type Phase = (typeof phases)[number]
// Player IDs index the score array. Option IDs come from the shuffled question, not the letter.
export interface Submission {
  playerId: number
  optionId: string
  questionId: string
  pointerId: number
  timestamp: number
}
export interface Answer {
  playerId: number
  // Older snapshots recorded who missed, but not which option they chose.
  optionId: string | null
}
export interface Game {
  id: string
  phase: Phase
  paused: boolean
  config: Settings
  deck: Question[]
  index: number
  scores: number[]
  answers: Answer[]
  // Index stays aligned with the shuffled deck. null is unanswered, 'skip' is excluded from statistics.
  winners: (number | null | 'skip')[]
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
    answers: [],
    winners: [],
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
  | ({ type: 'ANSWER' } & Submission)
  | { type: 'READY' | 'PRESET'; n: number }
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
  ['COUNTDOWN', 'QUESTION_INTRO', 'ANSWERING_OPEN', 'ANSWER_REVEAL'].includes(g.phase)
export const left = (g: Game, now: number) => (g.paused ? g.remaining : Math.max(0, g.deadline - now))
export const duration = (g: Game, now: number) =>
  g.elapsed + (live(g) && !g.paused ? Math.max(0, now - g.since) : 0)
export function playerState(g: Game, playerId: number) {
  if (g.winners[g.index] === playerId) return 'CORRECT'
  if (g.answers.some((a) => a.playerId === playerId)) return 'INCORRECT'
  return g.phase === 'ANSWERING_OPEN' && !g.paused ? 'READY' : 'LOCKED'
}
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
  const answering = p === 'ANSWERING_OPEN'
  const open = (): Game => ({
    ...g,
    phase: 'ANSWERING_OPEN',
    deadline: now + c.seconds * 1000,
  })
  const intro = (index: number): Game => ({
    ...g,
    index,
    phase: 'QUESTION_INTRO',
    deadline: now + (g.deck[index].type === 'audio' ? 15000 : 650),
    answers: [],
    audioFailed: false,
    heldReveal: false,
  })
  const reveal = (winner: number | null, answers = g.answers): Game => ({
    ...g,
    phase: 'ANSWER_REVEAL',
    answers,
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
  if (e.type === 'RESET') return fresh(c)
  if (e.type === 'FINISH' && live(g)) return finish()
  if (g.paused) {
    if (!['RESUME', 'END', 'SKIP', 'NEXT'].includes(e.type)) return g
    if (
      ((e.type === 'END' || e.type === 'SKIP') && !answering && p !== 'QUESTION_INTRO') ||
      (e.type === 'NEXT' && p !== 'ANSWER_REVEAL')
    )
      return g
    const resumed = {
      ...g,
      paused: false,
      deadline: now + g.remaining,
      since: now,
    }
    return e.type === 'RESUME' ? resumed : reduce(resumed, e, now)
  }
  // Leaving automatic rules hands control back to the host.
  if (e.type === 'PAUSE' && p === 'RULES' && g.deadline) return { ...g, deadline: 0 }
  if (e.type === 'PAUSE' && (live(g) || p === 'FINAL_RESULT'))
    return {
      ...g,
      paused: true,
      remaining: left(g, now),
      elapsed: duration(g, now),
    }
  // A late pointer must not beat the timeout between two timer ticks.
  if (answering && now >= g.deadline) return reveal(null)
  switch (e.type) {
    case 'SETUP':
      if (p === 'IDLE' && validSettings(e.config)) return { ...fresh(e.config), phase: 'PLAYER_SETUP' }
      break
    case 'PLAYERS':
      if (p === 'PLAYER_SETUP' && whole(e.n, 4, 2))
        return { ...g, ready: e.n === c.players ? g.ready : [], config: { ...c, players: e.n } }
      break
    case 'READY':
      if (p === 'PLAYER_SETUP' && whole(e.n, c.players - 1) && !g.ready.includes(e.n)) {
        const next = { ...g, ready: [...g.ready, e.n] }
        return readyToStart(next) ? { ...next, phase: 'RULES', deadline: now + 3000 } : next
      }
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
      if (p === 'RULES') return { ...g, phase: 'PLAYER_SETUP', deadline: 0 }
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
    case 'ANSWER': {
      if (
        !answering ||
        e.questionId !== q.id ||
        !whole(e.playerId, c.players - 1) ||
        !Number.isInteger(e.pointerId) ||
        !Number.isFinite(e.timestamp) ||
        e.timestamp < g.deadline - c.seconds * 1000 ||
        playerState(g, e.playerId) !== 'READY' ||
        !q.options.some((o) => o.id === e.optionId)
      )
        return g
      const answers = [...g.answers, { playerId: e.playerId, optionId: e.optionId }]
      if (e.optionId === q.correctOptionId) return reveal(e.playerId, answers)
      return answers.length === c.players ? reveal(null, answers) : { ...g, answers }
    }
    case 'SKIP':
      if (answering || p === 'QUESTION_INTRO') return { ...advance(), winners: [...g.winners, 'skip'] }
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
