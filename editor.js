const { Selection, commands, extensions, window } = require('vscode')
const { callAt, definition, jump } = require('./paths')
const { review, blockRange } = require('./review')
const { showProblem } = require('./problems')

const prefix = 'zeile30.theme.'
const active = () => window.activeTextEditor
const info = message => window.showInformationMessage('Zeile 30 · ' + message)

async function menu(kind, focus) {
  const list = [
    ['Aufrufspur anzeigen', prefix + 'follow'],
    ['Schreibfokus ' + (focus ? 'ausschalten' : 'einschalten'), prefix + 'focus'],
    ['Fehlerpfad anzeigen', prefix + 'problem'],
    [kind === 'review' ? 'Nächste Änderung' : 'Git-Review starten', prefix + 'review'],
    ['Projektfarbe wählen', prefix + 'project']
  ]
  if (kind === 'review') list.unshift(['Git-Review beenden', prefix + 'end'])
  if (kind === 'call') list.unshift(['Zur Definition springen', prefix + 'jump'])
  if (extensions.getExtension('zeile30.zeile30-circuit')) list.push(['In Circuit untersuchen', 'zeile30.circuit.sidebar'])
  const items = list.map(([label, command]) => ({ label, command }))
  const choice = await window.showQuickPick(items, { title: 'Zeile 30 · Theme-Aktionen' })
  if (choice) return commands.executeCommand(choice.command)
}

function editorTools(context, diagnostics, repaint, resume) {
  let enabled = false
  let focus = true
  let state = { kind: 'idle' }
  // Definition lookup and writing focus are mutually exclusive.
  let timer, pending
  let request = 0

  function reset() {
    clearTimeout(timer)
    request++
    if (state.kind === 'review') state.listener.dispose()
    state = { kind: 'idle' }
  }

  function enable(value) {
    if (enabled === value) return
    enabled = value
    if (!enabled) reset()
    commands.executeCommand('setContext', 'zeile30.theme.enabled', enabled)
  }

  async function resolve(editor, automatic) {
    const call = callAt(editor)
    if (!call) {
      if (!automatic) return info('Setze den Cursor auf den Namen eines Funktionsaufrufs.')
      return
    }
    const doc = editor.document
    const ticket = request
    const version = doc.version
    // A slow definition provider must not build up a queue of obsolete requests.
    if (pending) {
      await pending
      if (ticket !== request) return
    }
    pending = definition(doc, call).catch(err => {
      if (err.name !== 'Canceled') console.warn('Zeile 30 · Definition nicht verfügbar', err.name)
    })
    const result = await pending
    pending = undefined
    if (ticket !== request || active() !== editor || doc.version !== version) return
    if (!result) {
      if (!automatic) return commands.executeCommand('editor.action.revealDefinition')
      return
    }
    state = { kind: 'call', uri: result.uri, range: result.range, call }
    repaint()
  }

  function select(editor, immediate = false) {
    if (!enabled || !editor || editor !== active() || state.kind === 'writing') return
    const { document, selection } = editor
    if (state.kind === 'review') {
      const block = state.blocks[state.index]
      if (selection.active.line === Math.min(document.lineCount - 1, block.row)) return
    }
    reset()
    const issue = diagnostics(document).issues.get(selection.active.line)
    if (issue) state = { kind: 'problem', issue }
    repaint()
    if (!['file', 'untitled', 'vscode-remote'].includes(document.uri.scheme)) return
    if (immediate) return resolve(editor, false)
    if (!issue) timer = setTimeout(() => resolve(editor, true), 180)
  }

  function endWriting() {
    if (state.kind !== 'writing') return
    const editor = state.editor
    reset()
    if (editor !== active()) return
    resume(editor)
    select(editor)
  }

  function edit(editor) {
    if (!focus) {
      reset()
      select(editor)
      return
    }
    if (state.kind !== 'writing') {
      reset()
      state = { kind: 'writing', editor }
      repaint()
    }
    clearTimeout(timer)
    timer = setTimeout(endWriting, 1500)
  }

  function endReview() {
    reset()
    select(active())
  }

  async function nextChange() {
    const editor = active()
    if (!editor) return
    if (state.kind === 'review') {
      state.index = (state.index + 1) % state.blocks.length
    } else {
      reset()
      const ticket = request
      let result
      try {
        result = await review(editor.document)
      } catch (error) {
        console.warn('Zeile 30 · Git-Vergleich fehlgeschlagen', error.name)
        result = 'Der Vergleich mit HEAD ist fehlgeschlagen. Prüfe den Git-Status der Datei.'
      }
      if (request !== ticket || active() !== editor) return
      if (typeof result === 'string') {
        select(editor)
        return info(result)
      }
      if (editor.document.isDirty) return
      const listener = result.repo.state.onDidChange(endReview)
      state = { kind: 'review', blocks: result.blocks, index: 0, listener }
    }
    const range = blockRange(editor.document, state.blocks[state.index])
    editor.selection = new Selection(range.start, range.start)
    editor.revealRange(editor.document.lineAt(range.start.line).range)
    repaint()
  }

  function register(name, fn) {
    context.subscriptions.push(commands.registerCommand(prefix + name, () => {
      if (!enabled) return info('Wähle zuerst Basalt oder Kalkstein.')
      if (name !== 'menu') endWriting()
      return fn()
    }))
  }
  register('menu', () => menu(state.kind, focus))
  register('follow', () => {
    reset()
    return select(active(), true)
  })
  register('jump', () => jump(active(), state))
  register('problem', () => showProblem(active(), diagnostics, reset, select))
  register('review', nextChange)
  register('end', endReview)
  register('focus', () => {
    focus = !focus
    return info('Schreibfokus für dieses Fenster ' + (focus ? 'aktiviert.' : 'deaktiviert.'))
  })
  context.subscriptions.push({ dispose: reset })

  return {
    enable, select, reset, edit,
    get state() { return state },
    get enabled() { return enabled }
  }
}

module.exports = { editorTools }
