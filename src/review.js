// Evaluated only in the checker, never included in the presentation.
const stage = document.getElementById('stage')
const deck = [...stage.children]
const issues = new Set()
const ids = new Set()
for (const el of document.querySelectorAll('[id]')) {
  if (ids.has(el.id)) issues.add(`Duplicate HTML id #${el.id}`)
  ids.add(el.id)
}
const inline = value => !value || /^(?:data:|#)/i.test(value.trim())
for (const el of document.querySelectorAll('[src],[poster],link,use,image,object,script')) {
  for (const attr of ['src', 'href', 'xlink:href', 'data', 'poster']) {
    const value = el.getAttribute(attr)
    if (!inline(value)) issues.add(`Non-inline resource: ${value}`)
  }
}
for (const img of document.images) {
  if (!img.complete || !img.naturalWidth) issues.add(`Broken image: ${img.src.slice(0, 60)}`)
}
const names = new Set(deck.flatMap(s => JSON.parse(s.dataset.beats).map(b => b.id)))
const styles = [...document.querySelectorAll('style,[style]')].map(el => el.tagName === 'STYLE' ? el.textContent : el.getAttribute('style')).join('\n')
for (const [, , url] of styles.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
  if (!inline(url)) issues.add(`Non-inline resource: ${url}`)
}
for (const [, , name] of styles.matchAll(/\[data-(?:step|reached)\s*~?=\s*(['"]?)([\w-]+)\1\s*\]/g)) {
  if (!names.has(name)) issues.add(`CSS references unknown beat "${name}"`)
}

function settle() {
  // Advance finite transitions to their destination, without changing reduced-motion CSS.
  for (const animation of document.getAnimations()) {
    if (Number.isFinite(animation.effect.getComputedTiming().endTime)) animation.finish()
    else { animation.pause(); animation.currentTime = 500 }
  }
  stage.getBoundingClientRect()
}

const visible = el => !el.closest('[data-off]') && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
const outside = (box, frame) => box.left < frame.left - 3 || box.right > frame.right + 3 ||
  box.top < frame.top - 3 || box.bottom > frame.bottom + 3

function press(key) {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

function review(key, slideNumber, beat, id) {
  press(key)
  settle()
  const errors = new Set()
  const slide = deck[slideNumber - 1]
  if (!slide || slide.inert || +slide.dataset.beat !== beat || slide.dataset.step !== id ||
      deck.some(s => s !== slide && !s.inert)) return ['Navigation landed on the wrong beat']
  const { zoom, focus } = JSON.parse(slide.dataset.beats)[beat - 1]
  const bareText = [...slide.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.data.trim())
  if (!bareText && ![...slide.querySelectorAll('*')].some(visible)) errors.add('All slide contents are hidden')
  const frame = stage.getBoundingClientRect()
  const target = zoom ? slide.querySelector(zoom) : slide
  const focused = focus ? slide.querySelectorAll(focus) : []
  for (const el of new Set([target, ...focused])) {
    const box = el.getBoundingClientRect()
    const name = el.id ? `#${el.id}` : el === target ? zoom : focus
    if (!visible(el) || !box.width || !box.height) errors.add(`Hidden or empty target ${name}`)
    if (outside(box, frame)) errors.add(`Target ${name} is cropped`)
    if (el === target && (Math.abs(box.left + box.right - frame.left - frame.right) > 6 ||
        Math.abs(box.top + box.bottom - frame.top - frame.bottom) > 6)) {
      errors.add(`Camera missed ${name}; frame a fixed-size wrapper, not a moving element`)
    }
  }
  // Zoom intentionally crops context. Check the framed region, not its surroundings.
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let text
  while ((text = walker.nextNode())) {
    const el = text.parentElement
    if (!text.data.trim() || el.closest('style,script,defs,title,desc,[data-bleed]') || !visible(el)) continue
    range.selectNodeContents(text)
    const label = JSON.stringify(text.data.trim().slice(0, 48))
    for (const box of range.getClientRects()) {
      if (!box.width || !box.height) continue
      if (outside(box, frame)) errors.add(`Text leaves stage: ${label}`)
      for (let parent = el; parent && parent !== slide; parent = parent.parentElement) {
        const clips = getComputedStyle(parent).overflow !== 'visible'
        if ((clips || parent.matches('.card, [data-fit]')) && outside(box, parent.getBoundingClientRect())) {
          errors.add(`Text spills outside ${parent.id ? '#' + parent.id : parent.className || parent.localName}: ${label}`)
          break
        }
      }
    }
  }
  for (const el of target.querySelectorAll('img,video,canvas,svg,[data-fit]')) {
    if (!visible(el) || el.closest('[data-bleed]') || !outside(el.getBoundingClientRect(), frame)) continue
    // Cropped illustrations (e.g. a waveform inside a window) can intentionally bleed.
    let parent = el.parentElement
    while (parent !== slide && getComputedStyle(parent).overflow === 'visible') parent = parent.parentElement
    if (parent === slide || outside(parent.getBoundingClientRect(), frame)) errors.add(`Graphic leaves stage: ${el.outerHTML.split('>')[0].slice(0, 90)}>`)
  }
  return [...errors]
}

// Replay just one change, then sample its CSS animations on the same timeline.
let motion
function isolate(index) {
  press('Home')
  settle()
  for (let i = 1; i < index; i++) { press('ArrowRight'); settle() }
  if (index) press('ArrowRight')
  else { press('r'); press('Home') }
  motion = document.getAnimations().filter(a => a.playState === 'running')
  motion.forEach(a => a.pause())
  return Math.max(0, ...motion.map(a => a.effect.getComputedTiming().endTime).filter(Number.isFinite))
}
function seek(ms) {
  motion.forEach(a => { a.currentTime = ms })
  stage.getBoundingClientRect()
}

// Compose thumbnails offscreen. The full-size PNGs remain available for inspection.
let canvas, context, columns
function startSheet(count) {
  columns = Math.min(count, count > 12 ? 4 : count > 4 ? 3 : 2)
  canvas = document.createElement('canvas')
  canvas.width = columns * 448
  canvas.height = Math.ceil(count / columns) * 288
  context = canvas.getContext('2d')
  context.fillStyle = '#272930'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
}
async function thumbnail(index, png, label) {
  const img = new Image()
  img.src = 'data:image/png;base64,' + png
  await img.decode()
  const x = (index % columns) * 448 + 8, y = Math.floor(index / columns) * 288 + 8
  context.drawImage(img, x, y, 432, 243)
  context.fillStyle = '#dce2ee'
  context.font = '16px monospace'
  context.fillText(label, x + 2, y + 268, 425)
}
function sheet() { return canvas.toDataURL('image/jpeg', .91).split(',')[1] }
;[...issues]
