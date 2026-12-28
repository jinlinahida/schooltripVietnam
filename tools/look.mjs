import { openAdmin } from '../tests/staff.ts'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
const out = process.env.SHOTS || 'test-results'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : 'chrome',
  timeout: 120000,
})
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (e) => console.error(e))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  const shot = async (name) => {
    await page.waitForTimeout(120)
    await page.screenshot({ path: out + '/' + name + '.jpg', quality: 90 })
    console.log(name)
  }
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap({ timeout: 6000 })
  await page.goto(process.env.URL || 'http://127.0.0.1:18180/', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await shot('home')
  await openAdmin(page)
  await shot('admin')
  await tap('设备检测')
  await shot('device')
  await tap('历史气球库存')
  await shot('inventory')
  await tap('关闭管理')
  await tap('开始竞赛')
  await shot('setup')
  await tap('全员就绪')
  await shot('ready')
  await tap('查看规则')
  await shot('rules')
  await tap('准备开赛')
  await shot('count')
  await page.locator('main.ANSWERING_OPEN').waitFor({ timeout: 16000 })
  await shot('quiz')
  await tap('场控暂停')
  await shot('staff')
  await tap('继续比赛')
  const index = await page.evaluate(() => {
    const { data: g } = JSON.parse(sessionStorage.getItem('vq:round'))
    const q = g.deck[g.index]
    return q.options.findIndex((o) => o.id === q.correctOptionId)
  })
  const keys = (i) => page.locator('.station').nth(i).locator('button')
  await keys(0)
    .nth(index === 0 ? 1 : 0)
    .tap()
  await shot('wrong')
  await keys(1).nth(index).tap()
  await shot('reveal')
  await tap('场控暂停')
  await tap('提前结算')
  await tap('确认结算')
  await shot('result')
  await tap('领取捕鱼任务')
  await shot('mission')
} finally {
  await browser.close()
}
