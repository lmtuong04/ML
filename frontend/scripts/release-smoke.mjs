// Real browser + real API. Start backend and `npm run preview` first.
// Uses a disposable browser profile; never touches personal browser data.
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.join(root, 'frontend/test-results/release')
await mkdir(out, { recursive: true })
const profile = await mkdtemp(path.join(tmpdir(), 'ml-release-'))
const port = Number(process.env.CDP_PORT || 9250)
const url = process.env.APP_URL || 'http://127.0.0.1:4173'
const executable = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = spawn(executable, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let launchError
browser.on('error', (error) => { launchError = error })
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const evidence = { url, browser: executable, checks: [], viewports: [] }
let ws
let call
try {
  let page
  for (let n = 0; n < 80; n++) {
    if (launchError) throw launchError
    try {
      page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((p) => p.type === 'page')
      if (page) break
    } catch {}
    await pause(250)
  }
  assert(page, 'Browser did not start; set BROWSER_PATH to Chromium/Edge executable')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let sequence = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    const entry = pending.get(message.id)
    if (!entry) return
    clearTimeout(entry.timer)
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
    else entry.resolve(message.result)
  }
  call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)) }, 20000)
    pending.set(id, { resolve, reject, timer })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
    return response.result.value
  }
  const waitFor = async (expression) => {
    for (let n = 0; n < 300; n++) {
      try { if (await evaluate(`(async()=>Boolean(${expression}))()`)) return } catch (error) {
        if (!/context|navigation/i.test(error.message)) throw error
      }
      await pause(250)
    }
    throw new Error(`Timed out: ${expression}`)
  }
  const navigate = async (route) => {
    await call('Page.navigate', { url: `${url}${route}` })
    await waitFor('document.querySelector("h1")')
  }
  const historyCount = `new Promise((resolve,reject)=>{const r=indexedDB.open('traffic-sign-history');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;if(!db.objectStoreNames.contains('records')){db.close();resolve(0);return}const q=db.transaction('records').objectStore('records').count();q.onsuccess=()=>{db.close();resolve(q.result)};q.onerror=()=>reject(q.error)}})`
  await call('Page.enable')
  await navigate('/')
  const health = await evaluate(`fetch('/api/health').then(r=>{if(!r.ok)throw Error(r.status);return r.json()})`)
  assert.equal(health.model_loaded, true)
  evidence.health = { model_loaded: health.model_loaded, tts_loaded: health.tts_loaded }
  evidence.checks.push('Built app proxy reaches real backend')
  const { root: dom } = await call('DOM.getDocument')
  const { nodeId } = await call('DOM.querySelector', { nodeId: dom.nodeId, selector: 'input[type=file]' })
  await call('DOM.setFileInputFiles', { nodeId, files: [path.join(root, 'backend/tests/anh-1-5139.jpg')] })
  await waitFor('document.querySelector(".predict-button") && !document.querySelector(".predict-button").disabled')
  await evaluate('document.querySelector(".predict-button").click()')
  await waitFor('document.querySelector(".success-message")')
  await waitFor(`(await (${historyCount}))===1`)
  evidence.checks.push('Real image inference saved one record in native IndexedDB')
  await navigate('/history')
  await waitFor('document.querySelectorAll(".history-item").length===1 && document.querySelector(".overlay img")?.naturalWidth>0')
  const before = await evaluate('document.querySelector(".card-result").innerText')
  assert(before.includes('anh-1-5139.jpg'))
  assert(await evaluate('document.querySelectorAll(".bbox").length>0'))
  await call('Page.reload', { ignoreCache: true })
  await waitFor('document.querySelectorAll(".history-item").length===1 && document.querySelector(".overlay img")?.naturalWidth>0')
  assert.equal(await evaluate('document.querySelector(".card-result").innerText'), before)
  assert.equal(await evaluate(historyCount), 1)
  evidence.checks.push('Full reload preserves result, thumbnail and bounding boxes without duplicates')
  const initial = await evaluate('document.documentElement.dataset.theme')
  await evaluate('document.querySelector(".theme-toggle").click()')
  await waitFor(`document.documentElement.dataset.theme!==${JSON.stringify(initial)}`)
  const selected = await evaluate('document.documentElement.dataset.theme')
  await call('Page.reload', { ignoreCache: true })
  await waitFor('document.querySelector(".theme-toggle")')
  assert.equal(await evaluate('document.documentElement.dataset.theme'), selected)
  evidence.checks.push('Theme persists after full reload')
  for (const route of ['/history', '/about', '/camera']) {
    await navigate(route)
    await waitFor(`location.pathname===${JSON.stringify(route)}`)
    for (const [width, height] of [[1280, 900], [390, 844], [320, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await pause(100)
      const overflow = await evaluate('document.documentElement.scrollWidth>innerWidth')
      assert.equal(overflow, false, `${route} at ${width}px overflows`)
      evidence.viewports.push({ route, width, overflow })
    }
  }
  await navigate('/about')
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.equal(await evaluate('document.activeElement.className'), 'skip-link')
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  assert.equal(await evaluate('document.activeElement.id'), 'main')
  evidence.checks.push('Direct SPA routes, responsive layout and keyboard skip link')
  const shot = await call('Page.captureScreenshot', { captureBeyondViewport: true })
  await writeFile(path.join(out, 'about-mobile.png'), Buffer.from(shot.data, 'base64'))
  await navigate('/history')
  await waitFor('document.querySelector(".history-delete")')
  await evaluate('document.querySelector(".history-delete").click()')
  await waitFor(`(await (${historyCount}))===0`)
  await call('Page.reload', { ignoreCache: true })
  await waitFor('document.body.innerText.includes("Chưa có lịch sử nhận diện")')
  evidence.checks.push('Deletion persists after full reload')
  evidence.pass = true
} catch (error) {
  evidence.pass = false
  evidence.error = error.stack
  process.exitCode = 1
} finally {
  await writeFile(path.join(out, 'evidence.json'), JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify(evidence, null, 2))
  if (call && ws?.readyState === WebSocket.OPEN) await call('Browser.close').catch(() => {})
  ws?.close()
  browser.kill()
  await pause(500)
  await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
}
