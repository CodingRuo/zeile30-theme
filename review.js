const { Range, extensions, workspace } = require('vscode')

// Context lines can join several independent edits in a single Git hunk.
// Keep their actual positions in the new file, including deletion-only edits.
function changes(patch) {
  const blocks = []
  let row, current
  for (const line of patch.split('\n')) {
    if (line.startsWith('@@')) {
      const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line)
      row = match ? Number(match[1]) - (match[2] === '0' ? 0 : 1) : undefined
      current = undefined
    } else if (row !== undefined && line.startsWith(' ')) {
      row++
      current = undefined
    } else if (row !== undefined && (line.startsWith('+') || line.startsWith('-'))) {
      if (!current) {
        current = { row, old: [], removed: 0, added: 0 }
        blocks.push(current)
      }
      if (line.startsWith('+')) {
        row++
        current.added++
      } else {
        current.removed++
        if (current.old.length < 6) current.old.push(line.slice(1, 241))
      }
    }
  }
  return blocks
}

async function review(document) {
  if (!workspace.isTrusted || document.uri.scheme !== 'file') return 'Öffne eine lokale Datei in einem vertrauenswürdigen Projekt.'
  if (document.isDirty) return 'Speichere die Datei vor dem Vergleich mit HEAD.'
  if (document.lineCount > 50000 || document.offsetAt(document.lineAt(document.lineCount - 1).range.end) > 2000000) {
    return 'Für große Dateien bitte die Git-Ansicht verwenden.'
  }
  const git = await extensions.getExtension('vscode.git')?.activate()
  const repo = git?.enabled && git.getAPI(1).getRepository(document.uri)
  if (!repo?.state.HEAD?.commit) return 'Kein Git-Repository mit HEAD für diese Datei gefunden.'
  const same = change => change.uri.toString() === document.uri.toString()
  if (repo.state.mergeChanges.some(same)) return 'Bitte löse den Konflikt im Merge-Editor.'
  if (repo.state.untrackedChanges?.some(same) || repo.state.workingTreeChanges.some(c => same(c) && c.status === 7)) {
    return 'Git verfolgt diese Datei noch nicht.'
  }
  const patch = await repo.diffWithHEAD(document.uri.fsPath)
  if (patch.length > 2000000) return 'Für große Änderungen bitte die Git-Ansicht verwenden.'
  const blocks = changes(patch)
  if (blocks.length > 500) return 'Über 500 Änderungen. Bitte verwende die Git-Ansicht.'
  return blocks.length ? { blocks, repo } : 'Keine Textänderungen gegenüber HEAD gefunden.'
}

// A deletion can be anchored just past the last line of the new file.
function blockRange(doc, block) {
  const last = doc.lineCount - 1
  const first = doc.lineAt(Math.min(last, block.row)).range
  const end = doc.lineAt(Math.min(last, block.row + Math.max(0, block.added - 1))).range
  return new Range(first.start, end.end)
}

module.exports = { review, changes, blockRange }
