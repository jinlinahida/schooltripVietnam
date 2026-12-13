import { useSyncExternalStore, useEffect, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { Controller } from './controller'
import { live, type Phase } from './game'
import { Header, Modal, type Props } from './ui'
import { Setup, Quiz, StaffPanel } from './arena'
import { Home, Countdown, Rules, Mission, Result } from './screens'
import { download } from './storage'
import { Admin } from './admin'
import '@fontsource/alfa-slab-one/latin-400.css'
import '@fontsource/lobster/latin-400.css'
import '@fontsource/lobster/vietnamese-400.css'
import '@fontsource/lobster/latin-ext-400.css'
import './styles.css'
import './admin.css'
import './touch.css'

const pages: Record<Phase, ComponentType<Props>> = {
  IDLE: Home,
  PLAYER_SETUP: Setup,
  RULES: Rules,
  COUNTDOWN: Countdown,
  QUESTION_INTRO: Quiz,
  BUZZER_OPEN: Quiz,
  ANSWERING: Quiz,
  ANSWER_REVEAL: Quiz,
  FINAL_RESULT: Result,
  MISSION_CARD: Mission,
}
function Recovery({ app }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const r = app.records
  const isolate = () => {
    try {
      r.isolate()
    } catch (e) {
      setError(String(e))
    }
  }
  return (
    <Modal>
      <h2>{confirming ? '确认隔离异常记录？' : '发现未知版本或损坏的数据'}</h2>
      <p>
        {confirming
          ? '原始记录将移到隔离区，对应项目将恢复默认值。请先导出备份。'
          : '已停止写入。请先备份，再隔离异常记录并核对库存。其他有效记录会保留。'}
      </p>
      {r.problems.map((p) => (
        <div className="record-key" key={p.key}>
          {p.key}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      {confirming ? (
        <>
          <button onClick={() => setConfirming(false)}>取消</button>
          <button onClick={isolate}>确认隔离</button>
        </>
      ) : (
        <>
          <button onClick={() => download(r.problems, '越南奇旅-异常数据')}>导出原始记录</button>
          <button onClick={() => setConfirming(true)}>隔离并恢复</button>
        </>
      )}
    </Modal>
  )
}
function App({ app }: Props) {
  useSyncExternalStore(app.subscribe, app.snapshot)
  const g = app.game,
    p = g.phase,
    r = app.records,
    Screen = pages[p]
  const scene =
    live(g) || p === 'FINAL_RESULT' || app.attract === 2
      ? 'hoian'
      : p === 'MISSION_CARD' || app.attract === 3
        ? 'market'
        : 'bay'
  const blocked =
    !r.master || app.resetting || g.paused || !!app.error || !!r.problems.length || app.admin
  useEffect(() => {
    document
      .querySelector<HTMLElement>('.overlay button, .admin button.close')
      ?.focus({ preventScroll: true })
  }, [blocked, app.admin, app.resetting])
  return (
    <>
      <main className={scene + ' ' + p + (app.attract > 0 ? ' show' : '')} inert={blocked}>
        <div className="scene" />
        <div className="border" />
        <Header app={app} />
        <Screen app={app} />
      </main>
      {!r.master && !app.error ? (
        r.claiming ? null : (
          <Modal>
            <h2>已有比赛页在运行</h2>
            <p>请回到原页面。若原页已关闭，可以在这里重新进入。</p>
            <button
              onClick={() => {
                r.claim()
                app.update()
              }}
            >
              重新进入
            </button>
          </Modal>
        )
      ) : r.problems.length ? (
        <Recovery app={app} />
      ) : app.error ? (
        <Modal>
          <h2>运行已暂停</h2>
          <p>{app.error}</p>
          <p>请检查剩余存储空间和离线文件，再重试。</p>
          <button
            onClick={() =>
              download({ round: g, ledger: r.ledger, matches: r.matches }, '越南奇旅-应急备份')
            }
          >
            应急备份
          </button>
          <button onClick={() => app.retry()}>重试</button>
        </Modal>
      ) : app.admin ? (
        <Admin app={app} />
      ) : app.resetting ? (
        <Modal>
          <h2>确认结束本轮？</h2>
          <p>未结算的进度将丢失，已记录的数据会保留。</p>
          <button
            onClick={() => {
              app.resetting = false
              app.update()
            }}
          >
            取消
          </button>
          <button onClick={() => app.reset()}>确认重置</button>
        </Modal>
      ) : g.paused ? (
        <StaffPanel app={app} />
      ) : null}
      {app.notice && (
        <div className="toast" role="status">
          {app.notice}
        </div>
      )}
    </>
  )
}
const root = createRoot(document.getElementById('root')!)
try {
  root.render(<App app={new Controller()} />)
} catch (e) {
  root.render(
    <div style={{ color: 'white', padding: 40 }}>
      无法启动。请在本地服务器上使用新版 Chrome / Edge 并允许站点存储。{String(e)}
    </div>,
  )
}
