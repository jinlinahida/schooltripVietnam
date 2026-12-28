import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  X,
  SlidersHorizontal,
  Package,
  History,
  ChartColumn,
  Download,
  Expand,
  Undo2,
  Volume2,
  Check,
  ScanLine,
  KeyRound,
  Upload,
} from 'lucide-react'
import { categories, defaults, ranges, validSettings } from './game'
import { PasswordDialog } from './PasswordDialog'
import { Device } from './device'
import { Presets } from './arena'
import { Brand, Modal, type Props } from './ui'
import { counts, modes, short, type Operation, type Stock, type Balance } from './stock'
import { download } from './storage'

function Numeric({
  label,
  value,
  min = 0,
  max = 1000000,
  change,
}: {
  label: string
  value: number
  min?: number
  max?: number
  change: (n: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const compact = max - min < 10
  const valid = draft !== null && draft !== '' && Number(draft) >= min && Number(draft) <= max
  return (
    <div className="numeric">
      <b>{label}</b>
      <div className={compact ? 'stepper compact' : 'stepper'}>
        {(compact ? [-1, 0, 1] : [-10, -1, 0, 1, 10]).map((n) =>
          n === 0 ? (
            <button key={0} className="value" aria-label={label} onClick={() => setDraft('')}>
              {value}
            </button>
          ) : (
            <button
              key={n}
              disabled={value + n < min || value + n > max}
              aria-label={label + (n < 0 ? '减' : '加') + Math.abs(n)}
              onClick={() => change(value + n)}
            >
              {n > 0 ? '+' : '−'}
              {Math.abs(n)}
            </button>
          ),
        )}
      </div>
      {draft !== null && (
        <Modal>
          <h2>{label}</h2>
          <p>
            当前 {value}　可选 {min} ～ {max}
          </p>
          <output>{draft || '请输入数量'}</output>
          <div className="keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '清除', '0', '退格'].map((d) => (
              <button
                key={d}
                onClick={() =>
                  setDraft(
                    d === '清除'
                      ? ''
                      : d === '退格'
                        ? draft.slice(0, -1)
                        : String(Number(draft + d)).slice(0, 7),
                  )
                }
              >
                {d}
              </button>
            ))}
          </div>
          <button onClick={() => setDraft(null)}>取消</button>
          <button
            className="solid"
            disabled={!valid}
            onClick={() => {
              if (valid) change(Number(draft))
              setDraft(null)
            }}
          >
            确定
          </button>
        </Modal>
      )}
    </div>
  )
}
function MusicFile({ app }: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  const run = async (action: (signal: AbortSignal) => Promise<void>, success: string) => {
    if (pending.current) return
    const operation = new AbortController()
    pending.current = operation
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action(operation.signal)
      if (!operation.signal.aborted) setMessage(success)
    } catch (e) {
      if (!operation.signal.aborted) setError(e instanceof Error ? e.message : '音乐操作失败，请重试')
    } finally {
      if (!operation.signal.aborted) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  const unavailable = busy || app.audio.musicLoading
  return (
    <div className="music-file">
      <p className="music-current">
        当前音乐：<b title={app.audio.musicName || '默认配乐'}>{app.audio.musicName || '默认配乐'}</b>
        {app.audio.musicLoading && '（读取中…）'}
      </p>
      <div className="music-file-actions">
        <label className={'music-upload' + (unavailable ? ' disabled' : '')}>
          <Upload />
          导入背景音乐
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
            aria-label="导入背景音乐"
            disabled={unavailable}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file)
                void run((signal) => app.audio.importMusic(file, signal), '音乐已导入，可点击试听音乐')
            }}
          />
        </label>
        <button
          disabled={unavailable || (!app.audio.hasStoredMusic && !app.audio.musicWarning)}
          onClick={() => void run((signal) => app.audio.resetMusic(signal), '已恢复默认音乐')}
        >
          恢复默认音乐
        </button>
      </div>
      <p>支持浏览器可解码的 MP3、WAV、M4A、OGG 等音频，最大 20 MB、最长 10 分钟。</p>
      <p>导入后立即生效并保存在本机浏览器；开启背景音乐后自动循环。可用下方按钮试听。</p>
      {busy && <p role="status">正在处理音乐…</p>}
      {message && <p role="status">{message}</p>}
      {(error || app.audio.musicWarning) && (
        <p className="warning" role="alert">
          {error || app.audio.musicWarning}
        </p>
      )}
    </div>
  )
}
function Settings({ app }: Props) {
  const r = app.records
  const [s, set] = useState(r.config)
  const available = app.bank.filter((q) => s.categories.includes(q.category)).length
  const invalid = !validSettings(s)
    ? '请检查数值范围，并至少选择一个类别。'
    : available < s.count
      ? '可用题量不足，请减少每轮题数或增加类别。'
      : ''
  const save = () => {
    try {
      r.settings(s)
      app.toast('设置已保存')
      app.manage()
    } catch (e) {
      app.toast(String(e))
    }
  }
  return (
    <>
      <h2>比赛设置</h2>
      <p>规则在下一轮生效。主屏静音只控制音乐与音效，听音题语音独立。</p>
      <h3>竞赛规则 · 轻触数值打开数字盘</h3>
      <div className="row">
        <Presets value={s.count} change={(count) => set({ ...s, count })} />
      </div>
      <p>所有玩家在自己的控制台直接选答案。每人每题一次，最先答对得分。答错不扣分，公共倒计时继续。</p>
      <div className="fields">
        {(
          [
            ['players', '默认人数'],
            ['count', '每轮题数'],
            ['seconds', '公共倒计时（秒）'],
            ['countdown', '开赛倒计时（秒）'],
            ['resultSeconds', '排名展示（秒）'],
            ['points', '答对得分'],
            ['delay', '解析秒数'],
            ['idle', '待机秒数（0 关闭）'],
          ] as const
        ).map(([k, label]) => (
          <Numeric
            key={k}
            label={label}
            min={ranges[k][0]}
            max={ranges[k][1]}
            value={s[k]}
            change={(n) => set({ ...s, [k]: n })}
          />
        ))}
      </div>
      <div className="checks">
        {(
          [
            ['auto', '自动进入下一题'],
            ['shuffle', '随机排列选项'],
            ['music', '背景音乐'],
            ['sound', '游戏音效'],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            <input type="checkbox" checked={s[k]} onChange={() => set({ ...s, [k]: !s[k] })} />
            {label}
          </label>
        ))}
      </div>
      <h3>题库 · 当前可用 {available} 道</h3>
      <div className="checks">
        {categories.map((c) => (
          <label key={c}>
            <input
              type="checkbox"
              checked={s.categories.includes(c)}
              onChange={(e) =>
                set({
                  ...s,
                  categories: e.target.checked
                    ? [...s.categories, c]
                    : s.categories.filter((x) => x !== c),
                })
              }
            />
            {c}
          </label>
        ))}
      </div>
      <p>
        检查通过 {app.bank.length} 道，排除 {app.skipped} 道。
        {!app.loaded
          ? '资源检查中…'
          : app.failed.length
            ? '异常资源 ' + app.failed.join('、')
            : '本地资源无缺失。'}
      </p>
      <h3>背景音乐</h3>
      <MusicFile app={app} />
      <h3>独立音量</h3>
      <div className="fields volumes">
        {(
          [
            ['musicVol', '音乐'],
            ['fxVol', '音效'],
            ['voiceVol', '语音'],
          ] as const
        ).map(([k, label]) => (
          <div key={k}>
            <label>
              {label} {s[k]}%
              <input
                type="range"
                min={0}
                max={100}
                value={s[k]}
                onChange={(e) => set({ ...s, [k]: e.target.valueAsNumber })}
              />
            </label>
            <button
              className="sample"
              onClick={() => {
                if (!app.audio.preview(k, s[k]))
                  app.toast(s[k] ? '音频尚未就绪，请重试' : '请先调高音量')
              }}
            >
              <Volume2 />
              试听{label}
            </button>
          </div>
        ))}
      </div>
      {!s.voiceVol && <p>语音音量为零，听音题将显示原文。</p>}
      <div className="adminActions">
        <button onClick={() => set(defaults)}>填入默认值</button>
        <button onClick={app.fullscreen}>
          <Expand />
          {document.fullscreenElement ? '退出全屏' : '进入全屏'}
        </button>
        {invalid ? (
          <p className="warning">{invalid}</p>
        ) : (
          <button className="solid" onClick={save}>
            <Check />
            保存设置
          </button>
        )}
      </div>
    </>
  )
}
const labels = ['未分配', '待验收', '已验待送', '已送市集', '游戏备用', '破损损耗']
function Summary({ s }: { s: Balance }) {
  const { made, pending, free, available } = counts(s)
  return (
    <>
      <div className="summary">
        {[free, pending, s.ready, s.sent, s.reserve, s.broken].map((v, i) => (
          <div key={i}>
            <span>{labels[i]}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <p>
        总数 {s.total}　已验收合格 {made} / 目标 {s.target}　可分配 {available}　实体挑战完成{' '}
        {s.finished} 人
      </p>
      <progress value={made} max={Math.max(1, s.target)} />
    </>
  )
}
type Ask = (title: string, op: Operation) => void
function Adjust({ s, ask }: { s: Balance; ask: Ask }) {
  const { tickets: _, ...data } = s
  const [draft, set] = useState<Stock>(data)
  return (
    <details className="adjust">
      <summary>初始备货与手动修正</summary>
      <p>
        填入校正后的绝对数量。提前充气并验收的气球填入“已验待送”，不含游戏备用。分配中的数量请逐单处理。
      </p>
      <div className="fields">
        {(
          [
            ['total', '气球总数'],
            ['reserve', '游戏及备用'],
            ['target', '市集目标'],
            ['ready', '已验待送（含预充）'],
            ['sent', '已送市集'],
            ['broken', '损耗'],
            ['finished', '实体挑战完成人数'],
          ] as const
        ).map(([k, label]) => (
          <Numeric key={k} label={label} value={draft[k]} change={(n) => set({ ...draft, [k]: n })} />
        ))}
      </div>
      <button
        onClick={() => ask('按表中数值校正库存和实体完成人数？', { type: 'adjust', values: draft })}
      >
        确认修正
      </button>
    </details>
  )
}
function Inventory({ app }: Props) {
  const r = app.records,
    l = r.ledger,
    s = l.balance
  const [amount, setAmount] = useState(1)
  const [pending, setPending] = useState<{ title: string; op: Operation; id: string; rev: number }>()
  const ask: Ask = (title, op) => setPending({ title, op, id: crypto.randomUUID(), rev: l.log.length })
  const submit = () => {
    if (!pending) return
    try {
      if (l.log.length !== pending.rev) throw Error('库存已变化，请重新核对')
      r.commit(pending.op, pending.id)
      app.toast('库存已记录')
      setAmount(1)
    } catch (e) {
      app.toast(String(e))
    } finally {
      setPending(undefined)
    }
  }
  const tickets = Object.entries(s.tickets)
    .reverse()
    .filter(([, t]) => t.pending)
  const { pending: all, free } = counts(s)
  return (
    <>
      <h2>气球库存 · {s.mode}</h2>
      <Summary s={s} />
      {!r.master && <p className="warning">请回到正在运行的比赛页。</p>}
      <fieldset disabled={!r.master}>
        <h3>货运模式</h3>
        <div className="row">
          {modes.map((mode) => (
            <button
              key={mode}
              className={s.mode === mode ? 'solid' : ''}
              disabled={mode === s.mode}
              onClick={() => ask('切换为' + mode + '模式？', { type: 'adjust', values: { ...s, mode } })}
            >
              {mode}
            </button>
          ))}
          <button
            className="right"
            disabled={!l.undo}
            onClick={() => ask('撤销最近操作「' + l.log.at(-1)?.note + '」？', { type: 'undo' })}
          >
            <Undo2 />
            撤销最近操作
          </button>
        </div>
        <p>自动按目标补货。生产模式可超过目标，最多分配未使用的库存。循环模式暂停新生产。</p>
        <h3>现场登记</h3>
        <div className="row amount">
          <Numeric label="本次数量" value={amount} min={1} change={setAmount} />
          <button
            className="solid"
            onClick={() => ask('确认 ' + amount + ' 人已完成实体挑战？', { type: 'finish', n: amount })}
          >
            确认实体完成
          </button>
          <button
            disabled={amount > s.ready}
            onClick={() => ask('确认送往市集 ' + amount + ' 个？', { type: 'send', n: amount })}
          >
            送往市集
          </button>
        </div>
        <div className="row">
          {(
            [
              ['breakFree', '未分配破损', free],
              ['breakReady', '已验破损', s.ready],
              ['breakReserve', '道具破损', s.reserve],
            ] as const
          ).map(([type, label, n]) => (
            <button
              key={type}
              disabled={amount > n}
              onClick={() => ask('登记' + label + ' ' + amount + ' 个？', { type, n: amount })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="row">
          <h3>待验收委托 · {tickets.length} 单</h3>
          <button
            className="right"
            disabled={!all}
            onClick={() => ask('已逐一检查所有 ' + all + ' 个气球并确认合格？', { type: 'acceptAll' })}
          >
            全部验收（{all}）
          </button>
        </div>
        {!tickets.length ? (
          <p>当前没有待验收委托。任务发布时自动分配，验收后才计入备货。</p>
        ) : (
          tickets.map(([order, t]) => (
            <div className="row order" key={order}>
              <b>NO. {short(order)}</b>
              <span>
                待验 {t.pending} / {t.quantity}
              </span>
              {(
                [
                  ['accept', '验收'],
                  ['loss', '破损'],
                  ['release', '取消释放'],
                ] as const
              ).map(([type, label]) => (
                <button
                  key={type}
                  disabled={amount > t.pending}
                  onClick={() =>
                    ask(short(order) + ' · ' + label + ' ' + amount + ' 个？', {
                      type,
                      n: amount,
                      order,
                    })
                  }
                >
                  {label} {amount}
                </button>
              ))}
              {amount !== t.pending && (
                <button
                  onClick={() =>
                    ask(short(order) + ' · 整单剩余 ' + t.pending + ' 个均验收？', {
                      type: 'accept',
                      order,
                      n: t.pending,
                    })
                  }
                >
                  整单验收
                </button>
              )}
            </div>
          ))
        )}
        <Adjust key={l.log.length} s={s} ask={ask} />
      </fieldset>
      {pending && (
        <Modal>
          <h2>{pending.title}</h2>
          <p>请按实际交接情况记录。</p>
          <button onClick={() => setPending(undefined)}>取消</button>
          <button className="solid" onClick={submit}>
            确认操作
          </button>
        </Modal>
      )}
    </>
  )
}
function Table({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <table>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}
function Log({ app }: Props) {
  const log = app.records.ledger.log
  return (
    <>
      <h2>库存流水 · {log.length} 笔</h2>
      <p>变动后数量依次为 {labels.join(' / ')}。点操作内容查看完整事务编号。</p>
      {log.length ? (
        <Table columns={['时间', '委托号', '操作', '变动后数量']}>
          {log
            .slice()
            .reverse()
            .map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.time).toLocaleString()}</td>
                <td>{e.order ? short(e.order) : '—'}</td>
                <td>
                  <details className="transaction">
                    <summary>{e.note}</summary>
                    <code>{e.id}</code>
                  </details>
                </td>
                <td>{e.after.join(' / ')}</td>
              </tr>
            ))}
        </Table>
      ) : (
        <p>暂无操作记录</p>
      )}
    </>
  )
}
function Stats({ app }: Props) {
  const r = app.records,
    s = r.ledger.balance,
    ms = r.matches
  const stats = new Map<string, { asked: number; right: number }>()
  let people = 0,
    right = 0,
    time = 0
  for (const m of ms) {
    people += m.players
    time += m.ms
    m.questions.forEach((id, i) => {
      const row = stats.get(id) ?? { asked: 0, right: 0 }
      row.asked++
      if (m.winners[i] !== null) {
        row.right++
        right++
      }
      stats.set(id, row)
    })
  }
  const entries = [...stats].map(([id, v]) => ({
    id,
    question: app.bank.find((q) => q.id === id)?.question ?? id,
    ...v,
    percent: ((100 * v.right) / v.asked).toFixed(1) + '%',
  }))
  const summary = {
    场次: ms.length,
    参赛人次: people,
    平均秒数: ms.length ? Math.round(time / 1000 / ms.length) : 0,
    答对次数: right,
    实体完成人数: s.finished,
    已验收: counts(s).made,
    已送市集: s.sent,
    目标: s.target,
  }
  return (
    <>
      <div className="row">
        <h2>活动统计</h2>
        <button
          className="right solid"
          onClick={() =>
            download(
              {
                version: 1,
                exportedAt: new Date(),
                summary,
                entries,
                matches: ms,
                ledger: r.ledger,
                settings: r.config,
              },
              '越南奇旅-' + new Date().toISOString().slice(0, 10),
            )
          }
        >
          <Download />
          导出 JSON
        </button>
      </div>
      <div className="summary stats">
        {Object.entries(summary)
          .slice(0, 4)
          .map(([k, v]) => (
            <div key={k}>
              {k}
              <strong>{v}</strong>
            </div>
          ))}
      </div>
      <Summary s={s} />
      <h3>逐题正确率</h3>
      <p>
        按有人答对的出题次数计算。跳过和未出的题不计入。只统计已结算场次，平均耗时含倒计时和解析，不含暂停。
      </p>
      {entries.length ? (
        <Table columns={['编号', '题目', '出题', '答对', '正确率']}>
          {entries.map((v) => (
            <tr key={v.id}>
              <td>{v.id}</td>
              <td>{v.question}</td>
              <td>{v.asked}</td>
              <td>{v.right}</td>
              <td>{v.percent}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <p>暂无已结算比赛</p>
      )}
    </>
  )
}
// This component is unmounted on every exit. Never restore access from a snapshot.
export function Admin({ app }: Props) {
  const [verified, setVerified] = useState(false)
  if (!verified) return <PasswordDialog cancel={app.manage} success={() => setVerified(true)} />
  return <Dashboard app={app} />
}

function Dashboard({ app }: Props) {
  const [changing, setChanging] = useState(false)
  const [tab, change] = useState(0)
  const Page = [Settings, Inventory, Log, Stats, Device][tab]
  return (
    <>
      <div className="admin" inert={changing}>
        <aside>
          <Brand />
          <h1>工作人员管理</h1>
          {['比赛设置', '气球库存', '库存流水', '活动统计', '设备检测'].map((name, i) => {
            const Icon = [SlidersHorizontal, Package, History, ChartColumn, ScanLine][i]
            return (
              <button
                key={name}
                aria-pressed={i === tab}
                onClick={() => {
                  app.audio.stop()
                  change(i)
                }}
              >
                <Icon />
                {name}
              </button>
            )
          })}
          <div className="role">希沃同屏 · 本机存储</div>
        </aside>
        <section key={tab}>
          <div className="adminTop">
            <span>
              <Volume2 /> {app.muted ? '本窗口音乐和音效已静音' : '越南奇旅 · 高一18班'}
            </span>
            <div className="row">
              <button onClick={() => setChanging(true)}>
                <KeyRound /> 修改密码
              </button>
              <button className="close" onClick={app.manage}>
                <X />
                关闭管理
              </button>
            </div>
          </div>
          <article>
            <Page app={app} />
          </article>
        </section>
      </div>
      {changing && (
        <PasswordDialog
          changing
          cancel={() => setChanging(false)}
          success={() => {
            setChanging(false)
            app.toast('管理密码已修改')
          }}
        />
      )}
    </>
  )
}
