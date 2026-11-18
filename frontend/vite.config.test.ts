import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import config from './vite.config.ts'

let directory: string
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'ml-vite-config-'))
  vi.spyOn(process, 'cwd').mockReturnValue(directory)
  vi.stubEnv('VITE_BACKEND_URL', undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(directory, { recursive: true, force: true })
})

const read = () => {
  if (typeof config !== 'function') throw new Error('Expected mode-aware config')
  return config({ command: 'serve', mode: 'test' })
}

it('loads backend URL from .env for dev and built preview', async () => {
  writeFileSync(join(directory, '.env'), 'VITE_BACKEND_URL=http://127.0.0.1:8017\n')
  const value = await read()
  const proxy = value.server?.proxy?.['/api']
  expect(proxy).toMatchObject({ target: 'http://127.0.0.1:8017' })
  expect(value.preview?.proxy).toEqual(value.server?.proxy)
  if (!proxy || typeof proxy === 'string') throw new Error('Missing rewrite')
  expect(proxy.rewrite?.('/api/predict?augment=true')).toBe('/predict?augment=true')
})

it('process environment overrides .env and strict ports preserve origin', async () => {
  writeFileSync(join(directory, '.env'), 'VITE_BACKEND_URL=http://127.0.0.1:8017\n')
  vi.stubEnv('VITE_BACKEND_URL', 'http://127.0.0.1:8018')
  const value = await read()
  expect(value.server?.proxy?.['/api']).toMatchObject({ target: 'http://127.0.0.1:8018' })
  expect(value.server?.strictPort).toBe(true)
  expect(value.preview?.strictPort).toBe(true)
})

it('uses the documented backend when no env file exists', async () => {
  const value = await read()
  expect(value.server?.proxy?.['/api']).toMatchObject({ target: 'http://127.0.0.1:8000' })
})
