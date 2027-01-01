# RR206

App für den Stamm RR206 Holzgerlingen: Programm der Teams, Andacht und Lobpreis, Klodienst, Aufgaben und eine gemeinsame Ideensammlung.

- `index.html`: die App
- `rr.js`: Anmeldung mit Google, Rechte und Daten (Firebase)
- `config.js`: Zugangsdaten des Firebase-Projekts (nicht geheim) und der Schlüssel für den öffentlichen Kalender
- `firestore.rules`: Regeln für die Firebase-Konsole
- `export.js` und `vendor/`: Excel und PDF, gebaut mit jsPDF 2.5.2 und AutoTable 3.8.4 (MIT-Lizenz)
- `dateien.js` und `drive.gs`: PDFs und Bilder zu Ideen. `drive.gs` läuft als Google Apps Script im Konto des Stamms und legt die Dateien in dessen Drive. Dasselbe Skript führt für jeden Leiter, der das möchte, einen kleinen Google Kalender mit seinen Diensten, Programmen und Erinnerungen (Dienst „Google Calendar API“ nötig). Vorschau mit PDF.js 4.10.38 (Apache-Lizenz 2.0)
- `ki-anleitung.txt`: Anleitung für eine KI, damit sie eine einzelne Idee im passenden Format schreibt
- `ideen.json`: Ideenliste zum Einspielen
- `sw.js`: startet die App auch ohne Netz

Dieses Repository ist öffentlich. Namen, Mail-Adressen, Pläne und Sicherungen gehören nicht hierher, sie liegen nur in Firebase. Auch die Adresse in `firestore.rules` wird nur in der Firebase-Konsole eingetragen.
