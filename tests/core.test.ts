import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import {
  defaults,
  reduce,
  fresh,
  rank,
  draw,
  validQuestion,
  validSettings,
  totalLeft,
  categories,
  left,
  type Game,
  type Question,
  type Event,
} from '../src/game'
import { initial, balanced, transact, counts, validLedger, type Operation } from '../src/stock'
import { TouchGate, type Contact } from '../src/touch'
import { migrateRound, migrateSettings, validGame } from '../src/storage'
const bank: Question[] = JSON.parse(readFileSync('public/questions.json', 'utf8'))
const step = (g: Game, type: Event['type'], t = 0, n = 0) => reduce(g, { type, n } as Event, t)
function start(players = 4, deck = [bank[0]]) {
  const s = reduce(fresh(), { type: 'SETUP', config: { ...defaults, players, count: deck.length } }, 0)
  return reduce(step(s, 'READY_ALL'), { type: 'START', deck, id: crypto.randomUUID() }, 0)
}
const question = (players = 4) => step(step(start(players), 'TICK', 3000), 'TICK', 3650)
const correct = (g: Game) =>
  g.deck[g.index].options.findIndex((o) => o.id === g.deck[g.index].correctOptionId)
describe('题库与资源', () => {
  it('逐项验证数据、来源、文件及语音', () => {
    expect(bank.length).toBeGreaterThanOrEqual(80)
    expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length)
    expect(new Set(bank.map((q) => q.question)).size).toBe(bank.length)
    for (const q of bank) {
      expect(validQuestion(q), q.id).toBe(true)
      for (const path of [q.image, q.audio]) if (path) expect(existsSync('public' + path)).toBe(true)
      if (q.audio) {
        const wav = readFileSync('public' + q.audio)
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
        expect(wav.length).toBeGreaterThan(5000)
      }
    }
  })
  it('抽题覆盖、去重、旧题降权及打乱映射', () => {
    const a = draw(bank, defaults)
    const b = draw(
      bank,
      defaults,
      a.map((q) => q.id),
    )
    expect(new Set(b.map((q) => q.category)).size).toBe(5)
    expect(b.some((q) => q.category === categories[3])).toBe(true)
    expect(b.some((q) => a.map((q) => q.id).includes(q.id))).toBe(false)
    for (const q of b)
      expect(q.options.find((o) => o.id === q.correctOptionId)).toEqual(
        bank.find((v) => v.id === q.id)!.options.find((o) => o.id === q.correctOptionId),
      )
  })
  it('不允许坏题、越界和冲突配置', () => {
    for (const q of [
      { ...bank[0], verified: false },
      { ...bank[0], image: 'https://x' },
      { ...bank[0], correctOptionId: 'missing' },
      { ...bank[0], type: 'audio' },
    ])
      expect(validQuestion(q as Question)).toBe(false)
    for (const c of [
      { players: 1 },
      { points: 0 },
      { seconds: 1.5 },
      { answerSeconds: 0 },
      { totalSeconds: 181 },
      { countdown: 0 },
      { manual: 1 as unknown as boolean },
      { categories: [] },
    ])
      expect(validSettings({ ...defaults, ...c })).toBe(false)
  })
})
describe('时序与计分', () => {
  it('提前按住、系统重复、未启用玩家、同刻多人', () => {
    const gate = new TouchGate()
    const early: Contact = { id: 10, kind: 'touch', zone: 'pad', index: 0, x: 30, y: 640 }
    expect(gate.begin(early, null)).toBe(true)
    expect(step(start(), 'BUZZ', 500).phase).toBe('COUNTDOWN')
    expect(gate.begin(early, null)).toBe(false)
    expect(gate.begin({ ...early, id: 11 }, null)).toBe(false)
    gate.end(10)
    expect(gate.held(0)).toBe(true)
    gate.end(11)
    expect(gate.begin(early, null)).toBe(true)
    const g = question(2)
    expect(step(g, 'BUZZ', 4000, 2)).toBe(g)
    const first = step(g, 'BUZZ', 4000, 1)
    expect(step(first, 'BUZZ', 4000, 0)).toBe(first)
    expect(first.active).toBe(1)
  })
  it('错误不扣分，禁答且不重置时钟；正确仅计分一次', () => {
    const g = question(2),
      j = correct(g)
    const a = step(step(g, 'BUZZ', 5000), 'ANSWER', 6000, (j + 1) % 4)
    expect(a.banned).toEqual([0])
    expect(a.deadline).toBe(g.deadline + 1000)
    expect(a.totalDeadline).toBe(g.totalDeadline)
    expect(a.phase).toBe('BUZZER_OPEN')
    expect(a.winners).toEqual([])
    expect(step(a, 'BUZZ', 6200)).toBe(a)
    const b = step(step(a, 'BUZZ', 6500, 1), 'ANSWER', 6800, j)
    expect(b.scores).toEqual([0, 100])
    expect(step(b, 'ANSWER', 6801, j)).toBe(b)
    expect(rank(b)[0].champ).toBe(true)
  })
  it('超时先于晚到的答案，失焦暂停不消耗时间', () => {
    const g = step(question(), 'BUZZ', 3900, 1)
    const paused = step(g, 'PAUSE', 4000)
    expect(step(paused, 'TICK', 80000)).toBe(paused)
    const h = step(paused, 'RESUME', 90000)
    expect(left(h, 90000)).toBe(left(g, 4000))
    const end = step(h, 'ANSWER', h.deadline, correct(h))
    expect(totalLeft(h, 90000)).toBe(totalLeft(g, 4000))
    expect(end.phase).toBe('BUZZER_OPEN')
    expect(end.banned).toEqual([1])
    expect(end.failure).toBe('timeout')
    expect(left(end, h.deadline)).toBe(g.buzzRemaining)
    expect(step(end, 'TICK', end.deadline).phase).toBe('ANSWER_REVEAL')
    expect(end.active).toBe(null)
    expect(rank(end).some((r) => r.champ)).toBe(false)
    expect(rank({ ...end, scores: [200, 200, 100, 0] }).map((p) => p.rank)).toEqual([1, 1, 3, 4])
  })
  it('音频结束前不可抢答，讲解可以延长', () => {
    const a = step(start(3, [bank.find((q) => q.type === 'audio')!]), 'TICK', 3000)
    expect(step(a, 'BUZZ', 4200, 1)).toBe(a)
    const b = step(a, 'AUDIO_END', 6500)
    expect(b.deadline).toBe(16500)
    const h = step(step(b, 'END', 7200), 'HOLD', 7300)
    expect(step(h, 'TICK', 99999)).toBe(h)
    expect(step(h, 'NEXT', 99999).phase).toBe('FINAL_RESULT')
  })
  it('连续 100 轮，交替人数和答题结果，包含暂停、刷新及超时', () => {
    let recent: string[] = []
    for (let i = 0; i < 100; i++) {
      const deck = draw(bank, defaults, recent)
      recent = [...deck.map((q) => q.id), ...recent].slice(0, 30)
      let g = start(2 + (i % 3), deck),
        t = 3000
      for (let j = 0; j < 5; j++) {
        g = step(g, 'TICK', t)
        expect(g.phase).toBe('QUESTION_INTRO')
        g = step(g, deck[j].type === 'audio' ? 'AUDIO_END' : 'TICK', (t += 1000))
        expect(g.phase).toBe('BUZZER_OPEN')
        const saved = JSON.parse(JSON.stringify(step(g, 'PAUSE', t + 10)))
        expect(validGame(saved)).toBe(true)
        g = step(saved, 'RESUME', (t += 100))
        if (j % 2 === 0) {
          g = step(g, 'BUZZ', (t += 300), 0)
          g = step(g, 'ANSWER', (t += 1000), correct(g))
        } else {
          t = g.deadline + 10
          g = step(g, 'TICK', t)
        }
        expect(validGame(g)).toBe(true)
        expect(g.winners.length).toBe(j + 1)
        t = g.deadline
      }
      g = step(g, 'TICK', t)
      expect(g.phase).toBe('FINAL_RESULT')
      expect(g.scores[0]).toBe(300)
      g = step(g, 'MISSION', t + 1)
      expect(g.phase).toBe('MISSION_CARD')
      expect(validGame(g)).toBe(true)
      expect(step(g, 'RESET').scores).toEqual([])
    }
  })
})
describe('库存事务', () => {
  it('自动混合分配，主键幂等，不把分配当作验收', () => {
    let l = initial()
    l.balance.target = 3
    const issue: Operation = { type: 'issue', order: 'one', players: 4 }
    l = transact(l, issue, 'a')
    expect(counts(l.balance)).toEqual({ free: 92, pending: 3, made: 0, available: 0 })
    expect(transact(l, issue, 'b')).toBe(l)
    const accept: Operation = { type: 'accept', n: 1, order: 'one' }
    l = transact(l, accept, 'ok')
    expect(transact(l, accept, 'ok')).toBe(l)
    expect(l.balance.ready).toBe(1)
    l = transact(l, { type: 'loss', order: 'one', n: 1 }, 'loss')
    l = transact(l, { type: 'release', order: 'one', n: 1 }, 'free')
    expect(counts(l.balance).free).toBe(93)
    expect(() => transact(l, accept, 'bad')).toThrow()
    expect(() => transact(l, { type: 'send', n: 2 }, 'bad2')).toThrow()
    expect(l.balance.finished).toBe(0)
  })
  it('强制生产也受库存约束，撤销不重复分配', () => {
    let l = initial()
    l.balance.mode = '生产货运'
    l.balance.ready = 94
    const issue: Operation = { type: 'issue', order: 'order1', players: 4 }
    l = transact(l, issue, 'a')
    expect(l.balance.tickets.order1.quantity).toBe(1)
    l = transact(l, { type: 'undo' }, 'u')
    expect(counts(l.balance).free).toBe(1)
    expect(transact(l, issue, 'a2')).toBe(l)
    expect(validLedger(l)).toBe(true)
  })
  it('100 笔委托，批量验收、实物交接、损耗、校正、异常检测', () => {
    let l = initial()
    for (let i = 0; i < 100; i++)
      l = transact(l, { type: 'issue', order: 'Q' + i, players: 4 }, String(i))
    expect(counts(l.balance).pending).toBe(95)
    expect(l.balance.tickets.Q24.quantity).toBe(0)
    l = transact(l, { type: 'acceptAll' }, 'a')
    l = transact(l, { type: 'send', n: 80 }, 'b')
    l = transact(l, { type: 'finish', n: 200 }, 'c')
    l = transact(l, { type: 'breakReady', n: 1 }, 'd')
    l = transact(l, { type: 'breakReserve', n: 1 }, 'e')
    expect(l.balance.ready).toBe(14)
    expect(l.balance.finished).toBe(200)
    expect(validLedger(JSON.parse(JSON.stringify(l)))).toBe(true)
    expect(balanced({ ...l.balance, total: 4 })).toBe(false)
    expect(() =>
      transact(l, { type: 'adjust', values: { ...l.balance, sent: -1 } }, 'invalid'),
    ).toThrow()
  })
})
describe('大屏触控', () => {
  it('同区多指、非主触点、区外滑入、滑出、松手与取消', () => {
    const gate = new TouchGate()
    const p = (id: number, zone: Contact['zone'] = 'pad', index = 0): Contact => ({
      id,
      index,
      kind: 'touch',
      zone,
      x: 90,
      y: 650,
    })
    expect(gate.begin(p(7, 'outside'), null)).toBe(false)
    gate.move(7, 111, 662)
    expect(gate.held(0)).toBe(false)
    expect(gate.begin(p(8), null)).toBe(true)
    expect(gate.begin(p(9), 0)).toBe(false)
    gate.move(8, 800, 440)
    expect(gate.begin(p(8, 'option'), 0)).toBe(false)
    expect(gate.begin(p(10, 'option'), 0)).toBe(false)
    expect(gate.active.size).toBe(4)
    gate.end(8)
    gate.end(10)
    expect(gate.canAnswer(0)).toBe(false)
    gate.end(9)
    expect(gate.canAnswer(0)).toBe(true)
    expect(gate.begin(p(11, 'option'), 0)).toBe(true)
    expect(gate.begin(p(12, 'option'), 0)).toBe(false)
    gate.clear()
    expect(gate.active.size).toBe(0)
  })
  it('未准备不能开赛，改人数重置准备，预设不改变默认题数', () => {
    let g = step(reduce(fresh(), { type: 'SETUP', config: defaults }, 0), 'READY', 1, 0)
    expect(step(g, 'RULES')).toBe(g)
    expect(step(g, 'READY', 2, 0)).toBe(g)
    g = step(g, 'PLAYERS', 3, 3)
    expect(g.ready).toEqual([])
    for (const n of [3, 5, 8]) expect(step(g, 'PRESET', 4, n).config.count).toBe(n)
    expect(step(g, 'PRESET', 4, 9)).toBe(g)
    expect(defaults.count).toBe(5)
    expect(step(step(g, 'READY_ALL'), 'RULES').phase).toBe('RULES')
  })
  it('作答冻结抢答预算，单题上限裁剪作答时间，迟到事件不会续时', () => {
    let g = question()
    const cap = g.totalDeadline
    for (let i = 0; i < 3; i++) {
      g = step(g, 'BUZZ', 3800 + i * 5100, i)
      expect(g.phase).toBe('ANSWERING')
      expect(g.totalDeadline).toBe(cap)
      g = step(g, 'TICK', g.deadline + 70)
      expect(g.banned.length).toBe(i + 1)
      expect(g.phase).toBe('BUZZER_OPEN')
      if (!i) expect(left(g, 8870)).toBe(9780)
    }
    g = step(g, 'BUZZ', 19200, 3)
    expect(g.deadline).toBe(cap)
    expect(step(g, 'ANSWER', cap, correct(g)).winners).toEqual([null])
    expect(step(g, 'ANSWER', cap - 1, correct(g)).winners).toEqual([3])
  })
  it('人工指定、禁答、跳题、提前结束与全员零分', () => {
    const g = question(3)
    const m = { ...g, config: { ...g.config, manual: true } }
    expect(step(m, 'BUZZ', 3900)).toBe(m)
    const assigned = step(step(m, 'PAUSE', 4000), 'ASSIGN', 10000, 1)
    expect(assigned.active).toBe(1)
    expect(assigned.deadline).toBe(15000)
    const next = step(step(assigned, 'TICK', 15001), 'PAUSE', 15002)
    expect(step(next, 'ASSIGN', 16000, 1)).toBe(next)
    expect(step(next, 'END', 16000).winners).toEqual([null])
    const final = step(next, 'FINISH', 17500)
    expect(rank(final).some((r) => r.champ)).toBe(false)
    expect(final.winners).toEqual([])
    expect(validGame(final)).toBe(true)
    expect(step(final, 'MISSION').phase).toBe('MISSION_CARD')
  })
  it('全员错误只揭晓一次，旧版设置与已暂停的进度可迁移', () => {
    let g = question(2)
    const bad = (correct(g) + 1) % 4
    for (let i = 0; i < 2; i++)
      g = step(step(g, 'BUZZ', 3800 + 100 * i, i), 'ANSWER', 3840 + 100 * i, bad)
    expect(g.phase).toBe('ANSWER_REVEAL')
    expect(g.winners).toEqual([null])
    expect(step(g, 'ANSWER', 4050, correct(g))).toBe(g)
    const legacy = { ...defaults, count: 1, seconds: 26, delay: 3, keys: ['Q', 'F', 'J', 'P'] }
    const c = migrateSettings(legacy)
    expect(c).toMatchObject({ seconds: 26, delay: 3, totalSeconds: 26, manual: false })
    expect(c).not.toHaveProperty('keys')
    const old = step(step(question(), 'BUZZ', 4000), 'PAUSE', 4100)
    expect(validGame(migrateRound({ ...old, config: legacy }))).toBe(true)
  })
})

describe('场控处理异常题', () => {
  it('在出题或抢答时跳题，保留后题索引，不产生虚假得分', () => {
    const intro = step(start(3, bank.slice(0, 2)), 'TICK', 3000)
    const second = step(step(intro, 'PAUSE', 3300), 'SKIP', 6700)
    expect(second.phase).toBe('QUESTION_INTRO')
    expect(second.index).toBe(1)
    expect(second.winners).toEqual(['skip'])
    expect(validGame(second)).toBe(true)
    const answering = step(step(second, 'TICK', 7500), 'BUZZ', 7600, 1)
    const final = step(step(answering, 'PAUSE', 7800), 'SKIP', 8000)
    expect(final.winners).toEqual(['skip', 'skip'])
    expect(validGame(final)).toBe(true)
    expect(final.scores).toEqual([0, 0, 0])
    expect(final.phase).toBe('FINAL_RESULT')
    expect(step(final, 'SKIP', 8500)).toBe(final)
  })
  it('抢答时间到不再接收新触摸，晚到的作答只产生一次失败', () => {
    const g = question(2)
    expect(step(g, 'BUZZ', g.deadline).winners).toEqual([null])
    const active = step(g, 'BUZZ', g.deadline - 10)
    const late = step(active, 'ANSWER', active.deadline + 20, correct(g))
    expect(late.phase).toBe('ANSWER_REVEAL')
    expect(late.banned).toEqual([0])
    expect(late.scores).toEqual([0, 0])
    expect(step(late, 'TICK', active.deadline + 100)).toBe(late)
  })
})
