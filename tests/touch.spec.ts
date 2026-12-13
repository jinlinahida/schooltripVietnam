import { expect, test, type Page, type Locator } from '@playwright/test'
import bank from '../public/questions.json' with { type: 'json' }
import { defaults, type Settings } from '../src/game'
import { initial, transact } from '../src/stock'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const tap = (p: Page, name: string) => button(p, name).tap()
const phase = async (p: Page, stage: string) => expect(p.locator('main.' + stage)).toBeVisible()
const station = (p: Page, n: number) => p.locator('.station').nth(n)
const correct = (p: Page) => p.locator('.options button').filter({ hasText: /河内|东南亚/ })
const round = (p: Page) => p.evaluate(() => JSON.parse(sessionStorage.getItem('vq:round')!).data)
const shot = async (p: Page, name: string) =>
  p.screenshot({ path: 'test-results/' + name + '.jpg', quality: 90 })

async function ready(p: Page, settings: Partial<Settings> = {}, ids = ['V101'], useClock = true) {
  if (useClock) await p.clock.install()
  await p.addInitScript(
    (cfg) => {
      if (!localStorage.getItem('vq:settings'))
        localStorage.setItem('vq:settings', JSON.stringify({ version: 2, data: cfg }))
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
  await phase(p, 'BUZZER_OPEN')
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
const pad = (i: number) => '[data-zone=pad][data-slot="' + i + '"]'
const answer = (i: number) => '[data-zone=option][data-slot="' + i + '"]'

test('同帧四人多指、非主触点、滑动、提前长按、独立作答与单次音效', async ({ page: p }) => {
  await p.addInitScript(() => {
    // Observe Web Audio starts without changing any competition state.
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && Math.abs(this.buffer.duration - 0.645) < 0.001)
        document.documentElement.dataset.buzz = String(
          Number(document.documentElement.dataset.buzz || 0) + 1,
        )
      return start.apply(this, args)
    }
  })
  await ready(p)
  await batch(p, [pad(0), 'down', 101, true])
  await open(p)
  await batch(
    p,
    [pad(0), 'down', 102],
    [pad(0), 'up', 102],
    ['.prompt', 'down', 103],
    [pad(1), 'move', 103],
    [pad(1), 'up', 103],
  )
  await phase(p, 'BUZZER_OPEN')
  await batch(
    p,
    [pad(2), 'down', 104],
    [pad(3), 'down', 105],
    [pad(2), 'down', 106],
    [pad(1), 'down', 107],
    [pad(3), 'down', 108],
    [pad(0), 'up', 101],
  )
  await phase(p, 'ANSWERING')
  expect((await round(p)).active).toBe(2)
  await expect(p.locator('.station.winner')).toHaveCount(1)
  await expect(p.locator('html')).toHaveAttribute('data-buzz', '1')
  await expect(correct(p)).toHaveAttribute('aria-disabled', 'true')
  await batch(
    p,
    [answer(1), 'move', 104],
    [answer(1), 'up', 104],
    [answer(0), 'down', 112],
    [answer(0), 'up', 112],
  )
  await phase(p, 'ANSWERING')
  await batch(
    p,
    [pad(2), 'cancel', 106],
    [pad(3), 'up', 105],
    [pad(3), 'up', 108],
    [pad(1), 'cancel', 107],
  )
  await expect(correct(p)).toHaveAttribute('aria-disabled', 'false')
  const index = Number(await correct(p).getAttribute('data-slot'))
  await batch(
    p,
    [answer(index), 'down', 119],
    [answer(index), 'down', 120],
    [answer(index), 'up', 119],
    [answer(index), 'up', 120],
  )
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([0, 0, 100, 0])
  await expect(p.locator('html')).toHaveAttribute('data-buzz', '1')
})
test('答错、答题超时、换题及暂停恢复时，仍须释放原触点', async ({ page: p }) => {
  await ready(p, { players: 3, answerSeconds: 3, totalSeconds: 20 }, ['V101', 'V102'])
  await open(p)
  await batch(p, [pad(0), 'down', 22], [pad(0), 'up', 22], [pad(1), 'down', 23])
  const wrong = p
    .locator('.options button')
    .filter({ hasNotText: /河内|东南亚/ })
    .first()
  await wrong.tap()
  await phase(p, 'BUZZER_OPEN')
  await expect(station(p, 0)).toContainText('本题禁答')
  await batch(p, [pad(1), 'down', 25], [pad(1), 'up', 25], [pad(0), 'down', 26], [pad(0), 'up', 26])
  await phase(p, 'BUZZER_OPEN')
  await batch(p, [pad(1), 'cancel', 23])
  await station(p, 1).tap()
  await tap(p, '场控暂停')
  const paused = await round(p)
  await p.clock.fastForward(70000)
  expect((await round(p)).remaining).toEqual(paused.remaining)
  await tap(p, '继续比赛')
  await p.clock.fastForward(paused.remaining + 100)
  await phase(p, 'BUZZER_OPEN')
  await expect(p.locator('.announce')).toContainText('玩家二 作答超时')
  await station(p, 2).tap()
  await correct(p).tap()
  await phase(p, 'ANSWER_REVEAL')
  await batch(p, [pad(2), 'down', 54])
  await tap(p, '下一题')
  await p.clock.fastForward(750)
  await phase(p, 'BUZZER_OPEN')
  await expect(station(p, 2)).toContainText('先松手')
  await batch(p, [pad(2), 'cancel', 54])
  await station(p, 2).tap()
  await correct(p).tap()
  expect((await round(p)).scores).toEqual([0, 0, 200])
})
test('场控可指定答题者、跳题和提前结算，未出题不进入正确率', async ({ page: p }) => {
  await ready(p, { players: 3, manual: true }, ['V101', 'V102', 'V105'])
  await open(p)
  await tap(p, '场控暂停')
  const deck = (await round(p)).deck
  await tap(p, '跳过本题')
  await p.clock.fastForward(710)
  await phase(p, 'BUZZER_OPEN')
  await batch(p, [pad(1), 'down', 102], [pad(1), 'up', 102])
  await phase(p, 'BUZZER_OPEN')
  await tap(p, '场控暂停')
  await shot(p, 'staff')
  await tap(p, '玩家三')
  await phase(p, 'ANSWERING')
  await p
    .locator('.options button')
    .nth(deck[1].options.findIndex((o: { id: string }) => o.id === deck[1].correctOptionId))
    .tap()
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
  await tap(p, '工作人员管理')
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
test('单题上限先于作答倒计时，延长解析及手动下一题', async ({ page: p }) => {
  await ready(p, { totalSeconds: 3, answerSeconds: 8, seconds: 10, auto: true })
  await open(p)
  await station(p, 3).tap()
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
test('Chrome 触摸仿真，检测页区分声明与实测，取消、移动和松手后可重新锁定', async ({
  page: p,
  context,
}) => {
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
  await tap(p, '设备检测')
  const current = p.getByTestId('current'),
    peak = p.getByTestId('peak')
  await expect(current).toHaveText('0')
  await expect(peak).toHaveText('0')
  await expect(p.locator('.measures span').first()).toContainText('10')
  const zones = p.locator('.lab-pads button')
  const fingers = await Promise.all([2, 0, 3, 1].map((i, id) => point(zones.nth(i), id + 1)))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers })
  await expect(current).toHaveText('4')
  await expect(peak).toHaveText('4')
  await expect(p.locator('.contact')).toHaveCount(4)
  await expect(p.locator('.logs')).toContainText('抢答成功')
  await expect(p.locator('.logs>div:last-child div').filter({ hasText: '抢答成功' })).toHaveCount(1)
  await shot(p, 'device')
  const original = await p.locator('.lab-top strong').textContent()
  const pos = await point(p.locator('.lab-top button'), 1)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [pos, ...fingers.slice(1)],
  })
  await expect(p.locator('.lab-top button')).not.toContainText('已独立作答')
  await expect(p.locator('.lab-top strong')).toHaveText(original!)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(current).toHaveText('0')
  await expect(p.locator('.logs')).toContainText('pointercancel')
  await tap(p, '暂不开放')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fingers[0]] })
  await expect(p.locator('.logs')).toContainText('提前触摸')
  const reopen = await point(button(p, '重新开放'), 9)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fingers[0], reopen] })

  await expect(p.locator('.lab-top strong')).toHaveText('等待抢答')
  await expect(current).toHaveText('1')
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [fingers[0], reopen, { ...fingers[0], x: fingers[0].x + 26, id: 7 }],
  })
  await expect(p.locator('.logs')).toContainText('等待同区松手')
  await expect(p.locator('.lab-top strong')).toHaveText('等待抢答')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(current).toHaveText('0')
  await zones.first().tap()
  await expect(p.locator('.lab-top strong')).toHaveText('已锁定 · 玩家一')
  await tap(p, '模拟答案')
  await expect(p.locator('.lab-top button')).toContainText('已独立作答')
  await expect(p.locator('.logs')).toContainText('pointerup')
  await tap(p, '重新检测')
  await expect(peak).toHaveText('0')
})
test('Chrome 触摸仿真，四人真实页面同批输入，最早派发的有效接触唯一获胜', async ({
  page: p,
  context,
}) => {
  await ready(p)
  await open(p)
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  const pts = await Promise.all([1, 3, 2, 0].map((i, id) => point(station(p, i), id + 1)))
  await p.evaluate(() => {
    const ids: number[] = []
    window.addEventListener('pointerdown', (e) => {
      if (e.target instanceof Element) {
        const slot = e.target.closest<HTMLElement>('[data-zone=pad]')?.dataset.slot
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
  expect(g.active).toBe(sent[0])
  await expect(correct(p)).toHaveAttribute('aria-disabled', 'true')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await correct(p).tap()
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
  await tap(p, '工作人员管理')
  await tap(p, '气球库存')
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('vq:stock')!).data)
  expect((await read()).balance.ready).toBe(1)
  expect((await read()).balance.tickets[id].pending).toBe(2)
  expect((await read()).log).toHaveLength(3)
  await p.reload({ waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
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
  await phase(p, 'BUZZER_OPEN')
  await station(p, 0).tap()
  await correct(p).tap()
  await tap(p, '下一题')
  await phase(p, 'BUZZER_OPEN')
  await station(p, 1).tap()
  await tap(p, '场控暂停')
  const current = await round(p)
  await p.evaluate(() => {
    const doc = JSON.parse(sessionStorage.getItem('vq:round')!)
    doc.version = 1
    for (const k of ['totalDeadline', 'totalRemaining', 'buzzRemaining', 'assigned', 'failure', 'ready'])
      delete doc.data[k]
    for (const k of ['answerSeconds', 'totalSeconds', 'countdown', 'manual', 'resultSeconds'])
      delete doc.data.config[k]
    doc.data.config.keys = ['H', 'E', 'L', 'P']
    sessionStorage.setItem('vq:round', JSON.stringify(doc))
  })
  await p.reload({ waitUntil: 'networkidle' })
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  const restored = await round(p)
  expect(restored.id).toBe(current.id)
  expect(restored.deck).toEqual(current.deck)
  expect(restored.scores).toEqual([100, 0])
  expect(restored.active).toBe(1)
  expect(restored.remaining).toBe(current.remaining)
  await tap(p, '继续比赛')
  await correct(p).tap()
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
  await tap(p, '工作人员管理')
  await expect(p.getByText(/检查通过 80 道/)).toBeVisible()
  await expect(p.locator('.admin input:not([type=range],[type=checkbox])')).toHaveCount(0)
  await tap(p, '加长 8 题')
  await expect(button(p, '每轮题数')).toHaveText('8')
  await tap(p, '默认人数减1')
  await tap(p, '开赛倒计时（秒）减1')
  await tap(p, '作答秒数加1')
  await tap(p, '单题上限（秒）加10')
  await tap(p, '人工指定 · 未启用')
  await tap(p, '人工指定 · 已启用')
  const volume = p.locator('.volumes input').first()
  await volume.tap()
  await expect(volume).not.toHaveValue('25')
  await tap(p, '保存设置')
  const settings = await p.evaluate(() => JSON.parse(localStorage.getItem('vq:settings')!))
  expect(settings.version).toBe(2)
  expect(settings.data).toMatchObject({
    count: 8,
    players: 3,
    answerSeconds: 6,
    totalSeconds: 30,
    countdown: 2,
    manual: false,
  })
  await tap(p, '开始竞赛')
  await tap(p, '快速 3 题')
  for (let i = 0; i < 3; i++) await station(p, i).tap()
  await tap(p, '跳过规则，直接开赛')
  await p.clock.fastForward(2100)
  await context.setOffline(true)
  for (let i = 0; i < 3; i++) {
    await p.clock.fastForward(740)
    if (await p.locator('main.QUESTION_INTRO').count()) await phase(p, 'BUZZER_OPEN')
    await station(p, i).tap()
    const g = await round(p)
    const q = g.deck[i]
    await p
      .locator('.options button')
      .nth(q.options.findIndex((o: { id: string }) => o.id === q.correctOptionId))
      .tap()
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

test('浏览器派发的滑入、抢答后拖向答案与普通 click 均不能越过触摸分段', async ({ page: p, context }) => {
  await ready(p, { players: 2, seconds: 30, answerSeconds: 15, totalSeconds: 45 })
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
  await station(p, 0).evaluate((e: HTMLButtonElement) => e.click())
  await drag(p.locator('.prompt'), station(p, 0), 5)
  await phase(p, 'BUZZER_OPEN')
  await drag(station(p, 0), correct(p), 6)
  await phase(p, 'ANSWERING')
  await correct(p).evaluate((e: HTMLButtonElement) => e.click())
  expect((await round(p)).scores).toEqual([0, 0])
  await correct(p).tap()
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([100, 0])
})

test('学生长按时工作人员可用第二个触点暂停，取消接触后可恢复作答', async ({ page: p, context }) => {
  await ready(p, { players: 2, answerSeconds: 12 })
  await open(p)
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 })
  const held = await point(station(p, 0), 2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [held] })
  await phase(p, 'ANSWERING')
  const control = await point(button(p, '场控暂停'), 3)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [held, control] })
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await p.clock.fastForward(35000)
  await tap(p, '继续比赛')
  await expect(correct(p)).toHaveAttribute('aria-disabled', 'false')
  await correct(p).tap()
  await phase(p, 'ANSWER_REVEAL')
  expect((await round(p)).scores).toEqual([100, 0])
})
