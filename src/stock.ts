import { whole } from './game'
export const modes = ['自动', '生产货运', '循环货运'] as const
export type Mode = (typeof modes)[number]
export interface Stock {
  total: number
  reserve: number
  target: number
  ready: number
  sent: number
  broken: number
  finished: number
  mode: Mode
}
export interface Ticket {
  players: number
  quantity: number
  pending: number
  accepted: number
  broken: number
  released: number
}
export interface Balance extends Stock {
  tickets: Record<string, Ticket>
}
export interface Entry {
  id: string
  time: number
  note: string
  order?: string
  after: number[]
}
export interface Ledger {
  version: 1
  balance: Balance
  log: Entry[]
  undo: Balance | null
}
export const initial = (): Ledger => ({
  version: 1,
  balance: {
    total: 100,
    reserve: 5,
    target: 95,
    ready: 0,
    sent: 0,
    broken: 0,
    finished: 0,
    mode: '自动',
    tickets: {},
  },
  log: [],
  undo: null,
})
export function counts(s: Balance) {
  const pending = Object.values(s.tickets).reduce((n, t) => n + t.pending, 0)
  const made = s.ready + s.sent
  const free = s.total - s.reserve - s.broken - made - pending
  return {
    free,
    pending,
    made,
    available:
      s.mode === '循环货运'
        ? 0
        : Math.min(free, s.mode === '自动' ? Math.max(0, s.target - made - pending) : Infinity),
  }
}
const fields = ['total', 'reserve', 'target', 'ready', 'sent', 'broken', 'finished'] as const
export function balanced(s: Balance) {
  return (
    !!s &&
    fields.every((k) => whole(s[k])) &&
    s.target <= s.total &&
    modes.includes(s.mode) &&
    !!s.tickets &&
    typeof s.tickets === 'object' &&
    !Array.isArray(s.tickets) &&
    Object.values(s.tickets).every(
      (t) =>
        t &&
        whole(t.players, 4, 2) &&
        whole(t.quantity, t.players) &&
        [t.pending, t.accepted, t.broken, t.released].every((n) => whole(n, 4)) &&
        t.quantity === t.pending + t.accepted + t.broken + t.released,
    ) &&
    counts(s).free >= 0
  )
}
export function validLedger(l: Ledger) {
  return (
    l?.version === 1 &&
    balanced(l.balance) &&
    (l.undo === null || balanced(l.undo)) &&
    Array.isArray(l.log) &&
    l.log.every(
      (e) =>
        e &&
        typeof e.id === 'string' &&
        !!e.id &&
        Number.isFinite(e.time) &&
        typeof e.note === 'string' &&
        (e.order === undefined ||
          (typeof e.order === 'string' && Object.hasOwn(l.balance.tickets, e.order))) &&
        Array.isArray(e.after) &&
        e.after.length === 6 &&
        e.after.every((n) => whole(n)),
    ) &&
    new Set(l.log.map((e) => e.id)).size === l.log.length &&
    (l.log.length > 0 || l.undo === null) &&
    (l.log.length === 0 ||
      l.log.at(-1)!.after.every((n, i) => {
        const s = l.balance
        const { free, pending } = counts(s)
        return n === [free, pending, s.ready, s.sent, s.reserve, s.broken][i]
      }))
  )
}
export type Operation =
  | { type: 'issue'; order: string; players: number }
  | { type: 'accept' | 'release' | 'loss'; order: string; n: number }
  | { type: 'send' | 'finish' | 'breakReady' | 'breakFree' | 'breakReserve'; n: number }
  | { type: 'acceptAll' | 'undo' }
  | { type: 'adjust'; values: Stock }
export const short = (id: string) => id.slice(0, 8).toUpperCase()
export function transact(l: Ledger, op: Operation, id: string, time = Date.now()): Ledger {
  if (!id || l.log.some((e) => e.id === id)) return l
  let s = structuredClone(l.balance)
  let note = ''
  const order = 'order' in op ? op.order : undefined
  if ('n' in op && !whole(op.n, 1000000, 1)) throw Error('请输入正整数')
  const accept = (t: Ticket, n: number) => {
    t.pending -= n
    t.accepted += n
    s.ready += n
  }
  switch (op.type) {
    case 'issue': {
      if (Object.hasOwn(s.tickets, op.order)) return l
      if (!/^[a-zA-Z0-9-]+$/.test(op.order)) throw Error('委托编号无效')
      const quantity = Math.min(op.players, counts(s).available)
      s.tickets[op.order] = {
        players: op.players,
        quantity,
        pending: quantity,
        accepted: 0,
        broken: 0,
        released: 0,
      }
      note = '分配生产 ' + quantity + ' · 循环 ' + (op.players - quantity)
      break
    }
    case 'accept':
    case 'release':
    case 'loss': {
      const t = s.tickets[op.order]
      if (!t || op.n > t.pending) throw Error('超过本单待验收数量')
      if (op.type === 'accept') {
        accept(t, op.n)
        note = '验收 ' + op.n
      } else {
        t.pending -= op.n
        if (op.type === 'loss') {
          s.broken += op.n
          t.broken += op.n
          note = '任务破损 ' + op.n
        } else {
          t.released += op.n
          note = '取消并释放 ' + op.n
        }
      }
      break
    }
    case 'acceptAll': {
      const n = counts(s).pending
      if (!n) return l
      Object.values(s.tickets).forEach((t) => accept(t, t.pending))
      note = '批量验收 ' + n
      break
    }
    case 'send':
      s.ready -= op.n
      s.sent += op.n
      note = '送往市集 ' + op.n
      break
    case 'finish':
      s.finished += op.n
      note = '实体挑战完成 +' + op.n
      break
    case 'breakReady':
      s.ready -= op.n
      s.broken += op.n
      note = '已验收破损 ' + op.n
      break
    case 'breakReserve':
      s.reserve -= op.n
      s.broken += op.n
      note = '道具破损 ' + op.n
      break
    case 'breakFree':
      s.broken += op.n
      note = '未分配破损 ' + op.n
      break
    case 'adjust': {
      const changes = fields.filter((k) => s[k] !== op.values[k])
      note =
        '校正 · ' +
        op.values.mode +
        ' · 总/备/目标/已验/送达/损耗/完赛 ' +
        fields.map((k) => op.values[k]).join('/')
      if (!changes.length && s.mode === op.values.mode) return l
      for (const k of fields) s[k] = op.values[k]
      s.mode = op.values.mode
      break
    }
    case 'undo': {
      if (!l.undo) throw Error('没有可撤销的操作')
      s = structuredClone(l.undo)
      const last = l.log.at(-1)!
      // Keep a cancelled receipt, so reloading an issued ticket cannot re-allocate.
      if (last.order && !s.tickets[last.order])
        s.tickets[last.order] = { ...l.balance.tickets[last.order], quantity: 0, pending: 0 }
      note = '撤销 · ' + last.note
      break
    }
  }
  if (!balanced(s)) throw Error('数量超出库存或目标超过总数，请核对后再提交')
  const { free, pending } = counts(s)
  return {
    version: 1,
    balance: s,
    undo: op.type === 'undo' ? null : l.balance,
    log: [
      ...l.log,
      { id, time, note, order, after: [free, pending, s.ready, s.sent, s.reserve, s.broken] },
    ],
  }
}
