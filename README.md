<p align="center"><img src="docs/logo.png" width="128" alt="Tagwerk-Logo"></p>

# Tagwerk

Tagwerk ist der Arbeitsname einer schlanken Mac-App für Tagesplanung, Fokus und Zeiterfassung. Zeiten auf Tickets gehen als Worklog an ManageEngine.

Der vollständige Plan steht im Dokument „Plan: Eigene Todo-App für den Mac“.

## Stand: Phase 4 plus Claude-Anbindung

Aufbau: dunkel und ruhig, oben die Leiste mit Start, Plan, Kalender, Fokus, Kunden und Rückblick.

| Bereich | Was geht |
| --- | --- |
| Befehlszeile | ⌘K oder die Lupe oben rechts: eine Zeile für alles. Man tippt in normalem Deutsch, was man tut, darunter steht, was ↩ macht (↑↓ wählt, Esc schließt). „vpn“ startet „VPN-Störung prüfen“ (ein laufender Timer endet), „45m Telefonat Müller“ trägt die letzten 45 Minuten nach (neue erledigte Aufgabe beim Kunden Müller; lief ein Timer, wird die Zeit dort herausgeschnitten und er läuft danach weiter), „seit 9:30 Angebot“ startet rückwirkend, „morgen Bericht 30m“, „Freitag …“ oder „später …“ legt an, „krank“, „krank bis Freitag“ oder „Urlaub von Montag bis Freitag“ trägt die Abwesenheit ein, „Mittag“, „weiter“, „fertig“ und „stopp“ tun, was sie sagen, „Kalender“ oder „Feierabend“ springt dorthin. Ohne Eingabe schlägt sie das Naheliegende vor: laufende Aufgabe erledigen, Mittagspause, die nächsten Aufgaben, Standardaufgaben und morgens, solange noch keine Zeit läuft, „Heute krank eintragen“. Unten bestätigt eine kurze Meldung, was passiert ist. |
| Start | Großes Datum, Stunden heute und diese Woche. Links die Aufgaben von heute (neue oben oder unten einfügen, per Ziehen sortieren), darunter die Erledigt-Liste und der Eingang. Rechts der Tageskalender, an der Kante breiter ziehbar; die Lupen machen die Stunden höher. |
| Aufgabe öffnen | ⓘ beim Darüberfahren, Rechtsklick › „Öffnen …“ oder im Fokus „Aufgabe öffnen“: ein Fenster mit Titel, Planung, Kunde, Ziel, Ticket, Work Log Type, Unteraufgaben (umbenennen, Timer, löschen), Notizen (am Griff darunter höher ziehbar), Bearbeitung und allen Zeiteinträgen. Doppelklick auf eine Aufgabe öffnet weiter den Fokus, Doppelklick auf eine Unteraufgabe benennt sie um. |
| Unteraufgaben | Beim Darüberfahren über eine Aufgabe das Listen-Symbol neben ▶, Rechtsklick › „Unteraufgabe hinzufügen“ oder im Fokus „Unteraufgaben“; geht in Start, Eingang, Woche und bei den Kunden. Claude legt sie über MCP mit `unteraufgabe_von` an. Offene stehen je in einer Zeile (lange Namen in der Mitte gekürzt, ganzer Name beim Darüberfahren), erledigte sind unter „n erledigt“ eingeklappt. Einzeln planen: eine Unteraufgabe auf einen Tag in der Woche, auf „Heute“ oder in den Kalender ziehen, oder Rechtsklick › „Einzeln für heute/morgen einplanen“ bzw. „Einzeln einplanen am“. Sie steht dann an dem Tag als eigene Karte (mit ihrer Aufgabe darüber), unter der Aufgabe zeigt ein Etikett den Tag; „Wieder mit der Aufgabe planen“ oder Ziehen in den Eingang hängt sie zurück. Die Reihenfolge unter der Aufgabe bleibt dabei. Jede Unteraufgabe hat ihren eigenen Timer und kann ein eigenes Ticket haben; Kunde und Ticket erbt sie sonst von der Aufgabe darüber. Im Tagesabschluss stehen Unteraufgaben am selben Ticket mit der Aufgabe darüber in einer Zeile: ein Worklog, die Zeit zusammengezählt und einmal gerundet, die Bearbeitungstexte untereinander („Unteraufgabe: Text“); jeder Teil behält sein eigenes Textfeld. Eine Unteraufgabe mit eigenem Ticket bleibt eine eigene Zeile („Aufgabe: Unteraufgabe“). Tage, an denen Teile schon einzeln gebucht wurden, bleiben einzeln. |
| Zeit nachtragen | Vergessen, den Timer zu starten? Auf Start „Eintragen“ › „Zeit nachtragen …“, ⌥⌘T, Rechtsklick auf eine Aufgabe › „Zeit nachtragen …“ oder im Fokus „Vergessen zu starten?“. Dort startet der Timer auch rückwirkend („läuft schon seit 15 Minuten“ oder „seit dem letzten Eintrag“), ohne sich mit erfassten Zeiten zu überschneiden. |
| Mittagspause | Gedacht für die richtige Pause, wenn du länger weg bist; kurze Unterbrechungen und Pomodoro-Pausen werden nicht eingetragen (bei Pomodoro hält nur die Zeit an). Oben rechts das Besteck neben dem laufenden Timer (oder ⇧⌘P, im Fokus „Mittagspause“): der Timer hält an, die Mittagspause läuft mit, „Weiter“ startet dieselbe Aufgabe wieder. Vergessen? Auf Start unter „Eintragen“ › „Mittagspause nachtragen …“ (Vorschlag 12:00–12:30), im Kalender oder per Doppelklick in eine freie Stelle; Arbeit, die in dieser Zeit erfasst war, wird dort herausgeschnitten. Die Mittagspause steht schraffiert im Kalender und im Tagesband, zählt nicht als Arbeitszeit und wird nicht gebucht. Der Tagesabschluss sagt, wenn nach dem Arbeitszeitgesetz Pause fehlt (ab 6 Stunden 30 Minuten, ab 9 Stunden 45 Minuten). |
| Standardaufgaben | Aufgaben wie „Organisatorisches“, „Interne Besprechung“ oder „Weiterbildung“: immer da, nie erledigt, nicht im Eingang. Auf Start unter „Standardaufgaben“ startet ein Klick die Zeit (noch ein Klick stoppt), daneben steht, wie viel es heute war. Rechtsklick › Details legt Kunde oder Ticket fest. Im Kalender stehen sie nach einem Doppelklick in eine vergangene Stelle zur Wahl, beim Nachtragen ganz oben. Anlegen und umbenennen mit „+“ auf Start oder in Einstellungen › Allgemein. |
| Krank und Urlaub | Auf Start der Knopf „Krank / Urlaub“ neben „Heute“, mit ⌘K („krank“, „krank bis Freitag“) oder in der Menüleiste „Heute krank eintragen“: „Heute krank“, halber Tag, mehrere Tage oder Urlaub (nur Arbeitstage). Im Kalender per Rechtsklick auf einen Tag. Das Wochenziel wird um diese Tage kleiner, offene Aufgaben rücken auf den nächsten Arbeitstag, Start zeigt einen Hinweis mit „Austragen“. Über Claude: „Trag mich heute krank ein“. |
| Ticket zuordnen | Jede eigene Aufgabe oder Unteraufgabe lässt sich einem Ticket zuordnen (Rechtsklick › „Ticket zuordnen“ oder der Ticket-Knopf im Fokus). Gesucht wird nach Nummer oder Betreff, auf Wunsch direkt in ManageEngine über alle Techniker (auch Tickets von Kollegen). Die Zeit geht dann zusätzlich als Worklog an das Ticket. |
| Ziele | Lange Ziele über Wochen, z. B. „AZ-305 bestehen“: Zieldatum, Stundenziel, Fortschrittsbalken und das nötige Tempo („≈ 4 h pro Woche nötig“). Aufgaben ordnest du per Rechtsklick › Ziel zu, ziehst sie auf ein Ziel oder legst sie direkt im Ziel an; ihre Zeit (auch die der Unteraufgaben) zählt mit. Die aktiven Ziele stehen auch auf Start und im Rückblick. ⌘6 öffnet die Ziele, der Rückblick ist jetzt ⌘7. |
| Plan | Woche planen: links der Eingang, daneben eine Spalte je Tag mit geplanter und freier Zeit. Aufgaben zieht man zwischen den Tagen hin und her. Den Eingang zieht man an seinem rechten Rand breiter (Doppelklick setzt ihn zurück). |
| Kalender | Die Woche mit Terminen, Zeitblöcken und erfasster Zeit in Kundenfarben, Stunden je Tag und gegen das Wochenziel. Doppelklick in eine freie Stelle legt dort gleich eine neue Aufgabe an: Titel eintippen, ↩. Was schon vorbei ist, wird als erfasste Zeit eingetragen (die Aufgabe gilt als erledigt), was noch kommt, als Zeitblock geplant; „…“ öffnet „Zeit nachtragen“ für eine bestehende Aufgabe oder einen Kunden. Das geht auch im Tageskalender auf Start. Erfasste Zeit lässt sich mit der Maus verschieben, an der oberen und unteren Kante zieht man Beginn und Ende (in Fünf-Minuten-Schritten, ohne andere Einträge zu überlappen); Doppelklick auf den Eintrag öffnet „Zeit bearbeiten“ mit Aufgabe, Tag, Von und Bis. |
| Tag planen | Geführte Planung beim ersten Öffnen am Tag: Übriges von gestern, Eingang, schätzen, in freie Lücken legen. |
| Tag abschließen | Zeiten je Aufgabe gerundet prüfen und anpassen. Aufgaben mit Ticket schicken ihre Zeit als Worklog an ManageEngine (freiwillig, nichts doppelt). „Liste kopieren“ gibt den Tag als Tabelle (Aufgabe, Kunde, Ticket, Stunden, Beschreibung) für Excel oder Numbers mit. Vergessen abzuschließen? Start zeigt „Worklogs von gestern noch nicht gesendet“ (für die letzten zwei Wochen), „Nachholen“ öffnet genau diesen Tag; im Tagesabschluss stehen die anderen offenen Tage oben zum Hinspringen. „Rest ohne Worklog“ schließt einen alten Tag ab, ohne zu senden (z. B. wenn das Ticket schon zu ist). „Ignorieren“ blendet die Erinnerung für diese Tage aus, ohne etwas zu ändern; ganz abschalten unter Einstellungen › ManageEngine › Worklogs. |
| ManageEngine | Eigene offene Tickets landen im Eingang (Konto → Kunde). Zugang in den Einstellungen, der API-Schlüssel liegt im Schlüsselbund. |
| Pomodoro | Im Fokus oben „Pomodoro“ einschalten: Danach startet jede Runde mit dem Timer, egal ob im Fokus, auf Start, in der Menüleiste, per Kürzel, am Stream Deck oder durch Claude. 25 Minuten arbeiten (die große Uhr zählt herunter), dann 5 Minuten Pause, nach vier Runden 15 Minuten. In der Pause stoppen Zeit und Musik, die Pause zählt herunter; Ton und Mitteilung bei Pause und danach, „Weiter“ startet die nächste Runde mit derselben Aufgabe. Zeiten in Einstellungen › Fokus, dort auch je ein eigener Ton für kurze Pause, lange Pause und „Pause vorbei“ (Gong, Klangschale, Glöckchen, Holzblock, alle macOS-Töne oder eine eigene Datei) und die Lautstärke. |
| Fokus | Vollbild mit einer Aufgabe, großem Timer, Erledigt und Nächste. Falsche Aufgabe gestartet? „Falsche Aufgabe?“ im Fokus, Rechtsklick auf den laufenden Timer oben, die Menüleiste oder ⌘K „wechseln zu …“: die Zeit seit dem Start wandert mit zur richtigen Aufgabe, Timer und Pomodoro laufen weiter. Ticket, Work Log Type und Bearbeitung klappen unten auf. Dazu Musik aus Apple Music, Spotify (Link einer Playlist, eines Albums oder Podcasts einfügen; gespielt in der Spotify-App), Internetradio, YouTube oder der eigenen Klangwelt: startet mit dem Timer und hält mit ihm an. Die Medientasten (F7–F9) und „Jetzt läuft“ im Kontrollzentrum steuern auch Radio, YouTube und Klangwelt in Tagwerk; bei Apple Music steuern sie wie immer die Musik-App. |
| Kunden | Kennzahlen und eine Karte je Kunde mit Stunden dieser Woche und im Monat. Im Kunden: lokale Todos und ManageEngine-Konto. |
| Rückblick | Stunden gegen das Wochenziel, Tagesdurchschnitt, Anteil Kundenarbeit, Stunden je Tag und je Kunde, Verlauf der letzten Wochen, Wochenziele, Export als CSV. |
| Leerlauf | Läuft der Timer und kommt länger keine Eingabe, fragt Tagwerk nach der Rückkehr: Zeit behalten, abziehen oder einer anderen Aufgabe geben (auch einer Standardaufgabe). Ab 20 Minuten gibt es zusätzlich „Als Mittagspause eintragen“. |
| Schnell erfassen | ⌃⌥ Leertaste öffnet von überall ein kleines Fenster für neue Aufgaben. |
| Mails | Mails aus Outlook (oder .eml-Dateien) in den Eingang ziehen, oder auf „Heute“ für sofort; Betreff und Absender werden übernommen. Jedes Ziehen steht mit den angebotenen Formaten (ohne Inhalt) im Protokoll. |
| Sicherung | Täglich eine Kopie der Datenbank, die letzten 14 bleiben. |
| Claude | Ein MCP-Server liegt in der App. Claude Desktop und Claude Code können damit Aufgaben, Timer, Zeiten und den Stand des Tagesabschlusses lesen und ändern. Gebucht wird weiter nur in Tagwerk. |
| Menüleiste | Laufende Zeit, Stoppen, Mittagspause, Erledigt, eine andere Aufgabe oder Standardaufgabe starten. |

Außerdem:

- Es läuft immer höchstens ein Timer. Ein neuer Start beendet den laufenden.
- Offene Aufgaben von gestern rutschen automatisch auf heute.
- Eine Zeitangabe am Ende des Titels wird zur Schätzung, z. B. „Angebot schreiben 1h30“ oder „Logs prüfen 45m“.

Noch nicht enthalten:

| Phase | Inhalt |
| --- | --- |
| 5 | Outlook |

## Tagwerk für Windows

Unter `windows/` liegt Tagwerk für Windows (Electron, TypeScript, React). Die Mac-App bleibt wie sie ist; beide werden getrennt gebaut. Die Windows-Fassung nutzt dieselbe Datenbank wie der Mac (gleiche Tabellen): Einstellungen › Daten › „Datenbank wählen …“ übernimmt eine vom Mac kopierte `tagwerk.sqlite` (Mac: `~/Library/Application Support/Tagwerk/`), danach laufen beide getrennt.

Drin ist: Start mit Aufgaben, Standardaufgaben, Eingang und Tageskalender, Aufgabe öffnen mit Unteraufgaben und Zeiteinträgen, Zeit nachtragen (auch Timer rückwirkend), Mittagspause, Fokus mit Pomodoro und Musik (Klangwelt, Internetradio, Spotify oder YouTube; läuft im ganzen Fenster weiter, Medientasten inklusive), Tag abschließen mit ManageEngine-Worklogs, offenen Tagen und Liste für SAP, Kunden, Leerlauf-Nachfrage, Schnell erfassen (Strg+Alt+Leertaste), Symbol im Infobereich der Taskleiste mit Timer-Menü, tägliche Sicherung, Woche planen, Kalender, Tag planen, Rückblick, Ziele, Krank/Urlaub, Befehlszeile (Strg+K), Outlook-Termine und Mails über die Outlook-App, automatische Updates, Claude (MCP) mit denselben Werkzeugen wie auf dem Mac, Meetings mit Transkript und Kundenordnern für Claude Code sowie das Stream Deck. Damit kann die Windows-Fassung alles, was der Mac kann, außer Apple Music.

Meetings unter Windows: Klick auf einen Termin (Start oder Kalender) öffnet das Meeting. Transkript aus Teams (.vtt oder .docx) hineinziehen, wählen oder aus der Zwischenablage nehmen; es landet als Markdown im Kundenordner unter `Meetings` (Standard `%USERPROFILE%\Kunden\<Kunde>`, mit einer CLAUDE.md). „Mit Claude Code öffnen“ startet eine neue Code-Sitzung in der Claude-App (oder `claude` in PowerShell) mit der Bitte, Aufgaben vorzuschlagen und nach deinem Okay anzulegen.

Stream Deck unter Windows: Einstellungen › Stream Deck › „Stream-Deck-Plugin installieren“. Es ist dasselbe Plugin wie auf dem Mac (mit Tasten, Drehreglern und Display); Tagwerk packt es mit Schlüssel und Port dieses Rechners, schaltet die Steuerung ein (127.0.0.1:8766) und öffnet es in der Stream-Deck-App.

Musik im Fokus unter Windows: Klick auf den Titel oder „Wählen“ öffnet die Auswahl mit Reitern für Klangwelt, Internetradio, Spotify und YouTube. Die Klangwelt erzeugt Tagwerk selbst, mit denselben Regeln wie auf dem Mac (Tageszeit, Tippen, drei Stimmungen). YouTube spielt im offiziellen Player, der im Fokus zu sehen ist (in einer abgeschotteten Webansicht ohne Zugriff auf Tagwerk); verlässt du den Fokus, hält er an. Die Medientasten steuern Klangwelt, Radio und YouTube, solange sie spielen und eine Viertelstunde danach.

Spotify unter Windows: Die Spotify-App hat dort keine Skriptschnittstelle. Tagwerk öffnet den eingefügten Link in Spotify und steuert Wiedergabe, Pause und nächsten Titel über die Windows-Mediensteuerung (ohne Spotify-Sitzung über die Medientasten); den laufenden Titel liest es von dort.

Herunterladen: GitHub baut bei jeder Änderung unter `windows/` den Installer und legt ihn unter **Releases › „Tagwerk für Windows – aktueller Stand“** ab: <https://github.com/boberbeck/todo/releases/download/aktuell-windows/Tagwerk-Setup.exe>. Windows SmartScreen warnt beim ersten Start, weil der Installer nicht signiert ist: „Weitere Informationen“ › „Trotzdem ausführen“. Claude Desktop: Einstellungen › Claude › „Bei Claude Desktop eintragen“, danach Claude Desktop neu starten.

Selbst bauen: `cd windows && npm ci && npm test && npm run dist` (auf Windows; der Installer liegt dann in `windows/release/`).

## Herunterladen (ohne selbst zu bauen)

GitHub baut die App bei jedem Push und legt sie unter **Releases › „Tagwerk – aktueller Stand“** ab.

1. `Tagwerk.dmg` herunterladen und öffnen. Fester Link auf die jeweils neueste Fassung: <https://github.com/boberbeck/todo/releases/download/aktuell/Tagwerk.dmg>
2. Tagwerk auf „Programme“ ziehen und eine ältere Fassung ersetzen, danach die DMG auswerfen. (`Tagwerk.zip` ist dasselbe als ZIP.)
3. Beim ersten Öffnen blockt macOS die App, weil sie nicht von Apple beglaubigt ist: Systemeinstellungen › Datenschutz & Sicherheit › „Dennoch öffnen“. Alternativ im Terminal: `xattr -dr com.apple.quarantine /Applications/Tagwerk.app`
4. Fragt macOS nach dem Schlüsselbund, „Immer erlauben“ wählen. Damit das und die Kalender-Freigabe auch nach Updates bleiben, einmal die feste Signatur einrichten (siehe „Signieren“).

Daten und Einstellungen bleiben beim Ersetzen der App erhalten; sie liegen nicht in der App.

**Fehler melden:** Menü Aufgabe › „Fehler melden …“ oder Einstellungen › Allgemein. Tagwerk legt Beschreibung, Fassung, Zustand der Anbindungen und das Protokoll (`~/Library/Logs/Tagwerk/tagwerk.log`, ohne Passwörter und Schlüssel) zusammen; nach einem Absturz bietet es den Bericht von macOS gleich mit an. Dann als GitHub-Issue (Seite öffnet sich vorausgefüllt), als Datei in „Downloads“ oder als Text für den Chat mit Claude.

**Automatische Updates:** Einmal in Einstellungen › Allgemein › „Updates“ einen GitHub-Schlüssel eintragen, der nur lesen darf („Fine-grained token“, nur dieses Repository, Contents: Read-only). Danach schaut Tagwerk beim Start und jede Stunde im Release „aktuell“ nach und installiert eine neue Fassung ohne Nachfrage („Updates automatisch installieren“, Standard an): sobald du ein paar Minuten nichts eingibst, nichts zum Bearbeiten offen ist und weder Pomodoro noch Musik laufen. Tagwerk startet dann kurz neu, ein laufender Timer zählt weiter, und unten steht „Tagwerk wurde aktualisiert“. Ist der Schalter aus, zeigt es, was neu ist, und ersetzt sich nach „Jetzt aktualisieren“ selbst. Die geladene App wird vorher geprüft (Kennung und Signatur).

## Starten

Voraussetzungen: macOS 14 oder neuer und Xcode 15.3 oder neuer.

1. Repository klonen und den Branch auschecken.
2. `open Package.swift` ausführen. Xcode öffnet das Paket. Das Schema „Tagwerk“ wählen und mit ⌘R starten.
3. Alternativ im Terminal: `swift run Tagwerk`.
4. Als App zum Doppelklicken: `scripts/make-app.sh` baut `build/Tagwerk.app`. Die kannst du in den Programme-Ordner ziehen.
5. Tests laufen mit `swift test`.
6. Zum Ausprobieren ohne eigene Daten: `swift run Tagwerk -TagwerkDemo YES` startet mit Beispieldaten. Die werden nicht gespeichert.

Screenshots aller Bildschirme liegen unter `docs/screenshots`. Die CI erzeugt sie neu, wenn eine Commit-Nachricht `[screenshots]` enthält.

Für den Kalenderzugriff am besten `scripts/make-app.sh` nutzen und `build/Tagwerk.app` starten. macOS fragt dann einmal nach dem Zugriff auf die Kalender. In den Einstellungen (⌘,) legst du Arbeitszeit, Kalender und Zeitblöcke fest. Ist dein Exchange-Konto im macOS-Kalender eingerichtet, erscheinen dort auch die Outlook-Termine. Zeitblöcke geplanter Aufgaben schreibt Tagwerk auf Wunsch in einen Kalender (Einstellungen › Kalender): in einen eigenen Kalender „Tagwerk“ oder direkt in deinen Outlook-Kalender, dann sehen Kollegen die Zeit als belegt. Tagwerk erkennt seine Blöcke an einer Notiz und zeigt sie nicht noch einmal als Termin; beim Wechsel des Kalenders ziehen die Blöcke ab heute mit um.

## Stream Deck und Medientasten

Die Medientasten (F7–F9) steuern die Fokusmusik. Für ein Elgato Stream Deck: Einstellungen › Allgemein › Stream Deck › „Stream-Deck-Plugin installieren“. Das schaltet die Steuerung ein (Tagwerk nimmt dann auf 127.0.0.1:8766 Tastendrücke mit eigenem Schlüssel an) und packt das Plugin mit Schlüssel und Port dieses Macs (`config.js`), es ist also nichts einzutragen. In der Stream-Deck-App die Tagwerk-Aktionen auf Tasten ziehen: Timer, Aufgabe starten (eine bestimmte Aufgabe, z. B. „Organisatorisches“), Mittagspause, Pomodoro, Pomodoro weiter, Heute, Nächster Termin, Fokusmusik, Nächster Titel, Schnell erfassen, Zeit nachtragen, Fokus öffnen, Erledigt, Nächste Aufgabe, Tag planen, Tag abschließen, Tagwerk öffnen. Timer, Aufgabe, Mittagspause, Pomodoro, Heute, Termin und Musik zeichnet das Plugin jede Sekunde neu. Beim Stream Deck + gibt es vier Drehregler mit Display: Fokus (laufende Aufgabe und Zeit, drehen wählt eine andere Aufgabe, drücken startet), Pomodoro (Restzeit mit Balken), Heute & Termin und Fokusmusik. Ohne Plugin geht es mit der Aktion „Website“ und den Adressen aus den Einstellungen („GET-Anfrage im Hintergrund“). Das Plugin liegt unter `StreamDeck/de.tagwerk.sdPlugin`, die Symbole zeichnet `scripts/streamdeck-icons.py`; `GET …/aufgaben` liefert die Aufgaben zur Auswahl, `…/starten/<id>` startet eine.

## Outlook (Microsoft 365)

Optional und ab Werk aus: Einstellungen › Outlook. Dafür registriert die IT Tagwerk einmal in Microsoft Entra ID (Plattform „Mobile und Desktopanwendungen“, Weiterleitungs-URI `tagwerk://auth`, öffentlicher Client ohne geheimen Schlüssel, delegierte Berechtigungen `offline_access`, `User.Read`, `Mail.ReadBasic`, `Calendars.ReadBasic`) und gibt Verzeichnis-ID und Anwendungs-ID heraus. Nach „Bei Microsoft anmelden“ (Browserfenster von Microsoft, Schlüssel im Schlüsselbund):

- **Mails als Aufgaben:** In Outlook mit der Fahne markierte Mails landen alle 15 Minuten (oder per „Jetzt abrufen“) als Aufgabe im Eingang, mit Betreff, Absender und Link zur Mail; jede nur einmal. Inhalte liest Tagwerk nicht.
- **Kalenderquelle:** In Einstellungen › Kalender (oder › Outlook) „Termine aus: Apple Kalender / Outlook“. Outlook lädt den Hauptkalender wochenweise; Zeitblöcke schreibt Tagwerk weiter über die Kalender-App und blendet sie in den Outlook-Terminen aus.

## Meetings, Transkripte und Claude Code

Doppelklick auf einen Termin (Tageskalender auf Start oder Wochenkalender) öffnet das Meeting: Kunde wählen (vorausgefüllt wie beim letzten Termin mit diesem Titel), das Transkript hineinziehen (aus Teams als .vtt oder .docx, oder Text; auch „Datei wählen …“ oder aus der Zwischenablage). Tagwerk legt es als Markdown im Ordner des Kunden unter `Meetings/` ab („2026-11-26 1400 Weekly Status Meeting.md“). „Mit Claude Code öffnen“ öffnet in der Claude-App eine neue Claude-Code-Sitzung in diesem Ordner (über den Link `claude://code/new`); die Bitte, aus dem Meeting Aufgaben zu machen, steht schon im Eingabefeld und geht mit ↩ los. Die App fragt jedes Mal kurz, ob sie den Ordner verwenden darf. Ohne Claude-App startet Claude Code im Terminal. Claude liest das Transkript über die Tagwerk-Werkzeuge (`meetings`, `meeting_transkript`), schlägt Aufgaben vor und legt sie nach deinem Okay mit `aufgabe_anlegen` und `meeting` an: mit dem Kunden des Meetings und einem Verweis darauf. Das Meeting-Fenster zeigt diese Aufgaben, das Aufgabenfenster „Aus dem Meeting“.

Jeder Kunde kann einen Ordner für Claude Code haben (Kunden › Kunde): „Ordner anlegen“ legt ihn im Basisordner an (Einstellungen › Claude, Standard `~/Kunden`), mit `Meetings/` und einer ersten `CLAUDE.md`, in der steht, wie Claude an Meetings und Aufgaben kommt; ergänze dort, was Claude über den Kunden wissen soll. Ein vorhandener Ordner lässt sich auch wählen. Fehlt beim ersten Transkript noch der Ordner, legt Tagwerk ihn an. In Claude Code reicht dann im Kundenordner „Neue Meetings?“. Voraussetzung: Tagwerk ist in Claude Code eingetragen (Einstellungen › Claude, einmal `claude mcp add --scope user …`).

## Termine als Zeit erfassen

Termine aus dem Kalender werden per Rechtsklick › „Als Zeit erfassen …“ (oder im Meeting-Fenster) zur erfassten Zeit, mit Kunde; Tagwerk merkt sich den Kunden je Termintitel. Danach zeigt Tagwerk nur noch die Aufgabe: im Wochenkalender und im Tagesband steht der erfasste Eintrag statt des Termins, im Tageskalender auf Start der Block mit Titel und Kunde der Aufgabe (Doppelklick öffnet sie). Im Kalender selbst bleibt der Termin. Im Tagesabschluss ist der Worklog im Ticket freiwillig („Ohne Worklog“).

SAP ByDesign ist nicht mehr eingebaut. Beim ersten Start der neuen Fassung räumt Tagwerk das gespeicherte ByDesign-Passwort, die Anmeldung im früheren ByDesign-Fenster und die Einstellungen dazu weg. Alte Daten in der Datenbank bleiben unangetastet, werden aber nicht mehr gelesen.

## Claude anbinden (MCP)

`scripts/make-app.sh` baut `build/Tagwerk.app` und legt den MCP-Server `tagwerk-mcp` neben die App: `Tagwerk.app/Contents/MacOS/tagwerk-mcp`. `scripts/make-dmg.sh` packt die App danach in `build/Tagwerk.dmg`.

- **Claude Desktop:** Einstellungen › Claude › „In Claude Desktop eintragen“, danach Claude Desktop neu starten. Von Hand geht es über `~/Library/Application Support/Claude/claude_desktop_config.json`:

  ```json
  {
    "mcpServers": {
      "tagwerk": { "command": "/Applications/Tagwerk.app/Contents/MacOS/tagwerk-mcp" }
    }
  }
  ```

- **Claude Code:** `claude mcp add --scope user tagwerk -- /Applications/Tagwerk.app/Contents/MacOS/tagwerk-mcp`

- **Claude im Browser und auf dem Handy (z. B. ein privates Konto):** Einstellungen › Claude › „Claude im Browser und auf dem Handy“. Solange Tagwerk läuft, startet es `tagwerk-mcp --http` nur auf diesem Mac (127.0.0.1) und auf Wunsch einen Tunnel, über den claude.ai den Mac erreicht. Am einfachsten ist [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) mit fester Adresse (`tailscale funnel {port}`); ngrok mit fester Adresse oder Cloudflare (neue Adresse bei jedem Start) gehen auch. Die angezeigte Adresse (`https://…/mcp/<schlüssel>`) in claude.ai unter Einstellungen › Connectors als eigenen Connector eintragen; dann steht Tagwerk auch in der Claude-App auf dem Handy bereit. Der lange Schlüssel im Pfad schützt den Zugang (liegt im Schlüsselbund, „Neuer Schlüssel“ sperrt die alte Adresse). Der Mac muss an sein.

Updates und Verbindung: Nach einem Update von Tagwerk wechselt ein laufender `tagwerk-mcp` vor der nächsten Anfrage von selbst auf die neue Fassung (gleicher Prozess, Claude verliert die Verbindung nicht und holt die Werkzeuge neu). Beim Start prüft Tagwerk den Eintrag in Claude Desktop: Fehlt er (nachdem Tagwerk ihn einmal angelegt hatte) oder zeigt er auf eine Kopie, die es nicht mehr gibt, trägt Tagwerk die Kopie aus „Programme“ neu ein und bietet „Claude Desktop neu starten“ an; antwortet der Server nicht, sagt Tagwerk, warum. Den Knopf gibt es auch unter Einstellungen › Claude.

Werkzeuge: `tagesuebersicht`, `aufgaben`, `aufgabe_anlegen`, `aufgabe_aendern`, `timer_starten`, `timer_stoppen`, `zeitauswertung`, `tagesabschluss`, `kunden`, `wochenziele`, `wochenziel_anlegen`, `ziele`, `ziel_anlegen`. Der Server arbeitet direkt auf der Datenbank; die geöffnete App lädt Änderungen innerhalb einer Sekunde nach. An ManageEngine sendet Claude nichts. Mit der Umgebungsvariable `TAGWERK_DB` lässt sich eine andere Datenbank angeben, z. B. zum Ausprobieren.

## Signieren (einmal einrichten, damit Freigaben bleiben)

macOS merkt sich die Freigaben für Kalender, Schlüsselbund (ManageEngine-Schlüssel) und Musik anhand der Signatur der App. Ohne festes Zertifikat ist jede neue Fassung für macOS eine andere App, und die Freigaben gehen verloren.

Am einfachsten in der App: Einstellungen › Allgemein › „Freigaben behalten“ › „Zertifikat erzeugen“, dann die zwei angezeigten Secrets bei GitHub eintragen. Oder auf dem eigenen Mac im Repository ausführen:

```
scripts/signatur-einrichten.sh
```

Das Skript erzeugt ein selbst signiertes Zertifikat „Tagwerk Lokal“, legt es in deinen Schlüsselbund (dann signiert auch `scripts/make-app.sh` damit) und hinterlegt es bei GitHub als Secret `TAGWERK_SIGNING_P12` mit Passwort `TAGWERK_SIGNING_PASSWORD`. Mit der GitHub-CLI (`gh`) geht das automatisch, sonst führt das Skript durch die zwei Einträge auf der GitHub-Seite. Ab dem nächsten Build sind die Downloads damit signiert; danach einmal Kalender und Schlüsselbund freigeben („Immer erlauben“), dann bleibt es so.

Ohne Zertifikat signiert der Build ad hoc. Den API-Schlüssel liest Tagwerk erst, wenn es wirklich mit ManageEngine spricht, und nur einmal pro Start.

## Weg zum iPhone (vorbereitet)

Eine iPhone-Fassung gibt es noch nicht, der Umstieg ist aber vorbereitet:

- **Der Kern läuft auf dem iPhone.** `TagwerkCore` (Datenmodell, Zeitlogik, Datenbank, ManageEngine) hängt nur an Foundation und SQLite; die CI baut ihn bei jedem Push zusätzlich für iOS.
- **Die Datenbank merkt sich Änderungen.** Jede Zeile hat `modified_at`, Gelöschtes landet in `deleted_record`; `SQLiteStore.changes(since:)` liefert, was sich seit einem Zeitpunkt geändert hat. Trigger erfassen auch Änderungen des MCP-Servers. Alle Einträge haben UUIDs, damit Geräte ohne Zusammenstöße zusammenführen können.

Noch zu tun, sobald es losgeht:

1. Entscheidung zum Abgleich: iCloud (CloudKit, braucht das Apple-Entwicklerkonto, 99 € im Jahr) oder der Mac als Server für eine Web-App im WLAN oder per Tailscale (ohne Konto).
2. Abgleich auf Basis von `changes(since:)` bauen (letzte Änderung gewinnt, Löschungen zuerst).
3. iPhone-App-Ziel anlegen: Heute, Timer, Schnell erfassen, Fokus mit Musik (dort über MediaPlayer statt AppleScript), Eingang. Tagesabschluss und ManageEngine bleiben auf dem Mac.
4. Mit Konto: Signatur und TestFlight in der CI.

## Daten

Alle Daten liegen lokal in `~/Library/Application Support/Tagwerk/tagwerk.sqlite`. Time Machine sichert die Datei mit. Die App nutzt die SQLite-Bibliothek von macOS und braucht keine Fremdpakete.

## Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| ⌘K | Befehlszeile: starten, nachtragen, anlegen, Mittagspause, springen |
| ⌘N | Neue Aufgabe (auf Start) |
| ⌘T | Timer der Fokus-Aufgabe starten oder stoppen |
| ⌘↩ | Fokus-Aufgabe erledigt |
| ⌘1 bis ⌘7 | Start, Plan, Kalender, Fokus, Kunden, Ziele, Rückblick |
| ⌥⌘T | Zeit nachtragen |
| ⇧⌘P | Mittagspause starten oder beenden (danach weiter mit derselben Aufgabe) |
| ⌘0 | Tag planen |
| ⌘9 | Tag abschließen |
| Esc | Fokus verlassen |
| ⌃⌥ Leertaste | Schnell erfassen, auch wenn Tagwerk im Hintergrund ist |
| Doppelklick auf eine Aufgabe | im Fokus öffnen |

## Musik im Fokus

Unter Einstellungen › Fokus (oder im Fokus über das Notensymbol) wählst du die Quelle. Die Musik startet, sobald du im Fokus den Timer startest, hält in der Pomodoro-Pause an und, wenn gewünscht, beim Stoppen des Timers.

- **Apple Music:** eine Playlist aus der Musik-App. Tagwerk steuert die Musik-App per AppleScript; macOS fragt beim ersten Mal, ob Tagwerk das darf (Systemeinstellungen › Datenschutz & Sicherheit › Automation).
- **Internetradio:** werbefreie Sender, überwiegend ohne Gesang, nach Richtung: Ambient & Chill (Drone Zone, Deep Space One, Space Station Soma, Fluid) und Elektronik (Synphaera, cliqhop idm, DEF CON Radio), alle von SomaFM. Dazu eine eigene Stream-Adresse (MP3/AAC). Spielt direkt in Tagwerk, der laufende Titel erscheint, wenn der Sender ihn mitschickt.
- **YouTube:** einen Link einfügen (Video, Playlist, Mix oder Livestream; liegt einer in der Zwischenablage, schlägt Tagwerk ihn vor). Er spielt mit dem offiziellen Player im Fokus: das Bild bleibt klein sichtbar (nur Ton erlaubt YouTube bei eingebetteten Videos nicht), aber ohne YouTube-Bedienleiste, gesteuert über die Knöpfe von Tagwerk; verlässt du den Fokus, hält das Video an. Zuletzt gespielte Links stehen im Verlauf (Notensymbol im Fokus und Einstellungen › Fokus).
- **Klangwelt:** Musik, die Tagwerk selbst erzeugt, endlos und offline: warmer Klangteppich, vereinzelte Glockentöne aus derselben Tonleiter, leises Rauschen, ohne Gesang. Passt sich an: morgens heller und lebendiger, abends tiefer, langsamer und in Moll; beim Tippen lebendiger, beim Lesen und Nachdenken ruhiger. Stimmungen: Fokus, Tiefe Konzentration, Ruhig.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `Sources/TagwerkCore` | Datenmodell, Zeitlogik, Tagesplan-Regeln, SQLite-Speicher. Ohne Oberfläche und unter Linux testbar. |
| `Sources/TagwerkApp` | SwiftUI-Oberfläche, nur macOS |
| `Sources/TagwerkMCP` | MCP-Server (JSON-RPC über stdin/stdout) und die Werkzeuge für Claude |
| `Sources/tagwerk-mcp` | Startprogramm des MCP-Servers |
| `Support` | Info.plist und App-Symbol (`AppIcon.svg` ist die Vorlage) |
| `Tests/TagwerkCoreTests` | Tests für die Kernlogik |
| `Tests/TagwerkMCPTests` | Tests für den MCP-Server |
