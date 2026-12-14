import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LockKeyhole, Delete } from 'lucide-react'
import { Modal } from './ui'
import { checkPin, maxFailures, pinLength, readPin, setPin } from './staffPin'

interface PasswordProps {
  changing?: boolean
  cancel: () => void
  success: () => void
}

export function PasswordDialog({ changing = false, cancel, success }: PasswordProps) {
  const [record, setRecord] = useState(readPin)
  const [step, setStep] = useState<'verify' | 'new' | 'confirm'>(record === null ? 'new' : 'verify')
  const [digits, setDigits] = useState('')
  const [first, setFirst] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [])

  const [now, setNow] = useState(Date.now)
  const until = record && record !== 'invalid' ? record.lockedUntil : 0
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!until) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= until) clearInterval(timer)
    }, 250)
    return () => clearInterval(timer)
  }, [until])
  const unavailable = record === 'invalid' || (changing && record === null) || !crypto.subtle
  const disabled = unavailable || busy || seconds > 0
  const heading =
    step === 'confirm'
      ? '再次输入新密码'
      : step === 'new'
        ? changing
          ? '设置新密码'
          : '首次设置管理密码'
        : changing
          ? '验证当前密码'
          : '输入管理密码'
  const hint = unavailable
    ? '无法读取密码或浏览器不支持验证，请联系设备管理员'
    : seconds
      ? '错误次数过多，请在 ' + seconds + ' 秒后重试'
      : busy
        ? '正在处理，请稍候'
        : message ||
          (step === 'confirm'
            ? '请再输入一次，确认无误后保存'
            : step === 'new'
              ? '请设置 6 位数字密码，仅保存在本机浏览器'
              : '请使用下方数字键输入 6 位密码')

  async function submit() {
    if (disabled || pending.current || digits.length !== pinLength) return
    setMessage('')
    setDigits('')
    if (step === 'new') {
      setFirst(digits)
      setStep('confirm')
      return
    }
    if (step === 'confirm' && first !== digits) {
      setFirst('')
      setStep('new')
      setMessage('两次密码不一致，请重新设置')
      return
    }
    const job = new AbortController()
    pending.current = job
    setBusy(true)
    try {
      if (step === 'verify' && record) {
        const { matched, next } = await checkPin(digits, record, job.signal)
        setRecord(next)
        setNow(Date.now())
        if (!matched) {
          if (!next.lockedUntil)
            setMessage('密码错误，还可尝试 ' + (maxFailures - next.failures) + ' 次')
          return
        }
        if (changing) {
          setStep('new')
          return
        }
      } else if (step === 'confirm') {
        await setPin(digits, record, job.signal)
      } else return
      success()
    } catch {
      if (!job.signal.aborted) setMessage('验证或保存失败，请检查本机存储后重试')
    } finally {
      pending.current = null
      if (!job.signal.aborted) setBusy(false)
    }
  }

  return (
    <Modal>
      <div className="staff-pin">
        <div className="pin-label">
          <LockKeyhole /> 工作人员管理
        </div>
        <h2>{heading}</h2>
        <p role="status" className={message || seconds || unavailable ? 'problem' : ''}>
          {hint}
        </p>
        <div className="pin-dots" role="img" aria-label={'已输入 ' + digits.length + ' 位'}>
          {Array.from({ length: pinLength }, (_, i) => (
            <i key={i} className={i < digits.length ? 'filled' : ''} />
          ))}
        </div>
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '清除', '0', '退格'].map((key) => (
            <button
              key={key}
              disabled={disabled}
              aria-label={key}
              onClick={() => {
                setMessage('')
                setDigits((d) =>
                  key === '清除' ? '' : key === '退格' ? d.slice(0, -1) : (d + key).slice(0, pinLength),
                )
              }}
            >
              {key === '退格' ? <Delete /> : key}
            </button>
          ))}
        </div>
        <div className="pin-actions">
          <button onClick={cancel}>取消</button>
          <button disabled={disabled || digits.length !== pinLength} onClick={submit}>
            {step === 'confirm' ? '保存密码' : step === 'verify' && !changing ? '进入管理' : '下一步'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
