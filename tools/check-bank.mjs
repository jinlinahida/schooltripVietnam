// Visit every production question without altering the service's files or the event's storage.
// Run with Node 24 after building and starting the local server.
import { chromium, expect } from '@playwright/test'
import { readFileSync, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { defaults } from '../src/game.ts'

const host = process.env.URL || 'http://127.0.0.1:18180/'
const out = process.env.SHOTS || 'test-results/bank'
const bank = JSON.parse(readFileSync('dist/questions.json', 'utf8'))
const seen = new Set(),
  types = {},
  errors = []
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : 'chrome',
  timeout: 120000,
})
mkdirSync(out, { recursive: true })

// Check rendered content and physical bounds, including the correct answer after shuffling.
async function review(page, q, reveal) {
  const issues = await page.evaluate(
    ({ q, reveal }) => {
      const issues = []
      const prompt = document.querySelector('.prompt h1')
      if (prompt?.textContent?.trim() !== q.question.trim()) issues.push('题干或语音播放异常')
      const image = document.querySelector('.prompt img')
      if (
        q.image
          ? !image?.complete || !image.naturalWidth || image.getAttribute('src') !== q.image
          : !!image
      )
        issues.push('识图素材异常')
      const texts = Array.from(document.querySelectorAll('.options li span'), (e) => e.textContent)
      if (JSON.stringify(texts) !== JSON.stringify(q.options.map((o) => o.text)))
        issues.push('选项与题库不符')
      if (document.querySelector('.options button,.options [data-zone],.options [role=button]'))
        issues.push('公共选项含交互入口')
      const stations = document.querySelectorAll('.station')
      if (stations.length !== 4) issues.push('控制台人数不符')
      stations.forEach((station, player) => {
        const keys = station.querySelectorAll('button')
        if (keys.length !== q.options.length) issues.push('独立按键数量不符')
        keys.forEach((key, i) => {
          if (
            key.dataset.playerId !== String(player) ||
            key.dataset.questionId !== q.id ||
            key.dataset.optionId !== q.options[i]?.id ||
            key.textContent.trim() !== 'ABCD'[i] ||
            key.getAttribute('aria-disabled') !== String(reveal)
          )
            issues.push('玩家或选项绑定异常 ' + player + '/' + i)
        })
      })
      const marked = document.querySelector('.winner .selected')
      if (reveal && marked?.dataset.optionId !== q.correctOptionId) issues.push('控制台高亮错误')
      const solved = document.querySelector('.solution span')
      if (!reveal && solved) issues.push('揭晓前显示了答案')
      if (reveal && solved?.textContent !== q.options.find((o) => o.id === q.correctOptionId)?.text)
        issues.push('正确选项高亮错误')
      if (reveal && document.querySelector('.announce span')?.textContent !== q.explanation)
        issues.push('解析与原题不符')
      for (const [outer, inner] of [
        ['.board', '.prompt h1,.dial,.qid,.options li,.options span'],
        ['.signal', '.announce,.reveal-tools'],
        ['.arena', '.station,.station-head,.answer-keys button'],
      ]) {
        const el = document.querySelector(outer)
        const rect = el.getBoundingClientRect()
        for (const child of el.querySelectorAll(inner)) {
          const r = child.getBoundingClientRect()
          if (
            r.left < rect.left - 2 ||
            r.right > rect.right + 2 ||
            r.top < rect.top - 2 ||
            r.bottom > rect.bottom + 2 ||
            child.scrollWidth > child.clientWidth + 2 ||
            child.scrollHeight > child.clientHeight + 2
          )
            issues.push({ text: child.innerText, child: r.toJSON(), container: rect.toJSON() })
        }
      }
      return issues
    },
    { q, reveal },
  )
  if (issues.length) {
    errors.push({ id: q.id, reveal, issues })
    await page.screenshot({ path: out + '/issue-' + seen.size + '-' + reveal + '.jpg', quality: 92 })
  }
}
async function playGroup(group) {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1280, height: 720 },
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(45000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.clock.install()
    // Restrict the draw to an unmodified slice so every question appears exactly once.
    await page.route('**/questions.json', (route) => route.fulfill({ json: group }))
    await page.addInitScript(
      (cfg) => localStorage.setItem('vq:settings', JSON.stringify({ version: 3, data: cfg })),
      {
        ...defaults,
        count: group.length,
        auto: false,
        sound: false,
        music: false,
        seconds: 60,
        resultSeconds: 45,
      },
    )
    await page.goto(host, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
    await tap('开始竞赛')
    await tap('全员就绪')
    await tap('跳过规则，直接开赛')
    await page.clock.fastForward(3100)
    const scores = [0, 0, 0, 0]
    for (let i = 0; i < group.length; i++) {
      await page.clock.fastForward(720)
      await page.locator('main.ANSWERING_OPEN').waitFor()
      const g = await page.evaluate(() => JSON.parse(sessionStorage.getItem('vq:round')).data)
      const q = g.deck[i]
      const original = group.find((o) => o.id === q.id)
      assert.ok(original && !seen.has(q.id), q.id)
      const order = (v) => ({ ...v, options: [...v.options].sort((a, b) => a.id.localeCompare(b.id)) })
      assert.deepEqual(order(q), order(original))
      seen.add(q.id)
      types[q.type] = (types[q.type] || 0) + 1
      await review(page, q, false)
      const player = i % scores.length
      await page
        .locator('.station')
        .nth(player)
        .locator('button')
        .nth(q.options.findIndex((o) => o.id === original.correctOptionId))
        .tap()
      scores[player] += defaults.points
      await page.locator('main.ANSWER_REVEAL').waitFor()
      await review(page, q, true)
      if (types[q.type] === 1)
        await page.screenshot({ path: out + '/' + q.type + '-review.jpg', quality: 92 })
      await tap(i === group.length - 1 ? '查看排名' : '下一题')
    }
    await expect(page.locator('.ranks > div b:last-child')).toHaveText(scores.map((n) => n + ' 分'))
    await expect(page.locator('.ranks .champ')).toHaveCount(scores.filter((s) => s === scores[0]).length)
    console.log('已检查', seen.size, '题', types, '异常', errors.length)
  } finally {
    await context.close()
  }
}
try {
  assert.ok(bank.length > 0)
  for (let i = 0; i < bank.length; i += 20) await playGroup(bank.slice(i, i + 20))
  assert.equal(seen.size, bank.length)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
