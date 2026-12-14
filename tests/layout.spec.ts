import { openAdmin } from './staff'
import { test, expect, type Page } from '@playwright/test'
import { defaults } from '../src/game'
import bank from '../public/questions.json' with { type: 'json' }

const sizes = [
  [960, 540],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
  [3840, 2160],
] as const
const tap = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).tap()
const inspect = async (p: Page, n: number) => {
  const errors = await p.evaluate((n) => {
    const rect = (el: Element) => el.getBoundingClientRect()
    const pads = Array.from(document.querySelectorAll('.station'), rect)
    const findings: string[] = []
    if (pads.length !== n) findings.push('人数不匹配')
    if (document.querySelectorAll('.station button').length !== 4 * n) findings.push('按键数量不符')
    for (const station of document.querySelectorAll('.station')) {
      const b = rect(station)
      if (Math.abs(b.width - pads[0].width) > 1 || b.height !== pads[0].height)
        findings.push('触区大小不等 ' + JSON.stringify([pads[0], b]))
      if (
        b.top < innerHeight * 0.55 ||
        b.height < innerHeight * 0.32 ||
        b.bottom < innerHeight * 0.96 ||
        b.bottom > innerHeight
      )
        findings.push('控制台越界')
      const keys = Array.from(station.querySelectorAll('button'))
      const boxes = keys.map(rect)
      if (
        keys.map((k) => k.innerText.trim()).join('') !== 'ABCD' ||
        boxes[1].left - boxes[0].right < 6 ||
        boxes[2].top - boxes[0].bottom < 6 ||
        boxes[0].top !== boxes[1].top ||
        boxes[2].top !== boxes[3].top ||
        boxes[0].left !== boxes[2].left ||
        boxes[1].left !== boxes[3].left
      )
        findings.push('2×2 按键排列或间距异常')
      keys.forEach((key, i) => {
        const r = boxes[i]
        if (
          r.width < 90 ||
          r.height < 60 ||
          Math.abs(r.width - boxes[0].width) > 1 ||
          Math.abs(r.height - boxes[0].height) > 1 ||
          r.top < b.top ||
          r.bottom > b.bottom ||
          r.left < b.left ||
          r.right > b.right
        )
          findings.push('按键尺寸异常 ' + JSON.stringify(r))
        if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') !== key)
          findings.push('按键被遮挡')
      })
    }
    if (document.querySelector('.options button, .options [data-zone], .options [role=button]'))
      findings.push('公共选项可交互')
    for (const el of document.querySelectorAll('.options li,.signal,.signal .monkey,.rollcall')) {
      if (rect(el).bottom > pads[0].top - 3) findings.push('展示区与控制台重叠')
    }
    const contains = (outer: string, inner: string) => {
      const el = document.querySelector(outer)
      if (!el) return
      const box = rect(el)
      for (const child of el.querySelectorAll(inner)) {
        const a = rect(child)
        if (
          a.left < box.left - 2 ||
          a.right > box.right + 2 ||
          a.top < box.top - 2 ||
          a.bottom > box.bottom + 2
        )
          findings.push(
            outer +
              ' 内溢出 ' +
              child.tagName +
              ' ' +
              child.className +
              ' ' +
              JSON.stringify(a) +
              ' / ' +
              JSON.stringify(box),
          )
      }
    }
    contains('.board', '.qid,.prompt h1,.clock,.options li')
    contains('.signal', '.announce,.reveal-tools')
    contains('.arena', '.board,.signal,.station,.options')
    contains('.registration', '.register,.station,.rollcall')
    for (const e of document.querySelectorAll<HTMLElement>(
      'main button,.board,.signal,.paper,.options li,.options span,.score-strip,.station-head',
    )) {
      const b = rect(e)
      if (
        b.left < 0 ||
        b.top < 0 ||
        b.right > innerWidth + 1 ||
        b.bottom > innerHeight + 1 ||
        e.scrollHeight > e.clientHeight + 2 ||
        e.scrollWidth > e.clientWidth + 2
      )
        findings.push(
          e.className +
            ' ' +
            e.innerText.slice(0, 12) +
            ' ' +
            e.scrollWidth +
            ' x ' +
            e.scrollHeight +
            ' / ' +
            e.clientWidth +
            ' x ' +
            e.clientHeight,
        )
    }
    if (getComputedStyle(document.querySelector('.station')!).touchAction !== 'none')
      findings.push('游戏区未禁用手势')
    if (document.documentElement.scrollHeight > innerHeight + 1) findings.push('有页面滚动')
    return findings
  }, n)
  expect.soft(errors, String(n) + '人 ' + JSON.stringify(p.viewportSize())).toEqual([])
}
test('2～4 人准备区和答题控制台等宽对齐，验证最小缩放及四种目标分辨率', async ({ page: p }) => {
  await p.clock.install()
  await p.route('**/questions.json', (r) => r.fulfill({ json: bank.filter((q) => q.type === 'text') }))
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '开始竞赛')
  await p.evaluate(() => document.fonts.ready)
  for (const n of [2, 3, 4]) {
    await tap(p, n + ' 人竞赛')
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await inspect(p, n)
    }
    await p.setViewportSize({ width: 1280, height: 720 })
    const positions = await p
      .locator('.station')
      .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().toJSON()))
    await tap(p, '全员就绪')
    await tap(p, '跳过规则，直接开赛')
    await p.clock.fastForward(3100)
    await p.clock.fastForward(720)
    await expect(p.locator('main.ANSWERING_OPEN')).toBeVisible()
    expect(
      await p.locator('.station').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().toJSON())),
    ).toEqual(positions)
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await inspect(p, n)
    }
    await p.setViewportSize({ width: 1280, height: 720 })
    await tap(p, '场控暂停')
    await tap(p, '重置比赛')
    await tap(p, '确认重置')
    if (n < 4) await tap(p, '开始竞赛')
  }
})
test.describe('系统缩放与极端排版', () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 960, height: 540 } })
  test('DPR 2、70 字图题、30 字选项和 90 字解析在可视区内', async ({ page: p }) => {
    // This synthetic stress fixture never enters the packaged question bank.
    const original = bank.find((q) => q.id === 'V501')!
    const sample = {
      ...original,
      question: original.question.repeat(6).slice(0, 70),
      explanation: original.explanation.repeat(12).slice(0, 90),
      options: original.options.map((o) => ({ ...o, text: o.text.repeat(25).slice(0, 30) })),
    }
    await p.route('**/questions.json', (r) => r.fulfill({ json: [sample] }))
    await p.addInitScript(
      (c) => localStorage.setItem('vq:settings', JSON.stringify({ version: 3, data: c })),
      {
        ...defaults,
        count: 1,
        auto: false,
        shuffle: false,
        seconds: 60,
        countdown: 1,
      },
    )
    await p.goto('/', { waitUntil: 'networkidle' })
    expect(await p.evaluate(() => devicePixelRatio)).toBe(2)
    await tap(p, '开始竞赛')
    await tap(p, '全员就绪')
    await tap(p, '跳过规则，直接开赛')
    await expect(p.locator('main.ANSWERING_OPEN')).toBeVisible()
    await inspect(p, 4)
    await p
      .locator('.station')
      .first()
      .locator('button')
      .nth(sample.options.findIndex((o) => o.id === sample.correctOptionId))
      .tap()
    await expect(p.locator('main.ANSWER_REVEAL')).toBeVisible()
    await inspect(p, 4)
    await p.screenshot({ path: 'test-results/long-2x.jpg', quality: 88, scale: 'css' })
  })
  test('后台可以手指滑动、调节音量、全屏和退出，游戏内长按菜单被拦截', async ({ page: p, context }) => {
    await p.goto('/', { waitUntil: 'networkidle' })
    await tap(p, '全屏')
    await expect.poll(() => p.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await tap(p, '退出全屏')
    await expect.poll(() => p.evaluate(() => !!document.fullscreenElement)).toBe(false)
    expect(
      await p
        .locator('main')
        .evaluate((el) =>
          el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
        ),
    ).toBe(false)
    await openAdmin(p)
    const area = p.locator('.admin>section')
    expect(await area.evaluate((el) => getComputedStyle(el).touchAction)).toBe('auto')
    const cdp = await context.newCDPSession(p)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ id: 1, x: 550, y: 395 }],
    })
    for (let y = 360; y > 110; y -= 36)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ id: 1, x: 550, y }],
      })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => area.evaluate((el) => el.scrollTop)).toBeGreaterThan(50)
    await p.locator('.volumes input').last().tap()
    await tap(p, '保存设置')
    await openAdmin(p)
    await tap(p, '设备检测')
    await expect(p.locator('.lab-pads button')).toHaveCount(16)
    expect(await p.locator('.touch-lab').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none')
    await tap(p, '关闭管理')
  })
})
