import { openAdmin } from './staff'
import { readFileSync } from 'node:fs'
import { test, expect, type Page, type Locator } from '@playwright/test'
import bank from '../public/questions.json' with { type: 'json' }
const shot = async (p: Page, name: string) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: 'test-results/' + name + '.jpg', quality: 88, timeout: 45000 })
}
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const phase = async (p: Page, name: string) =>
  expect(p.locator('main')).toHaveClass(new RegExp('\\b' + name + '\\b'))
const pad = (p: Page, n: number) => p.locator('.station').nth(n)
const key = (p: Page, player: number, n: number) => pad(p, player).locator('button').nth(n)
// The final key unmounts on pointerdown. Do not retry against the next screen's console.
async function preparePlayer(p: Page, player: number, letter: number) {
  const box = await key(p, player, letter).boundingBox()
  if (!box) throw Error('未找到登记控制台')
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}
const pointer = async (el: Locator, type: string, pointerId: number, primary = false) =>
  el.dispatchEvent(type, {
    pointerId,
    button: 0,
    bubbles: true,
    cancelable: true,
    pointerType: 'touch',
    isPrimary: primary,
    clientX: 101,
    clientY: 662,
  })
const contact = async (el: Locator, id: number) => {
  await pointer(el, 'pointerdown', id)
  await pointer(el, 'pointerup', id)
}
const setNumber = async (p: Page, label: string, value: number) => {
  await btn(p, label).tap()
  for (const n of String(value)) await btn(p, n).tap()
  await btn(p, '确定').tap()
  await expect(btn(p, label)).toHaveText(String(value))
}
const stock = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('vq:stock')!).data)
async function visit(p: Page, ids?: string[], players = 4, target = 95) {
  if (ids) {
    const list = ids.map((id) => bank.find((q) => q.id === id)!)
    await p.route('**/questions.json', (r) => r.fulfill({ json: list }))
    await p.addInitScript(
      ({ count, players, target }) => {
        if (localStorage.getItem('vq:settings')) return
        localStorage.setItem(
          'vq:settings',
          JSON.stringify({
            version: 1,
            data: {
              players,
              count,
              seconds: 15,
              points: 100,
              delay: 3,
              auto: false,
              keys: ['Q', 'F', 'J', 'P'],
              categories: [
                '地理与城市',
                '饮食文化',
                '传统服饰与民俗',
                '越南语言',
                '旅游景点',
                '自然生态与趣味知识',
              ],
              shuffle: false,
              idle: 0,
              music: true,
              sound: true,
              musicVol: 25,
              fxVol: 65,
              voiceVol: 95,
            },
          }),
        )
        localStorage.setItem(
          'vq:stock',
          JSON.stringify({
            version: 1,
            data: {
              version: 1,
              balance: {
                total: 100,
                reserve: 5,
                target,
                ready: 0,
                sent: 0,
                broken: 0,
                finished: 0,
                mode: '自动',
                tickets: {},
              },
              log: [],
              undo: null,
            },
          }),
        )
      },
      { count: ids.length, players, target },
    )
  }
  p.on('pageerror', (e) => {
    throw e
  })
  await p.goto('/', { waitUntil: 'networkidle' })
  await phase(p, 'IDLE')
}
async function start(p: Page) {
  await btn(p, '开始竞赛').tap()
  await btn(p, '全员就绪').tap()
  await btn(p, '跳过规则，直接开赛').tap()
  await phase(p, 'COUNTDOWN')
}
test('图题、触摸准备、暂停、排名、捕鱼任务与重载', async ({ page: p }) => {
  await visit(p, ['V501'], 4, 2)
  await shot(p, 'home')
  await btn(p, '开始竞赛').tap()
  await expect(btn(p, '查看规则')).toBeDisabled()
  await shot(p, 'registration')
  for (let i = 0; i < 3; i++) await key(p, i, i).tap()
  await expect(p.getByText('已就绪')).toHaveCount(3)
  await shot(p, 'setup')
  await preparePlayer(p, 3, 3)
  await phase(p, 'RULES')
  await shot(p, 'rules')
  await phase(p, 'COUNTDOWN')
  await pointer(key(p, 0, 1), 'pointerdown', 6, true)
  await shot(p, 'count')
  await phase(p, 'ANSWERING_OPEN')
  await pointer(key(p, 0, 1), 'pointerdown', 6)
  await phase(p, 'ANSWERING_OPEN')
  await pointer(key(p, 0, 1), 'pointerup', 6)
  await shot(p, 'image')
  await key(p, 1, 0).tap()
  await expect(pad(p, 1)).toContainText('本题答错')
  await btn(p, '场控暂停').tap()
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  await p.reload({ waitUntil: 'networkidle' })
  await btn(p, '继续比赛').tap()
  await expect(key(p, 1, 0)).toHaveClass(/selected/)
  await contact(key(p, 1, 1), 11)
  await phase(p, 'ANSWERING_OPEN')
  await shot(p, 'wrong')
  await key(p, 0, 1).tap()
  await contact(key(p, 2, 1), 17)
  await phase(p, 'ANSWER_REVEAL')
  await expect(p.locator('.station.winner .station-head strong')).toHaveText('100 分')
  await expect(p.locator('.winner em')).toBeHidden()
  await shot(p, 'right')
  await btn(p, '查看排名').tap()
  await phase(p, 'FINAL_RESULT')
  await shot(p, 'result')
  await btn(p, '领取捕鱼任务').tap()
  await expect(p.getByRole('heading', { name: '湄公河捕鱼挑战' })).toBeVisible()
  await expect(p.locator('.journey-card ol li')).toHaveText([
    '全体玩家前往现场的“湄公河”。',
    '投掷斗笠捕鱼，完成这项现场挑战。',
    '完成捕鱼后盖章，留下旅行纪念。',
  ])
  await expect(p.locator('main')).not.toContainText(/气球|货运|打气/)
  await shot(p, 'mission')
  for (const [width, height] of [
    [960, 540],
    [1024, 768],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height })
    const clipped = await p.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          '.journey-card, .journey-title, .journey-intro, .route, .journey-card li, .fishing-art, .reward, .issuer button',
        ),
        (el) => {
          const box = el.getBoundingClientRect()
          const isText = el.matches('.journey-intro, .route, .journey-card li, .reward, .issuer button')
          return box.left < 0 ||
            box.top < 0 ||
            box.right > innerWidth + 1 ||
            box.bottom > innerHeight + 1 ||
            (isText && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2))
            ? el.className || el.tagName
            : null
        },
      ).filter(Boolean),
    )
    expect(clipped, `${width} × ${height}`).toEqual([])
  }
  await p.reload({ waitUntil: 'networkidle' })
  await expect(p.getByRole('heading', { name: '湄公河捕鱼挑战' })).toBeVisible()
  expect((await stock(p)).log).toHaveLength(0)
  expect((await stock(p)).balance.tickets).toEqual({})
  await openAdmin(p)
  await shot(p, 'admin')
  await btn(p, '历史气球库存').tap()
  await shot(p, 'stock')
  await expect(p.getByText('新的捕鱼任务不会分配气球。', { exact: false })).toBeVisible()
  await expect(p.getByRole('button', { name: '登记捕鱼完成' })).toHaveCount(0)
  await btn(p, '活动统计').tap()
  await shot(p, 'stats')
  const exportEvent = p.waitForEvent('download')
  await btn(p, '导出 JSON').tap()
  const download = await exportEvent
  expect(download.suggestedFilename()).toMatch(/json$/)
  const exported = JSON.parse(readFileSync(await download.path(), 'utf8'))
  expect(exported.summary).toMatchObject({
    场次: 1,
    参赛人次: 4,
    答对次数: 1,
    实体完成人数: 0,
    已验收: 0,
    已送市集: 0,
  })
  expect(exported.entries[0].percent).toBe('100.0%')
  expect(exported.ledger.log).toHaveLength(0)
  await btn(p, '关闭管理').tap()
  await btn(p, '下一批游客').tap()
  await phase(p, 'PLAYER_SETUP')
})
test('两人听力、禁答、无人得分后仍可领取捕鱼任务', async ({ page: p }) => {
  await visit(p, ['V401'], 2, 0)
  await start(p)
  await phase(p, 'QUESTION_INTRO')
  await pointer(key(p, 0, 0), 'pointerdown', 33)
  await phase(p, 'ANSWERING_OPEN')
  await expect(p.locator('.station')).toHaveCount(2)
  await expect(pad(p, 0)).toContainText('请松手')
  await contact(key(p, 0, 0), 34)
  await phase(p, 'ANSWERING_OPEN')
  await pointer(key(p, 0, 0), 'pointercancel', 33)
  await key(p, 0, 1).tap()
  await key(p, 1, 2).tap()
  await phase(p, 'ANSWER_REVEAL')
  await btn(p, '查看排名').tap()
  await expect(p.getByText('全员完成探索')).toBeVisible()
  await btn(p, '领取捕鱼任务').tap()
  await expect(p.getByRole('heading', { name: '湄公河捕鱼挑战' })).toBeVisible()
  expect((await stock(p)).log).toHaveLength(0)
})
test('正式全题库资源、设置、全程无外部访问', async ({ page: p }) => {
  const outside: string[] = []
  p.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:18180/')) outside.push(r.url())
  })
  await visit(p)
  await openAdmin(p)
  await expect(p.getByText(/检查通过 80 道，排除 0 道。本地资源无缺失/)).toBeVisible()
  await shot(p, 'defaults')
  await btn(p, '试听音乐').tap()
  await btn(p, '试听音效').tap()
  await btn(p, '试听语音').tap()
  await setNumber(p, '每轮题数', 1)
  await btn(p, '默认人数减1').tap()
  await btn(p, '保存设置').tap()
  await start(p)
  await phase(p, 'ANSWERING_OPEN')
  await expect(p.locator('.station')).toHaveCount(3)
  await btn(p, '场控暂停').tap()
  await btn(p, '结束本题').tap()
  await btn(p, '查看排名').tap()
  await btn(p, '领取捕鱼任务').tap()
  await expect(p.getByRole('heading', { name: '湄公河捕鱼挑战' })).toBeVisible()
  expect(outside).toEqual([])
})
test('意外多开时只保留一个可操作页面，关闭后可重新进入，失焦清除触点', async ({ page: p, context }) => {
  await visit(p, ['V101'], 2)
  const b = await context.newPage()
  await visit(b, ['V101'], 2)
  await expect(b.getByText('已有比赛页在运行')).toBeVisible()
  await expect(b.locator('main')).toHaveAttribute('inert', '')
  await b.locator('.start button').evaluate((el: HTMLButtonElement) => el.click())
  await phase(b, 'IDLE')
  await btn(b, '重新进入').tap()
  await expect(b.getByText('已有比赛页在运行')).toBeVisible()
  await p.close()
  await btn(b, '重新进入').tap()
  await start(b)
  await phase(b, 'ANSWERING_OPEN')
  await pointer(key(b, 1, 0), 'pointerdown', 76)
  await expect(pad(b, 1)).toContainText('本题答错')
  await b.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(b.getByText('比赛已暂停')).toBeVisible()
  await b.evaluate(() => window.dispatchEvent(new Event('focus')))
  await btn(b, '继续比赛').tap()
  await key(b, 0, 1).tap()
  await phase(b, 'ANSWER_REVEAL')
  await btn(b, '查看排名').tap()
  await btn(b, '领取捕鱼任务').tap()
  await expect(b.getByRole('heading', { name: '湄公河捕鱼挑战' })).toBeVisible()
  expect((await stock(b)).log).toHaveLength(0)
  await b.close()
})
test('异常存档仅在确认后隔离，合法数据不被覆盖', async ({ page: p }) => {
  await visit(p, ['V101'])
  await p.evaluate(() => localStorage.setItem('vq:stock', 'bad data'))
  await p.reload({ waitUntil: 'networkidle' })
  await expect(p.getByText('发现未知版本或损坏的数据')).toBeVisible()
  expect(await p.evaluate(() => localStorage.getItem('vq:stock'))).toBe('bad data')
  await btn(p, '隔离并恢复').tap()
  await btn(p, '取消').tap()
  expect(await p.evaluate(() => localStorage.getItem('vq:stock'))).toBe('bad data')
  await btn(p, '隔离并恢复').tap()
  await btn(p, '确认隔离').tap()
  await expect(btn(p, '开始竞赛')).toBeVisible()
  expect(
    await p.evaluate(() =>
      Object.keys(localStorage).some(
        (k) => k.startsWith('quarantine:') && localStorage.getItem(k) === 'bad data',
      ),
    ),
  ).toBe(true)
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('vq:settings')!).data.count)).toBe(1)
})
test('缺失的听力和插画自动排除，坏题不能开赛', async ({ page: p }) => {
  await p.route('**/audio/vi1.wav', (r) => r.abort())
  await p.route('**/art/hoian.png', (r) => r.abort())
  await visit(p, ['V401', 'V501', 'V101'])
  await openAdmin(p)
  await expect(p.getByText(/检查通过 1 道，排除 2 道/)).toBeVisible()
  await expect(p.getByText(/可用题量不足/)).toBeVisible()
  await btn(p, '关闭管理').tap()
  await btn(p, '开始竞赛').tap()
  await btn(p, '全员就绪').tap()
  await btn(p, '跳过规则，直接开赛').tap()
  await phase(p, 'PLAYER_SETUP')
})
async function fit(p: Page, screen: string) {
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [3840, 2160],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => document.fonts.ready)
    const errors = await p.evaluate(() => {
      const results: string[] = []
      const items = document.querySelectorAll<HTMLElement>(
        'main button,main .paper,main .station,main .answer-keys,main .dial,main .question-copy,main .score-strip,main .announce,main .signal,main .prompt h1,main .options span,main .journey-card li,main .qid,main .ranks>div,main .class,main .identity',
      )
      for (const el of items) {
        const b = el.getBoundingClientRect()
        if (
          b.x < 0 ||
          b.y < 0 ||
          b.right > innerWidth + 1 ||
          b.bottom > innerHeight + 1 ||
          el.scrollWidth > el.clientWidth + 2 ||
          el.scrollHeight > el.clientHeight + 2
        )
          results.push(
            el.className +
              ' ' +
              el.innerText.slice(0, 20) +
              ' ' +
              JSON.stringify(b) +
              ' ' +
              el.scrollWidth +
              ' ' +
              el.scrollHeight,
          )
      }
      return results
    })
    expect.soft(errors, screen + ' ' + width).toEqual([])
    if (width === 1366) await shot(p, screen + '-1366')
  }
}
test('四种大屏尺寸、普通题与选项触摸', async ({ page: p }) => {
  test.setTimeout(180000)
  await visit(p, ['V105'], 4, 3)
  await fit(p, 'poster')
  await btn(p, '开始竞赛').tap()
  await fit(p, 'players')
  await btn(p, '全员就绪').tap()
  await btn(p, '查看规则').tap()
  await fit(p, 'instructions')
  await btn(p, '准备开赛').tap()
  await phase(p, 'ANSWERING_OPEN')
  await fit(p, 'normal')
  await expect(p.locator('.options li').nth(1)).toContainText('中国、老挝、柬埔寨')
  await key(p, 2, 1).tap()
  await phase(p, 'ANSWER_REVEAL')
  await fit(p, 'answer')
  await btn(p, '查看排名').tap()
  await fit(p, 'ranks')
  await btn(p, '领取捕鱼任务').tap()
  await fit(p, 'bill')
})
test('待机唤醒、规则延后生效、并列冠军与手动重置', async ({ page: p }) => {
  await p.clock.install()
  await visit(p, ['V101', 'V102'], 2)
  await openAdmin(p)
  await setNumber(p, '待机秒数（0 关闭）', 2)
  await btn(p, '保存设置').tap()
  await p.clock.fastForward(9000)
  await expect(p.locator('.attract h1')).toHaveText('下龙湾')
  await p.touchscreen.tap(400, 350)
  await expect(p.locator('.start')).toBeVisible()
  await start(p)
  await p.clock.fastForward(3100)
  await p.clock.fastForward(710)
  await phase(p, 'ANSWERING_OPEN')
  await btn(p, '场控暂停').tap()
  await openAdmin(p)
  await setNumber(p, '答对得分', 200)
  await btn(p, '保存设置').tap()
  await btn(p, '继续比赛').tap()
  for (const n of [0, 1]) {
    const i = (await p.locator('.options li').allTextContents()).findIndex((t) => /河内|东南亚/.test(t))
    await key(p, n, i).tap()
    await phase(p, 'ANSWER_REVEAL')
    await btn(p, n === 0 ? '下一题' : '查看排名').tap()
    if (!n) await p.clock.fastForward(800)
  }
  await phase(p, 'FINAL_RESULT')
  await expect(p.getByText('并列冠军')).toBeVisible()
  await expect(p.locator('.champ b:last-child')).toHaveText(['100 分', '100 分'])
  await btn(p, '领取捕鱼任务').tap()
  await btn(p, '下一批游客').tap()
  await btn(p, '全员就绪').tap()
  await btn(p, '查看规则').tap()
  await expect(p.getByText('答对 +200 分')).toBeVisible()
  await btn(p, '准备开赛').tap()
  await btn(p, '场控暂停').tap()
  await btn(p, '重置比赛').tap()
  await btn(p, '确认重置').tap()
  await phase(p, 'IDLE')
})
test('常规动效与触摸屏可在动画结束前操作', async ({ browser }) => {
  const c = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1920, height: 1080 },
    reducedMotion: 'no-preference',
    baseURL: 'http://127.0.0.1:18180',
  })
  const p = await c.newPage()
  await visit(p, ['V101'], 2)
  await btn(p, '开始竞赛').tap()
  await btn(p, '全员就绪').tap()
  await btn(p, '跳过规则，直接开赛').tap()
  await phase(p, 'ANSWERING_OPEN')
  await key(p, 1, 0).tap()
  await p.waitForTimeout(280)
  const width = await p.locator('.timebar').evaluate((el) => el.getBoundingClientRect().width)
  await p.waitForTimeout(900)
  expect(await p.locator('.timebar').evaluate((el) => el.getBoundingClientRect().width)).toBeLessThan(
    width - 20,
  )
  await key(p, 0, 1).tap()
  await expect(p.locator('.winner em')).toHaveText('+100')
  const clearScore = await p.locator('.winner em').evaluate((badge) => {
    const animation = badge.getAnimations()[0]
    if (!animation) return false
    animation.currentTime = 240 // Largest point in the 1.2 s animation
    const total = document.querySelector('.winner strong')!.getBoundingClientRect()
    return badge.getBoundingClientRect().right < total.left
  })
  expect(clearScore).toBe(true)
  await btn(p, '查看排名').tap()
  await btn(p, '领取捕鱼任务').tap()
  await phase(p, 'MISSION_CARD')
  await c.close()
})
