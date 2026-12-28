# Zeile 30

**Basalt** nutzt die dunklen Flächen der Zeile-30-Website. **Kalkstein** setzt auf warmes Papier und dunkles Rostrot. Beide Varianten verwenden Abendrot für aktive Elemente und die Lichtspur. Das Terminal übernimmt die Farben des Website-Terminals.

![Basalt mit Raster, Symbolen und Lichtspuren](docs/preview.png)

## Systemdarstellung und Symbole

Die folgenden Benutzereinstellungen koppeln die Farben an das System und wählen beide Symbolpakete aus.

```json
{
  "window.autoDetectColorScheme": true,
  "workbench.preferredDarkColorTheme": "Zeile 30 · Basalt",
  "workbench.preferredLightColorTheme": "Zeile 30 · Kalkstein",
  "workbench.iconTheme": "zeile30-files",
  "workbench.productIconTheme": "zeile30-signal"
}
```

Die Datei- und Produktsymbole lassen sich unabhängig vom Farbschema wechseln. Die Badges zeigen weiße Zahlen auf Kupfer. In Kalkstein sind Typen tiefblau und Kommentare schiefergrau.

![Symbole für Basalt und Kalkstein](docs/symbols.png)

## Lichtspur und Raster

Vier Lichtpunkte laufen im aktiven Editor über eine Strecke aus 30 Zeilen. Sie wechseln an den Rasterkreuzungen mit kurzen 45°-Kurven die Richtung. Alle 3,3 Sekunden folgt der nächste Lichtpunkt. Eine zweite, kurze Spur läuft auf der Cursorzeile bis zum leuchtenden Ring.

Ein Klick auf das **Zeile-30-Logo unten links** pausiert beide Animationen für das aktuelle Fenster. Ein weiterer Klick startet sie wieder. Bei aktivierter Bewegungsreduktion bleibt die Spur ruhig. Die 30 Striche neben dem Logo zeigen die Cursorposition im Dokument vom Anfang bis zum Ende.

Raster und Lichtspur beginnen rechts vom Code. Im aktiven Editor laufen die Lichtpunkte auch unterhalb der letzten Zeile bis zum unteren Rand weiter. Die kurze Spur bleibt an der Cursorzeile. Der Abstand ist auf JetBrains Mono abgestimmt. Bei langen Zeilen oder Diagnosen setzt die Lichtspur aus. In schmalen Fenstern können Teile der Strecke außerhalb des sichtbaren Bereichs liegen. Bei Zeilenumbruch und eingefalteten Bereichen folgt das Raster den Zeilennummern der Datei.

Raster und Lichtspur verwenden Editordekorationen und sind nur bei den beiden Zeile-30-Farbthemen sichtbar. Die Erweiterung ändert keine Dateien oder Einstellungen und arbeitet offline.

## Pulse, Language Radar und Mission Control

Ist Pulse im Leerlauf, reagiert die Lichtspur auf **Language Radar** im aktiven Dokument. Rot steht für Übersetzungsfehler, Bernstein für Hinweise. Die Bewegungsreduktion bleibt erhalten.

[Pulse](https://github.com/CodingRuo/zeile30-pulse) färbt die Lichtspuren bei Builds, Tests und Fehlern. [Mission Control](https://github.com/CodingRuo/zeile30-mission-control) ergänzt eine Seitenleiste für Arbeitsordner, Git, Skripte und lokale Ports. Beide Erweiterungen sind optional.

Während einer Modellanfrage von **Language Radar 2.1** leuchtet die aktive Lichtspur violett. Danach gilt wieder der aktuelle Status von Pulse oder Radar. Die Einstellungen für Bewegung bleiben erhalten.

## Lokal bauen

Das Paket benötigt keine Laufzeitabhängigkeiten. Für ein eigenes VSIX mit dem [offiziellen Packwerkzeug](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) im Stammordner ausführen.

```sh
npx @vscode/vsce@4.1.1 package --no-dependencies
```

## Lizenz

Der Code steht unter der MIT-Lizenz. Name, Marken und Logos von Zeile 30 sind ausgenommen. Die Einzelheiten stehen in der [Lizenz](https://github.com/CodingRuo/zeile30-theme/blob/main/LICENSE).
