# RR206

App für den Stamm RR206 Holzgerlingen: Programm der Teams, Andacht und Lobpreis, Klodienst, Aufgaben und eine gemeinsame Ideensammlung.

- `index.html`: die App
- `rr.js`: Anmeldung mit Google, Rechte und Daten (Firebase)
- `config.js`: Zugangsdaten des Firebase-Projekts (nicht geheim) und der Schlüssel für den öffentlichen Kalender
- `firestore.rules`: Regeln für die Firebase-Konsole
- `export.js` und `vendor/`: Excel und PDF, gebaut mit jsPDF 2.5.2 und AutoTable 3.8.4 (MIT-Lizenz)
- `ideen.json`: Ideenliste zum Einspielen
- `sw.js`: startet die App auch ohne Netz

Dieses Repository ist öffentlich. Namen, Mail-Adressen, Pläne und Sicherungen gehören nicht hierher, sie liegen nur in Firebase. Auch die Adresse in `firestore.rules` wird nur in der Firebase-Konsole eingetragen.
