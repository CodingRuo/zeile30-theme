const { ColorThemeKind, Uri, commands, languages, window, workspace } = require('vscode')
const { editorTools } = require('./editor')
const { createGrid } = require('./grid')
const { createMarkers } = require('./markers')
const { createMotion, signalColor } = require('./motion')
const { readDiagnostics } = require('./problems')
const { projectColors, projectBadge } = require('./project')

function selectedTheme() {
  const settings = workspace.getConfiguration()
  if (!settings.get('window.autoDetectColorScheme')) return settings.get('workbench.colorTheme')

  // In automatic mode workbench.colorTheme can still name the last manual choice.
  const scheme = window.activeColorTheme.kind
  if (scheme === ColorThemeKind.Dark) return settings.get('workbench.preferredDarkColorTheme')
  if (scheme === ColorThemeKind.Light) return settings.get('workbench.preferredLightColorTheme')
}

const appearance = [
  'window.autoDetectColorScheme', 'workbench.colorTheme', 'workbench.preferredDarkColorTheme',
  'workbench.preferredLightColorTheme', 'workbench.reduceMotion', 'editor.fontSize',
  'editor.lineHeight', 'editor.letterSpacing', 'editor.tabSize'
]

exports.activate = context => {
  const themes = context.extension.packageJSON.contributes.themes
  const image = name => Uri.joinPath(context.extensionUri, 'art', name + '.svg')
  const motion = createMotion(context, image)
  const grid = createGrid(context, image, motion)
  const render = createMarkers(context, motion.errorLight)
  const tools = editorTools(context, diagnostics, repaint, updateActiveGrid)
  const project = projectColors(context, () => updateBadge(tools.enabled))
  const updateBadge = projectBadge(context, project)
  const diagnosticRows = new WeakMap()
  let paused = false
  let pulse = 'idle'
  let radarAI = false

  function diagnostics(document) {
    if (!diagnosticRows.has(document)) diagnosticRows.set(document, readDiagnostics(document))
    return diagnosticRows.get(document)
  }

  function drawGrid(editor, moved = false) {
    const dim = tools.state.kind === 'writing' && tools.state.editor === editor
    grid.draw(editor, diagnostics(editor.document).busy, dim, moved)
  }

  function repaint() {
    const editor = tools.enabled ? window.activeTextEditor : undefined
    const state = tools.state
    render(editor, state, grid.layout(editor), motion.animate)
    if (!tools.enabled) return
    const occupied = state.kind !== 'idle' || (editor && diagnostics(editor.document).busy.has(editor.selection.active.line))
    motion.draw(editor, state.kind === 'writing', occupied)
  }

  function updateSignal() {
    const document = window.activeTextEditor?.document
    const local = document && diagnostics(document)
    return motion.setSignal(signalColor(pulse, radarAI, local))
  }

  function signalChanged() {
    const editor = window.activeTextEditor
    if (!tools.enabled || !editor || !updateSignal()) return
    drawGrid(editor)
    repaint()
  }

  function refresh() {
    const theme = selectedTheme()
    tools.enable(themes.some(t => t.label === theme))
    const reduced = workspace.getConfiguration('workbench').get('reduceMotion') === 'on'
    motion.configure(tools.enabled, paused, reduced)
    updateBadge(tools.enabled)
    if (tools.enabled) updateSignal()
    for (const editor of window.visibleTextEditors) {
      if (tools.enabled) drawGrid(editor)
      else grid.clear(editor)
    }
    repaint()
  }

  function updateActiveGrid(editor) {
    updateSignal()
    drawGrid(editor)
  }

  function edit({ document, contentChanges }) {
    if (!tools.enabled || !contentChanges.length) return
    const editor = window.activeTextEditor
    const alreadyWriting = tools.state.kind === 'writing'
    if (editor?.document === document) tools.edit(editor)
    // Only structural edits move the grid during a run of keystrokes.
    const moved = contentChanges.some(c => !c.range.isSingleLine || c.text.includes('\n'))
    for (const visible of window.visibleTextEditors) {
      if (visible.document !== document) continue
      if (alreadyWriting && visible === editor && !moved) continue
      drawGrid(visible, moved)
    }
  }

  function diagnosticsChanged({ uris }) {
    const changed = new Set(uris.map(uri => uri.toString()))
    const visible = window.visibleTextEditors.filter(e => changed.has(e.document.uri.toString()))
    for (const editor of visible) diagnosticRows.delete(editor.document)
    if (!tools.enabled) return
    for (const editor of visible) {
      if (editor === window.activeTextEditor) {
        if (tools.state.kind === 'writing') continue
        updateActiveGrid(editor)
        tools.select(editor)
      } else drawGrid(editor)
    }
  }

  function switchEditor(editor) {
    tools.reset()
    refresh()
    tools.select(editor)
  }

  context.subscriptions.push(
    commands.registerCommand('zeile30.toggleMotion', () => {
      paused = !paused
      refresh()
    }),
    window.onDidChangeActiveColorTheme(refresh),
    workspace.onDidChangeConfiguration(event => {
      if (appearance.some(key => event.affectsConfiguration(key))) refresh()
    }),
    window.onDidChangeActiveTextEditor(switchEditor),
    window.onDidChangeVisibleTextEditors(editors => {
      for (const editor of editors) diagnosticRows.delete(editor.document)
      refresh()
    }),
    window.onDidChangeTextEditorVisibleRanges(({ textEditor }) => {
      if (!tools.enabled) return
      drawGrid(textEditor)
      if (textEditor === window.activeTextEditor && tools.state.kind === 'call') repaint()
    }),
    window.onDidChangeTextEditorOptions(({ textEditor }) => {
      if (!tools.enabled) return
      drawGrid(textEditor)
      if (textEditor === window.activeTextEditor) repaint()
    }),
    workspace.onDidChangeTextDocument(edit),
    window.onDidChangeTextEditorSelection(({ textEditor }) => tools.select(textEditor)),
    languages.onDidChangeDiagnostics(diagnosticsChanged)
  )
  switchEditor(window.activeTextEditor)
  return {
    ...project,
    setPulse(value) {
      pulse = value
      signalChanged()
    },
    setRadarAI(active) {
      radarAI = active === true
      signalChanged()
    }
  }
}
