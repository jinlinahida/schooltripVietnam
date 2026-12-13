import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

test('本机静态服务完整返回生产包中的每个文件，包括许可证与字体', async ({ request }) => {
  const dir = resolve('dist')
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(
    (f) => f.isFile() && !f.name.startsWith('.'),
  )
  expect(files.some((f) => f.name.endsWith('.txt'))).toBe(true)
  expect(files.some((f) => f.name === 'questions.json')).toBe(true)
  for (const f of files) {
    const path = resolve(f.parentPath, f.name)
    const rel = relative(dir, path).split(sep).join('/')
    const response = await request.get('/' + (rel === 'index.html' ? '' : rel))
    expect(response.status(), rel).toBe(200)
    if (rel.endsWith('.txt')) expect(response.headers()['content-type']).toMatch(/^text\/plain/)
    expect((await response.body()).equals(readFileSync(path)), rel).toBe(true)
    await response.dispose()
  }
})

test('速查文档可直接离线打开，十项实机检查仅通过触摸勾选，入口指向本机游戏', async ({
  page,
  baseURL,
}) => {
  const external: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) external.push(r.url())
  })
  await page.goto(pathToFileURL(resolve('docs', '现场速查.html')).href)
  expect(external).toEqual([])
  expect(await page.locator('img').count()).toBeGreaterThanOrEqual(7)
  expect(
    await page
      .locator('img')
      .evaluateAll((es) =>
        es.every((e) => e instanceof HTMLImageElement && e.complete && e.naturalWidth > 0),
      ),
  ).toBe(true)
  expect(await page.locator('a.play').getAttribute('href')).toBe(new URL('/', baseURL).href)
  await page.locator('a[href="#device"]').tap()
  await page.locator('summary').tap()
  const checks = page.locator('label')
  await expect(checks).toHaveCount(10)
  await expect(page.locator('output')).toHaveText('已核对 0 / 10')
  for (const check of await checks.all()) await check.tap()
  await expect(page.locator('output')).toHaveText('已核对 10 / 10')
  await checks.last().tap()
  await expect(page.locator('output')).toHaveText('已核对 9 / 10')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})
