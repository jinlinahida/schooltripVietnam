import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { openAdmin, tap } from './staff'

const upload = {
  name: '现场配乐.wav',
  mimeType: 'audio/wav',
  buffer: readFileSync('public/audio/win.wav'),
}

test('后台导入的音乐可试听、循环、离线恢复，并能处理错误和恢复默认', async ({ page, context }) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const recorded = window as typeof window & { musicStarts: { duration: number; loop: boolean }[] }
    recorded.musicStarts = []
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      recorded.musicStarts.push({ duration: this.buffer?.duration ?? 0, loop: this.loop })
      if (duration === undefined) start.call(this, when, offset)
      else start.call(this, when, offset, duration)
    }
  })
  await page.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(page)
  const input = page.getByLabel('导入背景音乐', { exact: true })
  await expect(input).toBeEnabled()
  await input.setInputFiles(upload)
  await expect(page.getByText('音乐已导入，可点击试听音乐')).toBeVisible()
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')

  await page.evaluate(() => ((window as typeof window & { musicStarts: unknown[] }).musicStarts = []))
  await tap(page, '试听音乐')
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as typeof window & {
            musicStarts: { duration: number; loop: boolean }[]
          }
        ).musicStarts.some((s) => !s.loop && Math.abs(s.duration - 2.12) < 0.03),
      ),
    )
    .toBe(true)
  await tap(page, '关闭管理')
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as typeof window & {
            musicStarts: { duration: number; loop: boolean }[]
          }
        ).musicStarts.some((s) => s.loop && Math.abs(s.duration - 2.12) < 0.03),
      ),
    )
    .toBe(true)

  await page.reload({ waitUntil: 'networkidle' })
  await context.setOffline(true)
  await openAdmin(page)
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')
  await page.evaluate(() => ((window as typeof window & { musicStarts: unknown[] }).musicStarts = []))
  await tap(page, '试听音乐')
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as typeof window & {
            musicStarts: { duration: number; loop: boolean }[]
          }
        ).musicStarts.some((s) => !s.loop && Math.abs(s.duration - 2.12) < 0.03),
      ),
    )
    .toBe(true)

  await input.setInputFiles({
    name: '错误.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('not audio'),
  })
  await expect(page.getByRole('alert')).toContainText('无法解码')
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')
  await input.setInputFiles({
    name: '太大.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.alloc(20 * 1024 * 1024 + 1),
  })
  await expect(page.getByRole('alert')).toContainText('不超过 20 MB')
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')

  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    }
  })
  await input.setInputFiles({ ...upload, name: '无法保存.wav' })
  await expect(page.getByRole('alert')).toContainText('音乐保存失败')
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')
  await context.setOffline(false)
  await page.reload({ waitUntil: 'networkidle' })
  await openAdmin(page)
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')
  await tap(page, '恢复默认音乐')
  await expect(page.getByText('已恢复默认音乐')).toBeVisible()
  await expect(page.locator('.music-current')).toContainText('默认配乐')
  await page.reload({ waitUntil: 'networkidle' })
  await openAdmin(page)
  await expect(page.locator('.music-current')).toContainText('默认配乐')
  await expect(page.getByRole('button', { name: '恢复默认音乐' })).toBeDisabled()
})

test('退出管理时尚未完成的导入不会替换已保存音乐', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await openAdmin(page)
  const input = page.getByLabel('导入背景音乐', { exact: true })
  await input.setInputFiles(upload)
  await expect(page.getByText('音乐已导入，可点击试听音乐')).toBeVisible()
  await page.evaluate(() => {
    const decode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = function (data) {
      return new Promise<AudioBuffer>((resolve, reject) => {
        ;(window as typeof window & { finishMusicDecode: () => Promise<void> }).finishMusicDecode =
          async () => {
            await decode.call(this, data).then(resolve, reject)
            await new Promise((done) => setTimeout(done, 0))
          }
      })
    }
  })
  await input.setInputFiles({ ...upload, name: '未完成.wav' })
  await expect(page.getByText('正在处理音乐…')).toBeVisible()
  await tap(page, '关闭管理')
  await page.evaluate(() =>
    (window as typeof window & { finishMusicDecode: () => Promise<void> }).finishMusicDecode(),
  )
  await page.reload({ waitUntil: 'networkidle' })
  await openAdmin(page)
  await expect(page.locator('.music-current')).toContainText('现场配乐.wav')
})
