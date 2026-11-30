import React, { useEffect, useRef, useState } from 'react'

const cache = new Map()
export const fileUrl = (p) => `sfx://file/?p=${encodeURIComponent(p)}`

async function getPeaks(path, n = 700) {
  if (cache.has(path)) return cache.get(path)
  const buf = await (await fetch(fileUrl(path))).arrayBuffer()
  const dec = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf)
  const chans = [...Array(dec.numberOfChannels).keys()].map((i) => dec.getChannelData(i))
  const block = Math.max(1, Math.floor(dec.length / n))
  const step = Math.max(1, block >> 6)
  const peaks = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let m = 0
    for (let j = i * block; j < (i + 1) * block && j < dec.length; j += step)
      for (const c of chans) m = Math.max(m, Math.abs(c[j]))
    peaks[i] = m
  }
  const max = Math.max(...peaks) || 1
  const res = { peaks: peaks.map((v) => v / max), duration: dec.duration }
  cache.set(path, res)
  return res
}

export default function Waveform({ path, audio }) {
  const ref = useRef()
  const data = useRef(null)
  const [err, setErr] = useState(false)

  useEffect(() => {
    data.current = null
    setErr(false)
    if (!path) return
    let live = true
    getPeaks(path).then((d) => live && (data.current = d)).catch(() => live && setErr(true))
    return () => { live = false }
  }, [path])

  useEffect(() => {
    const c = ref.current
    const g = c.getContext('2d')
    let raf
    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const w = c.clientWidth, h = c.clientHeight
      if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      const d = data.current
      if (d) {
        const dur = d.duration || audio.duration || 1
        const prog = audio.currentTime / dur
        const bw = 3, gap = 1, bars = Math.floor(w / (bw + gap))
        for (let i = 0; i < bars; i++) {
          const v = d.peaks[Math.floor((i / bars) * d.peaks.length)]
          const bh = Math.max(2, v * (h - 6))
          g.fillStyle = i / bars < prog ? '#ff6b9a' : '#3d4059'
          g.fillRect(i * (bw + gap), (h - bh) / 2, bw, bh)
        }
        g.fillStyle = '#e8e6f2'
        g.fillRect(Math.min(w - 1, prog * w), 0, 1, h)
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [audio])

  const seek = (e) => {
    const d = data.current
    if (!d) return
    const r = e.currentTarget.getBoundingClientRect()
    audio.currentTime = ((e.clientX - r.left) / r.width) * (d.duration || audio.duration)
  }

  return (
    <div className="wave">
      <canvas ref={ref} onClick={seek} />
      {!path && <span className="wave-msg">Pick a sound to see its waveform</span>}
      {err && <span className="wave-msg">This file can't be decoded for the waveform, but it may still play</span>}
    </div>
  )
}
