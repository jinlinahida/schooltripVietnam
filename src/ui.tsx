import { type CSSProperties, type ReactNode, type MouseEvent, type PointerEvent } from 'react'
import {
  ArrowRight,
  Maximize,
  Minimize,
  Settings,
  Volume2,
  VolumeX,
  Pause,
  ChevronLeft,
  Star,
} from 'lucide-react'
import type { Controller } from './controller'
export type Props = { app: Controller }
export const names = ['玩家一', '玩家二', '玩家三', '玩家四']
export const colors = ['#bb3928', '#efb631', '#236b4d', '#2d7883']
export function playerStyle(i: number) {
  return { '--team': colors[i], '--on-team': i === 1 ? '#332d1c' : '#fff6d8' } as CSSProperties
}
export function Mascot({ pose = 'wave', className = '' }: { pose?: string; className?: string }) {
  const index = ['host', 'right', 'wrong', 'cup', 'stand', 'flag', 'letter', 'boat'].indexOf(pose)
  const image = index < 0 ? 'wave' : index < 4 ? 'quiz' : 'guide'
  return (
    <span
      role="img"
      aria-label="斗笠猴向导"
      className={'monkey ' + className}
      style={{
        backgroundImage: 'url(/art/' + image + '.png)',
        backgroundSize: index < 0 ? '100%' : '200%',
        backgroundPosition:
          index < 0
            ? 'center'
            : (index % 2 ? 'right' : 'left') + ' ' + (index % 4 >= 2 ? 'bottom' : 'top'),
      }}
    />
  )
}
export function Primary({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button className="primary" disabled={disabled} onClick={onClick}>
      <span>{children}</span>
      <ArrowRight strokeWidth={3} />
    </button>
  )
}
export function Icon({
  label,
  children,
  action,
}: {
  label: string
  children: ReactNode
  action: () => void
}) {
  return (
    <button title={label} aria-label={label} className="icon" onClick={action}>
      {children}
    </button>
  )
}
// Staff must be able to pause or re-open a test while another finger is still resting on the board.
export function instantControl(run: () => void) {
  return {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (e.button !== 0) return
      e.preventDefault()
      run()
    },
    onClick(e: MouseEvent<HTMLButtonElement>) {
      if (e.detail === 0) run()
    },
  }
}
export function Controls({ app }: { app: Controller }) {
  const g = app.game
  return (
    <div className="controls">
      {['IDLE', 'PLAYER_SETUP', 'RULES', 'MISSION_CARD'].includes(g.phase) && (
        <Icon label="工作人员管理" action={app.manage}>
          <Settings />
        </Icon>
      )}
      <Icon label={app.muted ? '开启音乐和音效' : '静音音乐和音效'} action={app.mute}>
        {app.muted ? <VolumeX /> : <Volume2 />}
      </Icon>
      <Icon label={document.fullscreenElement ? '退出全屏' : '全屏'} action={app.fullscreen}>
        {document.fullscreenElement ? <Minimize /> : <Maximize />}
      </Icon>
      {!['IDLE', 'PLAYER_SETUP', 'RULES', 'MISSION_CARD'].includes(g.phase) && (
        <button className="back staff" aria-label="场控暂停" {...instantControl(app.pause)}>
          <Pause fill="currentColor" />
          场控
        </button>
      )}
    </div>
  )
}
export function Brand() {
  return (
    <div className="brand">
      VIETNAM <em>QUEST</em>
    </div>
  )
}
export function ScoreStrip({ app }: Props) {
  const g = app.game
  return (
    <div className="score-strip">
      {g.scores.map((score, i) => (
        <span key={i} style={playerStyle(i)} className={g.active === i ? 'leading' : ''}>
          <b>{names[i]}</b>
          <strong>{score}</strong>
        </span>
      ))}
    </div>
  )
}
export function Header({ app }: Props) {
  const p = app.game.phase
  return (
    <header>
      {p === 'IDLE' ? (
        <div className="class">
          <img src="/flag.svg" alt="越南国旗" />
          <div>
            高一18班<small>LỚP 10A18</small>
          </div>
        </div>
      ) : ['PLAYER_SETUP', 'RULES'].includes(p) ? (
        <button className="back" onClick={() => app.send({ type: p === 'RULES' ? 'BACK' : 'RESET' })}>
          <ChevronLeft />
          {p === 'RULES' ? '返回设置' : '返回首页'}
        </button>
      ) : (
        <Brand />
      )}
      {['BUZZER_OPEN', 'ANSWERING', 'QUESTION_INTRO', 'ANSWER_REVEAL'].includes(p) && (
        <ScoreStrip app={app} />
      )}
      <Controls app={app} />
    </header>
  )
}
export function Stars() {
  return (
    <span className="stars">
      {[0, 1, 2].map((i) => (
        <Star key={i} fill="currentColor" strokeWidth={0} />
      ))}
    </span>
  )
}
export function Modal({ children }: { children: ReactNode }) {
  return (
    <div className="overlay">
      <div className="paper dialog" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  )
}
