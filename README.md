# Projekt Unterbewusstsein – Pre-Trade Check

Pre-Trade Check für Swing-Trader: Finger-PPG, Sprach-Check, Reaktionstest, Journal und Auswertung.

**Datenschutz:** Check-ins, Baselines und Ergebnisse bleiben ausschließlich lokal auf dem Gerät (IndexedDB). Kein Backend.

## Nutzung
- **Web-App:** https://andersalexanderthomasson.github.io/pre-trade-check/ → in Chrome „Zum Startbildschirm hinzufügen“ bzw. „App installieren“.
- Finger-PPG braucht die Rückkamera. In Android Chrome wird der LED-Blitz über die Kamera-Einstellung `torch` eingeschaltet. Ohne Kamera können Puls und HRV manuell eingetragen werden.

## Aufbau
- `src/` – Next.js-Oberfläche und lokale Speicherung
- `docs/` – fertiger GitHub-Pages-Build (`main`, Ordner `/docs`)
- `npm run build:pages` – baut `docs/` neu, inklusive `manifest.json`, Icons, Service Worker und `.nojekyll`

## Update ausliefern
1. Code ändern
2. `npm run build:pages`
3. Commit & Push auf `main` → GitHub Pages aktualisiert die Web-App

## Scripts
- `npm run dev` – lokale Entwicklung
- `npm run build:pages` – statischer GitHub-Pages-Build nach `docs/`
- `npm test` – Signal- und Ampel-Tests
- `npm run typecheck` – TypeScript
