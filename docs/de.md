# Aix en bus

Die nächsten Abfahrten des Busnetzes **Aix en bus** (Aix-en-Provence, Frankreich) an Ihren Haltestellen, direkt in Gladys: auf Ihren Dashboards, in Ihren Szenen und in Ihren Nachrichten.

Die Integration lädt den **offiziellen Fahrplan** des Netzes herunter, den die Métropole Aix-Marseille-Provence als Open Data auf [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/reseaux-de-transports-en-commun-de-la-metropole-daix-marseille-provence-et-des-bouches-du-rhone) veröffentlicht (Licence Ouverte v2.0). Danach berechnet sie die nächsten Abfahrten **auf Ihrem Gladys**, ohne Konto und ohne API-Schlüssel. Die Datei (etwa 2 MB) wird einmal am Tag geprüft und nur bei einer Änderung neu geladen. Ohne Internet funktioniert die zwischengespeicherte Kopie weiter.

> Es handelt sich um die **planmäßigen** Zeiten aus den Fahrplänen des Netzes. Echtzeit (Verspätungen) wird noch nicht unterstützt.

## Installation

1. Öffnen Sie in Gladys **Integrationen**, dann den Store der externen Integrationen.
2. Suchen Sie **Aix en bus** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **Haltestellen**: die zu verfolgenden Haltestellen, durch Kommas getrennt, so wie sie an der Haltestelle stehen (`Rotonde, Gare Routière`). Groß-/Kleinschreibung und Akzente werden ignoriert. Der Haltestellencode funktioniert auch (`roto`).
- **Linien** (optional): nur bestimmte Linien behalten (`4, 5, A`). Leer lassen für alle Linien der Haltestellen.
- **Alarm „Bus bald“**: wie viele Minuten vor einer Abfahrt der Auslöser „Bus fährt bald ab“ ausgelöst wird (standardmäßig 5).
- **Alarm „letzter Bus“**: wie viele Minuten vor dem letzten Bus des Tages der Auslöser „Letzter Bus des Tages bald“ ausgelöst wird (standardmäßig 30).
- **Aktualisierungsintervall**: wie oft die nächsten Abfahrten neu berechnet werden (standardmäßig 60 Sekunden). Lokale Berechnung: kein Netzwerkaufruf.

Zwei Schaltflächen helfen:

- **Haltestelle suchen**: Geben Sie einen Teil des Namens ein (`gare`). Sie erhalten die genauen Haltestellennamen und die dort abfahrenden Linien.
- **Fahrplan aktualisieren**: lädt sofort den zuletzt veröffentlichten Fahrplan, ohne auf die tägliche Prüfung zu warten.

## Verwendung

Öffnen Sie den Reiter **Erkennung**: Jede Linie, die von einer verfolgten Haltestelle abfährt, wird in jeder Richtung als Gerät angeboten, z. B. „Rotonde · Bus 4 → Pôle d'Activités“. Fügen Sie die gewünschten hinzu. Jedes Gerät hat drei Funktionen:

- **Next departure**: Minuten bis zur nächsten Abfahrt;
- **Following departure**: Minuten bis zur übernächsten Abfahrt;
- **Next times**: die nächsten drei Abfahrtszeiten (`17:55 · 18:09 · 18:22`).

Der Wert `1440` (24 h) bedeutet „keine Abfahrt in den nächsten 24 Stunden“, z. B. für eine Linie, die sonntags nicht fährt. Eine Endhaltestelle wird nie als Abfahrt angeboten.

## Szenen und Dashboards

**Szenenauslöser**:

- **Bus fährt bald ab**: Der nächste Bus einer verfolgten Linie fährt innerhalb der eingestellten Minuten ab. Er wird einmal pro Abfahrt ausgelöst. Filter: die Linie an einer Haltestelle. Variablen: Linie, Haltestelle, Ziel, verbleibende Minuten, Abfahrtszeit.
- **Letzter Bus des Tages bald**: dasselbe, nur für den letzten Bus des Tages, mit eigener Vorlaufzeit.
- **Neuer Fahrplan veröffentlicht**: Das Netz hat einen neuen Fahrplan veröffentlicht (neue Saison, Ferien, Bauarbeiten). Variablen: Version, Beginn und Ende der Gültigkeit.

**Szenenaktionen**:

- **Nächste Busse abfragen**: liest die nächsten Abfahrten einer Linie an einer Haltestelle. Ausgaben: ein Bus in 24 h (ja/nein), Minuten und Uhrzeit des nächsten und des folgenden Busses, letzter Bus des Tages (ja/nein), Linie, Haltestelle, Ziel. Zum Beispiel eine Nachricht „Die 4 fährt in 7 Minuten ab“ oder eine Bedingung „wenn weniger als 10 Minuten bleiben“.
- **Fahrplan aktualisieren**: lädt den neuesten Fahrplan. Ausgaben: neuer Fahrplan (ja/nein), Version, Ende der Gültigkeit.

**Dashboard-Widget „Nächste Busse“**: die Anzeige Ihrer Haltestellen. Sie zeigt eine Zeile pro verfolgter Buslinie, die nächste zuerst, mit Ziel, Haltestelle, den nächsten Zeiten und einem Abzeichen mit den verbleibenden Minuten (orange unter der Alarmzeit, rot wenn der Bus gleich abfährt). Darunter: die Gültigkeit des Fahrplans und eine Schaltfläche **Aktualisieren**. Das Widget zeigt die hinzugefügten Geräte. Solange keines hinzugefügt ist, zeigt es die Linien der Konfiguration.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-aix-en-bus/issues).
