import { saveServiceSecret } from '../client'
import React, { useCallback, useEffect, useState } from 'react'
import type { ServiceCategory, ServiceStatus } from '../types'
import { SERVICE_REGISTRY, buildServiceStatus, getServiceById } from '../registry'
import { ServiceCard } from './ServiceCard'

export type ConfigPanelProps = {
  services?: string[]
  apiBase?: string
  title?: string
}

const CATEGORY_ORDER: ServiceCategory[] = [
  'weather',
  'navigation',
  'ai',
  'auth',
  'monitoring',
  'streaming',
  'database',
]

export function ConfigPanel({
  services: serviceFilter,
  apiBase = '',
  title = 'Aviation Suite Settings',
}: ConfigPanelProps) {
  const [statusMap, setStatusMap] = useState<Map<string, ServiceStatus>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshCount, setRefreshCount] = useState(0)
  const [writeAccess, setWriteAccess] = useState({ enabled: false, requiresToken: false })
  const [accessToken, setAccessToken] = useState('')

  const visibleServices = SERVICE_REGISTRY.filter(
    (s) => !serviceFilter || serviceFilter.includes(s.id)
  )

  const fetchSettings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${apiBase}/api/settings`)
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`)
      const data = await res.json() as { services: ServiceStatus[];
        write_access?: { enabled?: boolean; requires_token?: boolean } }
      const map = new Map<string, ServiceStatus>()
      for (const s of data.services) {
        map.set(s.id, s)
      }
      setStatusMap(map)
      setWriteAccess({ enabled: data.write_access?.enabled !== false,
        requiresToken: data.write_access?.requires_token === true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings')
      setWriteAccess({ enabled: false, requiresToken: false })
    } finally {
      setLoading(false)
    }
  }, [apiBase])

  useEffect(() => {
    fetchSettings()
  }, [fetchSettings, refreshCount])

  async function handleSave(serviceId: string, key: string, value: string) {
    await saveServiceSecret(apiBase, serviceId, key, value, {
      headers: writeAccess.requiresToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
    // Update local status only after the SDK confirms the write
    setStatusMap((prev) => {
      const next = new Map(prev)
      const existing = next.get(serviceId)
      if (existing) {
        const fields = existing.fields.map((f) =>
          f.key === key ? { ...f, configured: true } : f
        )
        const definition = getServiceById(serviceId)
        if (definition) {
          next.set(
            serviceId,
            buildServiceStatus(
              definition,
              fields.filter((field) => field.configured).map((field) => field.key)
            )
          )
        }
      }
      return next
    })
  }

  const configuredCount = visibleServices.filter((s) => {
    const st = statusMap.get(s.id)
    return Boolean(st?.fields.length && st.fields.every((field) => field.configured))
  }).length
  const needsSetupCount = visibleServices.length - configuredCount

  const panelStyle: React.CSSProperties = {
    minWidth: 0,
    overflowWrap: 'anywhere',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    maxWidth: '800px',
    margin: '0 auto',
    padding: '1.5rem',
    backgroundColor: '#ffffff',
    color: '#111827',
    borderRadius: '0.5rem',
  }

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '1rem',
  }

  const titleStyle: React.CSSProperties = {
    minWidth: 0,
    flex: '1 1 12rem',
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#111827',
  }

  const summaryStyle: React.CSSProperties = {
    fontSize: '0.85rem',
    color: '#6b7280',
    marginBottom: '1.5rem',
  }

  const refreshButtonStyle: React.CSSProperties = {
    padding: '0.375rem 0.875rem',
    backgroundColor: '#f3f4f6',
    border: '1px solid #d1d5db',
    borderRadius: '0.375rem',
    fontSize: '0.85rem',
    cursor: 'pointer',
    color: '#374151',
  }

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: '#6b7280',
    marginTop: '1.25rem',
    marginBottom: '0.5rem',
  }

  const errorStyle: React.CSSProperties = {
    color: '#dc2626',
    padding: '0.75rem',
    backgroundColor: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: '0.375rem',
    fontSize: '0.875rem',
    marginBottom: '1rem',
  }

  // Group visible services by category in defined order
  const grouped = new Map<ServiceCategory, typeof visibleServices>()
  for (const cat of CATEGORY_ORDER) {
    const inCat = visibleServices.filter((s) => s.category === cat)
    if (inCat.length > 0) grouped.set(cat, inCat)
  }

  return (
    <div style={panelStyle}>
      <div style={headerStyle}>
        <h2 style={titleStyle}>{title}</h2>
        <button
          style={refreshButtonStyle}
          onClick={() => setRefreshCount((c) => c + 1)}
          disabled={loading}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {!loading && !error && (
        <p style={summaryStyle}>
          {configuredCount} of {visibleServices.length} services configured
          {needsSetupCount > 0 && ` — ${needsSetupCount} need setup`}
        </p>
      )}

      {error && <div style={errorStyle}>{error}</div>}
      {!loading && !error && !writeAccess.enabled && (
        <p style={summaryStyle}>Settings changes are disabled on this server.</p>
      )}
      {!loading && writeAccess.enabled && writeAccess.requiresToken && (
        <label style={{ display: 'block', marginBottom: '1rem', fontSize: '0.875rem' }}>
          Settings access token
          <input type="password" autoComplete="off" value={accessToken}
            onChange={event => setAccessToken(event.target.value)}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box',
              padding: '0.5rem', marginTop: '0.4rem', color: '#111827',
              background: '#fff', border: '1px solid #6b7280', borderRadius: '0.375rem' }} />
        </label>
      )}

      {Array.from(grouped.entries()).map(([category, catServices]) => (
        <div key={category}>
          <div style={sectionTitleStyle}>{category}</div>
          {catServices.map((service) => (
            <ServiceCard
              key={service.id}
              service={service}
              status={statusMap.get(service.id) ?? null}
              onSave={handleSave}
              isLoading={loading}
              writeDisabled={!writeAccess.enabled || (writeAccess.requiresToken && !accessToken)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
