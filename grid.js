const { ColorThemeKind, Range, window, workspace } = require('vscode')
const { svgUri } = require('./motion')

// The route.svg viewBox spans x = 300…840 and 30 rows at a design height of 21px.
const routeStart = 300
const routeWidth = 540
const routeEnd = routeStart + routeWidth
const period = 30
const gridWidth = 2880

function geometry(editor) {
  const { document } = editor
  const settings = workspace.getConfiguration('editor', document)
  const size = settings.get('fontSize')
  const lineHeight = settings.get('lineHeight') || (process.platform === 'darwin' ? 1.5 : 1.35)
  const height = Math.round(lineHeight < 8 ? size * lineHeight : lineHeight)
  // shortcut: estimate JetBrains Mono advances until VS Code exposes glyph metrics.
  const cell = size * 0.62 + settings.get('letterSpacing')
  return { cell, height, tabSize: editor.options.tabSize, version: document.version }
}

// Only draw to the right of the text. Whole 60px steps keep the columns aligned.
function gridStart(line, cell, tabSize) {
  if (!line.range.end.character) return 0
  if (line.range.end.character * cell >= gridWidth) return gridWidth
  const columns = line.text.replaceAll('\t', ' '.repeat(tabSize))
    .replace(/[\u2e80-\u9fff\uac00-\ud7af\uff01-\uff60]/g, '  ').length
  return Math.ceil((columns * cell + 12) / 60) * 60
}

function gridRow(row, left, mesh, dim) {
  const range = new Range(row, 0, row, 0)
  const before = {
    contentIconPath: mesh,
    width: gridWidth + 'px',
    height: '11px',
    margin: `-11px -${gridWidth + left}px 0 ${left}px`
  }
  if (dim) before.textDecoration = 'none; opacity: .27'
  return { left, strip: { range, renderOptions: { before } } }
}

// Keep each crop anchored to its own line, including across folds and soft wraps.
function routeRow(range, left, height) {
  const x = Math.max(routeStart, left)
  const y = (range.start.line % period) * height
  const rise = Math.round(5 * height / 21)
  const before = {
    textDecoration: `none; top:-${rise}px; left:${x}px; width:${routeEnd - x}px; height:${height}px; ` +
      `background-size:${routeWidth}px ${period * height}px; background-position:${routeStart - x}px -${y}px`
  }
  return { range, renderOptions: { before } }
}

// The decoration follows the last visual line, including soft wraps.
function gridBelow(end, height, light, continuation, left = routeEnd) {
  const y = (2 - (end.line + 1) % 3) * height + 5.5
  const line = light ? '#71350419' : '#ffbb9316'
  const dot = light ? '#a84b143a' : '#ffb98748'
  const tile = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="${3 * height}">
    <path d="M30 0v11M30 ${height}v11M30 ${height * 2}v11" stroke="#bf7f4421"/>
    <path d="M0 ${y}h60M26 ${y}h8M30 ${y - 4}v8" stroke="${line}"/>
    <circle cx="30" cy="${y}" r="1.35" fill="${dot}"/>
  </svg>`)
  // The turns in route.svg sit 5px below the center of each 21px row.
  // Overlap one pixel to cover rounding of the editor's text baseline.
  const overlap = 1
  const rise = continuation ? Math.round(5 * height / 21) + overlap : 0
  const inset = Math.floor((height - 11) / 2)
  let joinStyle = ''
  let background = `url("${tile.toString(true)}") 0 ${inset}px repeat content-box`
  if (continuation) {
    const offset = overlap - ((end.line + 1) % period) * height
    background = `url("${continuation}") ${routeStart}px ${offset}px / ${routeWidth}px ${period * height}px repeat-y, ${background}`
    // Only the trail may extend into the padding. The grid starts below it.
    joinStyle = `margin-top: -${rise}px; padding-top: ${rise}px; `
    if (left > routeStart) {
      // Keep the overlap clear of long lines and diagnostics.
      joinStyle += `clip-path: polygon(${left}px 0, 100% 0, 100% 100%, 0 100%, 0 ${rise}px, ${left}px ${rise}px); `
    }
  }
  // shortcut: VS Code has no below-line slot. Keep all sizing in the scoped
  // style so a renderer that ignores it gets only a zero-width space.
  const after = {
    contentText: '\u200b',
    textDecoration: 'none; position: absolute; pointer-events: none; top: 100%; left: 0; ' +
      `width: 100vw; height: 100vh; ${joinStyle}background: ${background}`
  }
  return { range: new Range(end, end), renderOptions: { after } }
}

function visibleRows(editor, busy, layout, previous, ticks) {
  const { cell, tabSize, version, mesh, dim } = layout
  // Scrolling only exposes a few new lines. Keep no measurements outside the viewport.
  const unchanged = previous && previous.version === version && previous.cell === cell && previous.tabSize === tabSize
  const rows = new Map()
  const last = editor.document.lineCount - 1
  for (const { start, end } of editor.visibleRanges) {
    const stop = Math.min(end.line, last)
    for (let row = start.line; row <= stop; row++) {
      if (busy.has(row)) continue
      const entry = previous?.rows.get(row)
      if (entry && unchanged) {
        rows.set(row, entry)
        continue
      }
      const left = gridStart(editor.document.lineAt(row), cell, tabSize)
      if (left >= gridWidth) continue
      const image = (row + 1) % 3 === 0 ? mesh : ticks
      rows.set(row, entry?.left === left ? entry : gridRow(row, left, image, dim))
    }
  }
  return rows
}

function createGrid(context, image, motion) {
  const grid = window.createTextEditorDecorationType({})
  const ticks = image('raster')
  const lightMesh = image('kalkstein')
  const darkMesh = image('basalt')
  const layouts = new WeakMap()
  context.subscriptions.push(grid)

  function clear(editor) {
    editor.setDecorations(grid, [])
    if (layouts.get(editor)?.route === motion.route) editor.setDecorations(motion.route.type, [])
    layouts.delete(editor)
  }

  function draw(editor, busy, dim, moved = false) {
    const { document, visibleRanges } = editor
    const light = window.activeColorTheme.kind === ColorThemeKind.Light
    const route = motion.animate && !dim && editor === window.activeTextEditor ? motion.route : undefined
    const previous = layouts.get(editor)
    const last = document.lineCount - 1
    // VS Code can report the old viewport during an edit at EOF.
    const atEnd = (moved && previous?.atEnd) || visibleRanges.some(range => range.end.line === last)
    const layout = { ...geometry(editor), mesh: light ? lightMesh : darkMesh, dim, route, atEnd }
    const { height, mesh } = layout
    const reuse = previous?.mesh === mesh && previous.height === height && previous.dim === dim
    const rows = visibleRows(editor, busy, layout, reuse ? previous : undefined, ticks)
    layout.rows = rows
    layouts.set(editor, layout)

    let changed = !reuse || moved || previous.atEnd !== atEnd || previous.rows.size !== rows.size
    const strips = []
    const lights = []
    for (const [row, entry] of rows) {
      changed ||= previous.rows.get(row) !== entry
      strips.push(entry.strip)
      if (route && entry.left < routeEnd) {
        entry.light ??= routeRow(entry.strip.range, entry.left, height)
        lights.push(entry.light)
      }
    }
    if (!changed && previous.route === route) return
    if (atEnd) {
      const below = gridBelow(document.lineAt(last).range.end, height, light, route?.url, rows.get(last)?.left)
      if (dim) below.renderOptions.after.textDecoration += '; opacity: .27'
      strips.push(below)
    }
    if (changed || atEnd) editor.setDecorations(grid, strips)
    if (route || previous?.route === motion.route) editor.setDecorations(motion.route.type, lights)
  }

  return { draw, clear, layout: editor => layouts.get(editor) }
}

module.exports = { createGrid }
