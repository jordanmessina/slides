function start(stage) {
  const frames = [...stage.children].flatMap((slide, i) => {
    const beats = JSON.parse(slide.dataset.beats)
    const names = beats.map(b => b.id)
    const at = `Slide ${i + 1}`
    function position(el, key, fallback) {
      const ref = el.dataset[key]
      if (ref === undefined) return fallback
      const n = /^\d+$/.test(ref) ? Number(ref) : names.indexOf(ref) + 1
      if (n < 1 || n > beats.length) throw new Error(`${at}: data-${key}="${ref}" isn't a beat on this slide`)
      return n
    }
    const ranges = [...slide.querySelectorAll('[data-from],[data-until],[data-before],[data-on]')].map(el => {
      const first = position(el, 'from', 1)
      const last = Math.min(position(el, 'until', beats.length), position(el, 'before', beats.length + 1) - 1)
      const on = position(el, 'on', null)
      if (first > last || (on && (on < first || on > last))) {
        throw new Error(`${at}: empty visibility range on ${el.outerHTML.split('>')[0]}>`)
      }
      return { el, first: on ?? first, last: on ?? last }
    })
    return beats.map(({ id, zoom, focus, ms = 4000 }, n) => {
      const where = `${at}, beat ${id ?? n + 1}`
      function select(selector) {
        if (!selector) return []
        let matches
        try { matches = [...slide.querySelectorAll(selector)] }
        catch { throw new Error(`${where}: invalid selector ${selector}`) }
        if (!matches.length) throw new Error(`${where}: no match for ${selector}`)
        return matches
      }
      const targets = select(focus)
      const dim = new Set()
      for (const target of targets) {
        for (const peer of target.parentElement.children) {
          peer.toggleAttribute('data-peer', true)
          if (!targets.some(node => peer.contains(node))) dim.add(peer)
        }
      }
      return { slide, beat: n + 1, id, reached: names.slice(0, n + 1).filter(Boolean).join(' '),
        ranges, zoom: select(zoom)[0], dim, ms }
    })
  })

  // Measure in slide coordinates, even if we interrupted a zoom mid-transition.
  function camera(slide, target) {
    if (!target) return 'translate(0, 0) scale(1)'
    const { clientWidth: w, clientHeight: h } = stage
    const view = slide.getBoundingClientRect()
    const box = target.getBoundingClientRect()
    const unit = w / view.width
    const x = (box.left + box.width / 2 - view.left) * unit
    const y = (box.top + box.height / 2 - view.top) * unit
    const scale = Math.min(3.5, .84 * w / (box.width * unit), .8 * h / (box.height * unit))
    return `translate(${w / 2 - x * scale}px, ${h / 2 - y * scale}px) scale(${scale})`
  }

  let current = -1
  let timer
  function show(index, play = false) {
    clearTimeout(timer)
    timer = undefined
    const prev = frames[current]
    current = Math.max(0, Math.min(index, frames.length - 1))
    const { slide, beat, id, reached, ranges, zoom, dim, ms } = frames[current]
    if (prev && prev.slide !== slide) prev.slide.inert = true
    slide.dataset.beat = beat
    if (id) slide.dataset.step = id
    else delete slide.dataset.step
    slide.dataset.reached = reached
    slide.toggleAttribute('data-zoomed', !!zoom)
    for (const el of slide.querySelectorAll('[data-peer]')) el.toggleAttribute('data-dim', dim.has(el))
    for (const { el, first, last } of ranges) {
      const hidden = beat < first || beat > last
      el.toggleAttribute('data-off', hidden)
      el.toggleAttribute('inert', hidden)
    }
    slide.style.transform = camera(slide, zoom)
    if (slide.inert) {
      // Commit the destination before fading in, without flashing later reveals.
      slide.getBoundingClientRect()
      slide.inert = false
    }
    if (play && current < frames.length - 1) timer = setTimeout(() => show(current + 1, true), ms)
  }

  function fit() {
    stage.style.setProperty('--fit', Math.min(innerWidth / stage.clientWidth, innerHeight / stage.clientHeight))
  }
  function jump() {
    const ref = location.hash.slice(1)
    show(/^\d+$/.test(ref) ? Number(ref) - 1 : frames.findIndex(f => f.id === ref))
  }
  function replay() {
    stage.classList.remove('ready')
    frames[current].slide.inert = true
    stage.getBoundingClientRect()
    show(0, true)
    stage.getBoundingClientRect()
    stage.classList.add('ready')
  }
  window.addEventListener('resize', fit)
  window.addEventListener('hashchange', jump)
  window.addEventListener('pointermove', () => document.body.classList.remove('quiet'))
  window.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
    if (event.target.closest('input, textarea, select, button, [contenteditable]')) return
    switch (event.key.toLowerCase()) {
      case ' ': case 'arrowright': case 'pagedown': show(current + 1); break
      case 'arrowleft': case 'pageup': show(current - 1); break
      case 'r': replay(); break
      case 'home': show(0); break
      case 'end': show(frames.length - 1); break
      case 'p': show(current === frames.length - 1 ? 0 : current, timer === undefined); break
      case 'f': document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); break
      default: return
    }
    document.body.classList.add('quiet')
    event.preventDefault()
  })
  fit()
  jump()
  document.fonts.ready.then(() => {
    const { slide, zoom } = frames[current]
    slide.style.transform = camera(slide, zoom)
    stage.getBoundingClientRect()
    stage.classList.add('ready')
  })
}

try { start(document.getElementById('stage')) }
catch (error) {
  // Bad author input should be actionable, not a blank recording.
  const message = document.createElement('p')
  message.style.cssText = 'margin:10vh 8vw;white-space:pre-wrap;overflow-wrap:anywhere'
  message.textContent = error.message
  document.body.replaceChildren(message)
  console.error(error.message)
}
