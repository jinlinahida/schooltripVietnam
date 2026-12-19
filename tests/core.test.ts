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
  playerState,
  type Submission,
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
function submit(g: Game, playerId: number, timestamp: number, overrides: Partial<Submission> = {}) {
  const q = g.deck[g.index]
  return reduce(
    g,
    {
      type: 'ANSWER',
      playerId,
      optionId: q.correctOptionId,
      questionId: q.id,
      pointerId: 51 + playerId,
      timestamp,
      ...overrides,
    },
    timestamp,
  )
}
function miss(g: Game, playerId: number, timestamp: number) {
  const q = g.deck[g.index]
  return submit(g, playerId, timestamp, {
    optionId: q.options.find((o) => o.id !== q.correctOptionId)!.id,
  })
}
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
      { seconds: 91 },
      { resultSeconds: 91 },
      { countdown: 0 },
      { auto: 1 as unknown as boolean },
      { categories: [] },
    ])
      expect(validSettings({ ...defaults, ...c })).toBe(false)
  })
})
describe('时序与计分', () => {
  it('开赛前、上一题、无效选项与越界玩家的提交都不消耗机会', () => {
    const waiting = start()
    expect(submit(waiting, 0, 500)).toBe(waiting)
    const g = question(2)
    expect(g.phase).toBe('ANSWERING_OPEN')
    expect(left(g, 3650)).toBe(10000)
    for (const player of [-1, 2, 1.1]) expect(submit(g, player, 4000)).toBe(g)
    for (const event of [
      { questionId: 'stale' },
      { optionId: 'unknown' },
      { pointerId: NaN },
      { timestamp: 3500 },
    ])
      expect(submit(g, 0, 4000, event)).toBe(g)
  })
  it('答错只锁本人的一次机会，其他三人仍可用原截止时间作答', () => {
    const g = question()
    const a = miss(g, 0, 5000)
    expect(a.phase).toBe('ANSWERING_OPEN')
    expect(a.answers).toEqual([{ playerId: 0, optionId: bank[0].options[0].id }])
    expect(a.scores).toEqual([0, 0, 0, 0])
    expect(a.winners).toEqual([])
    expect(a.deadline).toBe(g.deadline)
    expect(a.scores.map((_, i) => playerState(a, i))).toEqual(['INCORRECT', 'READY', 'READY', 'READY'])
    for (const o of g.deck[0].options)
      expect(submit(a, 0, 5000, { optionId: o.id, pointerId: 88 })).toBe(a)
    for (const i of [1, 2, 3]) {
      const b = submit(a, i, g.deadline - 1)
      expect(b.scores[i]).toBe(100)
      expect(b.winners).toEqual([i])
      expect(b.phase).toBe('ANSWER_REVEAL')
      expect(playerState(b, i)).toBe('CORRECT')
      expect(playerState(b, i === 1 ? 2 : 1)).toBe('LOCKED')
      expect(rank(b)[0].champ).toBe(true)
      expect(validGame(b)).toBe(true)
    }
  })
  it('同一时刻只接受第一个正确事件，积分按配置，指针编号不影响优先级', () => {
    for (const first of [0, 1, 2, 3]) {
      const g = question()
      const b = submit({ ...g, config: { ...g.config, points: 225 } }, first, 4500, { pointerId: 920 })
      for (const i of [0, 1, 2, 3]) expect(submit(b, i, 4500, { pointerId: 1 })).toBe(b)
      expect(b.scores).toEqual(g.scores.map((_, i) => (first === i ? 225 : 0)))
      expect(b.answers).toHaveLength(1)
      expect(validGame(b)).toBe(true)
    }
  })
  it('超时先于晚到的答案，失焦暂停不消耗时间', () => {
    const g = miss(question(), 1, 3900)
    const paused = step(g, 'PAUSE', 4000)
    expect(step(paused, 'TICK', 80000)).toBe(paused)
    expect(submit(paused, 0, 5000)).toBe(paused)
    const h = step(paused, 'RESUME', 90000)
    expect(left(h, 90000)).toBe(left(g, 4000))
    expect(submit(h, 1, 90001)).toBe(h)
    const end = submit(h, 0, h.deadline)
    expect(end.phase).toBe('ANSWER_REVEAL')
    expect(end.winners).toEqual([null])
    expect(end.answers).toEqual(g.answers)
    expect(rank(end).some((r) => r.champ)).toBe(false)
    expect(rank({ ...end, scores: [200, 200, 100, 0] }).map((p) => p.rank)).toEqual([1, 1, 3, 4])
  })
  it('音频结束前不可提交，讲解可以延长', () => {
    const a = step(start(3, [bank.find((q) => q.type === 'audio')!]), 'TICK', 3000)
    expect(submit(a, 1, 4200)).toBe(a)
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
        expect(g.phase).toBe('ANSWERING_OPEN')
        const saved = JSON.parse(JSON.stringify(step(g, 'PAUSE', t + 10)))
        expect(validGame(saved)).toBe(true)
        g = step(saved, 'RESUME', (t += 100))
        if (j % 2 === 0) {
          g = submit(g, 0, (t += 1000))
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
    const p = (id: number, playerId = 0, zone: Contact['zone'] = 'answer'): Contact => ({
      id,
      playerId,
      kind: 'touch',
      zone,
      x: 90,
      y: 650,
      optionId: 'B',
      questionId: 'V101',
    })
    expect(gate.begin(p(7, -1, 'outside'))).toBe(false)
    gate.move(7, 111, 662)
    expect(gate.held(0)).toBe(false)
    expect(gate.begin(p(8))).toBe(true)
    expect(gate.begin({ ...p(9), optionId: 'C' })).toBe(false)
    gate.move(8, 800, 440)
    expect(gate.begin(p(8, 1))).toBe(false)
    expect(gate.begin(p(10, 1))).toBe(true)
    expect(gate.active.size).toBe(4)
    gate.end(8)
    expect(gate.held(0, 'B')).toBe(false)
    expect(gate.held(0, 'C')).toBe(true)
    gate.end(9)
    expect(gate.held(0)).toBe(false)
    expect(gate.begin(p(8))).toBe(true)
    expect(gate.held(1)).toBe(true)
    gate.clear()
    expect(gate.active.size).toBe(0)
  })
  it.each([2, 3, 4])('%i 人逐个确认后自动展示规则三秒，返回或失焦取消自动开赛', (players) => {
    let g = reduce(fresh(), { type: 'SETUP', config: { ...defaults, players } }, 0)
    for (let i = 0; i < players; i++) {
      expect(g.phase).toBe('PLAYER_SETUP')
      g = step(g, 'READY', 100, i)
      expect(step(g, 'READY', 200, i)).toBe(g)
    }
    expect(g.phase).toBe('RULES')
    expect(left(g, 3099)).toBe(1)
    expect(left(g, 3100)).toBe(0)
    expect(step(g, 'BACK').deadline).toBe(0)
    expect(step(g, 'PAUSE').deadline).toBe(0)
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
  it('最后一人答错立即结束，下一题清除选择并保留累计分数', () => {
    let g = start(4, bank.slice(0, 3))
    for (let i = 0; i < 3; i++) {
      g = step(g, 'TICK', g.deadline)
      g = step(g, 'TICK', g.deadline)
      expect(g.answers).toEqual([])
      expect(g.scores.every((_, i) => playerState(g, i) === 'READY')).toBe(true)
      if (i === 1) {
        for (let j = 0; j < 4; j++) {
          const deadline = g.deadline
          g = miss(g, j, deadline - 9900 + j)
          if (j < 3) expect(g.deadline).toBe(deadline)
        }
        expect(g.winners).toEqual([0, null])
        expect(g.scores).toEqual([100, 0, 0, 0])
      } else g = submit(g, 0, g.deadline - 5)
      expect(g.phase).toBe('ANSWER_REVEAL')
      expect(validGame(g)).toBe(true)
      expect(submit(g, 1, g.deadline - 2)).toBe(g)
    }
    expect(g.scores).toEqual([200, 0, 0, 0])
  })
  it('场控结束本题保留已答记录，提前结算不统计未揭晓题', () => {
    const next = step(miss(question(3), 0, 3900), 'PAUSE', 4000)
    expect(step(next, 'END', 16000).winners).toEqual([null])
    const final = step(next, 'FINISH', 17500)
    expect(rank(final).some((r) => r.champ)).toBe(false)
    expect(final.winners).toEqual([])
    expect(validGame(final)).toBe(true)
    expect(step(final, 'MISSION').phase).toBe('MISSION_CARD')
  })
  it('兼容两代设置及暂停进度，旧版已用机会不再开放，移除过时配置', () => {
    const legacy = {
      ...defaults,
      count: 1,
      seconds: 26,
      delay: 3,
      keys: ['Q', 'F', 'J', 'P'],
      manual: true,
      answerSeconds: 5,
      totalSeconds: 30,
    }
    const c = migrateSettings(legacy)
    expect(c).toEqual({ ...defaults, count: 1, seconds: 26, delay: 3 })
    const old = step(question(), 'PAUSE', 4100)
    const migrated = migrateRound({
      ...old,
      phase: 'ANSWERING',
      config: legacy,
      active: 2,
      banned: [0],
      buzzRemaining: 21000,
      totalRemaining: 19500,
    })
    expect(validGame(migrated)).toBe(true)
    expect(migrated.remaining).toBe(19500)
    expect(migrated).not.toHaveProperty('active')
    const h = step(migrated, 'RESUME', 20000)
    expect(submit(h, 0, 20500)).toBe(h)
    expect(submit(h, 1, 20500).scores).toEqual([0, 100, 0, 0])
    const revealed = migrateRound({
      ...submit(question(), 3, 4400),
      phase: 'ANSWER_REVEAL',
      active: 3,
      banned: [1],
    })
    expect(revealed.answers).toEqual([
      { playerId: 1, optionId: null },
      { playerId: 3, optionId: bank[0].correctOptionId },
    ])
    expect(validGame(revealed)).toBe(true)
  })
  it('拒绝无效选项、重复记录、提前记分及胜负不符的快照', () => {
    const g = miss(question(), 1, 4200)
    expect(validGame({ ...g, answers: [...g.answers, ...g.answers] })).toBe(false)
    for (const optionId of ['bad', g.deck[0].correctOptionId]) {
      expect(validGame({ ...g, answers: [{ playerId: 1, optionId }] })).toBe(false)
    }
    const win = submit(g, 2, 4350)
    expect(validGame({ ...win, answers: g.answers })).toBe(false)
    expect(validGame({ ...win, scores: g.scores })).toBe(false)
  })
})

describe('场控处理异常题', () => {
  it('在出题或答题时跳题，保留后题索引，不产生虚假得分', () => {
    const intro = step(start(3, bank.slice(0, 2)), 'TICK', 3000)
    const second = step(step(intro, 'PAUSE', 3300), 'SKIP', 6700)
    expect(second.phase).toBe('QUESTION_INTRO')
    expect(second.index).toBe(1)
    expect(second.winners).toEqual(['skip'])
    expect(validGame(second)).toBe(true)
    const answering = miss(step(second, 'TICK', 7500), 1, 7600)
    const final = step(step(answering, 'PAUSE', 7800), 'SKIP', 8000)
    expect(final.winners).toEqual(['skip', 'skip'])
    expect(validGame(final)).toBe(true)
    expect(final.scores).toEqual([0, 0, 0])
    expect(final.phase).toBe('FINAL_RESULT')
    expect(step(final, 'SKIP', 8500)).toBe(final)
  })
  it('到时先揭晓，迟到指针不会再触发计分或增加错误', () => {
    const g = question(2)
    const late = submit(g, 0, g.deadline + 20)
    expect(late.phase).toBe('ANSWER_REVEAL')
    expect(late.answers).toEqual([])
    expect(late.scores).toEqual([0, 0])
    expect(step(late, 'TICK', g.deadline + 100)).toBe(late)
    expect(step(g, 'TICK', g.deadline).winners).toEqual([null])
  })
})
