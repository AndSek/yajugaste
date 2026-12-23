// Juegos de partida y cómo se lee el texto que comparte cada uno.
// Formatos tomados de resultados reales que pegó Andro el 2026-12-20 (ver CLAUDE.md del proyecto).

const JUEGOS_BASE = [
  // zona: dónde cambia el juego a medianoche; ancla: [número, día] para sacar el día de cada número (Andro, 2026-12-21).
  // Krillion cambia a medianoche de Nueva York (beebom.com y bo3.gg). Size It Up, a medianoche de la hora del teléfono (su código manda la zona del navegador; revisado 2026-12-21).
  // TimeGuessr cambia a las 7:00 UTC (4:00 de Chile en verano, 3:00 en invierno): visto en su archivo el 2026-12-22 (el invierno, por thedailies.net). 'Etc/GMT+7' es UTC-7 fijo,
  // sin cambio de hora: su medianoche son las 7:00 UTC. Anclas vistas en sus sitios el 2026-12-21.
  { id: 'krillion', nombre: 'Krillion', url: 'https://krillion.io', max: 700, base: true, icono: 'juegos/krillion.png', zona: 'America/New_York', ancla: [158, '2026-12-20'] },
  { id: 'sizeitup', nombre: 'Size It Up', url: 'https://magnitudle.com/size-it-up', max: 500, base: true, icono: 'juegos/sizeitup.png', zona: 'America/Santiago', ancla: [134, '2026-12-21'] },
  { id: 'timeguessr', nombre: 'TimeGuessr', url: 'https://timeguessr.com', max: 50000, base: true, icono: 'juegos/timeguessr.png', zona: 'Etc/GMT+7', ancla: [1300, '2026-12-21'] },
  // GeoGuessr Daily (Andro, 2026-12-21): trae la fecha en vez de número. 5 rondas de 5.000. Cambia a medianoche UTC
  // según techwiser.com y r/geochallenges (no hay fuente oficial): supuesto hasta verlo cambiar.
  { id: 'geoguessr', nombre: 'GeoGuessr', url: 'https://www.geoguessr.com/daily-challenges', max: 25000, base: true, icono: 'juegos/geoguessr.png', zona: 'UTC' },
];

// "32,796" -> 32796
function aNumero(s) {
  return Number(String(s).replace(/[.,\s]/g, ''));
}

// Rangos de Krillion (pantalla final, "The Bearing"). Solo Krillion tiene rangos.
function rangoKrillion(p) {
  if (p <= 150) return 'Plankton';
  if (p <= 250) return 'Schooler';
  if (p <= 350) return 'Rare';
  if (p < 450) return 'Deep cut';
  return 'One in a krillion';
}

function leerKrillion(t) {
  const m = t.match(/Krillion\s*#\s*(\d+)[^\n]*\n\s*([\d.,]+)\s*(\n|$)/i);
  if (!m) return null;
  return { juego: 'krillion', numero: +m[1], puntaje: aNumero(m[2]), max: 700 };
}

function leerSizeItUp(t) {
  if (!/Size\s*It\s*Up/i.test(t)) return null;
  const n = t.match(/#\s*(\d+)/);
  const s = t.match(/Score:\s*([\d.,]+)\s*\/\s*([\d.,]+)/i);
  if (!n || !s) return null;
  // Rondas: "🟥🟥🟥🟥⬜ 85" -> 85 (manda el número, no los cuadros)
  const rondas = [...t.matchAll(/^[^\S\n]*[^\s\d#]+[^\S\n]+(\d{1,3})[^\S\n]*$/gmu)].map((x) => +x[1]);
  return { juego: 'sizeitup', numero: +n[1], puntaje: aNumero(s[1]), max: aNumero(s[2]), rondas };
}

// Lee los dos modos de TimeGuessr: Detailed ("#1299 — 32,796/50,000") y Emoji ("#1299 32,796/50,000").
function leerTimeGuessr(t) {
  const m = t.match(/TimeGuessr\s*#\s*(\d+)\s*[—–-]?\s*([\d.,]+)\s*\/\s*([\d.,]+)/i);
  if (!m) return null;
  return { juego: 'timeguessr', numero: +m[1], puntaje: aNumero(m[2]), max: aNumero(m[3]) };
}

// "GeoGuessr Daily · 21/12/2026 · 15,289 🥈" y una fila de 10 cuadros por ronda (⬛ = vacío).
// Visto en el código de geoguessr.com (2026-12-23): la fecha sale como 21/12/2026, 12/21/2026 o 2026/12/21 según la
// cuenta; los 25.000 perfectos van entre dos 🌟; y con el detalle activado, bajo cada fila va "3,123 pts · 80 km · …".
function leerGeoGuessr(t) {
  const m = t.match(/GeoGuessr\s*Daily\s*[·•\-–—]?\s*(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})\s*[·•\-–—]?\s*🌟?\s*(\d{1,3}(?:[.,'’\u00a0\u202f ]\d{3})+|\d+)/iu);
  if (!m) return null;
  const armar = (a, mes, d) => a + '-' + String(mes).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  // Con el año al final no se sabe si va primero el día o el mes: vale la fecha posible más cercana a hoy
  const posibles = (m[1].length === 4 ? [armar(m[1], m[2], m[3])] : [armar(m[3], m[2], m[1]), armar(m[3], m[1], m[2])])
    .filter((f) => !isNaN(Date.parse(f + 'T12:00:00Z')));
  const lejos = (f) => Math.abs(Date.parse(f + 'T12:00:00Z') - Date.now());
  const fecha = posibles.sort((a, b) => lejos(a) - lejos(b))[0] || null;
  return { juego: 'geoguessr', numero: null, fecha, puntaje: Number(m[4].replace(/\D/g, '')), max: 25000 };
}

// El cuadro de mensaje junta todo en una línea: devuelve los saltos para poder leer las rondas
function conSaltos(texto) {
  const t = texto.replace(/\r\n?/g, '\n').trim();
  if (t.includes('\n')) return t;
  const k = t.match(/^(Krillion\s*#\s*\d+\s+\D*?)\s*([\d.,]+)\s+(\D+)$/i);
  if (k) return k[1] + '\n' + k[2] + '\n\n' + k[3];
  return t.replace(/\s+(?=[🟥🟧🟨🟩🟦🟪🟫⬛⬜]{5}|[🌎🌍🌏][🟥🟧🟨🟩🟦🟪🟫⬛⬜]|\d\uFE0F?\u20E3|Score:|https?:|www\.|──)/gu, '\n')
    .replace(/([🟪🟨⬛]{10}(?: 🎯)?) +(?=\d)/gu, '$1\n'); // el detalle de GeoGuessr va bajo cada fila
}

// Devuelve { juego, numero, puntaje, max, rondas }. Si no sabe leer el puntaje, puntaje = null
// y el resultado se publica como texto. juego = null si no reconoce el juego.
function leerResultado(texto, juegos) {
  const t = texto.replace(/\r\n?/g, '\n');
  const leido = leerKrillion(t) || leerSizeItUp(t) || leerTimeGuessr(t) || leerGeoGuessr(t);
  if (leido) return leido;
  const bajo = t.toLowerCase();
  for (const j of juegos) {
    let host = '';
    try { host = new URL(j.url).hostname.replace(/^www\./, ''); } catch (e) { /* link raro */ }
    if ((host && bajo.includes(host)) || bajo.includes(j.nombre.toLowerCase())) {
      return { juego: j.id, numero: null, puntaje: null, max: null };
    }
  }
  return { juego: null, numero: null, puntaje: null, max: null };
}

if (typeof module !== 'undefined') {
  module.exports = { JUEGOS_BASE, leerResultado, conSaltos, rangoKrillion, aNumero };
}
