import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  WBStoredRecord,
  WeightBalanceCatalogClient,
} from '@aviation/shared-sdk/aviation/aircraft-library'
import {
  freshLiveDraft,
  inputNumber,
  liveRows,
  previewLive,
  readLiveContext,
  type LiveContext,
  type LiveDraft,
} from '../services/weightBalanceLive'
import AircraftLoadingView, { liveNumber } from './AircraftLoadingView'
import LiveLoadingEnvelope from './LiveLoadingEnvelope'
import './LiveLoadingWorkspace.css'
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'The aircraft could not be read. Try again.'
const inputId = (id: string) => 'wb-live-load-' + id
export default function LiveLoadingWorkspace({
  client,
  onManage,
}: {
  client: WeightBalanceCatalogClient
  onManage: () => void
}) {
  const [tails, setTails] = useState<WBStoredRecord<'tail'>[]>([]),
    [next, setNext] = useState<number | null>(null)
  const [selected, setSelected] = useState(''),
    [context, setContext] = useState<LiveContext | null>(null)
  const [drafts, setDrafts] = useState<Record<string, LiveDraft>>({}),
    [unit, setUnit] = useState<'gal' | 'lb'>('gal')
  const [active, setActive] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [listBusy, setListBusy] = useState(false),
    [error, setError] = useState('')
  const epoch = useRef(0),
    listEpoch = useRef(0)
  const contextKey = context
    ? [
        context.tail.id,
        context.tail.revision,
        context.configuration.revision,
        context.empty.id,
        context.empty.revision,
      ].join('/')
    : ''
  const draft = drafts[contextKey]
  useEffect(() => {
    const requestEpoch = epoch,
      catalogEpoch = listEpoch
    const version = ++listEpoch.current
    setListBusy(true)
    setError('')
    void client
      .list('tail', { limit: 20 })
      .then((page) => {
        if (version !== listEpoch.current) return
        setTails(page.items)
        setNext(page.next_offset)
      })
      .catch((e) => {
        if (version === listEpoch.current) setError(message(e))
      })
      .finally(() => {
        if (version === listEpoch.current) setListBusy(false)
      })
    return () => {
      requestEpoch.current++
      catalogEpoch.current++
    }
  }, [client])
  async function more() {
    const version = listEpoch.current
    setListBusy(true)
    setError('')
    try {
      const page = await client.list('tail', { limit: 20, offset: next ?? 0 })
      if (version === listEpoch.current) {
        setTails((old) => [
          ...old,
          ...page.items.filter((item) => !old.some((t) => t.id === item.id)),
        ])
        setNext(page.next_offset)
      }
    } catch (e) {
      if (version === listEpoch.current) setError(message(e))
    } finally {
      if (version === listEpoch.current) setListBusy(false)
    }
  }
  async function choose(id: string) {
    const version = ++epoch.current
    setSelected(id)
    setContext(null)
    setActive(null)
    setError('')
    if (!id) {
      setBusy(false)
      return
    }
    setBusy(true)
    try {
      const loaded = await readLiveContext(client, id)
      liveRows(loaded)
      if (version !== epoch.current) return
      const key = [
        loaded.tail.id,
        loaded.tail.revision,
        loaded.configuration.revision,
        loaded.empty.id,
        loaded.empty.revision,
      ].join('/')
      setDrafts((old) => ({ ...old, [key]: old[key] || freshLiveDraft(loaded) }))
      setContext(loaded)
    } catch (e) {
      if (version === epoch.current) setError(message(e))
    } finally {
      if (version === epoch.current) setBusy(false)
    }
  }
  // Drafts use canonical gallons; display units never mutate another aircraft’s quantities.
  function changeUnit(nextUnit: 'gal' | 'lb') {
    if (nextUnit === unit) return
    // Drafts retain a canonical gallons representation; only the displayed control converts.
    setUnit(nextUnit)
  }
  function edit(id: string, value: string) {
    setDrafts((old) => ({
      ...old,
      [contextKey]: { ...old[contextKey], values: { ...old[contextKey].values, [id]: value } },
    }))
  }
  function editArm(source: string, value: string) {
    setDrafts((old) => ({
      ...old,
      [contextKey]: { ...old[contextKey], arms: { ...old[contextKey].arms, [source]: value } },
    }))
  }
  const analysis = useMemo(() => {
    if (!context || !draft) return { preview: null, error: '' }
    try {
      return { preview: previewLive(context, draft, 'gal'), error: '' }
    } catch (e) {
      return { preview: null, error: message(e) }
    }
  }, [context, draft])
  const rows = context ? liveRows(context) : []
  const point = analysis.preview?.result.envelope.checks[0]
  const takeoff = analysis.preview?.result.phaseConditions.find((p) => p.phase === 'takeoff')
  const masses =
    analysis.preview?.masses ||
    Object.fromEntries(
      rows.map((r) => {
        const n = inputNumber(draft?.values[r.id])
        return [r.id, n === null ? NaN : n * (r.kind === 'fuel' ? r.density : 1)]
      }),
    )
  const focus = (id: string) => {
    setActive(id)
    document.getElementById(inputId(id))?.focus({ preventScroll: true })
    document.getElementById(inputId(id))?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    })
  }
  return (
    <section className="wb-live" aria-label="Live aircraft loading" data-aviation-private="true">
      <header className="wb-live-heading">
        <div>
          <span className="wb-live-eyebrow">A CLEARER PICTURE BEFORE TAKEOFF</span>
          <h2>
            Load with confidence.
            <br />
            <em>See the balance.</em>
          </h2>
          <p>Your aircraft, every station, one connected view.</p>
        </div>
        <span className="wb-live-private">Private workspace · in-memory drafts</span>
      </header>
      <div className="wb-live-selector">
        <div className="wb-field">
          <label htmlFor="wb-live-aircraft">Aircraft from your library</label>
          <select
            id="wb-live-aircraft"
            value={selected}
            onChange={(e) => void choose(e.target.value)}
            disabled={listBusy}
          >
            <option value="">{listBusy ? 'Reading aircraft…' : 'Choose an aircraft'}</option>
            {tails.map((t) => (
              <option key={t.id} value={t.id}>
                {t.data.registration}
                {t.data.name ? ' · ' + t.data.name : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="wb-live-selector-actions">
          {next !== null && (
            <button type="button" disabled={listBusy} onClick={() => void more()}>
              More aircraft
            </button>
          )}
          {selected && (
            <button type="button" disabled={busy} onClick={() => void choose(selected)}>
              Refresh aircraft
            </button>
          )}
          <button type="button" onClick={onManage}>
            Aircraft setup
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="wb-error-box">
          {error}
        </p>
      )}
      {busy && <p role="status">Reading the aircraft’s configuration and current empty record…</p>}
      {!selected && !listBusy && (
        <div className="wb-live-welcome">
          <span aria-hidden="true">↗</span>
          <h3>Start with your aircraft</h3>
          <p>
            Select a tail to load its recorded empty condition, seats, limits and tanks. No aircraft
            data is bundled or guessed.
          </p>
          {!tails.length && (
            <button type="button" onClick={onManage}>
              Add aircraft records
            </button>
          )}
        </div>
      )}
      {context && draft && (
        <>
          <div className="wb-live-summary" aria-live="polite">
            <div className="wb-live-summary-state">
              <span
                className={
                  'wb-live-state-dot ' +
                  (analysis.preview
                    ? analysis.preview.result.withinLimits
                      ? 'is-fit'
                      : 'is-out'
                    : '')
                }
              />
              {analysis.preview
                ? analysis.preview.result.withinLimits
                  ? 'WITHIN MODELED W&B LIMITS'
                  : 'ADJUST LOADING'
                : 'COMPLETE YOUR LOADING'}
            </div>
            <div className="wb-live-stat-grid">
              <div>
                <span>TAKEOFF WEIGHT</span>
                <strong>
                  {liveNumber(point?.weight)} <small>lb</small>
                </strong>
              </div>
              <div>
                <span>GROSS WEIGHT REMAINING</span>
                <strong>
                  {liveNumber(takeoff?.margin)} <small>lb</small>
                </strong>
              </div>
              <div>
                <span>LOADED CG</span>
                <strong>
                  {liveNumber(point?.cg, 2)} <small>in</small>
                </strong>
              </div>
              <div>
                <span>CG RANGE AT THIS WEIGHT</span>
                <strong className="wb-live-range-stat">
                  {point?.limits
                    ? liveNumber(point.limits.forward, 2) + ' – ' + liveNumber(point.limits.aft, 2)
                    : '—'}{' '}
                  <small>in</small>
                </strong>
              </div>
            </div>
          </div>
          <div className="wb-live-grid">
            <div className="wb-live-input-card">
              <header>
                <span className="wb-live-eyebrow">BUILD YOUR LOAD</span>
                <h3>Who and what’s coming?</h3>
                <p>Include pilot and crew. Enter 0 for an empty station.</p>
              </header>
              <div className="wb-live-unit-control">
                <label htmlFor="wb-live-unit">Fuel input</label>
                <select
                  id="wb-live-unit"
                  value={unit}
                  onChange={(e) => changeUnit(e.target.value as 'gal' | 'lb')}
                >
                  <option value="gal">US gallons</option>
                  <option value="lb">Pounds</option>
                </select>
                <small>Per-tank density from the aircraft record</small>
              </div>
              <div className="wb-live-loads">
                {rows.map((row) => {
                  const cap = analysis.preview?.capacities[row.id],
                    mass = masses[row.id],
                    current = inputNumber(draft.values[row.id])
                  const visible =
                    row.kind === 'fuel' && unit === 'lb' && current !== null
                      ? String(Number((current * row.density).toPrecision(12)))
                      : draft.values[row.id]
                  const range = cap?.find((r) => mass >= r.minimum && mass <= r.maximum) || cap?.[0]
                  const extra =
                    range && Number.isFinite(mass) ? Math.max(0, range.maximum - mass) : null
                  return (
                    <div
                      key={row.id}
                      className={'wb-live-load-row ' + (active === row.id ? 'is-active' : '')}
                    >
                      <div className="wb-live-load-entry">
                        <span className={'wb-live-load-icon ' + row.kind} aria-hidden="true">
                          {row.kind === 'seat' ? '◉' : row.kind === 'fuel' ? '◒' : '▣'}
                        </span>
                        <div>
                          <label htmlFor={inputId(row.id)}>{row.name}</label>
                          <small>
                            {row.kind === 'fuel'
                              ? 'Usable fuel at takeoff'
                              : row.kind === 'seat'
                                ? 'Including worn equipment'
                                : 'Actual loaded weight'}
                          </small>
                        </div>
                        <div className="wb-live-number">
                          <input
                            id={inputId(row.id)}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={visible}
                            onFocus={() => setActive(row.id)}
                            onChange={(e) => {
                              const n = inputNumber(e.target.value)
                              edit(
                                row.id,
                                row.kind === 'fuel' && unit === 'lb' && n !== null
                                  ? String(n / row.density)
                                  : e.target.value,
                              )
                            }}
                          />
                          <span>
                            {row.kind === 'fuel' ? (unit === 'gal' ? 'gal' : 'lb') : 'lb'}
                          </span>
                        </div>
                      </div>
                      {row.arm === null && row.kind !== 'fuel' && (
                        <div className="wb-live-arm">
                          <label htmlFor={'wb-live-arm-' + row.id}>
                            Temporary arm for {row.name} (in)
                          </label>
                          <input
                            id={'wb-live-arm-' + row.id}
                            type="number"
                            step="any"
                            value={draft.arms[row.source] || ''}
                            onChange={(e) => editArm(row.source, e.target.value)}
                          />
                          <small>Planning assumption only; verify the actual seat position.</small>
                        </div>
                      )}
                      <div className="wb-live-capacity">
                        {!analysis.preview ? (
                          <span>Complete inputs to see available capacity</span>
                        ) : cap === null ? (
                          <span>
                            Capacity search unavailable for this geometry or coupled tank rule
                          </span>
                        ) : !range ? (
                          <span className="wb-live-capacity-issue">
                            Change another load first · no 0.1-lb range with other loads fixed
                          </span>
                        ) : (
                          <>
                            <span>
                              Allowed{' '}
                              <b>
                                {cap
                                  ?.map(
                                    (interval) =>
                                      liveNumber(interval.minimum) +
                                      '–' +
                                      liveNumber(interval.maximum),
                                  )
                                  .join(' or ')}{' '}
                                lb
                              </b>
                              {cap && cap.length > 1 ? ' · multiple valid ranges' : ''}
                            </span>
                            <strong>
                              {mass > range.maximum
                                ? 'Remove ' + liveNumber(mass - range.maximum)
                                : mass < range.minimum
                                  ? 'Add at least ' + liveNumber(range.minimum - mass)
                                  : 'Can add ' + liveNumber(extra)}{' '}
                              lb
                            </strong>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="wb-live-range-note">
                <strong>One change at a time.</strong> Each range keeps every other load fixed.
                Available amounts are alternatives, not additive. Fuel minimum is not a flight or
                reserve requirement.
              </div>
              {analysis.error && (
                <p role="status" className="wb-live-input-message">
                  {analysis.error}
                </p>
              )}
              <details className="wb-live-record-details">
                <summary>Aircraft records & planning scope</summary>
                <p>
                  {context.configuration.data.name} · configuration revision{' '}
                  {context.configuration.revision}
                </p>
                <p>
                  Empty record revision {context.empty.revision} ·{' '}
                  {context.empty.data.measured_on || 'date not supplied'}
                </p>
                <p>
                  Recorded empty: {liveNumber(context.empty.data.empty_weight_lb)} lb. Its oil and
                  equipment basis must match the aircraft.
                </p>
                <ul>
                  {(
                    analysis.preview?.notes || [
                      'Static takeoff preview only. Structural limits, source admission and flight eligibility remain separate.',
                    ]
                  ).map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </details>
            </div>
            <div className="wb-live-visuals">
              <AircraftLoadingView
                context={context}
                rows={rows}
                masses={masses}
                active={active}
                onSelect={focus}
              />
              <LiveLoadingEnvelope preview={analysis.preview} />
            </div>
          </div>
        </>
      )}
    </section>
  )
}
