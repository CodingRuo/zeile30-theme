const { commands, extensions, Range, window } = require('vscode')
const { svgUri } = require('./motion')

function callAt(editor) {
  if (editor.selections.length !== 1 || !editor.selection.isSingleLine) return
  const { document, selection } = editor
  const pos = selection.start
  const line = document.lineAt(pos.line)
  if (line.range.end.character > 1000) return
  const range = document.getWordRangeAtPosition(pos, /[\p{L}_$][\p{L}\p{N}_$]*/u)
  if (!range || !range.contains(selection)) return
  const before = line.text.slice(0, range.start.character)
  const rest = line.text.slice(range.end.character)
  if (!/^\s*(?:\?\.\s*)?(?:<[^;()]{1,120}>)?\s*\(/.test(rest)) return
  if (/\b(?:function|def|fn|func)\s*$/.test(before) || /^\s*(?:\/\/|#|\/\*)/.test(before)) return
  const name = document.getText(range)
  if (/^(if|while|for|switch|catch|return|typeof|with)$/.test(name)) return
  return { name, range }
}

async function definition(document, call) {
  const circuit = extensions.getExtension('zeile30.zeile30-circuit')
  const known = circuit?.isActive && circuit.exports?.targetAt?.(document, call.range.start)
  if (known) return known
  const results = await commands.executeCommand('vscode.executeDefinitionProvider', document.uri, call.range.start)
  if (results?.length !== 1) return
  const [target] = results
  const uri = target.targetUri || target.uri
  const range = target.targetSelectionRange || target.range || target.targetRange
  if (!uri || !range || range.contains(call.range.start) && uri.toString() === document.uri.toString()) return
  return { uri, range }
}

function jump(editor, target) {
  if (!editor || target.kind !== 'call') return
  if (target.uri.toString() !== editor.document.uri.toString()) return commands.executeCommand('editor.action.revealDefinition')
  const pos = target.range.start
  return window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, selection: new Range(pos, pos) })
}

// Anchor one pointer-transparent image to the upper line. All coordinates
// come from editor geometry, never from source text or a file name.
function connection(editor, layout, from, to, color, animate) {
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  if (low === high || high - low > 120 || !layout) return
  if (!editor.visibleRanges.some(r => r.start.line <= low && r.end.line >= high)) return
  let edge = 0
  for (let i = low; i <= high; i++) {
    const row = layout.rows.get(i)
    if (!row || row.left > 1080) return
    edge = Math.max(edge, row.left)
  }
  const h = layout.height
  const height = (high - low + 1) * h
  const start = layout.rows.get(from).left + 12
  const end = layout.rows.get(to).left + 12
  const x = edge + 90
  const width = x + 120
  const y = Math.floor(h / 2) + .5
  const top = from === low ? y : height - h + y
  const bottom = to === low ? y : height - h + y
  const sign = from === low ? 1 : -1
  const r = sign * Math.min(10, Math.floor(h / 3))
  let path = 'M' + start + ' ' + top
  let outer = x
  if (high - low >= 5) {
    const turn = top + sign * (from % 3 === 2 ? 3 : sign > 0 ? 2 - from % 3 : from % 3 + 1) * h
    path += 'H' + (x - 8) + 'l8 ' + r + 'V' + (turn - r) + 'l8 ' + r
    outer += 60
  }
  path += 'H' + (outer - 8) + 'l8 ' + r + 'V' + (bottom - r) + 'l-8 ' + r + 'H' + end
  const dot = (cx, cy) => '<g transform="translate(' + cx + ' ' + cy + ')"><circle r="9" opacity=".18"/><circle r="5" stroke="' + color + '" fill="none" stroke-width="1.5"/><circle r="2.6"/></g>'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
    '<defs><path id="p" pathLength="1000" d="' + path + '"/></defs>' +
    '<g fill="none" stroke="' + color + '" stroke-linecap="round" stroke-linejoin="round">' +
    '<use href="#p" opacity=".8" stroke-width="1.5"/>' +
    (animate ? '<style>@media(prefers-reduced-motion:no-preference){.run{display:inline;animation:follow 2.6s linear infinite}}@keyframes follow{to{stroke-dashoffset:-1000}}</style>' +
      '<g class="run" display="none"><use href="#p" stroke-width="7" stroke-dasharray="82 918" opacity=".22"/>' +
      '<use href="#p" stroke-width="2.4" stroke-dasharray="90 910"/>' +
      '<use href="#p" stroke-width="15" opacity=".3" stroke-dasharray=".1 999.9"/>' +
      '<use href="#p" stroke-width="7" stroke-dasharray=".1 999.9"/>' +
      '<use href="#p" stroke-width="4" stroke="#fff9d8" stroke-dasharray=".1 999.9"/></g>' : '') +
    '</g><g fill="' + color + '">' + dot(start, top) + dot(end, bottom) + '</g></svg>'
  const url = svgUri(svg).toString(true)
  const before = {
    contentText: '\u200b',
    textDecoration: 'none; position:absolute; pointer-events:none; left:0; top:0; width:' + width + 'px; height:' +
      height + 'px; background:url("' + url + '") no-repeat'
  }
  return { range: new Range(low, 0, low, 0), renderOptions: { before } }
}

module.exports = { callAt, definition, jump, connection }
