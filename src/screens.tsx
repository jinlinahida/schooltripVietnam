import { ArrowRight, Pointer, Hand, Timer, Trophy, Fish, Ship, MapPin, Stamp } from 'lucide-react'
import { rank, left } from './game'
import { Mascot, names, playerStyle, Primary, Stars, type Props } from './ui'
import { Stations } from './arena'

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
      ['XIN CHÀO', '欢迎来到越南奇旅', '答完题，跟我去现场的湄公河投掷斗笠捕鱼吧！', 'boat'],
      [
        'VIETNAM QUEST',
        '一起答题',
        '看题后直接按自己控制台的字母。每人每题一次，最先答对得分！',
        'flag',
      ],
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
  const seconds = Math.ceil(left(app.game, performance.now()) / 1000)
  return (
    <section className="stage rules">
      <div className="paper register">
        <small>HỘI AN &nbsp; / &nbsp; THỂ LỆ</small>
        <h1>竞赛规则</h1>
        <div className="rulelist">
          {[
            [
              Timer,
              '共 ' + c.count + ' 题 · 每题 ' + c.seconds + ' 秒',
              '所有玩家同时阅读题目。听音题先听完，倒计时开始后再按。',
            ],
            [
              Pointer,
              '在自己的答题区域直接选择 A、B、C 或 D',
              '对照上方选项，轻触下方自己的字母键。判断题只选 A 或 B。',
            ],
            [Hand, '每人每题只有一次机会', '答错不扣分，等待下一题。其他玩家可以继续作答。'],
            [
              Trophy,
              '最先答对 +' + c.points + ' 分',
              '按积分排名，允许并列。赛后全员参加现场捕鱼挑战。',
            ],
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
        {app.game.deadline ? (
          <div className="auto-start" role="status">
            {seconds ? seconds + ' 秒后自动开赛' : '正在准备题目…'}
          </div>
        ) : (
          <Primary disabled={!app.loaded} onClick={app.start}>
            {app.loaded ? '准备开赛' : '正在检查本地资源…'}
          </Primary>
        )}
      </div>
      <Mascot pose="host" className="side" />
    </section>
  )
}
export function Countdown({ app }: Props) {
  const s = Math.max(1, Math.ceil(left(app.game, performance.now()) / 1000))
  return (
    <section className="countdown">
      <div className="count">
        <Mascot pose="flag" />
        <div>
          <Stars />
          <strong key={s}>{s}</strong>
          <h2>松开手指，准备在自己的控制台选答案</h2>
        </div>
      </div>
      <Stations app={app} />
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
              <span>{p.champ ? '湄公河船长' : '湄公河探险家'}</span>
              <span>答对 {p.score / g.config.points} 题</span>
              <b>{p.score} 分</b>
            </div>
          ))}
        </div>
        <Primary onClick={() => app.send({ type: 'MISSION' })}>领取捕鱼任务</Primary>
        <p>{Math.ceil(left(g, performance.now()) / 1000)} 秒后显示捕鱼任务</p>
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
  return (
    <section className="stage mission">
      <div className="paper journey-card">
        <div className="travel-label">
          <Ship /> MEKONG JOURNEY <b>FISHING QUEST</b>
        </div>
        <div className="journey-title">
          <div>
            <h1>湄公河捕鱼挑战</h1>
            <small>A LITTLE ADVENTURE ON THE MEKONG</small>
          </div>
          <div className="seal">
            <Stars />
            高一18班<em>VIỆT NAM</em>
          </div>
        </div>
        <div className="route">
          <MapPin />
          “湄公河” <span />
          <Fish />
          斗笠捕鱼
          <ArrowRight />
          盖章
        </div>
        <p className="journey-intro">答题结束，旅程继续！到现场的“湄公河”试试捕鱼的本领。</p>
        <div className="journey-body">
          <ol>
            <li>全体玩家前往现场的“湄公河”。</li>
            <li>投掷斗笠捕鱼，完成这项现场挑战。</li>
            <li>完成捕鱼后盖章，留下旅行纪念。</li>
          </ol>
          <svg className="fishing-art" viewBox="0 0 260 180" aria-hidden="true">
            <rect x="3" y="3" width="254" height="174" rx="17" fill="#e4eee0" />
            <path
              d="M20 129 Q42 119 64 129 T108 129 T152 129 T196 129 T240 129 M20 148 Q42 138 64 148 T108 148 T152 148 T196 148 T240 148"
              fill="none"
              stroke="#5d9c8a"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M115 119 Q140 96 168 117 Q140 139 115 119 L100 130 L102 110 Z"
              fill="#e8ad55"
              stroke="#a25a33"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <circle cx="155" cy="116" r="2.5" fill="#633d29" />
            <path
              d="M29 53 Q83 16 143 31"
              fill="none"
              stroke="#b35b43"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="3 8"
            />
            <g transform="translate(140 24) rotate(14 43 36)">
              <path
                d="M7 55 L43 5 L79 55 Z"
                fill="#e9be72"
                stroke="#885a39"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <path d="M19 42 Q43 48 67 42 M43 6 L43 55" fill="none" stroke="#bd8b54" strokeWidth="2" />
              <ellipse cx="43" cy="55" rx="39" ry="9" fill="#f3d494" stroke="#885a39" strokeWidth="3" />
            </g>
          </svg>
        </div>
        <div className="reward">
          <Stamp />
          捕鱼后盖章 · 高一18班越南旅行纪念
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
