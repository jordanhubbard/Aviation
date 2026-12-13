// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { offlineShell } from '../../offline-shell'

const index = '<script src="https://fixture.invalid/service.js"></script><main>Offline</main>'
const bytes = new TextEncoder().encode(index)
const origin = 'https://planner.fixture.invalid'
type Install = (event: { waitUntil(promise: Promise<void>): void }) => void

describe('built offline application shell', () => {
  let root: string
  let script: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'aviation-offline-shell-'))
    await writeFile(join(root, 'index.html'), index)
    const writeBundle = offlineShell().writeBundle
    if (typeof writeBundle !== 'function') throw new Error('Offline shell build hook unavailable')
    await Reflect.apply(writeBundle, undefined, [{ dir: root }, {}])
    script = await readFile(join(root, 'offline-sw.js'), 'utf8')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  function install(response: Response) {
    const put = vi.fn(async (_path: string, _response: Response) => undefined)
    const remove = vi.fn(async (_name: string) => true)
    const open = vi.fn(async (_name: string) => ({ put }))
    const fetch = vi.fn(async (_request: Request) => response)
    let handleInstall: Install = () => { throw new Error('Missing install handler') }
    runInNewContext(script, {
      self: {
        location: { origin },
        addEventListener(type: string, callback: Install) {
          if (type === 'install') handleInstall = callback
        },
      },
      caches: { open, delete: remove },
      fetch,
      crypto,
      TextDecoder,
      Request: class extends Request {
        constructor(path: string, options: RequestInit) {
          super(new URL(path, origin), options)
        }
      },
      Response,
    })
    let completion: Promise<void> | undefined
    handleInstall({ waitUntil(promise) { completion = promise } })
    if (!completion) throw new Error('Installation was not registered')
    return { completion, put, remove, open, fetch }
  }

  it('stops at the first oversized decoded chunk, cancels it, and removes only the new cache', async () => {
    let pulls = 0
    const cancel = vi.fn()
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (++pulls > 3) controller.close()
        else controller.enqueue(new Uint8Array(bytes.length + 1))
      },
      cancel,
    }, { highWaterMark: 0 })
    const result = install(new Response(body, { headers: { 'Content-Length': String(bytes.length) } }))
    await expect(result.completion).rejects.toThrow()
    expect(pulls).toBe(1)
    expect(cancel).toHaveBeenCalledOnce()
    expect(result.put).not.toHaveBeenCalled()
    expect(result.remove).toHaveBeenCalledExactlyOnceWith(result.open.mock.calls[0][0])
  })

  it('refuses truncated decoded bytes and same-length corruption before caching', async () => {
    const truncated = install(new Response(bytes.slice(0, -1)))
    await expect(truncated.completion).rejects.toThrow('ended before its build size')
    expect(truncated.put).not.toHaveBeenCalled()
    expect(truncated.remove).toHaveBeenCalledOnce()

    const corrupt = install(new Response(new Uint8Array(bytes.length)))
    await expect(corrupt.completion).rejects.toThrow('changed during installation')
    expect(corrupt.put).not.toHaveBeenCalled()
    expect(corrupt.remove).toHaveBeenCalledOnce()
  })

  it('hashes the decoded body and retains the sanitized shell and empty offline environment', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 9))
        controller.enqueue(bytes.slice(9))
        controller.close()
      },
    })
    // The encoded Content-Length need not be the size of the decoded body.
    const result = install(new Response(body, { headers: { 'Content-Length': '12' } }))
    await result.completion
    const request = result.fetch.mock.calls[0][0]
    expect(request.credentials).toBe('omit')
    expect(request.cache).toBe('no-store')
    expect(request.redirect).toBe('error')
    const [[indexPath, shell], [environmentPath, environment]] = result.put.mock.calls
    expect(indexPath).toBe('/index.html')
    expect(await shell.text()).toBe('<main>Offline</main>')
    expect(environmentPath).toBe('/env.js')
    expect(await environment.text()).toBe('window.__ENV__ = {};')
    expect(result.remove).not.toHaveBeenCalled()
  })
})
