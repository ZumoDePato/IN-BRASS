# In Brass · trompeta y afinación en grupo

App web instalable (PWA) para estudiar trompeta: ejercicios de técnica escritos en partitura (escalas, patrones, flexibilidad, posiciones fijas, bending, pedales, picado y emisión), sesiones guiadas, PDF y MusicXML, más las herramientas de Trumpet Pro: plan del día, mi rutina, cronómetro, metrónomo, afinador, grabación y análisis, audiciones, biblioteca, coach y progreso.

Incluye **Ingroup** (pestaña «Ingroup» de la barra inferior): afinación en grupo para viento metal — oído, acordes, corales, boquilla y récords — con el estilo dorado y negro de la app.

## Usar
Abre la web publicada con GitHub Pages en Chrome para Android, concede el micrófono y usa ⋮ → Instalar aplicación.

## Coach con IA gratis
Fuera de claude.ai, el Coach usa un servidor propio en Cloudflare con su IA gratuita. Pasos en [`coach-worker/LEEME.txt`](coach-worker/LEEME.txt).

## Archivos
- `index.html` — la aplicación completa.
- `manifest.webmanifest`, `sw.js`, `icon.svg` — instalación y uso sin conexión.
- `ingroup/` — Ingroup (afinación en grupo): código fuente y sonidos. Dentro de In Brass va integrado con `ingroup-app.js`, que se genera con `python3 tools/build-ingroup.py` (hay que volver a ejecutarlo tras cambiar algo de `ingroup/`). También funciona sola en `ingroup/`. Créditos de sonidos y partituras en [`ingroup/README.md`](ingroup/README.md).
- `coach-worker/` — código del servidor del Coach (no hace falta para que la app funcione).

## Notación musical
Los símbolos de la partitura (clave, notas, alteraciones, silencios, matices…) usan los glifos de **Leland**, la fuente de MuseScore, bajo la SIL Open Font License 1.1 (ver `fonts/Leland-OFL.txt`).
