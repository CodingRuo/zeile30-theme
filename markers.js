const { ColorThemeKind, MarkdownString, Range, StatusBarAlignment, ThemeColor, window } = require('vscode')
const { connection } = require('./paths')
const { blockRange } = require('./review')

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

function reviewMarks(doc, session) {
  const { blocks, index } = session
  const current = blocks[index]
  const decorations = blocks.map(block => {
    const range = blockRange(doc, block)
    if (block !== current) return { range }
    const tooltip = new MarkdownString().appendText('HEAD → Arbeitsdatei · −' + block.removed + '  +' + block.added)
    for (const old of block.old) tooltip.appendText('\n\n− ' + old)
    if (block.removed > block.old.length) tooltip.appendText('\n\n…')
    for (let i = 0; i < Math.min(block.added, 6); i++) {
      tooltip.appendText('\n\n+ ' + doc.lineAt(Math.min(doc.lineCount - 1, block.row + i)).text.slice(0, 240))
    }
    if (block.added > 6) tooltip.appendText('\n\n…')
    tooltip.appendText('\n\nKlick in der Statusleiste für die nächste Änderung · Andere Zeile zum Beenden wählen')
    const label = block.removed ? '− ' + clipped(block.old[0].trim(), 44) : '+ ' + block.added + ' neu'
    const after = { contentText: '    ' + label, color: new ThemeColor(block.removed
      ? 'gitDecoration.deletedResourceForeground' : 'gitDecoration.addedResourceForeground'), fontStyle: 'italic' }
    return { range, hoverMessage: tooltip, renderOptions: { after } }
  })
  const text = '$(git-compare) ' + (index + 1) + '/' + blocks.length + '  −' + current.removed + ' +' + current.added
  return { decorations, text, tooltip: decorations[index].hoverMessage }
}

function problemMark(doc, problem, animate, errorLight) {
  const range = doc.lineAt(Math.min(doc.lineCount - 1, problem.range.start.line)).range
  const message = clipped(problem.message.replace(/\s+/g, ' '), 49)
  let label = problem.source || 'Fehler'
  if (label === 'Language Radar') label = 'Radar'
  if (label === 'ts') label = 'TS'
  const code = problem.code?.value ?? problem.code
  const after = { contentText: (animate ? '  ' : '   ──◉  ') + message, color: new ThemeColor('editorError.foreground') }
  if (animate) {
    after.textDecoration = 'none; padding-left:110px; background:url("' + errorLight + '") left center no-repeat'
  }
  const hoverMessage = new MarkdownString().appendText(problem.message)
  const text = '$(error) ' + clipped(label.replaceAll('$(', ''), 23) + (typeof code === 'number' ? ' ' + code : '')
  return { decoration: { range, renderOptions: { after }, hoverMessage }, text: text + ' · Z. ' + (range.start.line + 1) }
}

function callMarks(editor, target, layout, animate) {
  const doc = editor.document
  const light = window.activeColorTheme.kind === ColorThemeKind.Light
  const { call, uri, range } = target
  const same = uri.toString() === doc.uri.toString()
  const route = same && connection(editor, layout, call.range.start.line, range.start.line, light ? '#ad380d' : '#ff8248', animate)
  const ranges = [call.range]
  if (same && range.isSingleLine && range.end.line < doc.lineCount) ranges.push(range)
  const text = '$(type-hierarchy) ' + clipped(call.name, 26) + ' → ' + (same ? 'Z. ' + (range.start.line + 1) : 'Definition')
  return { ranges, route, text }
}

function createMarkers(context, errorLight) {
  const status = window.createStatusBarItem('zeile30.context', StatusBarAlignment.Left, 999)
  status.name = 'Zeile 30 · Theme-Aktionen'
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
  context.subscriptions.push(status, focusBlock, mark, wire, error, change)
  const types = { writing: focusBlock, review: change, problem: error, call: mark }
  let owner, last

  function clearMarks() {
    if (owner && last && window.visibleTextEditors.includes(owner)) {
      if (last === mark) owner.setDecorations(wire, [])
      owner.setDecorations(last, [])
    }
    last = undefined
  }

  function show(text, tooltip, action = 'menu', color = 'tab.activeForeground') {
    if (status.text === text && status.tooltip === tooltip) return
    status.text = text
    status.tooltip = tooltip
    status.command = 'zeile30.theme.' + action
    status.color = new ThemeColor(color)
    status.show()
  }

  function render(editor, state, layout, animate) {
    const type = types[state.kind]
    if (owner !== editor || last !== type) clearMarks()
    owner = editor
    last = type
    if (!editor) {
      status.text = ''
      status.hide()
      return
    }
    switch (state.kind) {
      case 'writing':
        editor.setDecorations(focusBlock, [writingRange(editor)])
        show('$(edit) Schreibfokus', 'Nach 1,5 Sekunden Ruhe kehren die Lichtspuren zurück.')
        break
      case 'review': {
        const { decorations, text, tooltip } = reviewMarks(editor.document, state, clipped)
        editor.setDecorations(change, decorations)
        show(text, tooltip, 'review', 'gitDecoration.addedResourceForeground')
        break
      }
      case 'problem': {
        const { decoration, text } = problemMark(editor.document, state.issue, animate, errorLight)
        editor.setDecorations(error, [decoration])
        show(text, state.issue.message + '\nKlicken für Korrekturen und weitere Fehler', 'problem', 'editorError.foreground')
        break
      }
      case 'call': {
        const { ranges, route, text } = callMarks(editor, state, layout, animate)
        editor.setDecorations(mark, ranges)
        editor.setDecorations(wire, route ? [route] : [])
        show(text, 'Zur Definition springen · Über Theme-Aktionen in Circuit öffnen', 'jump')
        break
      }
      default:
        show('$(circuit-board)', 'Theme-Aktionen · Aufrufspur, Schreibfokus, Fehlerpfad, Git-Review und Projektfarbe')
    }
  }

  return render
}

module.exports = { createMarkers }
