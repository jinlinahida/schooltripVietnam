import { Check } from 'lucide-react'
import { useState, useRef, useEffect, type PointerEvent as ReactPointer } from 'react'
import { TouchGate, contact, capture, type Contact } from './touch'
import { names, playerStyle, instantControl } from './ui'

const source = (p: Contact) => (p.zone === 'answer' ? names[p.playerId] + ' ' + p.optionId : '区外')
const info = (p: Contact) => p.kind + ' #' + p.id + '　' + source(p) + '　(' + p.x + ', ' + p.y + ')'
class Probe {
  gate = new TouchGate()
  peak = 0
  sequence = 0
  events: string[] = []
  open = true
  winner: number | null = null
  answers = new Map<number, string>()
  tested = new Set<string>()
  get touches() {
    return [...this.gate.active.values()].filter((p) => p.kind === 'touch').length
  }
  log(e: string) {
    this.events = ['#' + ++this.sequence + '　' + e, ...this.events].slice(0, 60)
  }
  down(p: Contact) {
    const eligible = this.gate.begin(p)
    this.peak = Math.max(this.peak, this.touches)
    let result = '忽略'
    if (p.zone === 'answer') {
      this.tested.add(source(p))
      if (!this.open) result = '提前触摸'
      else if (this.winner !== null || this.answers.size === names.length) result = '本题结束'
      else if (this.answers.has(p.playerId)) result = '本题已答'
      else if (!eligible) result = '等待同区松手'
      else {
        this.answers.set(p.playerId, p.optionId)
        if (p.optionId === 'D') {
          this.winner = p.playerId
          result = '最先答对'
        } else result = '本题答错'
      }
    }
    this.log('pointerdown　' + info(p) + '　' + result)
  }
  reopen(open: boolean) {
    this.open = open
    this.winner = null
    this.answers.clear()
    this.log(open ? '重新开放' : '暂不开放')
  }
}
export function Device() {
  const ref = useRef<Probe | null>(null)
  const lab = ref.current ?? (ref.current = new Probe())
  const [, refresh] = useState(0)
  const update = () => refresh((i) => i + 1)
  useEffect(() => {
    const end = (e: PointerEvent) => {
      const p = lab.gate.end(e.pointerId)
      if (!p) return
      lab.log(e.type + '　' + info({ ...p, x: Math.round(e.clientX), y: Math.round(e.clientY) }))
      update()
    }
    const blur = () => {
      lab.gate.clear()
      lab.reopen(true)
      update()
    }
    const visibility = () => {
      if (document.hidden) blur()
    }
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [lab])
  function down(e: ReactPointer) {
    if (e.button !== 0) return
    capture(e.nativeEvent)
    lab.down(contact(e.nativeEvent))
    update()
  }
  // Secondary touch contacts do not always synthesize a click on a touchscreen.
  const toggle = (open: boolean) => () => {
    lab.reopen(open)
    update()
  }
  const active = Array.from(lab.gate.active.values())
  return (
    <div className="device">
      <div className="row">
        <h2>设备检测</h2>
        <button className="right" {...instantControl(toggle(false))}>
          暂不开放
        </button>
        <button className="solid" {...instantControl(toggle(true))}>
          重新开放
        </button>
        <button
          disabled={active.length > 0}
          onClick={() => {
            ref.current = new Probe()
            update()
          }}
        >
          重新检测
        </button>
      </div>
      <div className="measures">
        <span>
          浏览器声明上限 <b>{navigator.maxTouchPoints ?? '未知'}</b>
        </span>
        <span>
          当前触摸点 <b data-testid="current">{lab.touches}</b>
        </span>
        <span>
          实测峰值 <b data-testid="peak">{lab.peak}</b>
        </span>
      </div>
      <div
        className="touch-lab"
        onPointerDown={down}
        onPointerMove={(e) => {
          if (lab.gate.active.has(e.pointerId)) {
            lab.gate.move(e.pointerId, e.clientX, e.clientY)
            update()
          }
        }}
      >
        <div className="lab-top">
          <strong>
            {!lab.open
              ? '尚未开放'
              : lab.winner !== null
                ? names[lab.winner] + ' 最先答对'
                : lab.answers.size === names.length
                  ? '全员答错'
                  : '测试题 · D 正确'}
          </strong>
          <span>区外滑入起点</span>
          <b>已触及 {lab.tested.size} / 16 键</b>
        </div>
        <div className="lab-pads">
          {names.map((name, playerId) => (
            <section key={name} style={playerStyle(playerId)}>
              <b>
                {name} · {lab.answers.get(playerId) ?? '待测'}
              </b>
              {Array.from('ABCD', (letter) => (
                <button
                  key={letter}
                  data-zone="answer"
                  data-player-id={playerId}
                  data-option-id={letter}
                  aria-label={name + ' ' + letter}
                  className={lab.gate.held(playerId, letter) ? 'contact' : ''}
                >
                  {letter}
                  {lab.tested.has(name + ' ' + letter) && <Check aria-label="已触及" />}
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>
      {active.map((p) => (
        <span key={p.id} aria-hidden="true" className="contact-ring" style={{ left: p.x, top: p.y }}>
          {p.id}
        </span>
      ))}
      <div className="logs">
        <div>
          <b>触点 · pointerId 与页面坐标</b>
          {active.length ? (
            active.map((p) => <div key={p.id}>{info(p)}</div>)
          ) : (
            <p>请在测试区触摸。鼠标、笔不计入触摸点。</p>
          )}
        </div>
        <div>
          <b>接收顺序 · 最新在前</b>
          {lab.events.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      </div>
      <p>
        测试题选 D 得分，其他键只用掉本人的机会。点「重新开放」再试一题。勾号仅表示按键收到触摸，
        题目结束后也可检查全部 16 键。依次试 1～4 人、多指同区、连触、区外滑入和提前长按。
        只统计测试区内的触点，坐标单位为 CSS 像素。浏览器声明值不代表实机通过。
      </p>
    </div>
  )
}
