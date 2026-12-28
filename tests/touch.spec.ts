import { openAdmin } from './staff'
import { expect, test, type Page, type Locator } from '@playwright/test'
import bank from '../public/questions.json' with { type: 'json' }
import { defaults, type Settings } from '../src/game'
import { initial, transact } from '../src/stock'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const tap = (p: Page, name: string) => button(p, name).tap()
const phase = async (p: Page, stage: string) => expect(p.locator('main.' + stage)).toBeVisible()
const station = (p: Page, n: number) => p.locator('.station').nth(n)
const key = (p: Page, player: number, index: number) => station(p, player).locator('button').nth(index)
// The final key unmounts on pointerdown. Do not retry against the next screen's console.
async function preparePlayer(p: Page, player: number, letter: number) {
  const box = await key(p, player, letter).boundingBox()
  if (!box) throw Error('未找到登记控制台')
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}
async function solution(p: Page) {
  const g = await round(p)
  const q = g.deck[g.index]
  return q.options.findIndex((o: { id: string }) => o.id === q.correctOptionId) as number
}
const round = (p: Page) => p.evaluate(() => JSON.parse(sessionStorage.getItem('vq:round')!).data)
const shot = async (p: Page, name: string) =>
  p.screenshot({ path: 'test-results/' + name + '.jpg', quality: 90 })

async function ready(p: Page, settings: Partial<Settings> = {}, ids = ['V101'], useClock = true) {
  if (useClock) await p.clock.install()
  await p.addInitScript(
    (cfg) => {
      if (!localStorage.getItem('vq:settings'))
        localStorage.setItem('vq:settings', JSON.stringify({ version: 3, data: cfg }))
    },
    {
      ...defaults,
      auto: false,
      shuffle: false,
      music: false,
      count: ids.length,
      countdown: 1,
      ...settings,
    },
  )
  await p.route('**/questions.json', (r) =>
    r.fulfill({ json: ids.map((id) => bank.find((q) => q.id === id)) }),
  )
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '开始竞赛')
  await tap(p, '全员就绪')
  await tap(p, '跳过规则，直接开赛')
  await phase(p, 'COUNTDOWN')
}
async function open(p: Page) {
  await p.clock.fastForward(1100)
  await p.clock.fastForward(710)
  await phase(p, 'ANSWERING_OPEN')
}
type Point = [string, 'down' | 'up' | 'cancel' | 'move', number, boolean?]
// Deliberately deliver a whole burst in the same JS task, including non-primary points.
async function batch(p: Page, ...events: Point[]) {
  await p.evaluate((events) => {
    for (const [selector, type, pointerId, primary = false] of events) {
      const el = document.querySelector(selector)
      if (!el) throw Error('missing ' + selector)
      el.dispatchEvent(
        new PointerEvent('pointer' + type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerType: 'touch',
          isPrimary: primary,
          pointerId,
          clientX: 155,
          clientY: 630,
        }),
      )
    }
  }, events)
}
const target = (player: number, i: number) =>
  '.station:nth-child(' + (player + 1) + ') button:nth-child(' + (i + 1) + ')'

test('公共选项只展示，个人按键按下即提交，按洗牌后的选项 ID 判分', async ({ page: p }) => {
  await ready(p, { shuffle: true, points: 175 })
  await open(p)
  const g = await round(p)
  await expect(p.locator('.options li')).toHaveCount(4)
  await expect(
    p.locator('.options button,.options [role=button],.options [data-zone],.options [tabindex]'),
  ).toHaveCount(0)
  for (const option of await p.locator('.options li span').all()) {
    await option.tap()
    await option.click()
  }
  await expect(p.locator('.options .solution')).toHaveCount(0)
  expect((await round(p)).answers).toEqual([])
  expect((await round(p)).scores).toEqual([0, 0, 0, 0])
  expect((await round(p)).deadline).toBe(g.deadline)
  await phase(p, 'ANSWERING_OPEN')
  for (let i = 0; i < 4; i++) {
    const option = g.deck[0].options[i]
    await expect(p.locator('.options li span').nth(i)).toHaveText(option.text)
    for (let j = 0; j < 4; j++) {
      const k = key(p, j, i)
      await expect(k).toHaveAttribute('data-player-id', String(j))
      await expect(k).toHaveAttribute('data-question-id', g.deck[0].id)
      await expect(k).toHaveAttribute('data-option-id', option.id)
      await expect(k).toHaveText('ABCD'[i])
    }
  }
  const idx = await solution(p)
  await batch(p, [target(1, idx), 'down', 501])
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([0, 175, 0, 0])
  await expect(p.locator('.options .solution span')).toHaveText(g.deck[0].options[idx].text)
  await expect(p.locator('.station.winner .selected')).toHaveText('ABCD'[idx])
  await expect(p.locator('.station button[aria-disabled=true]')).toHaveCount(16)
  await expect(p.locator('.announce span')).toHaveText(g.deck[0].explanation)
})

test('同帧错误、同人多指与多人答对，按接收顺序只计一次且各播放一次反馈', async ({ page: p }) => {
  await p.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer) {
        const ms = Math.round(this.buffer.duration * 1000)
        if (ms === 860 || ms === 690)
          document.documentElement.dataset.cues =
            (document.documentElement.dataset.cues || '') + ms + ','
      }
      return start.apply(this, args)
    }
  })
  await ready(p)
  await open(p)
  await batch(
    p,
    [target(0, 0), 'down', 101, true],
    [target(0, 1), 'down', 102],
    [target(0, 0), 'up', 101],
    [target(0, 1), 'cancel', 102],
    [target(0, 1), 'down', 103],
    [target(1, 1), 'down', 104],
    [target(3, 1), 'down', 105],
    [target(2, 1), 'down', 106],
    [target(1, 1), 'up', 104],
    [target(1, 1), 'down', 107],
  )
  await phase(p, 'ANSWER_REVEAL')
  const g = await round(p)
  expect(g.answers).toEqual([
    { playerId: 0, optionId: 'B' },
    { playerId: 1, optionId: 'A' },
  ])
  expect(g.winners).toEqual([1])
  expect(g.scores).toEqual([0, 100, 0, 0])
  await expect(p.locator('.station.winner')).toHaveCount(1)
  await expect(p.locator('html')).toHaveAttribute('data-cues', '690,860,')
})

test('答错者不能穷举，其他玩家资格和时限不变，全员错误提前揭晓', async ({ page: p }) => {
  await ready(p)
  await open(p)
  const start = await round(p)
  await key(p, 0, 0).tap()
  await phase(p, 'ANSWERING_OPEN')
  await expect(station(p, 0)).toContainText('本题答错')
  await expect(station(p, 0).locator('button[aria-disabled=true]')).toHaveCount(4)
  await expect(p.locator('.stations button[aria-disabled=false]')).toHaveCount(12)
  await expect(p.locator('.solution')).toHaveCount(0)
  await expect(key(p, 0, 0)).toHaveClass(/selected/)
  for (let i = 0; i < 4; i++) await batch(p, [target(0, i), 'down', 34], [target(0, i), 'up', 34])
  await p.clock.fastForward(1000)
  expect((await round(p)).deadline).toBe(start.deadline)
  expect((await round(p)).answers).toHaveLength(1)
  await key(p, 1, 2).tap()
  await key(p, 2, 3).tap()
  await phase(p, 'ANSWERING_OPEN')
  await key(p, 3, 0).tap()
  await phase(p, 'ANSWER_REVEAL')
  await expect(p.locator('.solution')).toContainText('河内')
  await expect(p.locator('.station .selected')).toHaveCount(4)
  expect((await round(p)).scores).toEqual([0, 0, 0, 0])
  expect((await round(p)).winners).toEqual([null])
})

test('提前长按、暂停、取消与跨题持有均不自动提交，下一题重新开放', async ({ page: p }) => {
  await ready(p, { players: 3 }, ['V101', 'V102'])
  await batch(p, [target(0, 1), 'down', 22])
  await open(p)
  const i = await solution(p)
  await expect(station(p, 0)).toContainText('请松手')
  await batch(p, [target(0, i), 'down', 23], [target(0, i), 'up', 23])
  expect((await round(p)).answers).toEqual([])
  await batch(p, [target(0, 1), 'cancel', 22])
  await key(p, 0, i === 0 ? 1 : 0).tap()
  await tap(p, '场控暂停')
  const paused = await round(p)
  await p.clock.fastForward(70000)
  expect((await round(p)).remaining).toEqual(paused.remaining)
  await tap(p, '继续比赛')
  await expect(station(p, 0)).toContainText('本题答错')
  await batch(p, [target(2, i), 'down', 54])
  await phase(p, 'ANSWER_REVEAL')
  await batch(p, [target(1, i), 'down', 55])
  await tap(p, '下一题')
  await p.clock.fastForward(750)
  await phase(p, 'ANSWERING_OPEN')
  await expect(station(p, 2)).toContainText('请松手')
  await expect(station(p, 1)).toContainText('请松手')
  const j = await solution(p)
  await batch(p, [target(2, j), 'down', 54], [target(1, j), 'move', 55])
  expect((await round(p)).answers).toEqual([])
  await batch(p, [target(2, i), 'cancel', 54], [target(1, i), 'up', 55])
  await expect(p.locator('.stations button[aria-disabled=false]')).toHaveCount(12)
  await key(p, 0, j).tap()
  expect((await round(p)).scores).toEqual([100, 0, 100])
})

test('判断题每人两键，答错同样只锁本人', async ({ page: p }) => {
  await ready(p, {}, ['V107'])
  await open(p)
  await expect(p.locator('.options li span')).toHaveText(['正确', '错误'])
  await expect(p.locator('.stations button')).toHaveCount(8)
  for (const st of await p.locator('.station').all()) {
    await expect(st.locator('button')).toHaveText(['A', 'B'])
    expect((await st.locator('button').first().boundingBox())!.height).toBeGreaterThan(150)
  }
  await key(p, 2, 0).tap()
  await expect(p.locator('.stations button[aria-disabled=false]')).toHaveCount(6)
  await key(p, 3, 1).tap()
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([0, 0, 0, 100])
})

test('场控跳题和提前结算，未揭晓题不进入正确率', async ({ page: p }) => {
  await ready(p, { players: 3 }, ['V101', 'V102', 'V105'])
  await open(p)
  await tap(p, '场控暂停')
  const deck = (await round(p)).deck
  await shot(p, 'staff')
  await expect(p.getByText(/指定|抢答者/)).toHaveCount(0)
  await tap(p, '跳过本题')
  await p.clock.fastForward(710)
  await phase(p, 'ANSWERING_OPEN')
  await key(p, 2, await solution(p)).tap()
  await tap(p, '下一题')
  await p.clock.fastForward(740)
  await tap(p, '场控暂停')
  await tap(p, '提前结算')
  await tap(p, '取消')
  await tap(p, '提前结算')
  await tap(p, '确认结算')
  await phase(p, 'FINAL_RESULT')
  await expect(p.locator('.champ b:last-child')).toHaveText('100 分')
  await tap(p, '领取货运任务')
  await phase(p, 'MISSION_CARD')
  await openAdmin(p)
  await tap(p, '活动统计')
  await expect(p.locator('.admin tbody tr')).toHaveCount(1)
  const m = await p.evaluate(
    () =>
      JSON.parse(
        localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('vq:match:'))!)!,
      ).data,
  )
  expect(m.players).toBe(3)
  expect(m.winners).toEqual([2])
  expect(m.questions).toEqual([deck[1].id])
})
test('公共倒计时耗尽揭晓，延长解析及自动结算', async ({ page: p }) => {
  await ready(p, { seconds: 3, auto: true })
  await open(p)
  await expect(p.locator('.clock')).toHaveText('3')
  await p.clock.fastForward(3100)
  await phase(p, 'ANSWER_REVEAL')
  await tap(p, '延长展示')
  await p.clock.fastForward(55000)
  await phase(p, 'ANSWER_REVEAL')
  await tap(p, '恢复计时')
  await p.clock.fastForward(2050)
  await phase(p, 'FINAL_RESULT')
  await expect(p.getByText('全员完成探索')).toBeVisible()
})
async function point(el: Locator, id: number) {
  const box = await el.boundingBox()
  if (!box) throw Error('触区不可见')
  return {
    id,
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
    radiusX: 4,
    radiusY: 4,
  }
}
test('Chrome 触摸仿真，检测页区分声明与实测，检测 16 键、移动、取消与重新开放', async ({
  page: p,
  context,
}) => {
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  await tap(p, '设备检测')
  const current = p.getByTestId('current'),
    peak = p.getByTestId('peak')
  await expect(current).toHaveText('0')
  await expect(peak).toHaveText('0')
  await expect(p.locator('.measures span').first()).toContainText('10')
  const zones = p.locator('.lab-pads button')
  await expect(zones).toHaveCount(16)
  const fingers = await Promise.all([8, 1, 14, 4].map((i, id) => point(zones.nth(i), id + 1)))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers })
  await expect(current).toHaveText('4')
  await expect(peak).toHaveText('4')
  await expect(p.locator('.contact')).toHaveCount(4)
  await expect(p.locator('.logs')).toContainText('玩家一 B')
  await expect(p.locator('.logs>div:last-child div').filter({ hasText: '本题答错' })).toHaveCount(4)
  await expect(p.locator('.lab-top strong')).toHaveText('全员答错')
  await shot(p, 'device')
  const original = await p.locator('.lab-top strong').textContent()
  const pos = await point(zones.nth(11), 1)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [pos, ...fingers.slice(1)],
  })
  await expect(p.locator('.lab-top b')).toHaveText('已触及 4 / 16 键')
  await expect(p.locator('.lab-top strong')).toHaveText(original!)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(current).toHaveText('0')
  await expect(p.locator('.logs')).toContainText('pointercancel')
  await tap(p, '暂不开放')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fingers[0]] })
  await expect(p.locator('.logs')).toContainText('提前触摸')
  const reopen = await point(button(p, '重新开放'), 9)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fingers[0], reopen] })

  await expect(p.locator('.lab-top strong')).toHaveText('测试题 · D 正确')
  await expect(current).toHaveText('1')
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [fingers[0], reopen, { ...fingers[0], x: fingers[0].x + 26, id: 7 }],
  })
  await expect(p.locator('.logs')).toContainText('等待同区松手')
  await expect(p.locator('.lab-top strong')).toHaveText('测试题 · D 正确')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(current).toHaveText('0')
  await zones.first().tap()
  await zones.nth(3).tap()
  await expect(p.locator('.logs')).toContainText('本题已答')
  await zones.nth(7).tap()
  await expect(p.locator('.lab-top strong')).toHaveText('玩家二 最先答对')
  for (const k of await zones.all()) await k.tap()
  await expect(p.locator('.lab-top b')).toHaveText('已触及 16 / 16 键')
  await expect(p.locator('.lab-top strong')).toHaveText('玩家二 最先答对')
  await expect(p.locator('.logs')).toContainText('pointerup')
  await tap(p, '重新检测')
  await expect(peak).toHaveText('0')
})
test('Chrome 触摸仿真，四人真实页面同批输入，最早派发的正确答案唯一获胜', async ({
  page: p,
  context,
}) => {
  await ready(p)
  await open(p)
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  const pts = await Promise.all([1, 3, 2, 0].map((i, id) => point(key(p, i, 1), id + 1)))
  await p.evaluate(() => {
    const ids: number[] = []
    window.addEventListener('pointerdown', (e) => {
      if (e.target instanceof Element) {
        const slot = e.target.closest<HTMLElement>('[data-zone=answer]')?.dataset.playerId
        if (slot !== undefined) {
          ids.push(Number(slot))
          document.documentElement.dataset.sent = ids.join(',')
        }
      }
    })
  })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts })
  const sent = (await p.locator('html').getAttribute('data-sent'))!.split(',').map(Number)
  expect(sent).toHaveLength(4)
  const g = await round(p)
  expect(g.winners).toEqual([sent[0]])
  expect(g.answers).toHaveLength(1)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await phase(p, 'ANSWER_REVEAL')
  const scores = [0, 0, 0, 0]
  scores[sent[0]] = 100
  expect((await round(p)).scores).toEqual(scores)
})
test('旧版已验库存与待发委托只迁移一次，数字盘、模式切换与库存操作纯触摸可用', async ({ page: p }) => {
  const prior = transact(initial(), { type: 'issue', order: 'ticket00', players: 4 }, 'legacy-1')
  const ledger = transact(prior, { type: 'accept', n: 1, order: 'ticket00' }, 'legacy-2')
  const id = 'a56ec2b2-0ac8-4aa6-84d0-85a24a548729'
  await p.addInitScript(
    ({ ledger, id }) => {
      if (localStorage.getItem('vq:stock')) return
      const set = (key: string, data: unknown) =>
        localStorage.setItem('vq:' + key, JSON.stringify({ version: 1, data }))
      set('stock', ledger)
      set('match:' + id, {
        id,
        players: 2,
        time: Date.now(),
        ms: 8600,
        questions: ['V101'],
        scores: [0, 100],
        winners: [1],
      })
      localStorage.setItem('vq:request:' + id, '1')
    },
    { ledger, id },
  )
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  await tap(p, '气球库存')
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('vq:stock')!).data)
  expect((await read()).balance.ready).toBe(1)
  expect((await read()).balance.tickets[id].pending).toBe(2)
  expect((await read()).log).toHaveLength(3)
  await p.reload({ waitUntil: 'networkidle' })
  await openAdmin(p)
  await tap(p, '气球库存')
  expect((await read()).log).toHaveLength(3)
  await tap(p, '循环货运')
  await tap(p, '取消')
  expect((await read()).balance.mode).toBe('自动')
  await tap(p, '循环货运')
  await tap(p, '确认操作')
  await tap(p, '本次数量')
  await tap(p, '4')
  await tap(p, '退格')
  await tap(p, '2')
  await shot(p, 'keypad')
  await tap(p, '确定')
  await p
    .locator('.order')
    .filter({ hasText: 'TICKET00' })
    .getByRole('button', { name: '取消释放 2' })
    .tap()
  await tap(p, '确认操作')
  expect((await read()).balance.tickets.ticket00.pending).toBe(1)
  await p.locator('.order').filter({ hasText: 'TICKET00' }).getByRole('button', { name: '破损 1' }).tap()
  await tap(p, '确认操作')
  await p.locator('.adjust summary').tap()
  await tap(p, '游戏及备用加1')
  await tap(p, '气球总数加10')
  await tap(p, '确认修正')
  await tap(p, '确认操作')
  expect((await read()).balance).toMatchObject({
    reserve: 6,
    total: 110,
    ready: 1,
    broken: 1,
    mode: '循环货运',
  })
  await tap(p, '库存流水')
  await expect(p.locator('.admin tbody tr')).toHaveCount(7)
  await p.locator('.transaction summary').first().tap()
  await expect(p.locator('.transaction code').first()).toHaveText((await read()).log.at(-1).id)
  await tap(p, '活动统计')
  await expect(p.locator('.summary.stats strong').first()).toHaveText('1')
})
test('旧版暂停比赛在原标签刷新后沿用原题、原积分和剩余时间', async ({ page: p }) => {
  // A virtual performance object does not preserve Chrome's navigation timing entry on reload.
  await ready(p, { players: 2 }, ['V101', 'V102'], false)
  await phase(p, 'ANSWERING_OPEN')
  await key(p, 0, await solution(p)).tap()
  await tap(p, '下一题')
  await phase(p, 'ANSWERING_OPEN')
  await tap(p, '场控暂停')
  const current = await round(p)
  await p.evaluate(() => {
    const doc = JSON.parse(sessionStorage.getItem('vq:round')!)
    doc.version = 1
    doc.data.phase = 'ANSWERING'
    doc.data.active = 1
    doc.data.banned = []
    delete doc.data.answers
    delete doc.data.ready
    for (const k of ['countdown', 'resultSeconds']) delete doc.data.config[k]
    doc.data.config.keys = ['H', 'E', 'L', 'P']
    sessionStorage.setItem('vq:round', JSON.stringify(doc))
  })
  await p.reload({ waitUntil: 'networkidle' })
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  const restored = await round(p)
  expect(restored.id).toBe(current.id)
  expect(restored.deck).toEqual(current.deck)
  expect(restored.scores).toEqual([100, 0])
  expect(restored.phase).toBe('ANSWERING_OPEN')
  expect(restored).not.toHaveProperty('active')
  expect(restored.remaining).toBe(current.remaining)
  await tap(p, '继续比赛')
  await expect(p.locator('.station button[aria-disabled=false]')).toHaveCount(8)
  await key(p, 1, await solution(p)).tap()
  await tap(p, '查看排名')
  await expect(p.getByText('并列冠军')).toBeVisible()
})
test('后台触摸设置、快捷题量、无外网启动，断开所有请求后仍能完成三人竞赛', async ({
  page: p,
  context,
}) => {
  const external: string[] = []
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (url.origin === 'http://127.0.0.1:18180') return r.continue()
    external.push(url.origin)
    return r.abort()
  })
  await p.clock.install()
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  await expect(p.getByText(/检查通过 80 道/)).toBeVisible()
  await expect(p.locator('.admin input:not([type=range],[type=checkbox],[type=file])')).toHaveCount(0)
  await tap(p, '加长 8 题')
  await expect(button(p, '每轮题数')).toHaveText('8')
  await tap(p, '默认人数减1')
  await tap(p, '开赛倒计时（秒）减1')
  await tap(p, '公共倒计时（秒）加1')
  await expect(p.getByText(/人工指定|单题上限|抢答秒数|作答秒数/)).toHaveCount(0)
  const volume = p.locator('.volumes input').first()
  await volume.tap()
  await expect(volume).not.toHaveValue('25')
  await tap(p, '保存设置')
  const settings = await p.evaluate(() => JSON.parse(localStorage.getItem('vq:settings')!))
  expect(settings.version).toBe(3)
  expect(settings.data).toMatchObject({
    count: 8,
    players: 3,
    seconds: 11,
    countdown: 2,
  })
  await tap(p, '开始竞赛')
  await tap(p, '快速 3 题')
  for (let i = 0; i < 3; i++) await preparePlayer(p, i, 0)
  await phase(p, 'RULES')
  await p.clock.fastForward(3100)
  await phase(p, 'COUNTDOWN')
  await p.clock.fastForward(2100)
  await context.setOffline(true)
  for (let i = 0; i < 3; i++) {
    await p.clock.fastForward(740)
    if (await p.locator('main.QUESTION_INTRO').count()) await phase(p, 'ANSWERING_OPEN')
    await key(p, i, await solution(p)).tap()
    await phase(p, 'ANSWER_REVEAL')
    await p.clock.fastForward(2100)
  }
  await phase(p, 'FINAL_RESULT')
  await expect(p.locator('.ranks .champ')).toHaveCount(3)
  await tap(p, '领取货运任务')
  await phase(p, 'MISSION_CARD')
  await tap(p, '下一批游客')
  await expect(button(p, '加长 8 题')).toHaveAttribute('aria-pressed', 'true')
  expect(external).toEqual([])
})

test('浏览器滑入和普通 click 无效，跨区拖动只提交起点选项', async ({ page: p, context }) => {
  await ready(p, { players: 2, seconds: 30 })
  await open(p)
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  const drag = async (from: Locator, to: Locator, id: number) => {
    const start = await point(from, id),
      end = await point(to, id)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    for (let i = 1; i <= 4; i++)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          {
            ...start,
            x: start.x + ((end.x - start.x) * i) / 4,
            y: start.y + ((end.y - start.y) * i) / 4,
          },
        ],
      })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await key(p, 0, 1).evaluate((e: HTMLButtonElement) => e.click())
  await drag(p.locator('.options li').first(), key(p, 0, 1), 5)
  await phase(p, 'ANSWERING_OPEN')
  expect((await round(p)).answers).toEqual([])
  await drag(key(p, 0, 0), key(p, 1, 1), 6)
  await phase(p, 'ANSWERING_OPEN')
  await key(p, 1, 1).evaluate((e: HTMLButtonElement) => e.click())
  expect((await round(p)).answers).toEqual([{ playerId: 0, optionId: 'B' }])
  expect((await round(p)).scores).toEqual([0, 0])
  await key(p, 1, 1).tap()
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([0, 100])
})

test('学生长按时工作人员可用第二个触点暂停，取消接触后可恢复作答', async ({ page: p, context }) => {
  await ready(p, { players: 2, seconds: 12 })
  await open(p)
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  const held = await point(key(p, 0, 0), 2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [held] })
  await phase(p, 'ANSWERING_OPEN')
  const control = await point(button(p, '场控暂停'), 3)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [held, control] })
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await p.clock.fastForward(35000)
  await tap(p, '继续比赛')
  await expect(key(p, 0, 1)).toHaveAttribute('aria-disabled', 'true')
  await expect(key(p, 1, 1)).toHaveAttribute('aria-disabled', 'false')
  await key(p, 1, 1).tap()
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([0, 100])
})

test('版本 2 暂停快照恢复后已用机会不补发，其余玩家共用剩余时间', async ({ page: p }) => {
  await ready(p, {}, ['V101'], false)
  await phase(p, 'ANSWERING_OPEN')
  await tap(p, '场控暂停')
  await p.evaluate(() => {
    const { data } = JSON.parse(sessionStorage.getItem('vq:round')!)
    delete data.answers
    Object.assign(data, {
      phase: 'ANSWERING',
      active: 1,
      banned: [0],
      failure: null,
      assigned: true,
      remaining: 2400,
      buzzRemaining: 7400,
      totalRemaining: 9700,
      totalDeadline: 20000,
    })
    Object.assign(data.config, { manual: true, answerSeconds: 5, totalSeconds: 20 })
    localStorage.setItem('vq:settings', JSON.stringify({ version: 2, data: data.config }))
    sessionStorage.setItem('vq:round', JSON.stringify({ version: 2, data }))
  })
  await p.reload({ waitUntil: 'networkidle' })
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  const g = await round(p)
  expect(g.remaining).toBe(7400)
  expect(g.config).not.toHaveProperty('manual')
  expect(g.config).not.toHaveProperty('answerSeconds')
  expect(g.config).not.toHaveProperty('totalSeconds')
  expect(g.answers).toEqual([{ playerId: 0, optionId: null }])
  await tap(p, '继续比赛')
  await expect(p.locator('.station button[aria-disabled=false]')).toHaveCount(12)
  await expect(station(p, 0)).toContainText('本题答错')
  await key(p, 3, 1).tap()
  expect((await round(p)).scores).toEqual([0, 0, 0, 100])
  await p.reload({ waitUntil: 'networkidle' })
  await tap(p, '继续比赛')
  await phase(p, 'ANSWER_REVEAL')
  await expect(station(p, 3).locator('.selected')).toHaveText('B')
  await tap(p, '查看排名')
  await expect(p.locator('.champ b:last-child')).toHaveText('100 分')
})

test('检测页同一批 16 个合成触点均能记录，取消后清空且不写入成绩', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  await tap(p, '设备检测')
  const contacts = (action: 'down' | 'cancel') =>
    Array.from({ length: 16 }, (_, i): Point => [
      '.lab-pads section:nth-child(' +
        (Math.floor(i / 4) + 1) +
        ') button:nth-of-type(' +
        ((i % 4) + 1) +
        ')',
      action,
      i + 60,
      i === 0,
    ])
  await batch(p, ...contacts('down'))
  await expect(p.getByTestId('current')).toHaveText('16')
  await expect(p.locator('.lab-pads button.contact')).toHaveCount(16)
  await expect(p.locator('.lab-top b')).toHaveText('已触及 16 / 16 键')
  await expect(p.locator('.lab-top strong')).toHaveText('全员答错')
  await batch(p, ...contacts('cancel'))
  await expect(p.getByTestId('current')).toHaveText('0')
  await expect(p.getByTestId('peak')).toHaveText('16')
  await expect(p.locator('.lab-pads button.contact')).toHaveCount(0)
  expect(
    await p.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('vq:match:') || k === 'vq:stock'),
    ),
  ).toEqual([])
})

test('双人自动规则页返回后不会开赛，重新登记后自动倒计时', async ({ page: p }) => {
  await p.clock.install()
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '开始竞赛')
  await tap(p, '2 人竞赛')
  await preparePlayer(p, 0, 0)
  await preparePlayer(p, 0, 1)
  await p.clock.fastForward(4000)
  await phase(p, 'PLAYER_SETUP')
  await preparePlayer(p, 1, 1)
  await phase(p, 'RULES')
  await tap(p, '返回设置')
  await p.clock.fastForward(4000)
  await phase(p, 'PLAYER_SETUP')
  await tap(p, '3 人竞赛')
  await tap(p, '2 人竞赛')
  await key(p, 1, 2).tap()
  await preparePlayer(p, 0, 0)
  await p.clock.fastForward(2000)
  await phase(p, 'RULES')
  await p.clock.fastForward(1100)
  await phase(p, 'COUNTDOWN')
})
