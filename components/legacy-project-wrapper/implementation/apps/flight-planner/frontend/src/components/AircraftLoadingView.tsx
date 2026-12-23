import { useId } from 'react'
import type { LiveContext, LiveRow } from '../services/weightBalanceLive'
export const liveNumber = (n: number | null | undefined, digits = 1) =>
  typeof n === 'number' && Number.isFinite(n)
    ? n.toLocaleString(undefined, { maximumFractionDigits: digits })
    : '—'
export default function AircraftLoadingView({
  context,
  rows,
  masses,
  active,
  onSelect,
}: {
  context: LiveContext
  rows: LiveRow[]
  masses: Record<string, number>
  active: string | null
  onSelect: (id: string) => void
}) {
  const id = useId().replace(/:/g, '')
  const name = (
    context.configuration.data.name +
    ' ' +
    (context.tail.data.name || '')
  ).toLowerCase()
  const layout = /decathlon|8kcab/.test(name)
    ? 'tandem'
    : /tiger|aa.?5/.test(name)
      ? 'side-by-side'
      : 'generic'
  const seats = rows
    .filter((r) => r.kind === 'seat')
    .sort(
      (a, b) =>
        (a.arm ?? 0) - (b.arm ?? 0) || (a.role === 'pilot' ? -1 : b.role === 'pilot' ? 1 : 0),
    )
  const bags = rows.filter((r) => r.kind === 'baggage' || r.kind === 'equipment'),
    fuel = rows.filter((r) => r.kind === 'fuel')
  const position = (index: number) =>
    layout === 'side-by-side'
      ? { x: 244 + (index % 2) * 50, y: 142 + Math.floor(index / 2) * 52 }
      : layout === 'tandem'
        ? { x: 269, y: 130 + index * 55 }
        : { x: 244 + (index % 2) * 50, y: 106 + Math.floor(index / 2) * 47 }
  const activate = (event: React.KeyboardEvent<SVGGElement>, key: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(key)
    }
  }
  return (
    <section className="wb-live-aircraft" aria-labelledby={id + 'title'}>
      <header>
        <div>
          <span className="wb-live-eyebrow">AIRCRAFT & CABIN</span>
          <h3 id={id + 'title'}>See your load take shape</h3>
        </div>
        <span className="wb-live-chip">
          {layout === 'generic'
            ? 'Generic station layout'
            : layout === 'tandem'
              ? 'Tandem cabin'
              : 'Side-by-side cabin'}
        </span>
      </header>
      <svg
        viewBox="0 0 560 365"
        role="img"
        aria-labelledby={id + 'svg-title'}
        aria-describedby={id + 'svg-desc'}
      >
        <title id={id + 'svg-title'}>{context.tail.data.registration} aircraft loading</title>
        <desc id={id + 'svg-desc'}>
          Nose at top. Teal seats are occupied; gray seats are empty; amber indicates an unknown
          weight. Select a station to edit its load. Schematic only, not to scale or seating
          authority.
        </desc>
        <defs>
          <linearGradient id={id + 'metal'} x1="0" x2="1">
            <stop stopColor="#c8d6dc" />
            <stop offset=".4" stopColor="#fff" />
            <stop offset=".6" stopColor="#f5fafb" />
            <stop offset="1" stopColor="#b8cbd2" />
          </linearGradient>
          <linearGradient id={id + 'glass'} x2="0.5" y2="1">
            <stop stopColor="#254a5c" />
            <stop offset="1" stopColor="#8eb8c4" stopOpacity=".65" />
          </linearGradient>
          <radialGradient id={id + 'wash'}>
            <stop stopColor="#d5e9e6" stopOpacity=".7" />
            <stop offset="1" stopColor="#f8fbfa" stopOpacity="0" />
          </radialGradient>
          <filter id={id + 'shadow'} x="-40%" y="-40%" width="180%" height="190%">
            <feDropShadow dx="0" dy="9" stdDeviation="7" floodColor="#164b50" floodOpacity=".18" />
          </filter>
        </defs>
        <ellipse cx="280" cy="185" rx="243" ry="175" fill={'url(#' + id + 'wash)'} />
        <g className="wb-live-airframe" filter={'url(#' + id + 'shadow)'}>
          <path
            d={
              layout === 'tandem'
                ? 'M255 134 L60 149 Q45 150 45 163 L45 193 Q45 199 60 198 L259 179 L301 179 L500 198 Q515 199 515 193 L515 163 Q515 150 500 149 L305 134Z'
                : 'M254 148 L61 156 Q46 157 44 171 L44 193 Q45 201 58 199 L258 188 L302 188 L502 199 Q515 201 516 193 L516 171 Q514 157 499 156 L306 148Z'
            }
            fill={'url(#' + id + 'metal)'}
            stroke="#a7bbc4"
          />
          <path
            d="M72 157 L72 199 M488 157 L488 199 M113 160 L113 196 M447 160 L447 196"
            fill="none"
            stroke="#c1d0d6"
          />
          <path
            d="M53 176 L240 166 L240 178 L53 190Z M320 166 L507 176 L507 190 L320 178Z"
            fill="#16887f"
          />
          <path
            d="M272 282 L200 308 Q190 313 193 326 L275 318 L285 318 L367 326 Q370 313 360 308 L288 282Z"
            fill={'url(#' + id + 'metal)'}
            stroke="#a7bbc4"
          />
          <path
            d="M203 313 L267 298 L269 309 L203 321Z M293 298 L357 313 L357 321 L291 309Z"
            fill="#16887f"
          />
          <path
            d="M280 44 C262 44 250 78 245 107 C239 143 240 209 254 246 L273 314 Q280 339 287 314 L306 246 C320 209 321 143 315 107 C310 78 298 44 280 44Z"
            fill={'url(#' + id + 'metal)'}
            stroke="#9bb4bf"
            strokeWidth="1.4"
          />
          <path
            d="M248 137 Q280 123 312 137 L309 212 Q280 236 251 212Z"
            fill="#d2e3e7"
            stroke="#b1c8d1"
          />
          <path
            d="M253 105 Q280 79 307 105 L311 129 Q280 116 249 129Z"
            fill={'url(#' + id + 'glass)'}
            stroke="#829eac"
          />
          <path d="M257 106 Q271 95 279 97 L272 119 L253 122Z" fill="#fff" opacity=".35" />
          <path
            d="M251 230 L275 307 M309 230 L285 307"
            stroke="#16887f"
            strokeWidth="4"
            fill="none"
          />
          <path d="M280 289 L280 335" stroke="#7b9eac" strokeWidth="3" />
          <ellipse cx="280" cy="41" rx="49" ry="4" fill="#345260" />
          <ellipse cx="280" cy="41" rx="7" ry="8" fill="#cbd8de" stroke="#7b9eac" />
          {layout === 'tandem' && (
            <path d="M245 221 L100 194 M315 221 L460 194" stroke="#839da8" strokeWidth="2" />
          )}
        </g>
        {seats.map((seat, i) => {
          const p = position(i),
            n = masses[seat.id],
            occupied = n > 0,
            unknown = !Number.isFinite(n)
          return (
            <g
              key={seat.id}
              role="button"
              tabIndex={0}
              aria-label={`${seat.name}: ${unknown ? 'weight needed' : liveNumber(n) + ' pounds'}. Edit load`}
              aria-pressed={active === seat.id}
              className="wb-live-svg-station"
              onClick={() => onSelect(seat.id)}
              onKeyDown={(e) => activate(e, seat.id)}
            >
              <title>
                {seat.name}: {unknown ? 'enter weight' : liveNumber(n) + ' lb'}
              </title>
              <rect
                x={p.x - 5}
                y={p.y - 9}
                width="32"
                height="42"
                rx="9"
                fill={unknown ? '#fff0d6' : occupied ? '#d6f4e9' : '#edf2f4'}
                stroke={active === seat.id ? '#dc9b2f' : occupied ? '#198c80' : '#9bb3be'}
                strokeWidth={active === seat.id ? 3 : 1.3}
              />
              <circle
                cx={p.x + 11}
                cy={p.y + 2}
                r="6"
                fill={unknown ? '#c29649' : occupied ? '#087e73' : '#b5c9d1'}
              />
              <path
                d={`M${p.x + 2} ${p.y + 22} V${p.y + 17} Q${p.x + 2} ${p.y + 10} ${p.x + 11} ${p.y + 10} Q${p.x + 20} ${p.y + 10} ${p.x + 20} ${p.y + 17} V${p.y + 22}Z`}
                fill={unknown ? '#c29649' : occupied ? '#087e73' : '#b5c9d1'}
              />
              <text
                x={p.x < 270 ? 232 : 328}
                y={p.y + 5}
                textAnchor={p.x < 270 ? 'end' : 'start'}
                className="wb-live-seat-label"
              >
                {seat.name.length > 23 ? seat.name.slice(0, 22) + '…' : seat.name}
              </text>
              <text
                x={p.x < 270 ? 232 : 328}
                y={p.y + 21}
                textAnchor={p.x < 270 ? 'end' : 'start'}
                className="wb-live-seat-weight"
              >
                {unknown ? 'Enter weight' : liveNumber(n) + ' lb'}
              </text>
            </g>
          )
        })}
        {bags.map((bag, i) => (
          <g
            key={bag.id}
            role="button"
            tabIndex={0}
            className="wb-live-svg-station"
            aria-label={`${bag.name}: ${liveNumber(masses[bag.id])} pounds. Edit load`}
            onClick={() => onSelect(bag.id)}
            onKeyDown={(e) => activate(e, bag.id)}
          >
            <title>
              {bag.name}: {liveNumber(masses[bag.id])} lb
            </title>
            <rect
              x={267 + i * 5}
              y={258 + i * 5}
              width="23"
              height="17"
              rx="3"
              fill={masses[bag.id] > 0 ? '#cd9240' : '#e5e6df'}
              stroke={active === bag.id ? '#ac6413' : '#b39668'}
              strokeWidth="2"
            />
            <path d={`M${273 + i * 5} ${258 + i * 5} v-4 h11 v4`} fill="none" stroke="#a48454" />
          </g>
        ))}
        <text x="280" y="358" textAnchor="middle" className="wb-live-schematic-note">
          Illustrative geometry · use aircraft records for all limits and arms
        </text>
      </svg>
      <div className="wb-live-tanks">
        {fuel.map((t) => {
          const mass = masses[t.id],
            gallons = Number.isFinite(mass) && t.density > 0 ? mass / t.density : null
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelect(t.id)}
              aria-pressed={active === t.id}
            >
              <span>{t.name}</span>
              <strong>
                {liveNumber(gallons)} <small>US gal</small>
              </strong>
              <span className="wb-live-fuel-track">
                <span
                  style={{
                    width: `${t.maximum && Number.isFinite(mass) ? Math.min(100, (100 * mass) / t.maximum) : 0}%`,
                  }}
                />
              </span>
              <small>
                {t.maximum
                  ? liveNumber(t.maximum / t.density) + ' gal usable capacity'
                  : 'Capacity not supplied'}
              </small>
            </button>
          )
        })}
      </div>
    </section>
  )
}
