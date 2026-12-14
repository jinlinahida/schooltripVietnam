// The offline staff PIN is separate from settings, exports and match snapshots.
export const staffKey = 'vq:staffPin'
export const maxFailures = 5
export const pinLength = 6
interface Credential {
  version: 1
  salt: string
  digest: string
  failures: number
  lockedUntil: number
}

export function readPin(): Credential | null | 'invalid' {
  try {
    const raw = localStorage.getItem(staffKey)
    if (raw === null) return null
    const data = JSON.parse(raw)
    if (
      data?.version === 1 &&
      typeof data.salt === 'string' &&
      /^[a-f0-9]{32}$/.test(data.salt) &&
      typeof data.digest === 'string' &&
      /^[a-f0-9]{64}$/.test(data.digest) &&
      Number.isInteger(data.failures) &&
      data.failures >= 0 &&
      data.failures < maxFailures &&
      Number.isSafeInteger(data.lockedUntil) &&
      data.lockedUntil >= 0
    )
      return data
  } catch {
    // A storage error or a damaged credential must never start first-time setup.
  }
  return 'invalid'
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

async function derive(pin: string, salt: string) {
  if (pin.length !== pinLength || !/^\d+$/.test(pin)) throw Error('密码格式错误')
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 600_000 },
    key,
    256,
  )
  return hex(new Uint8Array(bits))
}

// Don't commit an async result after closing the prompt or changing browser data.
function commit(previous: Credential | null, next: Credential, signal: AbortSignal) {
  signal.throwIfAborted()
  if (JSON.stringify(readPin()) !== JSON.stringify(previous)) throw Error('密码记录已变更')
  localStorage.setItem(staffKey, JSON.stringify(next))
}

export async function setPin(pin: string, previous: Credential | null, signal: AbortSignal) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  const digest = await derive(pin, salt)
  commit(previous, { version: 1, salt, digest, failures: 0, lockedUntil: 0 }, signal)
}

export async function checkPin(pin: string, previous: Credential, signal: AbortSignal) {
  if (Date.now() < previous.lockedUntil) throw Error('请稍后再试')
  const matched = (await derive(pin, previous.salt)) === previous.digest
  const failures = matched ? 0 : previous.failures + 1
  const next = {
    ...previous,
    failures: failures % maxFailures,
    lockedUntil: failures >= maxFailures ? Date.now() + 30_000 : 0,
  }
  commit(previous, next, signal)
  return { matched, next }
}
