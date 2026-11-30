import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Waveform, { fileUrl } from './Waveform.jsx'

const api = window.sfx
const fmtTime = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00')
const fmtSize = (b) => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB')

export default function App() {
  const [lib, setLib] = useState({ folder: '', meta: {} })
  const [files, setFiles] = useState([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [sort, setSort] = useState('name')
  const [cur, setCur] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(false)
  const [auto, setAuto] = useState(false)
  const [vol, setVol] = useState(0.8)
  const [rate, setRate] = useState(1)
  const [time, setTime] = useState([0, 0])
  const [limit, setLimit] = useState(200)
  const [scanning, setScanning] = useState(false)
  const audio = useRef(new Audio()).current
  const search = useRef()
  const refs = useRef({})

  const rescan = async (folder) => {
    setScanning(true)
    setFiles(await api.scan(folder))
    setScanning(false)
  }
  const persist = (next) => { setLib(next); api.save(next) }
  const meta = (p) => lib.meta[p] || { tags: [], fav: false }
  const setMeta = (p, patch) => persist({ ...lib, meta: { ...lib.meta, [p]: { ...meta(p), ...patch } } })

  useEffect(() => {
    api.load().then((l) => { setLib(l); if (l.folder) rescan(l.folder) })
  }, [])

  const chooseFolder = async () => {
    const f = await api.pick()
    if (f) { persist({ ...lib, folder: f }); setCat('all'); rescan(f) }
  }

  const visible = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const list = files.filter((f) => {
      const m = lib.meta[f.path] || { tags: [] }
      if (cat === 'fav' && !m.fav) return false
      if (cat.startsWith('f:') && f.folder !== cat.slice(2)) return false
      if (cat.startsWith('t:') && !m.tags.includes(cat.slice(2))) return false
      const hay = `${f.name} ${f.folder} ${m.tags.join(' ')}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
    const s = {
      name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
      new: (a, b) => b.mtime - a.mtime,
      size: (a, b) => b.size - a.size
    }[sort]
    return list.sort(s)
  }, [files, lib, q, cat, sort])

  const cats = useMemo(() => {
    const folders = {}, tags = {}
    let fav = 0
    files.forEach((f) => {
      if (f.folder) folders[f.folder] = (folders[f.folder] || 0) + 1
      const m = lib.meta[f.path]
      if (m) { if (m.fav) fav++; m.tags.forEach((t) => (tags[t] = (tags[t] || 0) + 1)) }
    })
    return { folders, tags, fav }
  }, [files, lib])

  const play = useCallback((f) => {
    if (refs.current.cur?.path === f.path) {
      audio.paused ? audio.play() : audio.pause()
      return
    }
    setCur(f)
    audio.src = fileUrl(f.path)
    audio.play()
  }, [audio])

  refs.current = { cur, visible, play }

  useEffect(() => {
    audio.onplay = () => setPlaying(true)
    audio.onpause = () => setPlaying(false)
    audio.ontimeupdate = () => setTime([audio.currentTime, audio.duration])
    audio.onloadedmetadata = () => setTime([0, audio.duration])
    audio.onended = () => {
      if (!auto) return
      const { cur, visible, play } = refs.current
      const i = visible.findIndex((f) => f.path === cur?.path)
      if (visible[i + 1]) play(visible[i + 1])
    }
  }, [audio, auto])
  useEffect(() => { audio.loop = loop }, [loop])
  useEffect(() => { audio.volume = vol }, [vol])
  useEffect(() => { audio.defaultPlaybackRate = rate; audio.playbackRate = rate }, [rate])

  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'SELECT'].includes(document.activeElement.tagName)
      if (e.key === '/' && !typing) { e.preventDefault(); search.current?.focus(); return }
      if (e.key === 'Escape') { document.activeElement.blur(); return }
      if (typing) return
      const { cur, visible, play } = refs.current
      if (e.key === ' ') {
        e.preventDefault()
        cur ? (audio.paused ? audio.play() : audio.pause()) : visible[0] && play(visible[0])
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const i = visible.findIndex((f) => f.path === cur?.path)
        const n = visible[Math.max(0, Math.min(visible.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
        if (n) { play(n); document.getElementById(n.path)?.scrollIntoView({ block: 'nearest' }) }
      }
      if (e.key === 'l') setLoop((v) => !v)
      if (e.key === 'f' && cur) setMeta(cur.path, { fav: !meta(cur.path).fav })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const addTag = (e) => {
    if (e.key !== 'Enter' || !cur) return
    const t = e.target.value.trim().toLowerCase()
    if (t && !meta(cur.path).tags.includes(t)) setMeta(cur.path, { tags: [...meta(cur.path).tags, t] })
    e.target.value = ''
  }
  const curMeta = cur ? meta(cur.path) : null

  if (!lib.folder)
    return (
      <div className="empty">
        <h1>SFX Shelf</h1>
        <p>Choose the folder where your downloaded sound effects live. Subfolders become categories.</p>
        <button className="primary" onClick={chooseFolder}>Choose sound effects folder</button>
      </div>
    )

  const Cat = ({ id, label, n }) => (
    <button className={'cat' + (cat === id ? ' on' : '')} onClick={() => { setCat(id); setLimit(200) }}>
      <span>{label}</span><em>{n}</em>
    </button>
  )

  return (
    <div className="app">
      <header>
        <input ref={search} value={q} onChange={(e) => { setQ(e.target.value); setLimit(200) }} placeholder="Search name, folder or tag   ( / )" />
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="name">Sort: name</option>
          <option value="new">Sort: newest</option>
          <option value="size">Sort: largest</option>
        </select>
        <button onClick={() => rescan(lib.folder)}>{scanning ? 'Scanning…' : 'Rescan'}</button>
        <button onClick={chooseFolder}>Change folder</button>
      </header>

      <nav>
        <Cat id="all" label="All sounds" n={files.length} />
        <Cat id="fav" label="Favorites" n={cats.fav} />
        {Object.keys(cats.folders).length > 0 && <h3>Folders</h3>}
        {Object.entries(cats.folders).sort().map(([k, n]) => <Cat key={k} id={'f:' + k} label={k} n={n} />)}
        {Object.keys(cats.tags).length > 0 && <h3>Your tags</h3>}
        {Object.entries(cats.tags).sort().map(([k, n]) => <Cat key={k} id={'t:' + k} label={k} n={n} />)}
      </nav>

      <main onScroll={(e) => { const t = e.target; if (t.scrollTop + t.clientHeight > t.scrollHeight - 200) setLimit((l) => l + 200) }}>
        {visible.length === 0 && <p className="none">{scanning ? 'Scanning folder…' : 'No sounds match. Try a different search or category.'}</p>}
        {visible.slice(0, limit).map((f) => {
          const m = meta(f.path)
          const on = cur?.path === f.path
          return (
            <div key={f.path} id={f.path} className={'row' + (on ? ' on' : '')} draggable
              onDragStart={(e) => { e.preventDefault(); api.drag(f.path) }}
              onClick={() => play(f)}>
              <span className="pp">{on && playing ? '❚❚' : '▶'}</span>
              <span className="nm">{f.name}</span>
              <span className="chips">
                {f.folder && <b>{f.folder}</b>}
                {m.tags.map((t) => <b key={t} className="tag">{t}</b>)}
              </span>
              <span className="meta">{f.ext} · {fmtSize(f.size)}</span>
              <button className={'star' + (m.fav ? ' on' : '')} title="Favorite"
                onClick={(e) => { e.stopPropagation(); setMeta(f.path, { fav: !m.fav }) }}>★</button>
            </div>
          )
        })}
      </main>

      <footer>
        <div className="info">
          <strong>{cur ? cur.name : 'Nothing playing'}</strong>
          {cur && (
            <>
              <div className="chips">
                {curMeta.tags.map((t) => (
                  <b key={t} className="tag">{t}<i onClick={() => setMeta(cur.path, { tags: curMeta.tags.filter((x) => x !== t) })}>×</i></b>
                ))}
                <input className="tagin" placeholder="Add tag + Enter" onKeyDown={addTag} />
              </div>
              <div className="links">
                <button onClick={() => api.reveal(cur.path)}>Show in Explorer</button>
                <span>Drag any row into your editor</span>
              </div>
            </>
          )}
        </div>
        <div className="viz">
          <Waveform path={cur?.path} audio={audio} />
          <div className="times"><span>{fmtTime(time[0])}</span><span>{fmtTime(time[1])}</span></div>
        </div>
        <div className="ctrl">
          <button className="big" disabled={!cur} onClick={() => (audio.paused ? audio.play() : audio.pause())}>{playing ? '❚❚' : '▶'}</button>
          <button className={loop ? 'on' : ''} onClick={() => setLoop(!loop)} title="Loop (L)">Loop</button>
          <button className={auto ? 'on' : ''} onClick={() => setAuto(!auto)} title="Play the next sound when this one ends">Auto-next</button>
          <label>Vol <input type="range" min="0" max="1" step="0.01" value={vol} onChange={(e) => setVol(+e.target.value)} /></label>
          <label>Speed
            <select value={rate} onChange={(e) => setRate(+e.target.value)}>
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <option key={r} value={r}>{r}×</option>)}
            </select>
          </label>
        </div>
      </footer>
    </div>
  )
}
