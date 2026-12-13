import { useState, useRef, useEffect, type PointerEvent as ReactPointer } from 'react'
import { TouchGate, contact, capture, type Contact } from './touch'
import { names, playerStyle, instantControl } from './ui'

const source = (p: Contact) =>
  p.zone === 'pad' ? names[p.index] : p.zone === 'option' ? '模拟答案' : '区外'
const info = (p: Contact) => p.kind + ' #' + p.id + '　' + source(p) + '　(' + p.x + ', ' + p.y + ')'
class Probe {
  gate = new TouchGate()
  peak = 0
  sequence = 0
  events: string[] = []
  open = true
  winner: number | null = null
  verdict = ''
  get touches() {
    return [...this.gate.active.values()].filter((p) => p.kind === 'touch').length
  }
  log(e: string) {
    this.events = ['#' + ++this.sequence + '　' + e, ...this.events].slice(0, 60)
  }
  down(p: Contact) {
    const eligible = this.gate.begin(p, this.winner)
    this.peak = Math.max(this.peak, this.touches)
    let result = '忽略'
    if (p.zone === 'pad') {
      if (!this.open) result = '提前触摸'
      else if (this.winner !== null) result = '已锁定'
      else if (!eligible) result = '等待同区松手'
      else {
        this.winner = p.index
        result = '抢答成功'
      }
    }
    if (p.zone === 'option') {
      result = this.verdict === '已独立作答' ? '已锁定' : eligible ? '已独立作答' : '未提交'
      if (result !== '已锁定') this.verdict = result
    }
    this.log('pointerdown　' + info(p) + '　' + result)
  }
  reopen(open: boolean) {
    this.open = open
    this.winner = null
    this.verdict = ''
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
            {!lab.open ? '尚未开放' : lab.winner === null ? '等待抢答' : '已锁定 · ' + names[lab.winner]}
          </strong>
          <span>区外滑入起点</span>
          <button data-zone="option" data-slot="0">
            模拟答案 {lab.verdict}
          </button>
        </div>
        <div className="lab-pads">
          {names.map((n, i) => (
            <button
              key={i}
              data-zone="pad"
              data-slot={i}
              style={playerStyle(i)}
              className={lab.gate.held(i) ? 'contact' : ''}
            >
              <b>{n}</b>
              <span>
                {active
                  .filter((p) => p.zone === 'pad' && p.index === i)
                  .map((p) => '#' + p.id)
                  .join(' ') || '触摸测试'}
              </span>
            </button>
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
        只统计测试区内的接触，坐标单位为 CSS 像素。声明值不代表实机通过。请依次用 1～4
        人、多指同区和快速连触测试，再试区外滑入、抢答滑向答案。按「暂不开放」后长按，再用另一指点「重新开放」，检查旧触点必须松开重按。故障时可在比赛设置启用人工指定。
      </p>
    </div>
  )
}
