const { DiagnosticSeverity, Selection, commands, extensions, languages, window } = require('vscode')

function readDiagnostics(document) {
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
  return { busy, issues, radarHint }
}

async function showProblem(editor, diagnostics, reset, select) {
  if (!editor) return
  const issues = [...diagnostics(editor.document).issues.values()].sort((a, b) => a.range.start.compareTo(b.range.start))
  if (!issues.length) return window.showInformationMessage('Zeile 30 · Keine Fehler oder kritischen Radar-Meldungen in dieser Datei.')
  const issue = issues.find(d => d.range.start.line >= editor.selection.active.line) || issues[0]
  const version = editor.document.version
  function jump(issue) {
    reset()
    const pos = editor.document.validatePosition(issue.range.start)
    editor.selection = new Selection(pos, pos)
    editor.revealRange(issue.range)
    select(editor)
  }
  jump(issue)
  const list = [{ label: '$(lightbulb) Korrekturen anzeigen', command: 'editor.action.quickFix' }]
  if (issues.length > 1) list.push({ label: '$(arrow-down) Nächster Fehler' })
  if (issue.source === 'Language Radar') list.push({ label: '$(radio-tower) Language Radar', command: 'zeile30.radar.sidebar' })
  if (extensions.getExtension('zeile30.zeile30-pulse')) list.push({ label: '$(pulse) Pulse öffnen', command: 'zeile30.pulse.show' })
  const choice = await window.showQuickPick(list, {
    title: issue.message.length > 140 ? issue.message.slice(0, 139) + '…' : issue.message,
    placeHolder: 'Fehlerpfad · Zeile ' + (issue.range.start.line + 1)
  })
  if (!choice || window.activeTextEditor !== editor || version !== editor.document.version ||
      diagnostics(editor.document).issues.get(issue.range.start.line) !== issue) return
  if (choice.command) return commands.executeCommand(choice.command)
  jump(issues[(issues.indexOf(issue) + 1) % issues.length])
}

module.exports = { readDiagnostics, showProblem }
