// Busca llaves en los archivos y en cada commit del cambio. Muestra dónde está, nunca el valor.
// Uso: node buscar-llaves.js [<desde>..<hasta>]   (el rango suma los commits, aunque uno posterior haya borrado la llave)
const fs = require('fs'), { execFileSync } = require('child_process');
const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { maxBuffer: 1 << 30 }).toString('utf8').replace(/\0/g, '');

const PATRONES = [
  ['llave secreta de Supabase', /sb_secret_[A-Za-z0-9_-]{8,}/],
  ['JWT', /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['clave privada', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/],
  ['clave privada (JWK)', /\\?["']?\bd\\?["']?\s*:\s*\\?["'][A-Za-z0-9_-]{43}\\?["']/],
  ['token de GitHub', /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/],
];
const hallazgos = new Set();
const mirar = (texto, donde) => { for (const [tipo, patron] of PATRONES) if (patron.test(texto)) hallazgos.add(`${donde}  ${tipo}`); };

const archivos = git('ls-files').split('\n').filter(Boolean);
if (!archivos.length) { console.error('ERROR: no hay archivos que revisar.'); process.exit(2); }
for (const a of archivos) if (fs.lstatSync(a).isFile())
  fs.readFileSync(a).toString('utf8').replace(/\0/g, '').split(/\r\n|\n|\r/).forEach((fila, i) => mirar(fila, `${a}:${i + 1}`));

const rango = process.argv[2];
let commits = [];
if (rango) {
  commits = git('rev-list', rango).split('\n').filter(Boolean);
  for (const c of commits) {
    let archivo = '';
    for (const fila of git('show', '--format=%B', '--text', '--no-color', '-m', c).split('\n')) {
      if (fila.startsWith('+++ ')) archivo = fila.slice(4).replace(/^b\//, '');
      else if (!fila.startsWith('-')) mirar(fila, `commit ${c.slice(0, 7)} ${archivo || '(mensaje)'}`);
    }
  }
}
for (const h of hallazgos) console.log('ENCONTRADO  ' + h);
console.log(`${archivos.length} archivos y ${commits.length} commits revisados, ${hallazgos.size} hallazgos.`);
process.exitCode = hallazgos.size ? 1 : 0;
