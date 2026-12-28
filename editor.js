const { ColorThemeKind, DiagnosticSeverity, MarkdownString, Range, Selection, StatusBarAlignment,
  ThemeColor, commands, extensions, window, workspace } = require('vscode')
const { callAt, definition, connection } = require('./paths')
const { review } = require('./review')

const prefix = 'zeile30.theme.'
const circuit = () => extensions.getExtension('zeile30.zeile30-circuit')
const active = () => window.activeTextEditor
const info = message => window.showInformationMessage('Zeile 30 · ' + message)
const lineRange = (doc, row) => doc.lineAt(Math.min(row, doc.lineCount - 1)).range
const clipped = (value, limit) => value.length <= limit ? value : value.slice(0, limit - 1) + '…'

// A visual hint based on indentation. Never ask a language server on a keystroke.
function writingRange(editor) {
  const { document, selection } = editor
  const line = Math.min(document.lineCount - 1, selection.active.line)
  const depth = document.lineAt(line).firstNonWhitespaceCharacterIndex
  let first = line, last = line
  if (depth > 0) {
    for (let i = line - 1; i >= Math.max(0, line - 40); i--) {
      const row = document.lineAt(i)
      if (row.isEmptyOrWhitespace) break
      first = i
      if (row.firstNonWhitespaceCharacterIndex < depth) break
    }
    for (let i = line + 1; i < Math.min(document.lineCount, line + 41); i++) {
      const row = document.lineAt(i)
      if (row.isEmptyOrWhitespace) break
      if (row.firstNonWhitespaceCharacterIndex < depth) {
        if (/^\s*[}\])]/.test(row.text)) last = i
        break
      }
      last = i
    }
  }
  return new Range(first, 0, last, document.lineAt(last).range.end.character)
}

function editorTools(context, project, diagnostics, repaint, endWriting, errorLight) {
  const status = window.createStatusBarItem('zeile30.context', StatusBarAlignment.Left, 999)
  const badge = window.createStatusBarItem('zeile30.project', StatusBarAlignment.Left, 998)
  status.name = 'Zeile 30 · Theme-Aktionen'
  badge.name = 'Zeile 30 · Projektfarbe'
  badge.command = prefix + 'project'
  const focusBlock = window.createTextEditorDecorationType({
    isWholeLine: true, borderWidth: '0 0 0 1px', borderStyle: 'solid', borderColor: '#eb652485',
    backgroundColor: '#ff672309'
  })
  const wire = window.createTextEditorDecorationType({})
  const mark = window.createTextEditorDecorationType({
    borderRadius: '3px', fontWeight: 'bold',
    dark: { backgroundColor: '#ff7a3433', color: '#ffab76' },
    light: { backgroundColor: '#fb5a1d22', color: '#963400' }
  })
  const error = window.createTextEditorDecorationType({
    isWholeLine: true, backgroundColor: '#eb31541a', borderWidth: '0 0 0 2px', borderStyle: 'solid',
    borderColor: new ThemeColor('editorError.foreground')
  })
  const change = window.createTextEditorDecorationType({
    isWholeLine: true, backgroundColor: '#23b2841c', borderWidth: '0 0 0 2px', borderStyle: 'solid',
    borderColor: new ThemeColor('gitDecoration.addedResourceForeground')
  })
  let owner, timer, request = 0, target, problem, session, listener, pending
  let enabled = false, focus = true, writing = false
  let last
  function clearMarks() {
    if (owner && last && window.visibleTextEditors.includes(owner)) {
      if (last === mark) owner.setDecorations(wire, [])
      owner.setDecorations(last, [])
    }
    last = undefined
  }

  function cancel() {
    clearTimeout(timer)
    request++
    target = problem = undefined
  }

  function reset() {
    cancel()
    clearMarks()
    listener?.dispose()
    listener = session = owner = undefined
    writing = false
    status.text = ''
    status.hide()
  }

  function show(text, tooltip, action = 'menu', color = 'tab.activeForeground') {
    if (status.text === text && status.tooltip === tooltip) return
    status.text = text
    status.tooltip = tooltip
    status.command = prefix + action
    status.color = new ThemeColor(color)
    status.show()
  }

  function updateProject() {
    const current = project.getProject()
    if (!enabled || !current) return badge.hide()
    const light = window.activeColorTheme.kind === ColorThemeKind.Light
    badge.text = '$(circle-filled) ' + current.name
    badge.color = (light ? ['#076549', '#804600', '#991838'] : ['#80e3bf', '#ffd086', '#ff96a7'])[current.index]
    badge.tooltip = 'Manuelle Projektfarbe · ' + current.name + ' · Zum Ändern klicken'
    badge.show()
  }

  function render(editor, layout, animate) {
    clearMarks()
    owner = editor
    if (writing) {
      last = focusBlock
      editor.setDecorations(focusBlock, [writingRange(editor)])
      show('$(edit) Schreibfokus', 'Nach 1,5 Sekunden Ruhe kehren die Lichtspuren zurück.')
      return true
    }
    const doc = editor.document
    const here = editor.selection.active.line
    const light = window.activeColorTheme.kind === ColorThemeKind.Light
    if (session) {
      const { blocks, index } = session
      const current = blocks[index]
      const decorations = blocks.map(block => {
        const first = lineRange(doc, block.row)
        const end = lineRange(doc, block.row + Math.max(0, block.added - 1))
        const range = new Range(first.start, end.end)
        if (block !== current) return { range }
        const tooltip = new MarkdownString().appendText('HEAD → Arbeitsdatei · −' + block.removed + '  +' + block.added)
        for (const old of block.old) tooltip.appendText('\n\n− ' + old)
        if (block.removed > block.old.length) tooltip.appendText('\n\n…')
        for (let i = 0; i < Math.min(block.added, 6); i++) {
          tooltip.appendText('\n\n+ ' + doc.getText(lineRange(doc, block.row + i)).slice(0, 240))
        }
        if (block.added > 6) tooltip.appendText('\n\n…')
        tooltip.appendText('\n\nKlick in der Statusleiste für die nächste Änderung · Andere Zeile zum Beenden wählen')
        const label = block.removed ? '− ' + clipped(block.old[0].trim(), 44) : '+ ' + block.added + ' neu'
        const after = { contentText: '    ' + label, color: new ThemeColor(block.removed
          ? 'gitDecoration.deletedResourceForeground' : 'gitDecoration.addedResourceForeground'), fontStyle: 'italic' }
        return { range, hoverMessage: tooltip, renderOptions: { after } }
      })
      last = change
      editor.setDecorations(change, decorations)
      show('$(git-compare) ' + (index + 1) + '/' + blocks.length + '  −' + current.removed + ' +' + current.added,
        decorations[index].hoverMessage, 'review', 'gitDecoration.addedResourceForeground')
      return true
    }
    if (problem) {
      const range = lineRange(doc, problem.range.start.line)
      const message = clipped(problem.message.replace(/\s+/g, ' '), 49)
      const label = problem.source === 'Language Radar' ? 'Radar' : problem.source === 'ts' ? 'TS' : problem.source || 'Fehler'
      const code = problem.code?.value ?? problem.code
      const after = { contentText: (animate ? '  ' : '   ──◉  ') + message, color: new ThemeColor('editorError.foreground') }
      if (animate) {
        after.textDecoration = 'none; padding-left:110px; background:url("' + errorLight + '") left center no-repeat'
      }
      last = error
      editor.setDecorations(error, [{ range, renderOptions: { after }, hoverMessage: new MarkdownString().appendText(problem.message) }])
      show('$(error) ' + clipped(label.replaceAll('$(', ''), 23) + (typeof code === 'number' ? ' ' + code : '') + ' · Z. ' + (here + 1),
        problem.message + '\nKlicken für Korrekturen und weitere Fehler', 'problem', 'editorError.foreground')
      return true
    }
    if (!target) {
      show('$(circuit-board)', 'Theme-Aktionen · Aufrufspur, Schreibfokus, Fehlerpfad, Git-Review und Projektfarbe')
      return false
    }
    const { call, uri, range } = target
    const same = uri.toString() === doc.uri.toString()
    const route = same && connection(editor, layout, call.range.start.line, range.start.line, light ? '#ad380d' : '#ff8248', animate)
    const ranges = [call.range]
    if (same && range.isSingleLine && range.end.line < doc.lineCount) ranges.push(range)
    last = mark
    editor.setDecorations(mark, ranges)
    editor.setDecorations(wire, route ? [route] : [])
    show('$(type-hierarchy) ' + clipped(call.name, 26) + ' → ' + (same ? 'Z. ' + (range.start.line + 1) : 'Definition'),
      'Zur Definition springen · Über Theme-Aktionen in Circuit öffnen', 'jump')
    return true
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
    // Do not queue more work on a slow language server during rapid cursor movement.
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
    problem = undefined
    target = { ...result, call }
    repaint()
  }

  function select(editor, immediate = false) {
    if (!enabled || writing || !editor || editor !== active()) return
    if (session) {
      const block = session.blocks[session.index]
      if (editor.selection.active.line === Math.min(editor.document.lineCount - 1, block.row)) return
      reset()
    }
    cancel()
    problem = diagnostics(editor.document).issues.get(editor.selection.active.line)
    repaint()
    if ((!problem || immediate) && ['file', 'untitled', 'vscode-remote'].includes(editor.document.uri.scheme)) {
      if (immediate) return resolve(editor, false)
      timer = setTimeout(() => resolve(editor, true), 180)
    }
  }

  async function showProblem() {
    const editor = active()
    if (!editor) return
    const issues = [...diagnostics(editor.document).issues.values()].sort((a, b) => a.range.start.compareTo(b.range.start))
    if (!issues.length) return info('Keine Fehler oder kritischen Radar-Meldungen in dieser Datei.')
    const issue = issues.find(d => d.range.start.line >= editor.selection.active.line) || issues[0]
    const version = editor.document.version
    const jump = item => {
      reset()
      const pos = editor.document.validatePosition(item.range.start)
      editor.selection = new Selection(pos, pos)
      editor.revealRange(item.range)
      select(editor)
    }
    jump(issue)
    const list = [{ label: '$(lightbulb) Korrekturen anzeigen', command: 'editor.action.quickFix' }]
    if (issues.length > 1) list.push({ label: '$(arrow-down) Nächster Fehler' })
    if (issue.source === 'Language Radar') list.push({ label: '$(radio-tower) Language Radar', command: 'zeile30.radar.sidebar' })
    if (extensions.getExtension('zeile30.zeile30-pulse')) list.push({ label: '$(pulse) Pulse öffnen', command: 'zeile30.pulse.show' })
    const choice = await window.showQuickPick(list, { title: clipped(issue.message, 140), placeHolder: 'Fehlerpfad · Zeile ' + (issue.range.start.line + 1) })
    if (!choice || active() !== editor || version !== editor.document.version ||
        diagnostics(editor.document).issues.get(issue.range.start.line) !== issue) return
    if (choice.command) return commands.executeCommand(choice.command)
    jump(issues[(issues.indexOf(issue) + 1) % issues.length])
  }

  async function nextChange() {
    const editor = active()
    if (!editor) return
    if (!session) {
      reset()
      const ticket = request
      let result
      try {
        result = await review(editor.document)
      } catch (error) {
        console.warn('Zeile 30 · Git-Vergleich fehlgeschlagen', error.name)
        result = 'Der Vergleich mit HEAD ist fehlgeschlagen. Prüfe den Git-Status der Datei.'
      }
      if (request !== ticket || active() !== editor || editor.document.isDirty) return
      if (typeof result === 'string') {
        select(editor)
        return info(result)
      }
      session = { blocks: result.blocks, index: 0 }
      listener = result.repo.state.onDidChange(() => { reset(); select(active()) })
    } else session.index = (session.index + 1) % session.blocks.length
    const range = lineRange(editor.document, session.blocks[session.index].row)
    editor.selection = new Selection(range.start, range.start)
    editor.revealRange(range)
    repaint()
  }

  async function menu() {
    const list = [
      ['Aufrufspur anzeigen', prefix + 'follow'], ['Schreibfokus ' + (focus ? 'ausschalten' : 'einschalten'), prefix + 'focus'],
      ['Fehlerpfad anzeigen', prefix + 'problem'], [session ? 'Nächste Änderung' : 'Git-Review starten', prefix + 'review'],
      ['Projektfarbe wählen', prefix + 'project']
    ]
    if (session) list.unshift(['Git-Review beenden', prefix + 'end'])
    if (target) list.unshift(['Zur Definition springen', prefix + 'jump'])
    if (circuit()) list.push(['In Circuit untersuchen', 'zeile30.circuit.sidebar'])
    const choice = await window.showQuickPick(list.map(([label, command]) => ({ label, command })), { title: 'Zeile 30 · Theme-Aktionen' })
    if (choice) return commands.executeCommand(choice.command)
  }

  function register(name, fn) {
    context.subscriptions.push(commands.registerCommand(prefix + name, () => {
      if (!enabled) return info('Wähle zuerst Basalt oder Kalkstein.')
      if (writing && name !== 'menu') endWriting()
      return fn()
    }))
  }
  register('menu', menu)
  register('follow', () => { reset(); return select(active(), true) })
  register('jump', () => {
    if (!target || !owner) return
    if (target.uri.toString() !== owner.document.uri.toString()) return commands.executeCommand('editor.action.revealDefinition')
    const pos = target.range.start
    return window.showTextDocument(owner.document, { viewColumn: owner.viewColumn, selection: new Range(pos, pos) })
  })
  register('problem', showProblem)
  register('review', nextChange)
  register('end', () => { reset(); select(active()) })
  register('focus', () => {
    focus = !focus
    repaint()
    return info('Schreibfokus für dieses Fenster ' + (focus ? 'aktiviert.' : 'deaktiviert.'))
  })
  context.subscriptions.push(badge, status, focusBlock, mark, wire, error, change, project.onDidChangeProject(updateProject),
    { dispose() { clearTimeout(timer); request++; listener?.dispose() } })

  return {
    select, reset, render,
    get tracing() { return Boolean(target) },
    get focus() { return focus },
    startWriting() { reset(); writing = true },
    enable(value) {
      if (enabled !== value) {
        enabled = value
        commands.executeCommand('setContext', 'zeile30.theme.enabled', enabled)
      }
      if (!enabled) reset()
      updateProject()
    }
  }
}

module.exports = { editorTools }
