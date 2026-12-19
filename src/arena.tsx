import { useMemo } from 'react'
import { Check, X, Play, ArrowRight, AudioLines, Flag, Users } from 'lucide-react'
import { left, readyToStart, playerState } from './game'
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

const practiceKeys = Array.from('ABCD', (id) => ({ id }))

function stationLabel(app: Props['app'], playerId: number) {
  const { game: g, gate } = app
  if (g.phase === 'PLAYER_SETUP') return g.ready.includes(playerId) ? '已就绪' : '按任意键准备'
  const state = playerState(g, playerId)
  if (state === 'INCORRECT') return '本题答错'
  if (state === 'CORRECT') return '回答正确'
  if (g.phase === 'ANSWER_REVEAL') return '本题结束'
  if (gate.held(playerId)) return '请松手'
  return state === 'READY' ? '请作答' : '请稍候'
}

export function Stations({ app }: Props) {
  const { game: g, gate } = app
  const setup = g.phase === 'PLAYER_SETUP'
  const q = g.phase === 'COUNTDOWN' ? undefined : g.deck[g.index]
  const options = q?.options ?? practiceKeys
  return (
    <div className="stations" aria-label={setup ? '玩家站位' : '独立答题控制台'}>
      {names.slice(0, g.config.players).map((name, playerId) => {
        const state = playerState(g, playerId)
        const prepared = setup && g.ready.includes(playerId)
        const held = gate.held(playerId)
        const enabled = setup ? !prepared : state === 'READY' && !held
        const choice = g.answers.find((a) => a.playerId === playerId)?.optionId
        const won = state === 'CORRECT'
        return (
          <section
            key={playerId}
            style={playerStyle(playerId)}
            aria-label={name + '控制台'}
            data-state={state}
            className={'station' + (won ? ' winner' : prepared ? ' prepared' : '')}
          >
            <div className="station-head">
              <b>{name}</b>
              <span className="station-status">
                {stationLabel(app, playerId)}
                {won && <em>+{g.config.points}</em>}
              </span>
              {setup ? (
                <span>{prepared ? <Check /> : '0' + (playerId + 1)}</span>
              ) : (
                <strong>{g.scores[playerId]} 分</strong>
              )}
            </div>
            <div className="answer-keys">
              {options.map(({ id }, i) => {
                const letter = 'ABCD'[i]
                const selected = id === choice
                return (
                  <button
                    key={i}
                    data-zone={setup ? 'ready' : 'answer'}
                    data-player-id={playerId}
                    data-option-id={id}
                    data-question-id={q?.id}
                    aria-label={name + ' ' + letter}
                    aria-disabled={!enabled}
                    className={
                      (selected ? 'selected' : '') +
                      ((setup || selected) && gate.held(playerId, id) ? ' pressing' : '')
                    }
                  >
                    {letter}
                    {selected && (won ? <Check /> : <X />)}
                  </button>
                )
              })}
            </div>
          </section>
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
            : '各按自己的字母键，全员就绪后自动开赛'}
        <span>
          {g.ready.length} / {c.players} 就绪
        </span>
      </div>
      <Stations app={app} />
    </section>
  )
}
export function Quiz({ app }: Props) {
  const g = app.game,
    c = g.config,
    p = g.phase,
    q = g.deck[g.index]
  const intro = p === 'QUESTION_INTRO',
    reveal = p === 'ANSWER_REVEAL'
  const delay = useMemo(
    () => left(g, performance.now()) - c.seconds * 1000,
    [g.deadline, g.paused, c.seconds],
  )
  const seconds = intro ? c.seconds : Math.ceil(left(g, performance.now()) / 1000)
  const answer = q.options.findIndex((o) => o.id === q.correctOptionId)
  const winnerId = g.winners[g.index]
  const winner = typeof winnerId === 'number' ? names[winnerId] : ''
  const title = intro
    ? q.type === 'audio'
      ? '请听发音'
      : '请看题'
    : reveal
      ? winner
        ? winner + ' 答对了！'
        : '答案揭晓'
      : g.answers.length
        ? '继续作答'
        : '开始答题'
  const hint = intro
    ? '松开手指，等待开放'
    : g.answers.length
      ? '还有 ' + (c.players - g.answers.length) + ' 人可以作答，最先答对得分'
      : '在自己的控制台直接选答案，每人一次，最先答对得分'
  return (
    <section className="arena">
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
          <span>{reveal ? '正确答案' : intro ? '准备答题' : '公共倒计时'}</span>
          <strong className={'clock ' + (!intro && !reveal && seconds <= 3 ? 'urgent' : '')}>
            {reveal ? 'ABCD'[answer] : intro && q.type === 'audio' ? <AudioLines /> : seconds}
          </strong>
        </div>
        <ol className="options" aria-label="公共答案展示">
          {q.options.map((o, i) => (
            <li
              key={o.id}
              className={
                (reveal && i === answer ? 'solution ' : '') +
                (o.text.length > 20 ? 'verylong' : o.text.length > 11 ? 'long' : '')
              }
            >
              <b>{'ABCD'[i]}</b>
              <span>{o.text}</span>
              {reveal && i === answer && <Check />}
            </li>
          ))}
        </ol>
        {!reveal && !intro && (
          <div
            key={g.deadline}
            className="timebar drain"
            style={{
              transform: 'scaleX(' + left(g, performance.now()) / (c.seconds * 1000) + ')',
              animationDuration: c.seconds + 's',
              animationDelay: delay + 'ms',
              animationPlayState: g.paused ? 'paused' : 'running',
            }}
          />
        )}
      </div>
      <div className={'signal ' + (reveal ? 'summary-signal' : '')}>
        <Mascot pose={winner ? 'right' : g.answers.length ? 'wrong' : 'host'} />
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
      <Stations app={app} />
    </section>
  )
}

export function StaffPanel({ app }: Props) {
  const g = app.game,
    canEnd = ['QUESTION_INTRO', 'ANSWERING_OPEN'].includes(g.phase)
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
