import { expect, type Page } from '@playwright/test'

// Only used inside isolated Playwright browser profiles.
export const testPin = '042816'
export const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()

export async function typePin(page: Page, pin: string) {
  for (const digit of pin) await tap(page, digit)
}

export async function openAdmin(page: Page, pin = testPin) {
  await tap(page, '工作人员管理')
  await expect(page.locator('.admin')).toHaveCount(0)
  const heading = await page.locator('.staff-pin h2').innerText()
  if (heading === '首次设置管理密码') {
    await typePin(page, pin)
    await tap(page, '下一步')
    await typePin(page, pin)
    await tap(page, '保存密码')
  } else {
    expect(heading).toBe('输入管理密码')
    await typePin(page, pin)
    await tap(page, '进入管理')
  }
  await expect(page.locator('.admin')).toBeVisible()
}
