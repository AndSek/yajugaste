// Abre la página como un usuario, en tamaño teléfono y computador, y falla si algo se rompe.
// Qué abre y qué tiene que verse está en pagina.json. No toca la base de datos: esos pedidos se cortan.
// Uso, en cualquier equipo con Node: npm install --no-save playwright-core@1.63.0 y node .github/revision/abrir-pagina.js node_modules
// Usa Google Chrome; NAVEGADOR=/ruta usa otro.
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require(path.join(path.resolve(process.argv[2]), 'playwright-core'));
const RAIZ = path.resolve(__dirname, '../..'), { cortar, recorridos } = JSON.parse(fs.readFileSync(path.join(__dirname, 'pagina.json'), 'utf8'));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

const servidor = http.createServer((req, res) => {
  let archivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (archivo.endsWith(path.sep)) archivo += 'index.html';
  fs.readFile(archivo, (error, datos) => {
    if (error || !archivo.startsWith(RAIZ)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(archivo)] || 'application/octet-stream' }); res.end(datos);
  });
});

async function recorrer(navegador, base, r, ancho) {
  const fallas = [], ctx = await navegador.newContext({ viewport: { width: ancho, height: 800 }, locale: 'es-CL', timezoneId: 'America/Santiago', serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.route(u => cortar.some(c => u.hostname === c || u.hostname.endsWith('.' + c)), x => x.abort());
    page.on('pageerror', e => fallas.push('error en la página: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) fallas.push('error en la consola: ' + m.text()); });
    page.on('response', x => { if (x.url().startsWith(base) && x.status() >= 400 && !x.url().endsWith('/favicon.ico')) fallas.push('falta el archivo ' + x.url().slice(base.length)); });
    await page.goto(base + r.abrir, { waitUntil: 'load', timeout: 30000 });
    for (const paso of r.pasos) {
      if (paso.tocar) await page.getByText(paso.tocar, { exact: true }).filter({ visible: true }).first().click();
      if (paso.ver) await page.getByText(paso.ver).filter({ visible: true }).first().waitFor();
    }
    await page.waitForTimeout(800);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sobra > 1) fallas.push(`la página se sale ${sobra} px hacia el lado`);
  } catch (e) { fallas.push(e.message.split('\n').slice(0, 4).join(' ')); }
  await ctx.close();
  return [...new Set(fallas)];
}

(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${servidor.address().port}/`;
  const navegador = await chromium.launch(process.env.NAVEGADOR ? { executablePath: process.env.NAVEGADOR } : { channel: 'chrome' });
  let malas = 0;
  for (const r of recorridos) for (const ancho of [375, 1280]) {
    const fallas = await recorrer(navegador, base, r, ancho);
    if (fallas.length) malas++;
    console.log(`${fallas.length ? 'FALLA' : 'bien '}  ${r.nombre}, ${ancho} px` + fallas.map(f => '\n         ' + f).join(''));
  }
  await navegador.close(); servidor.close();
  process.exitCode = malas ? 1 : 0;
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(2); });
