import { ArrowRight, Pointer, Hand, Timer, Trophy, Package, Ship, MapPin } from 'lucide-react'
import { rank, left } from './game'
import { Mascot, names, playerStyle, Primary, Stars, type Props } from './ui'
import { short } from './stock'

function Wordmark() {
  return (
    <svg className="wordmark" role="img" aria-label="VIETNAM QUEST" viewBox="0 0 800 354">
      <defs>
        <path id="arc" d="M 36 176 Q400 106 764 176" />
        <path id="arc2" d="M 104 301 Q400 282 696 301" />
        <g id="title1">
          <text
            letterSpacing="5"
            fontSize="141"
            textAnchor="middle"
            textLength="705"
            lengthAdjust="spacingAndGlyphs"
          >
            <textPath href="#arc" startOffset="50%">
              VIETNAM
            </textPath>
          </text>
        </g>
        <g id="title2">
          <text
            letterSpacing="5"
            fontSize="172"
            textAnchor="middle"
            textLength="557"
            lengthAdjust="spacingAndGlyphs"
          >
            <textPath href="#arc2" startOffset="50%">
              QUEST
            </textPath>
          </text>
        </g>
        <g id="spark">
          <path fill="#b83321" d="M0 -36 9 -12 35 -10 15 6 21 32 0 18 -21 32 -15 6 -35 -10 -9 -12Z" />
          <path
            fill="#235441"
            d="M-42 -20 -85 -33 -82 -24 -42 -16M-43 -6 -98 -12 -94 -3 -43 -2M-44 6 -80 9 -83 19 -44 10"
          />
        </g>
      </defs>
      {[1, 2].map((i) => (
        <g key={i} strokeLinejoin="round" paintOrder="stroke fill">
          <use href={'#title' + i} y="13" stroke="#fff1c9" strokeWidth="15" fill="#fff1c9" />
          {[12, 9, 6, 3].map((y) => (
            <use
              key={y}
              href={'#title' + i}
              y={y}
              stroke={i === 1 ? '#103931' : '#782919'}
              strokeWidth="5"
              fill={i === 1 ? '#103931' : '#782919'}
            />
          ))}
          <use
            href={'#title' + i}
            stroke="#ffefbe"
            strokeWidth="9"
            fill={i === 1 ? '#185642' : '#c33823'}
          />
        </g>
      ))}
      <use href="#spark" transform="translate(84 250) rotate(-10) scale(.63 .72)" />
      <use href="#spark" transform="translate(716 250) rotate(10) scale(-.63 .72)" />
    </svg>
  )
}
export function Home({ app }: Props) {
  const i = app.attract
  if (i > 0) {
    const [label, title, line, pose] = [
      [],
      ['VỊNH HẠ LONG', '下龙湾', '越南东北部的海湾，群岛从碧水中拔地而起。', 'wave'],
      ['HỘI AN', '会安古城', '这里曾是繁忙的商港，丝绸灯笼点亮了古城的夜晚。', 'host'],
      ['XIN CHÀO', '欢迎来到越南奇旅', '戴上斗笠，跟我一起去湄公河水上市集！', 'boat'],
      ['VIETNAM QUEST', '准备抢答', '轻触抢答区，松手后选答案。全员都有货运任务！', 'flag'],
    ][i]
    return (
      <section className="attract">
        <div className="paper">
          <small>{label}</small>
          <h1>{title}</h1>
          <p>{line}</p>
          <b>轻触画面返回</b>
        </div>
        <Mascot pose={pose} />
      </section>
    )
  }
  return (
    <section className="home">
      <div className="identity">
        <div className="script">Hành trình Việt Nam</div>
        <Wordmark />
        <h1>
          <span>越南奇旅</span>
        </h1>
      </div>
      <div className="start">
        <Primary onClick={app.setup}>开始竞赛</Primary>
      </div>
      <div className="guide">
        <Mascot />
      </div>
    </section>
  )
}
export function Rules({ app }: Props) {
  const c = app.game.config
  return (
    <section className="stage rules">
      <div className="paper register">
        <small>HỘI AN &nbsp; / &nbsp; THỂ LỆ</small>
        <h1>竞赛规则</h1>
        <div className="rulelist">
          {[
            [
              Timer,
              '共 ' + c.count + ' 题 · 抢答 ' + c.seconds + ' 秒 · 作答 ' + c.answerSeconds + ' 秒',
              '听音题先听完。每题从开放起最多 ' + c.totalSeconds + ' 秒。',
            ],
            [
              Pointer,
              c.manual ? '由工作人员指定抢答者' : '轻触自己的抢答区',
              c.manual
                ? '等待工作人员指定，看到自己的编号再作答。'
                : '先松手，开放后再触摸。最先被识别的人先答。',
            ],
            [Hand, '松手后，自己轻触答案', '答错或超时不扣分，本题换其他人抢答。'],
            [Trophy, '答对 +' + c.points + ' 分', '按积分排名，允许并列。全员都能领取货运任务。'],
          ].map(([I, t, d]) => {
            const Symbol = I as typeof Hand
            return (
              <div key={String(t)}>
                <Symbol />
                <div>
                  <b>{String(t)}</b>
                  <p>{String(d)}</p>
                </div>
              </div>
            )
          })}
        </div>
        <Primary disabled={!app.loaded} onClick={app.start}>
          {app.loaded ? '准备开赛' : '正在检查本地资源…'}
        </Primary>
      </div>
      <Mascot pose="host" className="side" />
    </section>
  )
}
export function Countdown({ app }: Props) {
  const s = Math.max(1, Math.ceil(left(app.game, performance.now()) / 1000))
  return (
    <section className="count">
      <Mascot pose="flag" />
      {/* Track fingers resting over the future stations while preserving the full-screen countdown. */}
      <div className="arming" aria-hidden="true">
        <div className="stations">
          {names.slice(0, app.game.config.players).map((name, i) => (
            <span key={name} data-zone="pad" data-slot={i} />
          ))}
        </div>
      </div>
      <div>
        <Stars />
        <strong key={s}>{s}</strong>
        <h2>松开手指，准备抢答</h2>
      </div>
    </section>
  )
}
export function Result({ app }: Props) {
  const g = app.game,
    players = rank(g),
    winners = players.filter((p) => p.champ)
  return (
    <section className="result stage">
      <div className="paper certificate">
        <Stars />
        <small>HỘI AN &nbsp; / &nbsp; KẾT QUẢ</small>
        <h1>{!winners.length ? '全员完成探索' : winners.length > 1 ? '并列冠军' : '本轮冠军'}</h1>
        {winners.length > 0 && <h2>{winners.map((p) => names[p.i]).join(' · ')}</h2>}
        <div className="ranks">
          {players.map((p) => (
            <div key={p.i} style={playerStyle(p.i)} className={p.champ ? 'champ' : ''}>
              <strong>{p.champ ? <Trophy /> : p.rank}</strong>
              <b>{names[p.i]}</b>
              <span>{p.champ ? '湄公河船长' : '湄公河货运商人'}</span>
              <span>答对 {p.score / g.config.points} 题</span>
              <b>{p.score} 分</b>
            </div>
          ))}
        </div>
        <Primary onClick={() => app.send({ type: 'MISSION' })}>领取货运任务</Primary>
        <p>{Math.ceil(left(g, performance.now()) / 1000)} 秒后全员前往湄公河</p>
      </div>
      <Mascot className="side" pose={winners.length ? 'cup' : 'right'} />
      <div className="confetti">
        {Array.from({ length: 32 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 37) % 100) + '%',
              animationDelay: (i % 7) * 0.14 + 's',
              background: ['#f9be45', '#e25535', '#fef3c8'][i % 3],
            }}
          />
        ))}
      </div>
    </section>
  )
}
export function Mission({ app }: Props) {
  const { game: g, records: r } = app,
    t = r.ledger.balance.tickets[g.id]
  if (!t)
    return (
      <section className="stage">
        <div className="paper dialog">
          <h2>正在核对本轮委托</h2>
          <button onClick={() => app.retry()}>重新读取</button>
        </div>
      </section>
    )
  const made = t.quantity - t.released,
    loop = t.players - made
  const group = (from: number, to: number) =>
    to - from === 1
      ? names[from]
      : '玩家' +
        names
          .slice(from, to)
          .map((n) => n.at(-1))
          .join('、')
  return (
    <section className="stage mission">
      <div className="paper waybill">
        <div className="post">
          <Ship /> MEKONG EXPRESS <b>NO. {short(g.id)}</b>
        </div>
        <div className="billtitle">
          <div>
            <h1>湄公河货运委托书</h1>
            <small>PHIẾU VẬN CHUYỂN</small>
          </div>
          <div className="seal">
            <Stars />
            高一18班<em>VIỆT NAM</em>
          </div>
        </div>
        <div className="route">
          <MapPin />
          湄公河水上市集 <span />
          <ArrowRight />
          西贡纪念邮局
        </div>
        <p>
          本轮全体玩家 · 气球每人 1 个 · <b>{made ? (loop ? '混合货运' : '生产货运') : '循环货运'}</b>
        </p>
        <ol>
          <li>前往湄公河气球工坊，戴好越南斗笠。</li>
          {!!made && (
            <li>
              <b>{loop ? group(0, made) + ' · ' : ''}生产</b>　用打气筒充气，交工作人员验收封口。
            </li>
          )}
          {!!loop && (
            <li>
              <b>{made ? group(made, t.players) + ' · ' : ''}循环</b>　领取已充气的游戏专用气球。
            </li>
          )}
          <li>用竹篮或托盘沿指定航道运送，安全交付{loop ? '并归还道具' : ''}。</li>
        </ol>
        <div className="reward">
          <Package />
          领取高一18班越南旅行纪念印章
        </div>
      </div>
      <div className="issuer">
        <Mascot pose="letter" />
        <Primary onClick={() => app.reset(true)}>下一批游客</Primary>
        <button className="back" onClick={() => app.reset()}>
          返回首页
        </button>
      </div>
    </section>
  )
}
