import { openAdmin } from './staff'
import { test, expect } from '@playwright/test'

// Advance the browser clock only. Use normal rendered controls and the production question bank.
test('100 轮浏览器连续运营，捕鱼任务不分配气球', async ({ page }) => {
  test.setTimeout(900000)
  await page.clock.install()
  await page.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(page)
  await expect(page.getByText(/检查通过 80 道/)).toBeVisible()
  await page
    .locator('.volumes input')
    .last()
    .evaluate((input: HTMLInputElement) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  await page.getByRole('checkbox', { name: '背景音乐', exact: true }).uncheck()
  await page.getByLabel('游戏音效').uncheck()
  await page.getByRole('button', { name: '保存设置' }).click()
  await page.getByRole('button', { name: '开始竞赛' }).click()
  const fire = async (selector: string) =>
    page.locator(selector).evaluate((button: HTMLButtonElement) => button.click())
  const tick = async (ms: number) => page.clock.fastForward(ms)
  for (let i = 0; i < 100; i++) {
    await fire('.registration .actions .link:first-child')
    await fire('.registration .actions .link:nth-child(2)')
    await tick(3100)
    for (let j = 0; j < 5; j++) {
      await tick(800)
      await expect(page.locator('main')).toHaveClass(/ANSWERING_OPEN/)
      if (j === 0) {
        const answer = await page.evaluate(() => {
          const data = JSON.parse(sessionStorage.getItem('vq:round')!).data
          const q = data.deck[data.index]
          return Number(q.options.findIndex((o: { id: string }) => o.id === q.correctOptionId))
        })
        await page
          .locator('.station')
          .nth(i % 4)
          .locator('button')
          .nth(answer)
          .tap()
      } else await tick(10100)
      await expect(page.locator('main')).toHaveClass(/ANSWER_REVEAL/)
      await tick(3100)
    }
    await expect(page.locator('main')).toHaveClass(/FINAL_RESULT/)
    await expect(page.locator('.ranks .champ b:last-child')).toHaveText('100 分')
    await tick(12100)
    await expect(page.getByRole('heading', { name: '湄公河捕鱼挑战' })).toBeVisible()
    await fire('.issuer .primary')
    if ((i + 1) % 20 === 0) console.log('已验证 ' + (i + 1) + ' 轮')
  }
  const result = await page.evaluate(() => {
    const rawLedger = localStorage.getItem('vq:stock')
    const ledger = rawLedger ? JSON.parse(rawLedger).data : null
    const ms = Object.keys(localStorage)
      .filter((k) => k.startsWith('vq:match:'))
      .map((k) => JSON.parse(localStorage.getItem(k)!).data)
    return [
      ms.length,
      ms.reduce((n, m) => n + m.players, 0),
      ms.reduce((n, m) => n + m.questions.length, 0),
      ledger?.log.length ?? 0,
      Object.values<{ pending: number }>(ledger?.balance.tickets ?? {}).reduce(
        (a, t) => a + t.pending,
        0,
      ),
      ledger?.balance.ready ?? 0,
      ledger?.balance.finished ?? 0,
    ]
  })
  expect(result).toEqual([100, 400, 500, 0, 0, 0, 0])
})
