import { useId } from 'react'
import type { LivePreview } from '../services/weightBalanceLive'
import { liveNumber } from './AircraftLoadingView'
export default function LiveLoadingEnvelope({ preview }: { preview: LivePreview | null }) {
  const id = useId(),
    envelope = preview?.input.envelope || [],
    point = preview?.result.knots[0]
  if (!preview || !point)
    return (
      <section className="wb-live-chart wb-live-placeholder">
        <span className="wb-live-eyebrow">CENTER OF GRAVITY</span>
        <h3>Your loading envelope</h3>
        <p>Complete the aircraft setup and loading inputs to see the current takeoff point.</p>
      </section>
    )
  const cg = preview.result.envelope.checks[0].cg
  const minX = Math.min(...envelope.map((p) => p.forward), cg) - 1,
    maxX = Math.max(...envelope.map((p) => p.aft), cg) + 1
  const minY = Math.min(...envelope.map((p) => p.weight), point.weight) - 50,
    maxY = Math.max(...envelope.map((p) => p.weight), point.weight) + 70
  const x = (n: number) => 64 + ((n - minX) / (maxX - minX)) * 464,
    y = (n: number) => 288 - ((n - minY) / (maxY - minY)) * 226
  const polygon = [
    ...envelope.map((p) => `${x(p.forward)},${y(p.weight)}`),
    ...[...envelope].reverse().map((p) => `${x(p.aft)},${y(p.weight)}`),
  ].join(' ')
  return (
    <section className="wb-live-chart" aria-labelledby={id + 'heading'}>
      <header>
        <span className="wb-live-eyebrow">CENTER OF GRAVITY</span>
        <h3 id={id + 'heading'}>Every change, in balance</h3>
      </header>
      <svg
        viewBox="0 0 560 340"
        role="img"
        aria-labelledby={id + 'title'}
        aria-describedby={id + 'desc'}
      >
        <title id={id + 'title'}>Takeoff CG envelope</title>
        <desc id={id + 'desc'}>
          Takeoff {liveNumber(point.weight)} pounds, CG {liveNumber(cg, 2)} inches.{' '}
          {preview.result.withinLimits ? 'Within modeled limits.' : 'Outside modeled limits.'}{' '}
          Static takeoff planning only.
        </desc>
        {Array.from({ length: 5 }, (_, i) => {
          const w = minY + (i * (maxY - minY)) / 4
          return (
            <g key={i}>
              <line x1="64" x2="528" y1={y(w)} y2={y(w)} className="wb-live-grid-line" />
              <text x="53" y={y(w) + 4} textAnchor="end">
                {liveNumber(w, 0)}
              </text>
            </g>
          )
        })}
        {Array.from({ length: 6 }, (_, i) => {
          const c = minX + (i * (maxX - minX)) / 5
          return (
            <g key={i}>
              <line x1={x(c)} x2={x(c)} y1="62" y2="288" className="wb-live-grid-line" />
              <text x={x(c)} y="310" textAnchor="middle">
                {liveNumber(c, 1)}
              </text>
            </g>
          )
        })}
        <polygon points={polygon} className="wb-live-envelope-area" />
        <g
          transform={`translate(${x(cg)} ${y(point.weight)})`}
          className={
            preview.result.withinLimits ? 'wb-live-takeoff' : 'wb-live-takeoff wb-live-outside'
          }
        >
          <circle r="14" opacity=".12" />
          <line x1="-11" x2="11" />
          <line y1="-11" y2="11" />
          <circle r="5" stroke="white" strokeWidth="2" />
        </g>
        <text
          x={Math.min(456, Math.max(67, x(cg) + 13))}
          y={Math.max(58, y(point.weight) - 16)}
          className="wb-live-point-label"
        >
          TAKEOFF
        </text>
        <text x="20" y="38">
          WEIGHT · lb
        </text>
        <text x="280" y="335" textAnchor="middle">
          CG · inches aft of the recorded datum
        </text>
      </svg>
      <p>
        Shaded area: supplied CG envelope. Takeoff only; landing and fuel burn are not assessed.
      </p>
    </section>
  )
}
