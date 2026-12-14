import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { openAdmin, tap, testPin, typePin } from './staff'
import { staffKey } from '../src/staffPin'

const pin = (p: Page) => p.evaluate((key) => localStorage.getItem(key), staffKey)
const heading = (p: Page) => p.locator('.staff-pin h2')
const attempt = async (p: Page, code: string, action = '进入管理') => {
  await typePin(p, code)
  await tap(p, action)
}
const locked = async (p: Page) => {
  await expect(heading(p)).toHaveText('输入管理密码')
  await expect(p.locator('.admin')).toHaveCount(0)
  await expect(p.locator('main')).toHaveAttribute('inert', '')
}

test('首次设置需二次确认，触屏支持前导零、退格和清除，取消不写入', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
  await expect(heading(p)).toHaveText('首次设置管理密码')
  await expect(p.locator('.admin')).toHaveCount(0)
  await expect(p.getByRole('button', { name: '下一步' })).toBeDisabled()
  await typePin(p, '012')
  await tap(p, '退格')
  await expect(p.locator('.pin-dots .filled')).toHaveCount(2)
  await tap(p, '清除')
  await expect(p.locator('.pin-dots .filled')).toHaveCount(0)
  await attempt(p, testPin, '下一步')
  await attempt(p, '999999', '保存密码')
  await expect(p.getByText(/两次密码不一致/)).toBeVisible()
  expect(await pin(p)).toBeNull()
  await tap(p, '取消')
  await expect(p.locator('main')).not.toHaveAttribute('inert', '')
  await openAdmin(p)
  const saved = JSON.parse((await pin(p))!)
  expect(saved.salt).toMatch(/^[0-9a-f]{32}$/)
  expect(saved.digest).toMatch(/^[0-9a-f]{64}$/)
  expect(Object.values(saved)).not.toContain(testPin)
  await tap(p, '关闭管理')
  await tap(p, '工作人员管理')
  await locked(p)
  await typePin(p, testPin)
  await expect(p.locator('.staff-pin')).not.toContainText(testPin)
  await expect(p.locator('.pin-dots .filled')).toHaveCount(6)
  await tap(p, '进入管理')
  await expect(p.locator('.admin')).toBeVisible()
  await p.reload({ waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
  await locked(p)
})

test('改密先验证旧密码，取消保留原密码，改密后旧密码失效，导出不含凭据', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  const original = await pin(p)
  await tap(p, '修改密码')
  await expect(p.locator('.admin')).toHaveAttribute('inert', '')
  await attempt(p, '928166', '下一步')
  await expect(p.getByText(/密码错误/)).toBeVisible()
  await attempt(p, testPin, '下一步')
  await expect(heading(p)).toHaveText('设置新密码')
  await tap(p, '取消')
  expect(await pin(p)).toBe(original)
  const next = '019367'
  await tap(p, '修改密码')
  await attempt(p, testPin, '下一步')
  await expect(heading(p)).toHaveText('设置新密码')
  await attempt(p, next, '下一步')
  await attempt(p, next, '保存密码')
  await expect(p.getByText('管理密码已修改')).toBeVisible()
  const record = JSON.parse((await pin(p))!)
  expect(record.salt).not.toBe(JSON.parse(original!).salt)
  await tap(p, '关闭管理')
  await tap(p, '工作人员管理')
  await attempt(p, testPin)
  await expect(p.getByText(/密码错误/)).toBeVisible()
  await locked(p)
  await attempt(p, next)
  await tap(p, '活动统计')
  const download = p.waitForEvent('download')
  await tap(p, '导出 JSON')
  const data = readFileSync(await (await download).path(), 'utf8')
  for (const str of [staffKey, record.salt, record.digest, next, testPin])
    expect(data).not.toContain(str)
})

test('连续五次错误后限时锁定，刷新仍有效，等待结束可离线验证', async ({ page: p, context }) => {
  await p.clock.install()
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  await tap(p, '关闭管理')
  await tap(p, '工作人员管理')
  for (let n = 1; n <= 5; n++) {
    await attempt(p, '123123')
    if (n < 5) await expect(p.getByText('密码错误，还可尝试 ' + (5 - n) + ' 次')).toBeVisible()
  }
  await expect(p.getByText(/错误次数过多/)).toBeVisible()
  await p.reload({ waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
  await locked(p)
  await expect(p.getByRole('button', { name: '1', exact: true })).toBeDisabled()
  await context.setOffline(true)
  await p.clock.fastForward(31000)
  await attempt(p, testPin)
  await expect(p.locator('.admin')).toBeVisible()
  expect(JSON.parse((await pin(p))!)).toMatchObject({ failures: 0, lockedUntil: 0 })
  await p.clock.fastForward(121000)
  await expect(p.locator('.admin')).toHaveCount(0)
  await tap(p, '工作人员管理')
  await locked(p)
})

test('登记、规则和场控入口都验证密码，取消保持暂停与原题状态', async ({ page: p }) => {
  await p.clock.install()
  await p.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(p)
  await tap(p, '关闭管理')
  await tap(p, '开始竞赛')
  await tap(p, '全员就绪')
  for (const button of ['查看规则', '准备开赛']) {
    await tap(p, '工作人员管理')
    await locked(p)
    await tap(p, '取消')
    await tap(p, button)
  }
  await p.clock.fastForward(3100)
  await p.clock.fastForward(750)
  await expect(p.locator('main.ANSWERING_OPEN')).toBeVisible({ timeout: 20000 })
  await tap(p, '场控暂停')
  const round = () => p.evaluate(() => sessionStorage.getItem('vq:round'))
  const saved = await round()
  await tap(p, '工作人员管理')
  await locked(p)
  await attempt(p, '457755')
  await expect(p.getByText(/密码错误/)).toBeVisible()
  await p.clock.fastForward(20000)
  await tap(p, '取消')
  await expect(p.getByText('比赛已暂停')).toBeVisible()
  expect(await round()).toBe(saved)
  await tap(p, '继续比赛')
  await expect(p.locator('main.ANSWERING_OPEN')).toBeVisible()
})

test('存储异常不允许绕过验证，密码记录损坏不触发重新设置', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await p.evaluate((key) => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k === key) throw new Error('test write failure')
      write.call(this, k, v)
    }
  }, staffKey)
  await tap(p, '工作人员管理')
  await attempt(p, testPin, '下一步')
  await attempt(p, testPin, '保存密码')
  await expect(p.getByText(/验证或保存失败/)).toBeVisible()
  await expect(p.locator('.admin')).toHaveCount(0)
  expect(await pin(p)).toBeNull()
  await p.reload({ waitUntil: 'networkidle' })
  await p.evaluate((key) => localStorage.setItem(key, 'bad record'), staffKey)
  await tap(p, '工作人员管理')
  await locked(p)
  await expect(p.getByText(/无法读取密码/)).toBeVisible()
  await expect(p.getByRole('button', { name: '进入管理' })).toBeDisabled()
  await tap(p, '取消')
  expect(await pin(p)).toBe('bad record')
  await tap(p, '开始竞赛')
  await expect(p.locator('main.PLAYER_SETUP')).toBeVisible()
})

test('密码面板适配横屏与大屏，切到后台后退出管理', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
  for (const [width, height] of [
    [960, 540],
    [1024, 768],
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [3840, 2160],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => document.fonts.ready)
    const fit = await p.locator('.dialog').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return (
        rect.bottom <= innerHeight &&
        rect.top >= 0 &&
        el.scrollHeight <= el.clientHeight + 1 &&
        el.scrollWidth <= el.clientWidth + 1 &&
        [...el.querySelectorAll('button')].every((b) => b.offsetHeight >= 44 && b.offsetWidth >= 44)
      )
    })
    expect(fit, String(width)).toBe(true)
  }
  await p.setViewportSize({ width: 1280, height: 720 })
  await tap(p, '取消')
  await openAdmin(p)
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
    window.dispatchEvent(new Event('focus'))
  })
  await expect(p.locator('.admin')).toHaveCount(0)
  await tap(p, '工作人员管理')
  await locked(p)
  await p.screenshot({ path: 'test-results/staff-pin.jpg', quality: 92 })
})

test('验证期间取消不会在后台设密，其他标签变更凭据后立即退出管理', async ({ page: p, context }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await tap(p, '工作人员管理')
  await attempt(p, testPin, '下一步')
  await typePin(p, testPin)
  // Resolve the first derivation only after the setup prompt has been closed.
  await p.evaluate(async () => {
    const derive = crypto.subtle.deriveBits.bind(crypto.subtle)
    let ready!: () => void
    const derived = new Promise<void>((resolve) => {
      ready = resolve
    })
    let release!: () => void
    const hold = new Promise<void>((resolve) => {
      release = resolve
    })
    crypto.subtle.deriveBits = async (...args) => {
      const result = await derive(...args)
      ready()
      await hold
      return result
    }
    const buttons = document.querySelectorAll<HTMLButtonElement>('.pin-actions button')
    buttons[1].click()
    await derived
    buttons[0].click()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    release()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    crypto.subtle.deriveBits = derive
  })
  await expect(p.locator('.staff-pin')).toHaveCount(0)
  expect(await pin(p)).toBeNull()
  await openAdmin(p)
  const other = await context.newPage()
  await other.goto('/', { waitUntil: 'networkidle' })
  await other.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!)
    data.failures = 1
    localStorage.setItem(key, JSON.stringify(data))
  }, staffKey)
  await expect(p.locator('.admin')).toHaveCount(0)
  await other.close()
  await tap(p, '工作人员管理')
  await locked(p)
})
