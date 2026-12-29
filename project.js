const { ColorThemeKind, StatusBarAlignment, ConfigurationTarget, EventEmitter, commands, window, workspace } = require('vscode')

const palettes = [
  { label: 'Lokal', detail: 'Mint', dark: ['#10241f', '#193c31', '#80e3bf'], light: ['#e1f4ec', '#cfecdf', '#076549'] },
  { label: 'Stage', detail: 'Bernstein', dark: ['#261e0f', '#3b2b13', '#ffd086'], light: ['#fff1d2', '#ffe7b6', '#804600'] },
  { label: 'Prod', detail: 'Karminrot', dark: ['#2b151c', '#421d27', '#ff96a7'], light: ['#ffe9ed', '#ffdae2', '#991838'] }
]

function colors(palette, theme) {
  const [title, status, accent] = palette[theme.uiTheme === 'vs' ? 'light' : 'dark']
  return {
    'titleBar.activeBackground': title, 'titleBar.inactiveBackground': title,
    'titleBar.border': accent, 'statusBar.background': status, 'statusBar.foreground': accent,
    'statusBar.border': accent, 'tab.activeBorderTop': accent, 'tab.activeForeground': accent
  }
}

function projectColors(context, update) {
  const key = 'projectColors'
  const state = context.workspaceState
  const changed = new EventEmitter()
  const themes = context.extension.packageJSON.contributes.themes
  const get = () => {
    const saved = state.get(key)
    if (palettes[saved?.index] && typeof saved.name === 'string') return { name: saved.name, index: saved.index }
  }
  async function choose() {
    if (!workspace.isTrusted || !workspace.workspaceFolders?.length) {
      return window.showInformationMessage('Projektfarben benötigen einen vertrauenswürdigen Arbeitsbereich.')
    }
    const items = palettes.map(({ label, detail }, index) => ({ label, description: detail, index }))
    if (get()) items.push({ label: 'Projektfarbe zurücksetzen' })
    const picked = await window.showQuickPick(items, {
      title: 'Zeile 30 · Projektfarbe des gesamten Arbeitsbereichs',
      placeHolder: 'Manuelle Markierung · Ändert workbench.colorCustomizations im Workspace'
    })
    if (!picked) return
    const next = palettes[picked.index]
    let name
    if (next) {
      name = await window.showInputBox({
        title: 'Projektname in der Statusleiste · ' + picked.description,
        prompt: 'Manuelle Kennzeichnung, der Serverstatus wird nicht geprüft.',
        value: get()?.index === picked.index ? get().name : picked.label,
        validateInput: value => !value.trim() || value.length > 24 || /[\u0000-\u001f]|\$\(/.test(value)
          ? 'Bitte 1 bis 24 Zeichen ohne Symbolcodes eingeben.' : undefined
      })
      if (!name) return
    }

    const setting = workspace.getConfiguration('workbench')
    const config = setting.inspect('colorCustomizations')
    const current = config.workspaceValue
    const invalid = value => value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))
    if (invalid(current) || themes.some(t => invalid(current?.['[' + t.label + ']']))) {
      return window.showWarningMessage('Die bestehenden Workspace-Farben haben ein unerwartetes Format. Keine Änderung vorgenommen.')
    }
    const custom = { ...current }
    const previous = state.get(key)
    const owned = {}
    let skipped = false
    for (const theme of themes) {
      const selector = '[' + theme.label + ']'
      const values = { ...custom[selector] }
      if (palettes[previous?.index]) {
        const old = colors(palettes[previous.index], theme)
        for (const prop of previous.owned[selector] || []) {
          if (Object.hasOwn(old, prop) && values[prop] === old[prop]) delete values[prop]
        }
      }
      owned[selector] = []
      if (next) {
        for (const [prop, value] of Object.entries(colors(next, theme))) {
          // A manual override, even one made after choosing a color, always wins.
          if (Object.hasOwn(values, prop) || Object.hasOwn(custom, prop) ||
              config.globalValue?.[selector]?.[prop] !== undefined || config.globalValue?.[prop] !== undefined) {
            skipped = true
            continue
          }
          values[prop] = value
          owned[selector].push(prop)
        }
      }
      if (Object.keys(values).length) custom[selector] = values
      else if (previous?.owned[selector]?.length) delete custom[selector]
    }
    await setting.update('colorCustomizations', Object.keys(custom).length ? custom : undefined, ConfigurationTarget.Workspace)
    await state.update(key, next ? { index: picked.index, name: name.trim(), owned } : undefined)
    update()
    changed.fire(get())
    if (skipped) window.showInformationMessage('Deine bereits angepassten Farben haben Vorrang.')
  }
  context.subscriptions.push(changed, commands.registerCommand('zeile30.theme.project', choose))
  return { getProject: get, onDidChangeProject: changed.event }
}

function projectBadge(context, project) {
  const badge = window.createStatusBarItem('zeile30.project', StatusBarAlignment.Left, 998)
  badge.name = 'Zeile 30 · Projektfarbe'
  badge.command = 'zeile30.theme.project'
  context.subscriptions.push(badge)
  return function update(enabled) {
    const current = project.getProject()
    if (!enabled || !current) return badge.hide()
    const theme = window.activeColorTheme.kind === ColorThemeKind.Light ? 'light' : 'dark'
    badge.text = '$(circle-filled) ' + current.name
    badge.color = palettes[current.index][theme][2]
    badge.tooltip = 'Manuelle Projektfarbe · ' + current.name + ' · Zum Ändern klicken'
    badge.show()
  }
}

module.exports = { projectColors, projectBadge }
