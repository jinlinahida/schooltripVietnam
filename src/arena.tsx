import { useMemo } from 'react'
import {
  Check,
  Hand,
  LockKeyhole,
  Pointer,
  Play,
  ArrowRight,
  AudioLines,
  Flag,
  Users,
  Timer,
} from 'lucide-react'
import { left, readyToStart, totalLeft } from './game'
import { type Props, Mascot, names, playerStyle, Primary, Modal } from './ui'

export const presets = [
  [3, '快速'],
  [5, '标准'],
  [8, '加长'],
] as const
export function Presets({ value, change }: { value: number; change: (v: number) => void }) {
  return (
    <div className="presets">
      {presets.map(([n, label]) => (
        <button key={n} aria-pressed={value === n} onClick={() => change(n)}>
          {label} {n} 题
        </button>
      ))}
    </div>
  )
}

function stationState(app: Props['app'], i: number, setup: boolean) {
  const { game: g, gate } = app
  if (setup)
    return g.ready.includes(i)
      ? { skin: 'ready', label: '已就绪', icon: Check }
      : { skin: 'eligible', label: '触摸准备', icon: Pointer }
  if (g.banned.includes(i)) return { skin: 'out', label: '本题禁答', icon: LockKeyhole }
  if (g.active === i) {
    if (g.phase === 'ANSWER_REVEAL') return { skin: 'winner', label: '回答正确', icon: Check }
    return gate.canAnswer(i)
      ? { skin: 'winner', label: '请作答', icon: Pointer }
      : { skin: 'winner', label: '请松手', icon: Hand }
  }
  if (g.phase === 'ANSWER_REVEAL') return { skin: 'waiting', label: '本题结束', icon: Timer }
  if (g.phase === 'ANSWERING') return { skin: 'waiting', label: '已锁定', icon: LockKeyhole }
  if (gate.held(i)) return { skin: 'waiting', label: '先松手', icon: Hand }
  if (g.phase === 'QUESTION_INTRO') return { skin: 'waiting', label: '请稍候', icon: Timer }
  if (g.config.manual) return { skin: 'waiting', label: '等待指定', icon: Timer }
  return { skin: 'eligible', label: '触摸抢答', icon: Pointer }
}

function Stations({ app, setup = false }: { app: Props['app']; setup?: boolean }) {
  const g = app.game
  return (
    <div className="stations" aria-label={setup ? '玩家站位' : '触摸抢答区'}>
      {names.slice(0, g.config.players).map((name, i) => {
        const { skin, label, icon: Symbol } = stationState(app, i, setup)
        return (
          <button
            key={i}
            style={playerStyle(i)}
            data-zone={setup ? 'ready' : 'pad'}
            data-slot={i}
            aria-label={name + ' ' + label}
            aria-disabled={skin !== 'eligible'}
            className={'station ' + skin + (app.gate.held(i) ? ' pressing' : '')}
          >
            <span className="station-head">
              <b>{name}</b>
              {setup ? <span>位置 0{i + 1}</span> : <span>{g.scores[i]} 分</span>}
            </span>
            <span className="strike">
              <Symbol strokeWidth={2.4} />
              {label}
            </span>
            {g.active === i && g.phase === 'ANSWER_REVEAL' && <em>+{g.config.points}</em>}
          </button>
        )
      })}
    </div>
  )
}
export function Setup({ app }: Props) {
  const g = app.game,
    c = g.config,
    ok = readyToStart(g)
  return (
    <section className="registration">
      <div className="registration-top">
        <div className="paper register">
          <small>HÀ NỘI　/　ĐĂNG KÝ</small>
          <h1>玩家登记</h1>
          <div className="pick">
            <b>
              <Users />
              参赛人数
            </b>
            <div className="choose">
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  aria-pressed={n === c.players}
                  onClick={() => app.send({ type: 'PLAYERS', n })}
                >
                  {n} 人竞赛
                </button>
              ))}
            </div>
          </div>
          <div className="pick">
            <b>
              <Flag />
              本轮 {c.count} 题
            </b>
            <Presets value={c.count} change={(n) => app.send({ type: 'PRESET', n })} />
          </div>
          <div className="actions">
            <button className="link" disabled={ok} onClick={() => app.send({ type: 'READY_ALL' })}>
              <Check />
              全员就绪
            </button>
            <button className="link" disabled={!ok || !app.loaded} onClick={app.start}>
              跳过规则，直接开赛
            </button>
            <Primary disabled={!ok} onClick={() => app.send({ type: 'RULES' })}>
              查看规则
            </Primary>
          </div>
        </div>
        <Mascot pose="stand" className="registrar" />
      </div>
      <div className="rollcall">
        {!app.loaded
          ? '正在检查本地题库与语音…'
          : ok
            ? '全员就绪，准备出发！'
            : '请站在自己的颜色前，触摸下方区域准备'}
        <span>
          {g.ready.length} / {c.players} 就绪
        </span>
      </div>
      <Stations app={app} setup />
    </section>
  )
}
export function Quiz({ app }: Props) {
  const g = app.game,
    c = g.config,
    p = g.phase,
    q = g.deck[g.index],
    active = g.active
  const intro = p === 'QUESTION_INTRO',
    reveal = p === 'ANSWER_REVEAL',
    busy = p === 'ANSWERING'
  const released = active !== null && app.gate.canAnswer(active)
  const now = performance.now(),
    budget = busy ? c.answerSeconds : c.seconds
  const delay = useMemo(() => left(g, performance.now()) - budget * 1000, [g.deadline, g.paused, budget])
  const seconds = intro ? Math.min(c.totalSeconds, c.seconds) : Math.ceil(left(g, now) / 1000)
  const answer = q.options.findIndex((o) => o.id === q.correctOptionId)
  const winner = active !== null ? names[active] : ''
  const outcome = g.failure
    ? names[g.banned.at(-1)!] + (g.failure === 'timeout' ? ' 作答超时' : ' 未答对')
    : ''
  const title = intro
    ? q.type === 'audio'
      ? '请听发音'
      : '请看题'
    : reveal
      ? winner
        ? winner + ' 答对了！'
        : '答案揭晓'
      : busy
        ? winner + (g.assigned ? ' 获得作答权' : ' 抢答成功！')
        : outcome || (c.manual ? '工作人员指定抢答者' : '开放抢答')
  const hint = intro
    ? '松开手指，等待开放'
    : busy
      ? released
        ? '请' + winner + '触摸答案'
        : '先松开手指，再轻触答案'
      : c.manual
        ? '点右上角「场控」选择玩家'
        : outcome
          ? '其他玩家请继续抢答'
          : '轻触下方自己的抢答区'
  return (
    <section
      className={'arena ' + (busy ? 'answering' : '')}
      style={active === null ? undefined : playerStyle(active)}
    >
      <div className="paper board" key={q.id}>
        <div className="question-copy">
          <div className="qid">
            <b>
              第 {g.index + 1} / {c.count} 题
            </b>
            <span>{q.category}</span>
            {q.type === 'audio' && <AudioLines />}
            <i>
              <u style={{ width: ((g.index + 1) * 100) / c.count + '%' }} />
            </i>
          </div>
          <div className="prompt">
            {q.image && (
              <img
                src={q.image}
                alt="识图题插画"
                onError={(e) => {
                  e.currentTarget.alt = '插画不可用，请场控跳过'
                }}
              />
            )}
            <h1 className={q.question.length > 48 ? 'verylong' : q.question.length > 32 ? 'long' : ''}>
              {q.question}
              {g.audioFailed && <small>{q.explanation.match(/^[^\u4e00-\u9fa5]+/)?.[0].trim()}</small>}
            </h1>
          </div>
        </div>
        <div className="dial">
          <span>{reveal ? '正确答案' : busy ? '作答时间' : '抢答时间'}</span>
          <strong className={'clock ' + (!intro && !reveal && seconds <= 3 ? 'urgent' : '')}>
            {reveal ? 'ABCD'[answer] : intro && q.type === 'audio' ? <AudioLines /> : seconds}
          </strong>
          <small>
            {reveal
              ? winner
                ? '+' + c.points + ' 分'
                : '本题结束'
              : intro
                ? '等待开放'
                : '总剩余 ' + Math.ceil(totalLeft(g, now) / 1000) + ' 秒'}
          </small>
        </div>
        {!reveal && !intro && (
          <div
            key={g.deadline}
            className="timebar drain"
            style={{
              transform: 'scaleX(' + left(g, now) / (budget * 1000) + ')',
              animationDuration: budget + 's',
              animationDelay: delay + 'ms',
              animationPlayState: g.paused ? 'paused' : 'running',
            }}
          />
        )}
      </div>
      <div className={'signal ' + (reveal ? 'summary-signal' : '')}>
        <Mascot pose={reveal && winner ? 'right' : g.failure ? 'wrong' : 'host'} />
        <div className="announce">
          <b>{title}</b>
          <span className={reveal && q.explanation.length > 40 ? 'verbose' : ''}>
            {reveal ? q.explanation : hint}
          </span>
        </div>
        {reveal && (
          <div className="reveal-tools">
            {q.audio && (
              <button
                aria-label="重听发音"
                onClick={() =>
                  app.audio.speak(q, (ok) => {
                    if (!ok) app.toast('无法重听，请检查语音音量和本地音频')
                  })
                }
              >
                <Play />
              </button>
            )}
            <button onClick={() => app.send({ type: 'HOLD' })}>
              {g.heldReveal ? '恢复计时' : '延长展示'}
            </button>
            <button onClick={() => app.send({ type: 'NEXT' })}>
              {g.index === c.count - 1 ? '查看排名' : '下一题'}
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
      <div className={'options ' + (q.options.length === 2 ? 'binary' : '')} aria-label="公共答案">
        {q.options.map((o, i) => (
          <button
            key={o.id}
            data-zone="option"
            data-slot={i}
            aria-disabled={!busy || !released}
            className={
              (reveal && i === answer ? 'solution ' : '') +
              (o.text.length > 20 ? 'verylong' : o.text.length > 11 ? 'long' : '')
            }
          >
            <b>{'ABCD'[i]}</b>
            <span>{o.text}</span>
            {reveal && i === answer && <Check />}
          </button>
        ))}
      </div>
      <Stations app={app} />
    </section>
  )
}

export function StaffPanel({ app }: Props) {
  const g = app.game,
    canPick = g.phase === 'BUZZER_OPEN',
    canEnd = ['QUESTION_INTRO', 'ANSWERING', 'BUZZER_OPEN'].includes(g.phase)
  if (app.finishing)
    return (
      <Modal>
        <h2>提前结束并结算？</h2>
        <p>只统计已揭晓的题目，所有玩家仍可领取任务。</p>
        <button
          onClick={() => {
            app.finishing = false
            app.update()
          }}
        >
          取消
        </button>
        <button onClick={app.finish}>确认结算</button>
      </Modal>
    )
  return (
    <Modal>
      <small>VIETNAM QUEST　/　场控</small>
      <h2>比赛已暂停</h2>
      <p>{app.loaded ? '请所有人松开手指，等待工作人员继续。' : '正在检查本地题库与语音…'}</p>
      {canPick && (
        <div className="assign">
          <b>手动指定抢答者</b>
          <div>
            {names.slice(0, g.config.players).map((name, i) => (
              <button
                key={name}
                style={playerStyle(i)}
                disabled={!app.loaded || g.banned.includes(i)}
                onClick={() => app.send({ type: 'ASSIGN', n: i })}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      <Primary disabled={!app.loaded} onClick={app.pause}>
        继续比赛
      </Primary>
      <div className="panel-actions">
        {canEnd && (
          <>
            <button disabled={!app.loaded} onClick={() => app.send({ type: 'END' })}>
              结束本题
            </button>
            <button disabled={!app.loaded} onClick={() => app.send({ type: 'SKIP' })}>
              跳过本题
            </button>
          </>
        )}
        {g.phase === 'ANSWER_REVEAL' && (
          <button disabled={!app.loaded} onClick={() => app.send({ type: 'NEXT' })}>
            {g.index === g.deck.length - 1 ? '查看排名' : '下一题'}
          </button>
        )}
        {g.phase !== 'FINAL_RESULT' && (
          <button
            onClick={() => {
              app.finishing = true
              app.update()
            }}
          >
            提前结算
          </button>
        )}
        <button onClick={app.manage}>工作人员管理</button>
        <button onClick={app.askReset}>重置比赛</button>
      </div>
    </Modal>
  )
}
