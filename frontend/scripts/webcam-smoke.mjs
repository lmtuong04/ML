// Windows + Edge, Node >= 22. Start backend/Vite first (see REPORT-T9.md).
// Uses an actual browser media stream from a generated Y4M fixture, real model/API,
// and real WebAudio nodes. Does not access the user's physical webcam.
import { spawn, execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.join(root, 'frontend/test-results/t9')
await mkdir(out, { recursive: true })
const profile = await mkdtemp(path.join(tmpdir(), 'ml-t9-edge-'))
const fixture = path.join(profile, 'signs.y4m')
execFileSync(path.join(root, 'backend/.venv/Scripts/python.exe'), ['-c', `
import cv2
import numpy as np
from PIL import Image
import sys
im=Image.open(sys.argv[1]).convert('RGB').resize((960,638))
frame=cv2.cvtColor(np.array(im),cv2.COLOR_RGB2YUV_I420).tobytes()
with open(sys.argv[2],'wb') as f:
 f.write(b'YUV4MPEG2 W960 H638 F10:1 Ip A1:1 C420jpeg\\n')
 for i in range(30): f.write(b'FRAME\\n'+frame)
`, path.join(root, 'backend/tests/anh-1-5139.jpg'), fixture], { windowsHide: true })
const port = Number(process.env.CDP_PORT || 9249)
const edge = spawn(process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-video-capture=${fixture}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ws
const evidence = { source: 'generated video of backend/tests/anh-1-5139.jpg; real model', viewports: [] }
try {
  let pages
  for (let n = 0; n < 60; n++) {
    try { pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (pages.some((p) => p.type === 'page')) break } catch {}
    await pause(250)
  }
  ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let sequence = 0
  const pending = new Map()
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (!message.id) return
    const entry = pending.get(message.id)
    pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.error) entry.reject(message.error)
    else entry.resolve(message.result)
  }
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 20_000)
    pending.set(id, { resolve, reject, timer })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
    return response.result.value
  }
  const waitFor = async (expression) => {
    for (let n = 0; n < 160; n++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await pause(250)
    }
    throw new Error(`Timed out: ${expression}; page=${await evaluate('document.body.innerText')}`)
  }
  await call('Page.enable')
  await call('Runtime.enable')
  // Observe, without mocking, the real fetch, track and oscillator implementations.
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.audit={requests:0,inflight:0,maxInflight:0,tones:0,stopped:0,latest:null};
    const realFetch=window.fetch;
    window.fetch=async (...args)=>{
      const prediction=String(args[0]).endsWith('/predict');
      if(prediction){audit.requests++;audit.inflight++;audit.maxInflight=Math.max(audit.maxInflight,audit.inflight)}
      try{const r=await realFetch(...args);if(prediction&&r.ok)audit.latest=await r.clone().json();return r}
      finally{if(prediction)audit.inflight--}
    };
    const realStart=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(...args){audit.tones++;return realStart.apply(this,args)};
    const realStop=MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop=function(...args){audit.stopped++;return realStop.apply(this,args)};
  ` })
  await call('Page.navigate', { url: `${process.env.APP_URL || 'http://127.0.0.1:5179'}/camera` })
  const button = (label) => `[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)})`
  await waitFor(`${button('Bật camera')} && !${button('Bật camera')}.disabled`)
  // CDP userGesture unlocks AudioContext just like the actual Start button click.
  await call('Runtime.evaluate', { expression: `${button('Bật camera')}.click()`, userGesture: true })
  await waitFor(`document.querySelectorAll('.bbox').length>=2 && audit.tones>=1`)
  evidence.initial = await evaluate(`({ ...audit, rows:[...document.querySelectorAll('.results-table tbody tr')].map(r=>r.innerText),
    banner:document.querySelector('.alert-banner')?.dataset.level,video:[document.querySelector('video').videoWidth,document.querySelector('video').videoHeight],
    latency:document.querySelector('.card-result .hint:nth-last-child(2)')?.textContent,notice:document.querySelector('.camera-controls .hint').textContent })`)
  assert.equal(evidence.initial.banner, '2')
  assert(evidence.initial.rows.some((r) => r.includes('P.131a') && r.includes('Nguy hiểm')))
  assert(evidence.initial.rows.some((r) => r.includes('I.423') && r.includes('Chú ý')))
  assert.equal(evidence.initial.maxInflight, 1)
  const tones = await evaluate('audit.tones')
  await pause(1800)
  assert.equal(await evaluate('audit.tones'), tones, 'Repeated audio inside cooldown')

  for (const [width, height] of [[1280, 900], [390, 844], [320, 640]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await waitFor(`document.querySelectorAll('.bbox').length>=2`)
    const measurement = await evaluate(`(()=>{
      const img=document.querySelector('.overlay img'), r=img.getBoundingClientRect();
      return {viewport:[innerWidth,innerHeight],overflow:document.documentElement.scrollWidth>innerWidth,
        boxes:[...document.querySelectorAll('.bbox')].map(el=>{const b=el.getBoundingClientRect();
          return {label:el.textContent,inside:b.left>=r.left-1&&b.top>=r.top-1&&b.right<=r.right+1&&b.bottom<=r.bottom+1}})}
    })()`)
    assert.equal(measurement.overflow, false)
    assert(measurement.boxes.every((box) => box.inside))
    evidence.viewports.push(measurement)
    const shot = await call('Page.captureScreenshot', { captureBeyondViewport: true })
    await writeFile(path.join(out, `camera-${width}.png`), Buffer.from(shot.data, 'base64'))
  }
  await evaluate(`${button('Tắt âm thanh')}.click()`)
  const mutedTones = await evaluate('audit.tones')
  await pause(5500)
  assert.equal(await evaluate('audit.tones'), mutedTones)
  await evaluate(`${button('Dừng camera')}.click()`)
  const stoppedCount = await evaluate('audit.requests')
  await pause(1000)
  evidence.stopped = await evaluate(`({requests:audit.requests,stoppedTracks:audit.stopped,boxes:document.querySelectorAll('.bbox').length,srcNull:document.querySelector('video').srcObject===null})`)
  assert.equal(evidence.stopped.requests, stoppedCount)
  assert.equal(evidence.stopped.boxes, 0)
  assert.equal(evidence.stopped.srcNull, true)
  assert(evidence.stopped.stoppedTracks >= 1)
  // Restart, then leave via SPA navigation: no camera/request must remain alive.
  await call('Runtime.evaluate', { expression: `${button('Bật camera')}.click()`, userGesture: true })
  await waitFor(`document.querySelectorAll('.bbox').length>=2`)
  await evaluate(`document.querySelector('nav a[href="/about"]').click()`)
  const navigationCount = await evaluate('audit.requests')
  await pause(1000)
  assert.equal(await evaluate('audit.requests'), navigationCount)
  assert.equal(await evaluate('document.querySelectorAll(".bbox").length'), 0)
  evidence.final = await evaluate('audit')
  evidence.pass = true
  await writeFile(path.join(out, 'evidence.json'), JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify(evidence, null, 2))
  await call('Browser.close')
} finally {
  ws?.close()
  edge.kill()
}
