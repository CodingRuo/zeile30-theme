# Zeile 30

**Basalt** nutzt die dunklen Flächen der Zeile-30-Website. **Kalkstein** setzt auf warmes Papier und dunkles Rostrot. Beide Varianten verwenden Abendrot für aktive Elemente und die Lichtspur. Das Terminal übernimmt die Farben des Website-Terminals.

![Basalt mit Raster, Symbolen und Lichtspuren](docs/preview.png)

## Arbeiten mit Theme 2.0

Öffne **Zeile 30 · Theme-Aktionen** über die Befehlspalette oder per Rechtsklick im Editor. Das Symbol neben dem Logo zeigt die aktuelle Aktion an.

1. **Aufrufspur**

   Setze den Cursor auf den Namen eines Funktionsaufrufs. Nach einer kurzen Pause verbindet die Lichtspur den Aufruf mit seiner Definition. Ein Klick auf das Ziel in der Statusleiste springt dorthin. Circuit 2.5 kann ein bereits bekanntes Ziel liefern. Sonst fragt das Theme den Sprachdienst der Datei. Bei mehreren Treffern öffnet der manuelle Befehl die Definitionsauswahl.
2. **Schreibfokus**

   Beim Tippen pausieren die Spuren, das Raster wird blasser und der eingerückte Block erhält einen feinen Rand. Nach 1,5 Sekunden Ruhe ist die normale Ansicht wieder da. Du kannst den Fokus pro Fenster umschalten.
3. **Fehlerpfad**

   Auf einer Fehlerzeile erscheint eine rote Markierung mit der Diagnose. Ein Klick in der Statusleiste öffnet die verfügbaren Aktionen, darunter die Korrekturen von VS Code, Pulse und bei Übersetzungen Language Radar. Das Theme korrigiert keinen Code selbst.
4. **Git-Review**

   Starte den Vergleich mit HEAD für eine gespeicherte, lokale Datei im vertrauenswürdigen Projekt. Der Rand zeigt die geänderten Blöcke. Halte die Maus über den Zähler für einen Auszug aus dem Vergleich. Ein Klick auf den Zähler führt zur nächsten Änderung. Wechsle die Zeile, um die Ansicht zu verlassen. Für große Vergleiche nutze die Git-Ansicht.
5. **Projektfarben**

   Wähle Lokal, Stage oder Prod und vergib eine eigene Bezeichnung. Das ist eine manuelle Markierung des gesamten Arbeitsbereichs. Sie prüft keine Verbindung. Die Auswahl ist auch im aktuellen Projekt von Launchpad 2.3 und Mission Control 2.4 erreichbar.

Erst nach einer bestätigten Farbwahl ergänzt das Theme in vertrauenswürdigen Arbeitsbereichen die Workspace-Einstellung `workbench.colorCustomizations` für Basalt und Kalkstein. Das kann die Datei `.vscode/settings.json` oder die Workspace-Datei in Git ändern. Die Zuordnung wird lokal im Arbeitsbereich gespeichert. **Projektfarbe wählen → Projektfarbe zurücksetzen** entfernt die eigenen unveränderten Farbwerte. Eigene Anpassungen bleiben erhalten.

Die Aufrufspur braucht ein eindeutiges Ziel. Die Verbindung erscheint innerhalb derselben Datei, wenn beide Zeilen sichtbar sind und rechts vom Code Platz ist. Bei Umbrüchen oder eingeblendeten Zusatzzeilen können die Endpunkte abweichen. Bei verdeckten, weit entfernten oder externen Zielen steht die Navigation über die Statusleiste zur Verfügung.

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

Raster und Lichtspur verwenden Editordekorationen und sind nur bei den beiden Zeile-30-Farbthemen sichtbar. Das Theme ändert keine Quelltexte und sendet keine Telemetrie.

## Pulse, Language Radar und Mission Control

Übersetzungsfehler von **Language Radar** sind direkt an der betroffenen Zeile sichtbar. Liegen nur Hinweise vor, leuchtet die Spur im Leerlauf von Pulse bernsteinfarben. Die Bewegungsreduktion bleibt erhalten.

[Pulse](https://github.com/CodingRuo/zeile30-pulse) färbt die Lichtspuren bei Builds, Tests und Fehlern. [Mission Control](https://github.com/CodingRuo/zeile30-mission-control) ergänzt eine Seitenleiste für Arbeitsordner, Git, Skripte und lokale Ports. Beide Erweiterungen sind optional.

Während einer Modellanfrage von **Language Radar 2.1** leuchtet die aktive Lichtspur violett. Danach gilt wieder der aktuelle Status von Pulse oder Radar. Die Einstellungen für Bewegung bleiben erhalten.

## Lokal bauen

Das Paket benötigt keine Laufzeitabhängigkeiten. Für ein eigenes VSIX mit dem [offiziellen Packwerkzeug](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) im Stammordner ausführen.

```sh
npx @vscode/vsce@4.1.1 package --no-dependencies
```

## Lizenz

Der Code steht unter der MIT-Lizenz. Name, Marken und Logos von Zeile 30 sind ausgenommen. Die Einzelheiten stehen in der [Lizenz](https://github.com/CodingRuo/zeile30-theme/blob/main/LICENSE).
