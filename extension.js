const { readFileSync } = require('node:fs')
const { ColorThemeKind, DiagnosticSeverity, Range, StatusBarAlignment, ThemeColor, Uri, commands, languages, window, workspace } = require('vscode')

const { editorTools } = require('./editor')
const { projectColors } = require('./project')

function selectedTheme() {
  const settings = workspace.getConfiguration()
  if (!settings.get('window.autoDetectColorScheme')) return settings.get('workbench.colorTheme')

  // In automatic mode workbench.colorTheme can still name the last manual choice.
  const scheme = window.activeColorTheme.kind
  if (scheme === ColorThemeKind.Dark) return settings.get('workbench.preferredDarkColorTheme')
  if (scheme === ColorThemeKind.Light) return settings.get('workbench.preferredLightColorTheme')
}

exports.activate = context => {
  const themes = context.extension.packageJSON.contributes.themes
  const svgUri = svg => Uri.parse('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'))
  const image = name => Uri.joinPath(context.extensionUri, 'art', name + '.svg')

  // Keep the images within one row and cancel their width so text and hit targets stay put.
  const grid = window.createTextEditorDecorationType({})
  const ticks = image('raster')
  const lightMesh = image('kalkstein')
  const darkMesh = image('basalt')
  const trail = contentIconPath => window.createTextEditorDecorationType({
    after: { contentIconPath, width: '300px', height: '12px', margin: '-12px -316px 0 16px' }
  })
  const original = trail(image('lichtspur'))
  const still = trail(image('ruhe'))
  let animated = original
  const control = window.createStatusBarItem('zeile30.motion', StatusBarAlignment.Left, 1000)
  control.name = 'Zeile 30'
  control.color = new ThemeColor('tab.activeForeground')

  let enabled = false
  let paused = false
  let beam = animated
  let writing, idle
  const diagnosticRows = new WeakMap()
  function diagnostics(document) {
    if (diagnosticRows.has(document)) return diagnosticRows.get(document)
    const busy = new Set()
    const issues = new Map()
    let radarHint = false
    for (const item of languages.getDiagnostics(document.uri)) {
      const row = item.range.start.line
      busy.add(row)
      if (item.source === 'Language Radar' && item.severity > DiagnosticSeverity.Warning) radarHint = true
      if (item.severity === DiagnosticSeverity.Error ||
          (item.source === 'Language Radar' && item.severity === DiagnosticSeverity.Warning)) {
        if (!issues.has(row) || item.severity < issues.get(row).severity) issues.set(row, item)
      }
    }
    const result = { busy, issues, radarHint }
    diagnosticRows.set(document, result)
    return result
  }

  // Each image shows one line of the same 30-line circuit. A tall overlay would intercept clicks.
  const circuit = readFileSync(image('route').fsPath, 'utf8')
  const spark = readFileSync(image('lichtspur').fsPath, 'utf8')
  const palettes = {
    ai: ['#9247dc', '#d2a3ff'],
    build: ['#e28b07', '#ffca41'],
    test: ['#227dec', '#62ceff'],
    success: ['#09935c', '#56edac'],
    failure: ['#dc1947', '#ff5a78']
  }
  function tint(svg, [base, glow]) {
    return svg.replace(/#(?:ff4200|ff4400|ff480e|ff551f|ff6327|ed611f)/g, base)
      .replace(/#(?:ff8327|ff8b38|ff944c|ffad52)/g, glow)
  }
  const project = projectColors(context, refresh)
  const errorLight = svgUri(tint(spark, palettes.failure).replace('viewBox="0 0 300 12"', 'viewBox="118 0 110 12"')
    .replace('width="300"', 'width="110"')).toString(true)
  const tools = editorTools(context, project, diagnostics, drawBeam, endWriting, errorLight)
  let wire = circuit
  let signal = 'idle'
  let pulse = 'idle'
  let radarAI = false
  function setPulse(value) {
    pulse = Object.hasOwn(palettes, value) ? value : 'idle'
    updateSignal()
  }

  function updateSignal() {
    const document = window.activeTextEditor?.document
    // File-local errors have a precise marker. Keep workspace task signals for builds and tests.
    const local = document && diagnostics(document)
    let next = pulse
    if (radarAI) next = 'ai'
    else if (pulse === 'failure' && local?.issues.size) next = 'idle'
    else if (pulse === 'idle' && local?.radarHint && !local.issues.size) next = 'build'
    if (signal === next) return
    signal = next
    const previous = animated
    if (next === 'idle') {
      wire = circuit
      animated = original
    } else {
      wire = tint(circuit, palettes[next])
      animated = trail(svgUri(tint(spark, palettes[next])))
    }
    refresh()
    if (previous !== original) previous.dispose()
  }
  const route = window.createTextEditorDecorationType({})
  const layouts = new WeakMap()

  // Only draw to the right of the text. Whole 60px steps keep the columns aligned.
  function gridStart(line, cell, tabSize) {
    if (!line.range.end.character) return 0
    if (line.range.end.character * cell >= 2880) return 2880
    const columns = line.text.replaceAll('\t', ' '.repeat(tabSize))
      .replace(/[\u2e80-\u9fff\uac00-\ud7af\uff01-\uff60]/g, '  ').length
    return Math.ceil((columns * cell + 12) / 60) * 60
  }

  function routeImage(row, left, height, elapsed, lines = 1) {
    const width = 840 - left
    const svg = wire.replace('viewBox="300 0 540 630"',
      `width="${width}" height="${height * lines}" viewBox="${left} ${row * 21} ${width} ${21 * lines}" style="--delay:-${elapsed}ms"`)
    return svgUri(svg)
  }

  function routeStrip(row, left, height, elapsed) {
    const before = {
      contentIconPath: routeImage(row, left, height, elapsed),
      width: (840 - left) + 'px',
      height: height + 'px',
      margin: `-${height}px -840px 0 ${left}px`
    }
    return { before }
  }

  // The decoration follows the last visual line, including soft wraps.
  function gridBelow(end, height, light, continuation, left = 840) {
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
      const offset = overlap - ((end.line + 1) % 30) * height
      background = `url("${continuation}") 300px ${offset}px repeat-y, ${background}`
      // Only the trail may extend into the padding. The grid starts below it.
      joinStyle = `margin-top: -${rise}px; padding-top: ${rise}px; `
      if (left > 300) {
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

  function drawGrid(editor, moved = false) {
    const { document } = editor
    const settings = workspace.getConfiguration('editor', document)
    const size = settings.get('fontSize')
    const lineHeight = settings.get('lineHeight') || (process.platform === 'darwin' ? 1.5 : 1.35)
    const height = Math.round(lineHeight < 8 ? size * lineHeight : lineHeight)
    // shortcut: estimate JetBrains Mono advances until VS Code exposes glyph metrics.
    const cell = size * 0.62 + settings.get('letterSpacing')
    const mesh = window.activeColorTheme.kind === ColorThemeKind.Light ? lightMesh : darkMesh
    const tabSize = editor.options.tabSize
    const { busy } = diagnostics(document)
    const dim = writing === editor
    const animate = !dim && editor === window.activeTextEditor && beam === animated
    const previous = layouts.get(editor)
    const rows = new Map()
    const images = new Map()
    const strips = []
    const lights = []
    // Join the current cycle when scrolling brings a new strip into view.
    const elapsed = Math.round(performance.now()) % 3300
    // Keep the animation clock of matching strips. Only the visible layout
    // holds images, so scrolling a long file cannot grow a document-wide cache.
    let changed = moved

    for (const { start, end } of editor.visibleRanges) {
      for (let row = start.line; row <= Math.min(end.line, document.lineCount - 1); row++) {
        if (busy.has(row)) continue
        const left = gridStart(document.lineAt(row), cell, tabSize)
        if (left >= 2880) continue
        let entry = previous?.rows.get(row)
        const x = Math.max(left, 300)
        const phase = row % 30
        const key = phase + ':' + x
        if (!entry || entry.left !== left) {
          changed = true
          const range = new Range(row, 0, row, 0)
          const before = {
            contentIconPath: (row + 1) % 3 === 0 ? mesh : ticks,
            width: '2880px',
            height: '11px',
            margin: `-11px -${2880 + left}px 0 ${left}px`
          }
          if (dim) before.textDecoration = 'none; opacity: .27'
          entry = { left, strip: { range, renderOptions: { before } } }
          if (animate && left < 840) {
            const renderOptions = images.get(key) || previous?.images.get(key) || routeStrip(phase, x, height, elapsed)
            entry.light = { range, renderOptions }
          }
        }
        rows.set(row, entry)
        strips.push(entry.strip)
        if (entry.light) {
          images.set(key, entry.light.renderOptions)
          lights.push(entry.light)
        }
      }
    }
    const last = document.lineCount - 1
    // During a line edit VS Code can still report the old visible range.
    // Keep the tile mounted until the next visible range event.
    const atEnd = (moved && previous?.atEnd) || editor.visibleRanges.some(range => range.end.line === last)
    if (!changed && rows.size === previous?.rows.size && previous.atEnd === atEnd) return
    // Reuse a single animated tile when typing changes the last line.
    const continuation = atEnd && animate
      ? previous?.continuation ?? routeImage(0, 300, height, elapsed, 30).toString(true)
      : undefined
    if (atEnd) {
      const below = gridBelow(document.lineAt(last).range.end, height, mesh === lightMesh, continuation, rows.get(last)?.left)
      if (dim) below.renderOptions.after.textDecoration += '; opacity: .27'
      strips.push(below)
    }
    editor.setDecorations(grid, strips)
    editor.setDecorations(route, lights)
    layouts.set(editor, { rows, images, atEnd, continuation, height })
  }

  function drawBeam() {
    if (!enabled) return
    const editor = window.activeTextEditor
    let meter = ''
    if (editor) {
      const fraction = editor.selection.active.line / Math.max(1, editor.document.lineCount - 1)
      const progress = Math.round(fraction * 30)
      for (let group = 0; group < 30; group += 5) {
        const level = Math.min(5, Math.max(0, progress - group))
        meter += '$(zeile30-ticks-' + level + ')'
      }
    }
    const button = !control.command || writing ? '' : beam === animated ? '$(debug-pause)' : '$(play)'
    const text = '$(zeile30-mark)  ' + meter + '  ' + button
    if (text !== control.text) control.text = text
    if (!editor) return
    const { document, selection } = editor
    const row = selection.active.line
    if (row >= document.lineCount) return
    // Leave room for inline diagnostics such as Error Lens.
    const marked = tools.render(editor, layouts.get(editor), beam === animated)
    const occupied = marked || diagnostics(document).busy.has(row)
    const end = document.lineAt(row).range.end
    editor.setDecorations(beam, occupied ? [] : [new Range(end, end)])
  }

  function refresh() {
    const theme = selectedTheme()
    enabled = themes.some(t => t.label === theme)
    if (!enabled) {
      writing = undefined
      clearTimeout(idle)
    }
    tools.enable(enabled)
    const reduced = workspace.getConfiguration('workbench').get('reduceMotion') === 'on'
    const previous = beam
    beam = paused || reduced ? still : animated
    control.command = reduced ? undefined : 'zeile30.toggleMotion'
    control.tooltip = reduced ? 'Bewegung in VS Code reduziert' : paused ? 'Lichtspur animieren' : 'Lichtspur anhalten'
    control.accessibilityInformation = { label: 'Zeile 30 · ' + control.tooltip }
    if (enabled) control.show()
    else control.hide()

    for (const editor of window.visibleTextEditors) {
      layouts.delete(editor)
      if (beam !== previous) editor.setDecorations(previous, [])
      if (enabled) drawGrid(editor)
      else {
        editor.setDecorations(grid, [])
        editor.setDecorations(route, [])
      }
      if (!enabled || editor !== window.activeTextEditor) editor.setDecorations(beam, [])
    }
    drawBeam()
  }

  function endWriting() {
    clearTimeout(idle)
    const editor = writing
    writing = undefined
    tools.reset()
    if (!enabled || !editor || !window.visibleTextEditors.includes(editor)) return
    updateSignal()
    layouts.delete(editor)
    drawGrid(editor)
    tools.select(editor)
  }

  function edit({ document, contentChanges }) {
    if (!enabled || !contentChanges.length) return
    const editor = window.activeTextEditor
    if (editor?.document === document) {
      if (tools.focus) {
        clearTimeout(idle)
        idle = setTimeout(endWriting, 1500)
        if (writing !== editor) {
          writing = editor
          tools.startWriting()
          layouts.delete(editor)
          drawGrid(editor)
          drawBeam()
        }
      } else {
        tools.reset()
        tools.select(editor)
      }
    }
    // Decorations track single-line edits automatically while the grid is dim.
    // Rebuild only for structural edits or a second visible editor on the same document.
    const moved = contentChanges.some(c => !c.range.isSingleLine || c.text.includes('\n'))
    for (const visible of window.visibleTextEditors) {
      if (visible.document === document && (visible !== writing || moved)) drawGrid(visible, moved)
    }
  }

  context.subscriptions.push(
    { dispose() { clearTimeout(idle) } },
    grid, route, original, still, control,
    { dispose() { if (animated !== original) animated.dispose() } },
    commands.registerCommand('zeile30.toggleMotion', () => {
      paused = !paused
      refresh()
    }),
    window.onDidChangeActiveColorTheme(refresh),
    workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('workbench') || event.affectsConfiguration('window.autoDetectColorScheme') ||
        event.affectsConfiguration('editor.fontSize') || event.affectsConfiguration('editor.lineHeight') ||
        event.affectsConfiguration('editor.letterSpacing') || event.affectsConfiguration('editor.tabSize')) refresh()
    }),
    window.onDidChangeActiveTextEditor(editor => {
      clearTimeout(idle)
      writing = undefined
      tools.reset()
      updateSignal()
      refresh()
      tools.select(editor)
    }),
    window.onDidChangeVisibleTextEditors(editors => {
      for (const editor of editors) diagnosticRows.delete(editor.document)
      refresh()
    }),
    window.onDidChangeTextEditorVisibleRanges(({ textEditor }) => {
      if (!enabled) return
      drawGrid(textEditor)
      if (textEditor === window.activeTextEditor && tools.tracing) drawBeam()
    }),
    window.onDidChangeTextEditorOptions(({ textEditor }) => {
      if (!enabled) return
      layouts.delete(textEditor)
      drawGrid(textEditor)
      if (textEditor === window.activeTextEditor) drawBeam()
    }),
    workspace.onDidChangeTextDocument(edit),
    window.onDidChangeTextEditorSelection(({ textEditor }) => tools.select(textEditor)),
    languages.onDidChangeDiagnostics(({ uris }) => {
      const changed = new Set(uris.map(uri => uri.toString()))
      for (const editor of window.visibleTextEditors) {
        if (!changed.has(editor.document.uri.toString())) continue
        diagnosticRows.delete(editor.document)
        if (!enabled || editor === writing) continue
        drawGrid(editor)
        if (editor === window.activeTextEditor) {
          updateSignal()
          tools.select(editor)
        }
      }
    })
  )
  updateSignal()
  refresh()
  tools.select(window.activeTextEditor)
  return { ...project, setPulse, setRadarAI(active) { radarAI = active === true; updateSignal() } }
}
