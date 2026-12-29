const { readFileSync } = require('node:fs')
const { Range, StatusBarAlignment, ThemeColor, Uri, window } = require('vscode')

const palettes = {
  ai: ['#9247dc', '#d2a3ff'],
  build: ['#e28b07', '#ffca41'],
  test: ['#227dec', '#62ceff'],
  success: ['#09935c', '#56edac'],
  failure: ['#dc1947', '#ff5a78']
}

function svgUri(svg) {
  return Uri.parse('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'))
}

function tint(svg, signal) {
  if (signal === 'idle') return svg
  const [base, glow] = palettes[signal]
  return svg.replace(/#(?:ff4200|ff4400|ff480e|ff551f|ff6327|ed611f)/g, base)
    .replace(/#(?:ff8327|ff8b38|ff944c|ffad52)/g, glow)
}

function signalColor(pulse, radarAI, local) {
  if (radarAI) return 'ai'
  // Local errors already have a marker on their line.
  if (pulse === 'failure' && local?.issues.size) return 'idle'
  if (pulse === 'idle' && local?.radarHint && !local.issues.size) return 'build'
  return Object.hasOwn(palettes, pulse) ? pulse : 'idle'
}

function cursorLight(contentIconPath) {
  return window.createTextEditorDecorationType({
    after: { contentIconPath, width: '300px', height: '12px', margin: '-12px -316px 0 16px' }
  })
}

function lights(image, circuit, spark, signal) {
  const beam = cursorLight(signal === 'idle' ? image('lichtspur') : svgUri(tint(spark, signal)))
  const url = svgUri(tint(circuit, signal)).toString(true)
  // Register the image once. Individual rows only position and crop this same animation.
  const type = window.createTextEditorDecorationType({
    before: {
      contentText: '\u200b',
      textDecoration: 'none; position:absolute; pointer-events:none; background-repeat:no-repeat; background-image:url("' + url + '")'
    }
  })
  return { beam, route: { type, url } }
}

function progressMeter(editor) {
  if (!editor) return ''
  const fraction = editor.selection.active.line / Math.max(1, editor.document.lineCount - 1)
  const progress = Math.round(fraction * 30)
  let meter = ''
  for (let group = 0; group < 30; group += 5) {
    const level = Math.min(5, Math.max(0, progress - group))
    meter += '$(zeile30-ticks-' + level + ')'
  }
  return meter
}

function createMotion(context, image) {
  const circuit = readFileSync(image('route').fsPath, 'utf8')
  const spark = readFileSync(image('lichtspur').fsPath, 'utf8')
  const errorLight = svgUri(tint(spark, 'failure').replace('viewBox="0 0 300 12"', 'viewBox="118 0 110 12"')
    .replace('width="300"', 'width="110"')).toString(true)
  const still = cursorLight(image('ruhe'))
  const control = window.createStatusBarItem('zeile30.motion', StatusBarAlignment.Left, 1000)
  control.name = 'Zeile 30'
  control.color = new ThemeColor('tab.activeForeground')

  let signal = 'idle'
  let current = lights(image, circuit, spark, signal)
  let animate = true
  let owner

  function disposeLights() {
    current.beam.dispose()
    current.route.type.dispose()
  }
  context.subscriptions.push(control, still, { dispose: disposeLights })

  function setSignal(next) {
    if (signal === next) return false
    disposeLights()
    signal = next
    current = lights(image, circuit, spark, next)
    return true
  }

  function configure(enabled, paused, reduced) {
    const next = !paused && !reduced
    if (owner && (animate !== next || !enabled || owner !== window.activeTextEditor)) {
      if (window.visibleTextEditors.includes(owner)) owner.setDecorations(animate ? current.beam : still, [])
      owner = undefined
    }
    animate = next
    control.command = reduced ? undefined : 'zeile30.toggleMotion'
    control.tooltip = reduced ? 'Bewegung in VS Code reduziert' : paused ? 'Lichtspur animieren' : 'Lichtspur anhalten'
    control.accessibilityInformation = { label: 'Zeile 30 · ' + control.tooltip }
    if (enabled) control.show()
    else control.hide()
  }

  function draw(editor, writing, occupied) {
    let button = ''
    if (control.command && !writing) button = animate ? '$(debug-pause)' : '$(play)'
    const text = '$(zeile30-mark)  ' + progressMeter(editor) + '  ' + button
    if (text !== control.text) control.text = text
    if (!editor || editor.selection.active.line >= editor.document.lineCount) return
    const end = editor.document.lineAt(editor.selection.active.line).range.end
    editor.setDecorations(animate ? current.beam : still, occupied ? [] : [new Range(end, end)])
    owner = editor
  }

  return {
    setSignal, configure, draw, errorLight,
    get route() { return current.route },
    get animate() { return animate }
  }
}

module.exports = { createMotion, signalColor, svgUri }
