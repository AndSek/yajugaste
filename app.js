// ¿Ya jugaste? Pantallas Hoy, Stats y Juegos. Lo visual sigue la maqueta del proyecto.
(function () {
  const COLORES = ['#3346C8', '#C2410C', '#0F766E', '#7C3AED', '#B45309', '#BE185D', '#047857', '#1D4ED8', '#9333EA', '#B91C1C'];
  const EMOJIS = ['🔥', '👏', '😂', '😮'];
  // Pocas y sin lluvia: ver "Notificaciones" en el CLAUDE.md del proyecto.
  const NOTIFS = [
    ['men', 'Cuando te etiquetan', true],
    ['rem', 'Recordatorio 2 horas antes de que cambie un juego que no has jugado', true],
    ['msg', 'Mensajes del chat (máximo uno cada 30 min)', true],
    ['rec', 'Récords y lo mejor o peor del mes (máximo uno al día)', true],
  ];

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null ? '' : Number(n).toLocaleString('es-CL'));
  const fechaCL = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const hoy = () => fechaCL(new Date());

  const st = {
    tab: 'hoy',
    yo: localStorage.getItem('yj-yo') || '',
    respondiendo: null, // id del post
    abierto: null, // id del juego abierto
    picker: null, // post con el selector de emoji abierto
    flash: null,
    cargando: Datos.tieneGrupo,
    pendiente: null, // resultado que llegó antes de elegir nombre
    vistas: new Set(JSON.parse(localStorage.getItem('yj-menciones-vistas') || '[]')),
    notif: Object.assign(Object.fromEntries(NOTIFS.map((n) => [n[0], n[2]])), JSON.parse(localStorage.getItem('yj-notif') || 'null') || {}), // un aviso nuevo parte con su valor por defecto
  };

  // ---------- Ayudas de datos ----------
  const juegos = () => Datos.juegos();
  const juegoDe = (id) => juegos().find((j) => j.id === id);
  const miembros = () => Datos.miembros();
  const colorDe = (nombre) => {
    const i = miembros().findIndex((m) => m.nombre === nombre);
    return COLORES[(i < 0 ? 0 : i) % COLORES.length];
  };
  // Cada juego tiene su propio día (Andro, 2026-12-21: Krillion cambia a medianoche de Nueva York, no de Chile).
  // El día de un resultado sale de su número (ancla en lectores.js); el día actual de un juego, de su zona,
  // o del resultado más nuevo del grupo si alguien ya pegó el siguiente (sin pasar de mañana).
  const sumarDias = (dia, n) => { const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const fechaEn = (zona, d) => new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  let cacheDia = { k: '', m: {} };
  function diaJuego(id) {
    const k = Datos.posts().length + '|' + Math.floor(Date.now() / 60000);
    if (cacheDia.k !== k) cacheDia = { k, m: {} };
    if (cacheDia.m[id]) return cacheDia.m[id];
    const j = juegoDe(id);
    let dia = fechaEn((j && j.zona) || 'America/Santiago', new Date());
    const tope = sumarDias(hoy(), 1);
    Datos.posts().forEach((p) => { if (p.tipo === 'resultado' && p.juego === id && p.dia > dia && p.dia <= tope) dia = p.dia; });
    return (cacheDia.m[id] = dia);
  }
  // El día que dice el propio resultado: por su fecha (GeoGuessr) o por su número. null si no lo dice.
  function diaSegunTexto(r) {
    if (r.fecha) return r.fecha;
    const j = juegoDe(r.juego);
    return j && j.ancla && r.numero != null ? sumarDias(j.ancla[1], r.numero - j.ancla[0]) : null;
  }
  const cercaDeHoy = (dia) => dia >= sumarDias(hoy(), -1) && dia <= sumarDias(hoy(), 1);
  function diaDelResultado(r) {
    const d = diaSegunTexto(r);
    if (d && cercaDeHoy(d)) return d;
    return r.juego ? diaJuego(r.juego) : hoy();
  }
  // Hoy: los mensajes de hoy y los resultados del día actual de cada juego
  const postsHoy = () => Datos.posts().filter((p) => p.dia === hoy() || (p.tipo === 'resultado' && p.juego && p.dia === diaJuego(p.juego))).sort((a, b) => a.ts - b.ts);
  const jugadosHoy = (quien) => new Set(Datos.posts().filter((p) => p.tipo === 'resultado' && p.autor === quien && p.juego && p.dia === diaJuego(p.juego)).map((p) => p.juego));
  const oculto = (p) => p.tipo === 'resultado' && p.juego && p.autor !== st.yo && p.dia === diaJuego(p.juego) && !jugadosHoy(st.yo).has(p.juego);
  const etiquetaJuego = (p) => {
    const j = juegoDe(p.juego);
    if (!j) return 'Resultado';
    return j.nombre + (p.numero ? ' #' + p.numero : '');
  };
  const textoCita = (p) => {
    if (!p) return '';
    if (p.tipo === 'mensaje') return p.texto;
    if (oculto(p) || p.puntaje == null) return etiquetaJuego(p);
    return etiquetaJuego(p) + ' · ' + fmt(p.puntaje);
  };
  const mencionesDe = (texto) => miembros().map((m) => m.nombre).filter((n) => texto.includes('@' + n));
  const menPendientes = () => postsHoy().filter((p) => p.autor !== st.yo && (p.menciones || []).includes(st.yo) && !st.vistas.has(p.id));

  function conMenciones(texto) {
    const nombres = miembros().map((m) => m.nombre).sort((a, b) => b.length - a.length);
    if (!nombres.length) return esc(texto);
    const re = new RegExp('(@(?:' + nombres.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + '))', 'g');
    return texto.split(re).map((t) => {
      if (t[0] === '@' && nombres.includes(t.slice(1))) return '<span class="mencion' + (t.slice(1) === st.yo ? ' a-mi' : '') + '">' + esc(t) + '</span>';
      return esc(t);
    }).join('');
  }

  // ---------- Pintar ----------
  const escritorio = matchMedia('(min-width: 900px)');
  function pintar() {
    if (escritorio.matches && st.tab === 'stats') st.tab = 'hoy';
    document.querySelectorAll('.nav button[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === st.tab)));
    const esHoy = st.tab === 'hoy';
    $('#jugar').hidden = !esHoy;
    $('#composer').hidden = !esHoy;
    if (!esHoy) { $('#sugerencias').hidden = true; $('#respuesta').hidden = true; }
    if (esHoy) {
      const t = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()).replace(',', '');
      $('#titulo').textContent = t.charAt(0).toUpperCase() + t.slice(1);
    } else {
      $('#titulo').textContent = st.tab === 'stats' ? 'Stats' : 'Juegos';
    }
    document.documentElement.style.setProperty('--fab-abajo', esHoy ? '124px' : '78px');

    const v = $('#vista');
    const cercaAbajo = v.scrollHeight - v.scrollTop - v.clientHeight < 80;
    const scrollAntes = v.scrollTop;
    if (esHoy) { pintarJugar(); v.innerHTML = vistaHoy(); pintarRespuesta(); }
    else if (st.tab === 'stats') v.innerHTML = vistaStats();
    else v.innerHTML = vistaJuegos();
    $('#lateral').innerHTML = escritorio.matches ? vistaStats() : '';
    if (esHoy && (cercaAbajo || st.irAbajo)) { v.scrollTop = v.scrollHeight; st.irAbajo = false; }
    else v.scrollTop = scrollAntes;
    animar(v);

    const pend = menPendientes();
    $('#fab-mencion').hidden = !pend.length;
    $('#fab-n').textContent = pend.length;
  }

  // Animaciones: solo lo que cambia (un post nuevo, otra pestaña, el podio al abrir Stats), nunca en cada refresco
  const vistos = new Set();
  let primera = true;
  let tabAntes = null;
  function animar(v) {
    if (!st.cargando) {
      v.querySelectorAll('[id^="p-"]').forEach((el) => {
        if (vistos.has(el.id)) return;
        vistos.add(el.id);
        if (!primera) el.classList.add('entra');
      });
      primera = false;
    }
    if (tabAntes !== st.tab) {
      if (tabAntes !== null) { v.classList.remove('cambia'); void v.offsetWidth; v.classList.add('cambia'); }
      v.querySelectorAll('.podio').forEach((p) => p.classList.add('crece'));
      if (tabAntes === null) $('#lateral').querySelectorAll('.podio').forEach((p) => p.classList.add('crece'));
      tabAntes = st.tab;
    }
    if (st.pop) {
      const b = v.querySelector('.reac[data-id="' + st.pop.id + '"][data-e="' + st.pop.e + '"]');
      if (b) b.classList.add('pop');
      st.pop = null;
    }
  }

  // Texto de la tarjeta sin lo que ya dice la cabecera (nombre del juego, número, puntaje, links):
  // queda lo propio de cada juego, como los cuadros de colores o las rondas
  function textoLimpio(p) {
    if (p.puntaje == null) return p.texto;
    const j = juegoDe(p.juego);
    const nombre = j ? j.nombre.toLowerCase() : '';
    const pt = String(p.puntaje);
    const lineas = p.texto.split('\n').filter((l) => {
      const t = l.trim().toLowerCase();
      if (!t) return true;
      if (nombre && t.includes(nombre)) return false;
      if (/^#\d+$/.test(t) || /^score\b/.test(t) || /^https?:\/\//.test(t)) return false;
      if (t.replace(/[.,\s]/g, '') === pt) return false;
      return true;
    });
    const limpio = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    return limpio || p.texto;
  }

  // Puntajes que destacan (Andro, 2026-12-21), para que se arme conversación. Tres niveles y se muestra el más alto:
  // récord (todo lo cargado), del mes (30 días) y de la semana (desde el lunes).
  // Primero contra el grupo (al menos 3 puntajes antes, de 2 personas o más); si no, contra el propio jugador (al menos 3 suyos antes).
  // Se compara solo contra lo publicado antes, así la etiqueta no cambia después. Empatar no cuenta.
  function destacado(p) {
    if (p.tipo !== 'resultado' || !p.juego || !p.puntaje) return null; // un 0 no destaca ni cuenta para comparar
    const j = juegoDe(p.juego);
    const nombre = j ? j.nombre : p.juego;
    const val = (x) => x.puntaje / (x.max || 1);
    const d0 = new Date(p.dia + 'T12:00:00Z'); d0.setUTCDate(d0.getUTCDate() - 29);
    const niveles = [
      { desde: '0000', mejor: 'Récord', peor: 'Peor', fin: ' de la historia' },
      { desde: d0.toISOString().slice(0, 10), mejor: 'Mejor', peor: 'Peor', fin: ' del mes' },
      { desde: lunesDe(p.dia), mejor: 'Mejor', peor: 'Peor', fin: ' de la semana' },
    ];
    const todos = Datos.posts().filter((x) => x.tipo === 'resultado' && x.juego === p.juego && x.puntaje > 0 &&
      x.id !== p.id && x.dia <= p.dia && x.ts < p.ts).map((x) => ({ a: x.autor, v: val(x), dia: x.dia }));
    const v = val(p);
    const quien = p.autor === st.yo ? 'Tu' : 'Su';
    const comparar = (lista) => {
      const vs = lista.map((x) => x.v);
      if (v > Math.max(...vs)) return 'top';
      if (v < Math.min(...vs)) return 'fondo';
      return null;
    };
    for (const n of niveles) {
      const antes = todos.filter((x) => x.dia >= n.desde);
      if (antes.length < 3 || new Set(antes.map((x) => x.a)).size < 2) continue;
      const t = comparar(antes);
      if (t === 'top') return { tipo: 'top', txt: n.desde === '0000' ? 'Récord del grupo en ' + nombre : 'Mejor ' + nombre + n.fin };
      if (t === 'fondo') return { tipo: 'fondo', txt: 'Peor ' + nombre + n.fin };
    }
    for (const n of niveles) {
      const suyos = todos.filter((x) => x.dia >= n.desde && x.a === p.autor);
      if (suyos.length < 3) continue;
      const t = comparar(suyos);
      if (t === 'top') return { tipo: 'top', txt: n.desde === '0000' ? quien + ' récord en ' + nombre : quien + ' mejor ' + nombre + n.fin };
      if (t === 'fondo') return { tipo: 'fondo', txt: quien + ' peor ' + nombre + n.fin };
    }
    return null;
  }

  // Ícono chico del juego para la cabecera de la tarjeta
  function icoJuego(id) {
    const j = juegoDe(id);
    return j && j.icono ? '<img class="res-ico" src="' + esc(j.icono) + '" alt="">' : '';
  }

  // Cuenta regresiva al juego nuevo (Andro, 2026-12-21, opción 1: reemplaza "Jugado"). Medianoche de la zona de cada juego.
  function segHastaNuevo(j) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: j.zona || 'America/Santiago', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return 86400 - (+p.hour * 3600 + +p.minute * 60 + +p.second);
  }
  function textoNuevo(j) {
    const s = segHastaNuevo(j);
    return 'Nuevo en ' + Math.floor(s / 3600) + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  }
  setInterval(() => {
    document.querySelectorAll('#jugar .jugado .estado').forEach((e) => { const j = juegoDe(e.dataset.id); if (j) e.textContent = textoNuevo(j); });
  }, 20000);

  function pintarJugar() {
    const jugados = jugadosHoy(st.yo);
    // Como íconos de app: el ícono real del juego (o su inicial), el nombre y si ya lo jugaste
    $('#jugar').innerHTML = juegos().map((j, i) => {
      const ok = jugados.has(j.id);
      const ico = j.icono
        ? '<img src="' + esc(j.icono) + '" alt="">'
        : '<span class="letra" style="background:' + COLORES[(i + 3) % COLORES.length] + '">' + esc(j.nombre[0]) + '</span>';
      return '<button type="button" class="' + (ok ? 'jugado' : '') + '" data-acc="abrir" data-id="' + esc(j.id) + '" aria-label="' + esc(j.nombre) + (ok ? ', jugado' : ', jugar') + '">' +
        '<span class="ico">' + ico + (ok ? '<span class="visto" aria-hidden="true">✓</span>' : '') + '</span>' +
        '<b>' + esc(j.nombre) + '</b><span class="estado" data-id="' + esc(j.id) + '">' + (ok ? textoNuevo(j) : 'Jugar') + '</span></button>';
    }).join('');
  }

  const iconoResponder = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 7L5 12l5 5M5 12h9a5 5 0 0 1 5 5v1"/></svg>';

  function bannerAvisos() {
    const ios = esIOS && !instalada;
    return '<div class="banner"><span>' + (ios ? 'Instala la app para recibir avisos.' : 'Activa los avisos para enterarte cuando te etiqueten.') +
      '</span><button type="button" class="btn-azul" data-acc="bienvenida">' + (ios ? 'Cómo' : 'Activar') + '</button></div>';
  }

  function vistaHoy() {
    const ps = postsHoy();
    if (!ps.length) {
      if (!st.cargando && faltanAvisos()) return bannerAvisos() + '<div class="vacio">Todavía nadie juega hoy.<br>Juega uno arriba y pega tu resultado con el botón azul.</div>';
      if (st.cargando) return '<div class="vacio">Cargando el grupo…</div>';
      return '<div class="vacio">Todavía nadie juega hoy.<br>Juega uno arriba y pega tu resultado con el botón azul.</div>';
    }
    const jugados = jugadosHoy(st.yo);
    const tapados = juegos().filter((j) => !jugados.has(j.id) && ps.some((p) => p.juego === j.id && p.autor !== st.yo));
    let h = '<div class="hilo">';
    if (faltanAvisos()) h = bannerAvisos() + h;
    if (tapados.length) {
      h += '<p class="aviso">Los ' + esc(tapados.map((j) => j.nombre).join(', ')) + ' de los demás se ven cuando juegues el tuyo.</p>';
    }
    ps.forEach((p) => { h += p.tipo === 'mensaje' ? htmlMensaje(p) : htmlResultado(p); });
    return h + '</div>';
  }

  function htmlCita(p) {
    if (!p.cita) return '';
    const c = Datos.posts().find((x) => x.id === p.cita);
    if (!c) return '';
    return '<div class="cita"><b>' + esc(c.autor) + '</b><span>' + esc(textoCita(c)) + '</span></div>';
  }

  function responderA(id) {
    st.respondiendo = id;
    pintarRespuesta();
    $('#mensaje').focus();
  }

  // Responder deslizando a la derecha, como en WhatsApp (Andro, 2026-12-21). En el computador queda la flecha.
  (function deslizarParaResponder() {
    const UMBRAL = 56, TOPE = 76;
    let t = null;
    const vista = document.getElementById('vista');
    vista.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target.closest('button, a, input, textarea')) return;
      const cont = e.target.closest('.msg, .res');
      if (!cont || !cont.id) return;
      const mover = cont.classList.contains('msg') ? cont.querySelector('.burbuja') : cont;
      t = { cont, mover, x0: e.touches[0].clientX, y0: e.touches[0].clientY, dx: 0, modo: null, ico: null, vibro: false };
    }, { passive: true });
    vista.addEventListener('touchmove', (e) => {
      if (!t) return;
      const dx = e.touches[0].clientX - t.x0, dy = e.touches[0].clientY - t.y0;
      if (!t.modo) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { t = null; return; }
        if (dx > 10 && dx > Math.abs(dy) * 1.5) {
          t.modo = 'desliza';
          t.ico = document.createElement('span');
          t.ico.className = 'desliza-ico';
          t.ico.innerHTML = iconoResponder;
          t.cont.appendChild(t.ico);
          t.mover.style.transition = 'none';
        } else return;
      }
      e.preventDefault();
      t.dx = Math.max(0, Math.min(TOPE, dx * 0.7));
      t.mover.style.transform = 'translateX(' + t.dx + 'px)';
      if (t.mover === t.cont) t.ico.style.left = (4 - t.dx) + 'px'; // en tarjetas el ícono queda quieto
      const listo = t.dx >= UMBRAL;
      t.ico.style.opacity = String(Math.min(1, t.dx / UMBRAL));
      t.ico.classList.toggle('listo', listo);
      if (listo && !t.vibro) { t.vibro = true; if (navigator.vibrate) navigator.vibrate(8); }
    }, { passive: false });
    const soltar = () => {
      if (!t) return;
      const { cont, mover, ico, dx } = t;
      t = null;
      mover.style.transition = 'transform 220ms cubic-bezier(0.23, 1, 0.32, 1)';
      mover.style.transform = '';
      if (ico) ico.remove();
      setTimeout(() => { mover.style.transition = ''; }, 240);
      if (dx >= UMBRAL) responderA(cont.id.slice(2));
    };
    vista.addEventListener('touchend', soltar);
    vista.addEventListener('touchcancel', () => { if (t) { t.dx = 0; soltar(); } });
  })();

  // Hora del mensaje, en Chile (Andro, 2026-12-21: nombre a la izquierda, hora a la derecha)
  const fmtHora = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const horaDe = (ts) => fmtHora.format(new Date(ts));

  // Reacciones de un mensaje del chat: se agregan dejándolo apretado (Andro, 2026-12-21)
  function reacsMensaje(p) {
    const reacs = Datos.reacciones(p.id);
    if (!reacs.length) return '';
    return '<div class="msg-reacs">' + EMOJIS.filter((e) => reacs.some((r) => r.emoji === e)).map((e) => {
      const de = reacs.filter((r) => r.emoji === e);
      return '<button type="button" class="reac" data-acc="reaccionar" data-id="' + p.id + '" data-e="' + e + '" aria-pressed="' + de.some((r) => r.autor === st.yo) + '" title="' + esc(de.map((r) => r.autor).join(', ')) + '">' + e + (de.length > 1 ? '<span class="num">' + de.length + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }

  // Dejar apretado un mensaje (o clic derecho en el computador) abre los emojis para reaccionar
  (function apretarParaReaccionar() {
    const vista = document.getElementById('vista');
    let t = null;
    const abrir = (id) => {
      st.picker = id;
      st.recienAbierto = Date.now();
      if (navigator.vibrate) navigator.vibrate(10);
      pintar();
    };
    vista.addEventListener('touchstart', (e) => {
      const b = e.target.closest('.msg .burbuja');
      if (!b || e.touches.length !== 1 || e.target.closest('button, a')) return;
      const id = b.closest('.msg').id.slice(2);
      const x0 = e.touches[0].clientX, y0 = e.touches[0].clientY;
      t = { x0, y0, timer: setTimeout(() => { t = null; abrir(id); }, 450) };
    }, { passive: true });
    vista.addEventListener('touchmove', (e) => {
      if (t && Math.hypot(e.touches[0].clientX - t.x0, e.touches[0].clientY - t.y0) > 10) { clearTimeout(t.timer); t = null; }
    }, { passive: true });
    const soltar = () => { if (t) { clearTimeout(t.timer); t = null; } };
    vista.addEventListener('touchend', soltar);
    vista.addEventListener('touchcancel', soltar);
    vista.addEventListener('contextmenu', (e) => {
      const b = e.target.closest('.msg .burbuja');
      if (!b) return;
      e.preventDefault();
      abrir(b.closest('.msg').id.slice(2));
    });
    document.addEventListener('click', (e) => {
      if (!st.picker || e.target.closest('.msg-picker') || Date.now() - (st.recienAbierto || 0) < 400) return;
      st.picker = null;
      pintar();
    });
  })();

  function htmlMensaje(p) {
    const mio = p.autor === st.yo;
    return '<div class="msg' + (mio ? ' mio' : '') + (st.flash === p.id ? ' flash' : '') + '" id="p-' + p.id + '">' +
      '<span class="toca-av"' + tocable(p.autor) + '>' + av(p.autor) + '</span>' +
      (st.picker === p.id ? '<div class="msg-picker" role="menu">' + EMOJIS.map((e) => '<button type="button" class="reac" data-acc="reaccionar" data-id="' + p.id + '" data-e="' + e + '" aria-label="Reaccionar ' + e + '">' + e + '</button>').join('') + '</div>' : '') +
      '<div class="burbuja"><div class="quien"><span' + tocable(p.autor) + '>' + esc(p.autor) + '</span><span class="hora">' + horaDe(p.ts) + '</span></div>' + htmlCita(p) + '<div>' + conMenciones(p.texto) + '</div>' + reacsMensaje(p) + '</div>' +
      '<button type="button" class="responder" data-acc="responder" data-id="' + p.id + '" aria-label="Responder a ' + esc(p.autor) + '" title="Responder">' + iconoResponder + '</button>' +
      '</div>';
  }

  // Rondas del resultado leídas del texto pegado, para mostrarlas prolijas en vez del texto con emojis
  // (Andro, 2026-12-21). Si no se puede leer, se muestra el texto como antes.
  const NIVELES_KRILLION = { '🫧': ['Plankton', 10], '🤡': ['Too Clever', 15], '🐟': ['Schooler', 30], '🦑': ['Rare', 60], '🏮': ['Deep Cut', 85], '🌟': ['One in a Krillion', 100], '⬛': ['Sin respuesta', 0] };
  function rondasDe(p) {
    const t = p.texto || '';
    if (p.juego === 'sizeitup') {
      const r = [...t.matchAll(/^[^\S\n]*[^\s\d#]+[^\S\n]+(\d{1,3})[^\S\n]*$/gmu)].map((x) => +x[1]);
      return r.length ? r.map((v) => ({ v, max: 100, txt: String(v) })) : null;
    }
    if (p.juego === 'timeguessr') {
      const r = [...t.matchAll(/🏆\s*([\d.,]+)\s*·\s*📅\s*([^·\n]+?)\s*·\s*🌍\s*([\d.,]+)\s*(mi|km|m|ft|yd)\b/gu)].map((x) => {
        const v = +x[1].replace(/[.,]/g, '');
        const dist = parseFloat(x[3].replace(/,/g, ''));
        const km = dist * { km: 1, mi: 1.609, m: 0.001, ft: 0.0003048, yd: 0.0009144 }[x[4]]; // muy cerca, el juego lo da en metros
        const anos = x[2].trim().replace(/^(\d+)y$/, (m0, n) => n === '0' ? 'año exacto' : n + (n === '1' ? ' año' : ' años'));
        return { v, max: 10000, txt: fmt(v), sub: anos + ' · ' + (km < 1 ? Math.round(km * 1000) + ' m' : (km < 10 ? km.toFixed(1) : fmt(Math.round(km))) + ' km') };
      });
      return r.length ? r : null;
    }
    if (p.juego === 'geoguessr') {
      // Cada fila de 10 cuadros es una ronda: los de color son lo que sumó (aprox. 500 puntos cada uno)
      // Solo se cuentan los cuadros: una ronda perfecta trae además un 🎯 al final
      const filas = t.split('\n').map((x) => [...x].filter((c) => /[⬛⬜🟥🟧🟨🟩🟦🟪🟫]/u.test(c))).filter((f) => f.length === 10);
      // Con el detalle activado, bajo cada fila viene "1996 pts · 1370 km · 🚶 0 pasos · ⏱️ 1:13" (los miles, con o sin separador)
      const det = [...t.matchAll(/^\s*(\d{1,3}(?:[.,'’\u00a0\u202f ]\d{3})+|\d+)\s*\p{L}+\.?\s*·(.*)$/gmu)];
      if (filas.length && det.length === filas.length) {
        return det.map((x) => {
          const v = Number(x[1].replace(/\D/g, ''));
          return { v, max: 5000, txt: fmt(v), sub: x[2].replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').split('·').map((y) => y.trim()).filter(Boolean).join(' · ') };
        });
      }
      return filas.length ? filas.map((f) => { const v = f.filter((c) => c !== '⬛').length; return { v, max: 10, txt: '' }; }) : null;
    }
    if (p.juego === 'krillion') {
      const l = t.split('\n').map((x) => x.trim()).filter((x) => x && !/\d/.test(x) && !/krillion/i.test(x)).pop();
      const g = l ? [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(l)].map((x) => x.segment).filter((x) => x.trim()) : [];
      // Cada animal es el nivel de rareza de esa respuesta (vistos en el código de krillion.io, 2026-12-21)
      const r = g.map((e) => NIVELES_KRILLION[e.replace(/\uFE0F/g, '')]);
      return r.length && r.every(Boolean) ? r.map(([etq, v]) => ({ v, max: 100, txt: String(v), etq })) : null;
    }
    return null;
  }
  // Revisa que el resultado venga completo (Andro, 2026-12-23). Devuelve qué tiene de raro, o '' si está bien.
  const RONDAS = { krillion: 7, sizeitup: 5, timeguessr: 5, geoguessr: 5 };
  function problemaDe(r, texto) {
    if (r.puntaje > r.max) return 'El puntaje (' + fmt(r.puntaje) + ') pasa el máximo del juego (' + fmt(r.max) + ').';
    const n = RONDAS[r.juego];
    if (n) {
      // El modo Emoji de TimeGuessr no trae puntaje por ronda: se cuentan sus filas
      const soloFilas = r.juego === 'timeguessr' && !texto.includes('🏆');
      const rondas = soloFilas ? texto.split('\n').filter((l) => l.includes('📅')) : rondasDe({ juego: r.juego, texto }) || [];
      if (!rondas.length) return 'No pude leer las rondas, solo el puntaje.';
      if (rondas.length < n) return 'Solo aparecen ' + rondas.length + ' de ' + n + ' rondas.';
      if (rondas.length > n) return 'Aparecen ' + rondas.length + ' rondas y el juego tiene ' + n + '.';
      if (!soloFilas && !(r.juego === 'geoguessr' && rondas[0].max === 10)) { // GeoGuessr sin detalle no trae el puntaje de cada ronda
        const suma = rondas.reduce((a, x) => a + x.v, 0);
        if (suma !== r.puntaje) return 'Las rondas suman ' + fmt(suma) + ' y el puntaje dice ' + fmt(r.puntaje) + '.';
      }
    }
    const dia = diaSegunTexto(r);
    if (dia && !cercaDeHoy(dia)) {
      return 'Es del ' + new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(dia + 'T12:00:00Z')) + '. Si lo publicas, queda anotado como el de hoy.';
    }
    return '';
  }
  function detalleVisual(p) {
    const r = rondasDe(p);
    if (!r) return '';
    return '<div class="rd-a">' + r.map((x, i) => '<div class="rd-fila"><span class="rd-n num">' + (i + 1) + '</span><span class="rd-barra"><i style="width:' + Math.max(2, Math.round(x.v / x.max * 100)) + '%"></i></span>' +
      '<span class="rd-etq">' + esc(x.etq || '') + '</span><b class="num">' + x.txt + '</b>' +
      (x.sub ? '<span class="rd-sub">' + esc(x.sub) + '</span>' : '') + '</div>').join('') + '</div>';
  }

  function htmlResultado(p) {
    const mio = p.autor === st.yo;
    const tapa = oculto(p);
    const j = juegoDe(p.juego);
    let pts = '';
    if (p.puntaje != null) {
      pts = tapa
        ? '<span class="pts num tapado" aria-label="Puntaje oculto">000<small>/' + fmt(p.max) + '</small></span>'
        : '<span class="pts num">' + fmt(p.puntaje) + '<small>/' + fmt(p.max) + '</small></span>';
    }
    const rango = p.juego === 'krillion' && p.puntaje != null && !tapa ? '<span class="rango">' + rangoKrillion(p.puntaje) + '</span>' : '';
    const cuerpo = tapa
      ? '<div class="res-txt gris">Se ve cuando juegues tu ' + esc(j ? j.nombre : 'juego') + '.</div>'
      : (detalleVisual(p) || '<div class="res-txt">' + esc(textoLimpio(p)) + '</div>');

    const reacs = Datos.reacciones(p.id);
    const chips = EMOJIS.map((e) => {
      const de = reacs.filter((r) => r.emoji === e);
      const mia = de.some((r) => r.autor === st.yo);
      // los 4 emojis siempre a la vista (Andro, 2026-12-21: el + no se entendía); los sin reacciones, más suaves
      return '<button type="button" class="reac' + (de.length ? '' : ' vacia') + '" data-acc="reaccionar" data-id="' + p.id + '" data-e="' + e + '" aria-pressed="' + mia + '">' + e + (de.length ? '<span class="num">' + de.length + '</span>' : '') + '</button>';
    }).join('');
    const mas = '';

    const d = tapa ? null : destacado(p);
    return '<article class="res' + (mio ? ' mio' : '') + (d ? ' dest ' + d.tipo : '') + (st.flash === p.id ? ' flash' : '') + '" id="p-' + p.id + '">' +
      (d ? '<div class="res-dest">' + esc(d.txt) + '</div>' : '') +
      '<div class="res-cab"><span class="toca-av"' + tocable(p.autor) + '>' + av(p.autor) + '</span>' +
      '<span class="res-quien"><b' + tocable(p.autor) + '>' + esc(p.autor) + '</b> <span class="gris">· ' + icoJuego(p.juego) + esc(etiquetaJuego(p)) + '</span></span>' + rango + pts + '</div>' +
      cuerpo +
      '<div class="res-pie">' + chips + mas + '<span class="esp"></span>' +
      '<button type="button" class="responder" data-acc="responder" data-id="' + p.id + '" aria-label="Responder a ' + esc(p.autor) + '" title="Responder">' + iconoResponder + '</button></div>' +
      '</article>';
  }

  function pintarRespuesta() {
    const p = st.respondiendo && Datos.posts().find((x) => x.id === st.respondiendo);
    $('#respuesta').hidden = !p;
    if (!p) return;
    $('#resp-quien').textContent = 'Respondiendo a ' + p.autor;
    $('#resp-cita').textContent = textoCita(p);
  }

  // ---------- Ficha de un juego y ficha de una persona ----------
  // Atributos para que un nombre o una foto abra la ficha de esa persona. No es un <button> para no
  // cortar el deslizar para responder, que ignora los botones.
  const tocable = (n) => ' data-acc="verjugador" data-n="' + esc(n) + '" role="button" tabindex="0" aria-label="Ver los puntajes de ' + esc(n) + '"';
  const diaCorto = (dia) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(dia + 'T12:00:00Z')).replace('.', '');
  // Puntajes que cuentan para récords y promedios. Los de hoy de un juego que no has jugado quedan fuera, para no adelantar nada,
  // y los puntajes de 0 también: son casos raros que ensucian el peor y el promedio (Andro, 2026-12-22).
  const puntajesDe = (id) => Datos.posts().filter((p) => p.tipo === 'resultado' && p.juego === id && p.puntaje > 0 && !oculto(p));
  // Mejor, peor y promedio de una lista de resultados. En empate vale el primero que lo logró.
  function resumen(lista) {
    if (!lista.length) return null;
    return {
      mejor: lista.reduce((a, b) => (b.puntaje > a.puntaje ? b : a)),
      peor: lista.reduce((a, b) => (b.puntaje < a.puntaje ? b : a)),
      promedio: Math.round(lista.reduce((t, p) => t + p.puntaje, 0) / lista.length),
      veces: lista.length,
    };
  }

  // Se abre tocando la tarjeta de un juego en Stats (parte en Hoy) o su fila en Juegos (parte en Récords)
  function verJuego(id, cual) {
    const j = juegoDe(id);
    if (!j) return;
    const dlg = $('#dlg-juego');
    dlg.setAttribute('aria-label', j.nombre);
    $('#ver-juego').innerHTML = '<h2>' + esc(j.nombre) + '</h2><div class="segmento">' +
      [['hoy', 'Hoy'], ['records', 'Récords']].map(([k, t]) => '<button type="button" data-ver="' + k + '" aria-pressed="' + (k === cual) + '">' + t + '</button>').join('') + '</div>' +
      (cual === 'records' ? htmlRecords(j) : htmlJuegoHoy(j)) +
      '<div class="dlg-botones"><button type="button" class="btn-gris" id="juego-cerrar">Cerrar</button></div>';
    $('#ver-juego').querySelectorAll('[data-ver]').forEach((b) => { b.onclick = () => verJuego(id, b.dataset.ver); });
    $('#juego-cerrar').onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
  }

  function htmlJuegoHoy(j) {
    const res = Datos.posts().filter((p) => p.tipo === 'resultado' && p.juego === j.id && p.dia === diaJuego(j.id) && p.puntaje != null)
      .sort((a, b) => b.puntaje - a.puntaje || a.ts - b.ts);
    const tapa = !jugadosHoy(st.yo).has(j.id);
    const conNumero = res.find((p) => p.numero);
    let h = '<p class="gris">' + (conNumero ? '#' + conNumero.numero + ' · ' : '') + (res.length ? res.length + ' de ' + miembros().length + ' jugaron hoy' : 'Nadie ha jugado todavía') + '</p>';
    if (tapa && res.length) h += '<p class="gris">Los puntajes se ven cuando lo juegues.</p>';
    h += '<div class="ranking">';
    let lugar = 0, prev = null;
    res.forEach((p, k) => {
      if (p.puntaje !== prev) { lugar = k + 1; prev = p.puntaje; }
      h += '<div class="rk-fila' + (p.autor === st.yo ? ' yo' : '') + '"' + tocable(p.autor) + '><span class="rk-l num">' + (tapa ? '' : lugar) + '</span>' + av(p.autor) +
        '<span class="rk-n">' + esc(p.autor === st.yo ? 'Tú' : p.autor) + '</span>' +
        (tapa ? '<span class="rk-p">Oculto</span>' :
          (j.id === 'krillion' ? '<span class="rk-r">' + rangoKrillion(p.puntaje) + '</span>' : '') +
          '<b class="rk-p num">' + fmt(p.puntaje) + '<span class="gris">/' + fmt(p.max) + '</span></b>') + '</div>';
    });
    const faltan = miembros().map((m) => m.nombre).filter((n) => !res.some((p) => p.autor === n));
    faltan.forEach((n) => {
      h += '<div class="rk-fila falta"' + tocable(n) + '><span class="rk-l"></span>' + av(n) + '<span class="rk-n">' + esc(n === st.yo ? 'Tú' : n) + '</span><span class="rk-p">Falta</span></div>';
    });
    return h + '</div>';
  }

  // Récord y peor puntaje del grupo, y el mejor de cada persona
  function htmlRecords(j) {
    const todos = puntajesDe(j.id);
    const g = resumen(todos);
    if (!g) return '<p class="gris">Todavía no hay puntajes para mostrar.</p>';
    const caja = (clase, titulo, p) => '<div class="rec-caja ' + clase + '"' + tocable(p.autor) + '><span class="rec-t">' + titulo + '</span>' +
      '<b class="num">' + fmt(p.puntaje) + '</b><span class="rec-q">' + av(p.autor) + '<span>' + esc(p.autor === st.yo ? 'Tú' : p.autor) + '</span></span>' +
      '<span class="gris">' + diaCorto(p.dia) + '</span></div>';
    const mejores = [...new Set(todos.map((p) => p.autor))].map((n) => resumen(todos.filter((p) => p.autor === n)).mejor)
      .sort((a, b) => b.puntaje - a.puntaje || a.ts - b.ts);
    return '<div class="rec-cajas">' + caja('top', 'Récord del grupo', g.mejor) + caja('fondo', 'Peor puntaje', g.peor) + '</div>' +
      '<h3>El mejor de cada uno</h3><div class="ranking">' + mejores.map((p) =>
      '<div class="rk-fila' + (p.autor === st.yo ? ' yo' : '') + '"' + tocable(p.autor) + '><span class="rk-l num">' + (1 + mejores.filter((x) => x.puntaje > p.puntaje).length) + '</span>' + av(p.autor) +
        '<span class="rk-n">' + esc(p.autor === st.yo ? 'Tú' : p.autor) + '</span><span class="rk-p">' + diaCorto(p.dia) + '</span>' +
        '<b class="rk-p num">' + fmt(p.puntaje) + '<span class="gris">/' + fmt(p.max) + '</span></b></div>').join('') + '</div>' + notaOcultos([j.id]);
  }

  // Avisa que falta lo de hoy cuando hay algo tapado
  function notaOcultos(ids, autor) {
    const hay = Datos.posts().some((p) => ids.includes(p.juego) && (!autor || p.autor === autor) && oculto(p));
    return hay ? '<p class="nota">Lo de hoy se suma cuando juegues ' + (ids.length > 1 ? 'ese juego' : 'el tuyo') + '.</p>' : '';
  }

  // Peor, promedio y mejor de una persona en cada juego, sobre una barra que va de 0 al máximo
  function verJugador(nombre) {
    const dlg = $('#dlg-jugador');
    dlg.setAttribute('aria-label', 'Puntajes de ' + nombre);
    const lista = juegos().filter((j) => j.base || puntajesDe(j.id).length);
    let h = '<div class="jg-cab">' + av(nombre, true) + '<h2>' + esc(nombre) + (nombre === st.yo ? ' <span class="gris">(tú)</span>' : '') + '</h2></div><div class="jg-lista">';
    lista.forEach((j) => {
      const r = resumen(puntajesDe(j.id).filter((p) => p.autor === nombre));
      h += '<section class="jg"><div class="jg-t">' + icoJuego(j.id) + '<b>' + esc(j.nombre) + '</b><span class="gris">' +
        (r ? r.veces + (r.veces === 1 ? ' vez' : ' veces') : 'Sin puntajes') + '</span></div>';
      if (r) {
        const max = r.mejor.max || r.mejor.puntaje || 1;
        const pc = (n) => Math.min(100, n / max * 100);
        h += '<div class="jg-barra" aria-hidden="true"><i style="left:' + pc(r.peor.puntaje) + '%;width:' + (pc(r.mejor.puntaje) - pc(r.peor.puntaje)) + '%"></i><em style="left:' + pc(r.promedio) + '%"></em></div>' +
          '<div class="jg-num">' + [['Peor', r.peor.puntaje], ['Promedio', r.promedio], ['Mejor', r.mejor.puntaje]].map(([t, n]) =>
          '<span><small>' + t + '</small><b class="num">' + fmt(n) + '</b></span>').join('') + '</div>';
      }
      h += '</section>';
    });
    h += '</div>' + notaOcultos(lista.map((j) => j.id), nombre) + '<div class="dlg-botones"><button type="button" class="btn-gris" id="jugador-cerrar">Cerrar</button></div>';
    $('#ver-jugador').innerHTML = h;
    $('#jugador-cerrar').onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
  }

  // ---------- Stats ----------
  function calcular() {
    const res = Datos.posts().filter((p) => p.tipo === 'resultado' && p.juego && p.puntaje != null);
    const grupos = {};
    res.forEach((p) => { const k = p.dia + '|' + p.juego; (grupos[k] = grupos[k] || []).push(p); });
    const gana = {};
    Object.keys(grupos).forEach((k) => {
      const mx = Math.max(...grupos[k].map((p) => p.puntaje));
      gana[k] = new Set(grupos[k].filter((p) => p.puntaje === mx).map((p) => p.autor));
    });
    const mes = hoy().slice(0, 7);
    // Torneo semanal, de lunes a domingo (Andro, 2026-12-21)
    const lunes = lunesDe(hoy());
    const pts = {};
    miembros().forEach((m) => { pts[m.nombre] = 0; });
    res.filter((p) => p.dia >= lunes).forEach((p) => {
      pts[p.autor] = (pts[p.autor] || 0) + 1 + (gana[p.dia + '|' + p.juego].has(p.autor) ? 3 : 0);
    });
    return { res, grupos, gana, pts, mes, lunes };
  }
  // 'AAAA-MM-DD' del lunes de la semana de ese día
  function lunesDe(dia) {
    const d = new Date(dia + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  function nombreSemana(lunes) {
    const a = new Date(lunes + 'T12:00:00Z');
    const b = new Date(a.getTime() + 6 * 864e5);
    const f = (d, mes) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', day: 'numeric', month: mes ? 'short' : undefined }).format(d).replace('.', '');
    return 'Semana del ' + f(a, a.getUTCMonth() !== b.getUTCMonth()) + ' al ' + f(b, true);
  }

  function vistaStats() {
    const { grupos, gana, pts, mes, lunes } = calcular();
    // Solo entra al ranking quien ya sumó en la semana, para que no lo llene la gente que se conecta y no juega (Andro, 2026-12-22)
    const tabla = Object.entries(pts).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const mios = pts[st.yo] || 0;
    const maxP = Math.max(1, ...tabla.map((x) => x[1]));
    let titulo = 'Sin puntos aún';
    let sub = '';
    if (tabla.length) {
      const pos = 1 + tabla.filter((x) => x[1] > mios).length;
      if (mios > 0) titulo = 'Vas ' + pos + 'º'; // sin puntos no sales en el ranking, así que tampoco tienes puesto
      if (pos === 1) {
        const seg = tabla.find((x) => x[0] !== st.yo);
        if (seg && mios > seg[1]) sub = 'le sacas ' + (mios - seg[1]) + ' a ' + seg[0];
        else if (seg && mios === seg[1]) sub = 'empatado con ' + seg[0];
      } else {
        const arriba = tabla.filter((x) => x[1] > mios).pop();
        const dif = arriba[1] - mios;
        sub = 'a ' + dif + (dif === 1 ? ' punto de ' : ' puntos de ') + arriba[0];
      }
    }
    // Podio de la semana (Andro, 2026-12-21): fotos, gradas oro/plata/bronce, sin emojis
    const quedan = 6 - ((new Date(hoy() + 'T12:00:00Z').getUTCDay() + 6) % 7);
    const nom = (n) => esc(n === st.yo ? 'Tú' : n);
    // puesto con empates: mismo puntaje, mismo puesto
    const puesto = (i) => 1 + tabla.filter((x) => x[1] > tabla[i][1]).length;
    let h = '<div class="stats"><div class="podio"><div class="podio-cab"><span>' + esc(nombreSemana(lunes)) + '</span><span>' +
      (quedan === 0 ? 'último día' : 'quedan ' + quedan + (quedan === 1 ? ' día' : ' días')) + '</span></div>' +
      '<div class="podio-frase">' + titulo + (sub ? ' <span>· ' + esc(sub) + '</span>' : '') + '</div><div class="gradas">';
    const alto = { 1: 92, 2: 64, 3: 46 };
    const medalla = { 1: 'oro', 2: 'plata', 3: 'bronce' };
    [1, 0, 2].filter((i) => tabla[i]).forEach((i) => {
      const [n, p] = tabla[i];
      const pu = Math.min(puesto(i), 3);
      h += '<div class="grada' + (pu === 1 ? ' lider' : '') + '"' + tocable(n) + '><span class="podio-av">' + av(n) + '</span><span class="podio-n">' + nom(n) + '</span>' +
        '<div class="escalon ' + medalla[pu] + '" style="height:' + alto[pu] + 'px"><b class="num">' + p + '</b><small>' + (p === 1 ? 'pt' : 'pts') + '</small></div></div>';
    });
    h += '</div>';
    if (tabla.length > 3) {
      h += '<div class="podio-resto">' + tabla.slice(3).map(([n, p], k) =>
        '<div class="podio-fila"' + tocable(n) + '><span class="num">' + puesto(k + 3) + '</span>' + av(n) + '<span class="pf-n">' + nom(n) + '</span><b class="num">' + p + '</b></div>').join('') + '</div>';
    }
    h += '</div>';

    // Hoy, una tarjeta por juego
    const jugados = jugadosHoy(st.yo);
    const total = miembros().length;
    h += '<h2>Hoy</h2><div class="grilla3">';
    juegos().filter((j) => j.base || grupos[diaJuego(j.id) + '|' + j.id]).forEach((j) => {
      const g = grupos[diaJuego(j.id) + '|' + j.id] || [];
      const tapa = !jugados.has(j.id);
      const ico = j.icono ? '<img class="mini-ico" src="' + esc(j.icono) + '" alt="">' : '<span class="mini-ico letra" style="background:' + COLORES[3 % COLORES.length] + '">' + esc(j.nombre[0]) + '</span>';
      h += '<button type="button" class="mini' + (g.length ? '' : ' vacio-j') + '" data-acc="verjuego" data-id="' + esc(j.id) + '" aria-label="Ver los resultados de hoy de ' + esc(j.nombre) + '">' + ico + '<span class="etq">' + esc(j.nombre) + '</span>';
      if (!g.length) {
        h += '<span class="chico">Nadie todavía</span>';
      } else {
        const top = g.reduce((a, b) => (b.puntaje > a.puntaje ? b : a));
        const ganadores = [...gana[diaJuego(j.id) + '|' + j.id]];
        const quien = ganadores.length > 1 ? 'Empate' : ganadores[0];
        h += '<span class="quien' + (tapa ? ' tapado' : '') + '">' + (tapa || ganadores.length > 1 ? '' : av(quien)) + '<span>' + esc(tapa ? 'Oculto' : quien === st.yo ? 'Tú' : quien) + '</span></span>';
        h += '<span class="num' + (tapa ? ' tapado' : '') + '">' + (tapa ? '000' : fmt(top.puntaje)) + '<span class="gris">/' + fmt(top.max) + '</span></span>';
        if (j.id === 'krillion' && !tapa) h += '<span class="rg">' + rangoKrillion(top.puntaje) + '</span>';
      }
      h += '<span class="chico">' + g.length + ' de ' + total + ' jugaron</span></button>';
    });
    h += '</div>';
    if (juegos().some((j) => !jugados.has(j.id) && (grupos[diaJuego(j.id) + '|' + j.id] || []).length)) {
      h += '<p class="nota">Lo tapado se ve cuando juegues ese juego.</p>';
    }

    // Tú este mes
    const misDias = new Set(Datos.posts().filter((p) => p.tipo === 'resultado' && p.autor === st.yo).map((p) => p.dia));
    let racha = 0;
    const d = new Date();
    if (!misDias.has(fechaCL(d))) d.setDate(d.getDate() - 1);
    while (misDias.has(fechaCL(d))) { racha++; d.setDate(d.getDate() - 1); }
    const jugadosMes = [...misDias].filter((x) => x.startsWith(mes)).length;
    const ganadosMes = new Set(Object.keys(gana).filter((k) => k.startsWith(mes) && gana[k].has(st.yo)).map((k) => k.split('|')[0])).size;
    h += '<h2>Tú este mes</h2><div class="grilla3">' +
      '<div class="mini"><span class="grande num">' + racha + '</span><span class="chico">días de racha</span></div>' +
      '<div class="mini"><span class="grande num">' + ganadosMes + '</span><span class="chico">días ganados</span></div>' +
      '<div class="mini"><span class="grande num">' + jugadosMes + '</span><span class="chico">días jugados</span></div></div>';
    h += '<p class="nota">Torneo semanal, de lunes a domingo: 1 punto por jugar cada juego y 3 más al que gana el día en ese juego.</p></div>';
    return h;
  }

  // ---------- Juegos ----------
  function vistaJuegos() {
    let h = '<div class="juegos"><section><h2>Juegos del grupo</h2><div class="lista">';
    juegos().forEach((j) => {
      const g = resumen(puntajesDe(j.id));
      h += '<button type="button" class="fila" data-acc="verrecords" data-id="' + esc(j.id) + '">' + icoJuego(j.id) + '<span class="t">' + esc(j.nombre) +
        (g ? '<small>Récord: <b class="num">' + fmt(g.mejor.puntaje) + '</b> · ' + esc(g.mejor.autor === st.yo ? 'Tú' : g.mejor.autor) + '</small>' : '') + '</span>' + (j.base ? '<span class="chip lee">Lee el puntaje</span>' : '<span class="chip texto">Se publica como texto</span>') + '</button>';
    });
    // Los juegos nuevos los suma Andro a pedido (2026-12-21), con su lector de puntaje
    h += '</div><p class="nota">¿Falta un juego? Pídeselo a Andro.</p></section>';
    h += '<section><h2>Notificaciones</h2><div class="lista">';
    NOTIFS.forEach(([k, label]) => {
      h += '<div class="fila"><span class="t">' + esc(label) + '</span><button type="button" class="interruptor" data-acc="notif" data-k="' + k + '" aria-pressed="' + !!st.notif[k] + '" aria-label="' + esc(label) + '"></button></div>';
    });
    h += '</div><p class="nota" style="margin-top:6px" id="nota-avisos">' + esc(notaAvisos()) + '</p>';
    if (pushPosible() && Notification.permission === 'default' && Datos.sb) {
      h += '<button type="button" class="btn-azul" style="margin-top:8px" data-acc="activar-avisos">Activar avisos en este aparato</button>';
    }
    h += '</section>';
    h += '<section><h2>Tú</h2><div class="lista">' +
      '<div class="fila"><span class="t tu-foto">' + av(st.yo, true) + '<span>Tu foto</span></span><button type="button" class="btn-link" data-acc="foto">' + (Datos.fotoDe(st.yo) ? 'Cambiar' : 'Agregar') + '</button></div>' +
      '<div class="fila"><span class="t">Entras como <b>' + esc(st.yo) + '</b></span><button type="button" class="btn-link" data-acc="cambiar-nombre">Cambiar</button></div></div></section>';
    return h + '</div>';
  }

  // ---------- Notificaciones (web push) ----------
  // Llave pública del servidor de avisos (la privada vive solo en Supabase y en Accesos/)
  const VAPID_PUBLICA = 'BC8sYxzSbH-Mifejfl1p_oPNHzgNp-CUK933A_FmyJDFZwUxSMQU2mT0jqAM6H5H7Cl1aM5aiiNP9JZVJAJm_uc';
  const pushPosible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function notaAvisos() {
    if (!pushPosible()) return esIOS && !instalada
      ? 'En iPhone, los avisos llegan solo con la app agregada a la pantalla de inicio (Compartir → Agregar a inicio).'
      : 'Este navegador no recibe avisos.';
    if (Notification.permission === 'denied') return 'Bloqueaste los avisos de esta app. Se activan en los ajustes del navegador.';
    if (Notification.permission === 'default') return 'Para recibirlos, actívalos en este aparato.';
    return st.avisosError || 'Llegan a este teléfono o computador.';
  }

  const aClave = (b64) => {
    const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  };

  // Deja la suscripción de este aparato igual a los interruptores. pedir = true solo tras un toque.
  async function sincronizarAvisos(pedir) {
    if (!pushPosible() || !Datos.sb || !st.yo) return;
    try {
      // si el service worker no está (navegador sin soporte), no se queda esperando para siempre
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('sin service worker')), 6000))]);
      let sub = await reg.pushManager.getSubscription();
      const alguna = NOTIFS.some(([k]) => st.notif[k]);
      if (!alguna) {
        if (sub) { await Datos.sb.rpc('yj_desuscribir', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
        return false;
      }
      if (!sub) {
        if (Notification.permission !== 'granted') {
          if (!pedir) return false;
          if ((await Notification.requestPermission()) !== 'granted') { pintarNota(); return false; }
        }
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aClave(VAPID_PUBLICA) });
      }
      const j = sub.toJSON();
      const { error } = await Datos.sb.rpc('yj_suscribir', {
        p_endpoint: j.endpoint, p_autor: st.yo, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth,
        p_men: !!st.notif.men, p_rem: !!st.notif.rem, p_msg: !!st.notif.msg, p_rec: st.notif.rec !== false,
      });
      st.avisosError = error ? 'No se pudieron guardar los avisos. Prueba de nuevo.' : '';
      st.avisosOk = !error;
    } catch (e) {
      st.avisosError = 'No se pudieron activar los avisos en este aparato.';
      st.avisosOk = false;
    }
    pintarNota();
    return st.avisosOk;
  }
  // Falta activar los avisos en este aparato (para el aviso fijo de Hoy)
  const faltanAvisos = () => Datos.sb && st.yo && NOTIFS.some(([k]) => st.notif[k]) &&
    (pushPosible() ? Notification.permission !== 'granted' || st.avisosOk === false : esIOS && !instalada);

  // ---------- Bienvenida: nombre → instalar → avisos ----------
  // Lo más automático posible: donde el navegador deja instalar con un toque, es un botón;
  // en iPhone no se puede, así que se muestran los toques. Se ve una vez por aparato.
  let pedidoInstalar = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalar = e;
    if ($('#dlg-bienvenida').open) pintarBienvenida();
  });
  window.addEventListener('appinstalled', () => { pedidoInstalar = null; if (st.bv === 'instalar') irPaso('avisos'); });
  const bienvenidaHecha = () => localStorage.getItem('yj-bienvenida') === 'ok';

  function abrirBienvenida(paso) {
    if (!st.yo) { st.bvPendiente = true; pedirNombre(); return; }
    irPaso(paso || (instalada || (!esIOS && !pedidoInstalar) ? 'avisos' : 'instalar'));
  }
  function irPaso(paso) {
    st.bv = paso;
    if (paso === 'listo' || (paso === 'avisos' && pushPosible() && Notification.permission === 'granted' && st.avisosOk)) {
      localStorage.setItem('yj-bienvenida', 'ok');
      if ($('#dlg-bienvenida').open) $('#dlg-bienvenida').close();
      pintar();
      return;
    }
    pintarBienvenida();
    if (!$('#dlg-bienvenida').open) $('#dlg-bienvenida').showModal();
  }

  const ICONO_COMPARTIR = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>';
  function pintarBienvenida() {
    const paso = st.bv;
    const puntos = ['instalar', 'avisos'].map((p) => '<i' + (p === paso ? ' class="on"' : '') + '></i>').join('');
    let h = '<div class="bv-puntos" aria-hidden="true">' + puntos + '</div>';
    if (paso === 'instalar') {
      h += '<div class="bv-icono"><img src="icono-192.png" alt=""></div><h2>Instala ¿Ya jugaste?</h2>';
      if (pedidoInstalar) {
        h += '<p>Queda como una app más en tu ' + (esMovil ? 'teléfono' : 'computador') + ', con su ícono, y abre directo en el grupo.</p>' +
          '<button type="button" class="btn-azul grande" data-bv="instalar">Instalar</button>';
      } else if (esIOS && iosOtroNavegador) {
        h += '<p>En iPhone se instala desde <b>Safari</b>. Copia el link, ábrelo en Safari y sigue ahí.</p>' +
          '<button type="button" class="btn-azul grande" data-bv="copiar-link">Copiar link</button>';
      } else if (esIOS) {
        h += '<p>En iPhone se instala desde Safari, en tres toques. Sin esto no te llegan los avisos.</p><ol class="bv-pasos">' +
          '<li>Toca <b>Compartir</b> ' + ICONO_COMPARTIR + ' abajo en Safari.</li>' +
          '<li>Baja y toca <b>Agregar a inicio</b>.</li>' +
          '<li>Abre <b>¿Ya jugaste?</b> desde el ícono nuevo y termina ahí.</li></ol>';
      } else {
        h += '<p>Busca "Instalar" o "Agregar a la pantalla de inicio" en el menú del navegador.</p>';
      }
      h += '<button type="button" class="btn-link" data-bv="saltar-instalar">Seguir sin instalar</button>';
    } else {
      h += '<div class="bv-icono campana" aria-hidden="true"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></div>' +
        '<h2>Activa los avisos</h2><p>Son pocos y no llueven:</p><ul class="bv-lista">' +
        '<li><b>Cuando te etiquetan</b>, al tiro.</li><li><b>2 horas antes de que cambie un juego</b>, si no lo has jugado.</li><li><b>Chat</b>, máximo uno cada 30 minutos.</li></ul>';
      if (!pushPosible()) {
        h += '<p class="gris">' + esc(notaAvisos()) + '</p><button type="button" class="btn-azul grande" data-bv="listo">Entendido</button>';
      } else if (Notification.permission === 'denied') {
        h += '<p class="error">Bloqueaste los avisos de esta app. Actívalos en los ajustes del navegador (el candado o los tres puntos, junto a la dirección) y vuelve a tocar el botón.</p>' +
          '<button type="button" class="btn-azul grande" data-bv="avisos">Ya los activé</button>';
      } else {
        h += (st.avisosError ? '<p class="error">' + esc(st.avisosError) + '</p>' : '') +
          '<button type="button" class="btn-azul grande" data-bv="avisos">Activar avisos</button>';
      }
      h += '<button type="button" class="btn-link" data-bv="listo">Ahora no</button>';
    }
    $('#bienvenida').innerHTML = h;
  }
  const esMovil = /Android|iPhone|iPad|iPod/.test(navigator.userAgent);
  // Chrome, Firefox o Edge en iPhone: la instalación es más segura desde Safari
  const linkGrupo = () => location.origin + location.pathname + (Datos.codigo ? '?g=' + encodeURIComponent(Datos.codigo) : '');
  const iosOtroNavegador = /CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);

  $('#bienvenida').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bv]');
    if (!b) return;
    switch (b.dataset.bv) {
      case 'instalar':
        if (!pedidoInstalar) return;
        pedidoInstalar.prompt();
        if ((await pedidoInstalar.userChoice).outcome === 'accepted') { pedidoInstalar = null; irPaso('avisos'); }
        break;
      case 'copiar-link':
        try { await navigator.clipboard.writeText(linkGrupo()); b.textContent = 'Copiado. Pégalo en Safari'; }
        catch (x) { prompt('Copia este link y ábrelo en Safari:', linkGrupo()); }
        break;
      case 'saltar-instalar':
        irPaso('avisos');
        break;
      case 'avisos':
        NOTIFS.forEach(([k]) => { st.notif[k] = true; });
        localStorage.setItem('yj-notif', JSON.stringify(st.notif));
        b.disabled = true;
        b.textContent = 'Activando…';
        if (await sincronizarAvisos(true)) { avisar('Avisos activados.'); irPaso('listo'); }
        else pintarBienvenida();
        break;
      case 'listo':
        irPaso('listo');
        break;
    }
  });
  $('#dlg-bienvenida').addEventListener('cancel', (e) => e.preventDefault());
  function pintarNota() { const n = $('#nota-avisos'); if (n) n.textContent = notaAvisos(); }

  // ---------- Fotos de perfil ----------
  // Avatar: la foto si la persona subió una; si no, su inicial en su color
  function av(nombre, grande) {
    const f = Datos.fotoDe(nombre);
    const c = 'av' + (grande ? ' grande' : '');
    return f ? '<img class="' + c + '" src="' + esc(f) + '" alt="">'
      : '<span class="' + c + '" style="background:' + colorDe(nombre) + '">' + esc(nombre[0]) + '</span>';
  }
  // Recorta al centro, achica a 128×128 y la guarda como JPEG (unos 5 KB)
  function achicarFoto(archivo) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(archivo);
      const img = new Image();
      img.onload = () => {
        const lado = Math.min(img.naturalWidth, img.naturalHeight);
        const cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        cv.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 128, 128);
        URL.revokeObjectURL(url);
        ok(cv.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('no es una imagen')); };
      img.src = url;
    });
  }
  $('#archivo-foto').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f || !st.yo) return;
    try {
      const foto = await achicarFoto(f);
      if (await Datos.cambiarFoto(st.yo, foto)) avisar('Foto guardada.');
    } catch (x) { avisar('No pude abrir esa imagen.'); }
  });

  // ---------- Acciones ----------
  let tToast;
  function avisar(t, ms = 2600) {
    const el = $('#toast');
    el.textContent = t;
    el.hidden = false;
    clearTimeout(tToast);
    tToast = setTimeout(() => { el.hidden = true; }, ms);
  }

  const COMO_TEXTO = 'En GeoGuessr, compártelo como texto, no como imagen, y cópialo de nuevo.';
  // como.igual: publicar aunque venga raro. como.solo: lo pegó la app sin que nadie tocara nada.
  function publicarResultado(texto, como = {}) {
    texto = conSaltos(texto || '');
    if (!texto) { abrirPegar(); return; }
    if (!st.yo) { st.pendiente = texto; pedirNombre(); return; }
    const r = leerResultado(texto, juegos());
    const j = juegoDe(r.juego);
    if (j && r.puntaje == null) { // por ejemplo, solo el link, que es lo que sale al compartir la imagen de GeoGuessr
      avisar('Ahí no viene el puntaje de ' + j.nombre + '. ' + (j.id === 'geoguessr' ? COMO_TEXTO : 'Copia el resultado completo.'), 5000);
      return;
    }
    // Si no es un resultado de un juego conocido, no se publica (Andro, 2026-12-21: "que salga error mejor que un chat")
    if (!j) {
      avisar('Eso no es un resultado de ' + juegos().map((x) => x.nombre).join(', ').replace(/, ([^,]*)$/, ' o $1') + '. No se publicó.');
      return;
    }
    const dia = diaDelResultado(r);
    if (yaAnotado(j.id, dia)) { avisar('Ya anotaste tu ' + j.nombre + (r.numero != null ? ' #' + r.numero : ' de hoy')); return; }
    const problema = como.igual ? '' : problemaDe(r, texto);
    if (problema) { abrirPegar(texto, 'Revisa tu resultado', j.nombre + ': ' + problema + (problema.includes('Si lo publicas') ? '' : ' Cópialo de nuevo en el juego y pégalo aquí, o publícalo así.')); return; }
    // GeoGuessr parte siempre con el detalle apagado: se pide, sin obligar (Andro, 2026-12-23)
    if (!como.igual && j.id === 'geoguessr' && (rondasDe({ juego: j.id, texto }) || [{}])[0].max === 10) {
      abrirPegar(texto, 'Falta el detalle', 'En GeoGuessr, activa «Mostrar detalles de las rondas», copia de nuevo y pégalo aquí. Así se ven tus puntos por ronda.');
      return;
    }
    if ($('#dlg-pegar').open) $('#dlg-pegar').close();
    Datos.publicar({ tipo: 'resultado', dia, autor: st.yo, juego: r.juego, numero: r.numero, puntaje: r.puntaje, max: r.max, rondas: r.rondas || null, texto });
    st.tab = 'hoy';
    st.abierto = null;
    $('#volver').hidden = true;
    st.irAbajo = true;
    pintar();
    avisar((como.solo ? 'Pegué tu ' + j.nombre + ': ' + fmt(r.puntaje) + '.' : j.nombre + ' ' + fmt(r.puntaje) + ' anotado.') + (postsHoy().some((p) => p.juego === j.id && p.autor !== st.yo) ? ' Ya ves los de todos.' : ''));
  }

  const yaAnotado = (juego, dia) => Datos.posts().some((p) => p.tipo === 'resultado' && p.autor === st.yo && p.juego === juego && p.dia === dia);

  async function pegarDelPortapapeles() {
    try {
      const t = await navigator.clipboard.readText();
      if (t && t.trim()) { publicarResultado(t); return; }
      abrirPegar();
      $('#pegar-nota').textContent = 'No hay texto copiado. ' + COMO_TEXTO;
      return;
    } catch (e) { /* sin permiso o sin soporte: se pega a mano */ }
    abrirPegar();
  }

  // Al abrir la app o volver a ella: si lo copiado es un resultado vigente que falta anotar, se publica solo
  // (Andro, 2026-12-23). Solo donde el navegador ya dio permiso para leer el portapapeles (Chrome y parecidos,
  // después de aceptarlo en el botón de pegar). iPhone y Firefox exigen un toque cada vez: ahí no hace nada.
  let mirando = false;
  async function pegarSolo() {
    // Si está abierta la ventana que pide copiar de nuevo y no la han tocado, también se mira: lo nuevo la reemplaza
    const esperando = () => st.raro && $('#dlg-pegar').open && $('#txt-pegar').value === st.raro;
    const ocupada = () => !st.yo || st.cargando || document.hidden || !document.hasFocus() || (document.querySelector('dialog[open]') && !esperando());
    if (mirando || ocupada() || juegos().every((j) => jugadosHoy(st.yo).has(j.id))) return;
    mirando = true;
    try {
      const permiso = await navigator.permissions.query({ name: 'clipboard-read' });
      if (permiso.state !== 'granted') return;
      const t = conSaltos(await navigator.clipboard.readText());
      if (!t || t === localStorage.getItem('yj-porta-visto')) return;
      const r = leerResultado(t, juegos());
      const dia = diaSegunTexto(r);
      if (r.puntaje == null || !dia || !cercaDeHoy(dia) || dia < diaJuego(r.juego)) return;
      await Datos.refrescar(); // por si ya lo anotaste en otro aparato
      if (!Datos.conectado || ocupada() || yaAnotado(r.juego, dia)) return;
      // Si es igual al que ya publicó otro, lo copiaste de esa persona: no es tuyo
      const plano = (x) => (x || '').replace(/\s+/g, ' ').trim();
      if (Datos.posts().some((p) => p.tipo === 'resultado' && p.juego === r.juego && plano(p.texto) === plano(t))) return;
      publicarResultado(t, { solo: true });
    } catch (e) { /* sin permiso o sin soporte: queda el botón de pegar */ } finally { mirando = false; }
  }

  // Con texto: muestra lo pegado y qué le falta, para copiarlo de nuevo o publicarlo igual
  function abrirPegar(texto = '', titulo = 'Pega tu resultado', nota = 'Copia el resultado en el juego y pégalo aquí.') {
    $('#pegar-titulo').textContent = titulo;
    $('#pegar-nota').textContent = nota;
    $('#pegar-ok').textContent = texto ? 'Publicar igual' : 'Publicar';
    $('#txt-pegar').value = texto;
    st.raro = texto ? $('#txt-pegar').value : null;
    if (texto) localStorage.setItem('yj-porta-visto', texto); // el pegado solo no vuelve a preguntar por este
    if (!$('#dlg-pegar').open) $('#dlg-pegar').showModal();
    if (texto) $('#txt-pegar').select(); else $('#txt-pegar').focus();
  }
  $('#txt-pegar').addEventListener('input', () => { $('#pegar-ok').textContent = st.raro && $('#txt-pegar').value === st.raro ? 'Publicar igual' : 'Publicar'; });

  function pedirNombre() {
    const lista = miembros();
    $('#lista-miembros').innerHTML = lista.map((m) => '<button type="button" data-nombre="' + esc(m.nombre) + '">' + av(m.nombre) + esc(m.nombre) + '</button>').join('');
    $('#lista-miembros').hidden = !lista.length;
    $('#campo-codigo').hidden = Datos.tieneGrupo;
    $('#codigo-grupo').required = !Datos.tieneGrupo;
    $('#nombre-nuevo').value = '';
    if (!$('#dlg-nombre').open) $('#dlg-nombre').showModal();
  }

  function entrarComo(nombre) {
    nombre = nombre.trim().replace(/\s+/g, ' ');
    if (!nombre) return;
    st.yo = nombre;
    localStorage.setItem('yj-yo', nombre);
    Datos.agregarMiembro(nombre);
    $('#dlg-nombre').close();
    sincronizarAvisos(false);
    pintar();
    if (st.bvPendiente || !bienvenidaHecha()) { st.bvPendiente = false; abrirBienvenida(); }
    if (st.pendiente) { const t = st.pendiente; st.pendiente = null; publicarResultado(t); }
  }

  function irAMencion() {
    const p = menPendientes()[0];
    if (!p) return;
    st.vistas.add(p.id);
    localStorage.setItem('yj-menciones-vistas', JSON.stringify([...st.vistas]));
    st.tab = 'hoy';
    st.flash = p.id;
    pintar();
    const el = document.getElementById('p-' + p.id);
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (el) el.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => { st.flash = null; pintar(); }, 1600);
  }

  function pintarSugerencias() {
    const v = $('#mensaje').value;
    const m = v.match(/@([^@\s]*)$/);
    const caja = $('#sugerencias');
    if (!m) { caja.hidden = true; return; }
    const lista = miembros().map((x) => x.nombre).filter((n) => n !== st.yo && n.toLowerCase().startsWith(m[1].toLowerCase()));
    if (!lista.length) { caja.hidden = true; return; }
    caja.innerHTML = lista.map((n) => '<button type="button" data-nombre="' + esc(n) + '">' + av(n) + esc(n) + '</button>').join('');
    caja.hidden = false;
  }

  // ---------- Eventos ----------
  document.querySelectorAll('.nav button[data-tab]').forEach((b) => b.addEventListener('click', () => {
    st.tab = b.dataset.tab;
    st.irAbajo = st.tab === 'hoy';
    pintar();
  }));
  $('#pegar').addEventListener('click', pegarDelPortapapeles);
  $('#fab-mencion').addEventListener('click', irAMencion);

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const id = b.dataset.id;
    switch (b.dataset.acc) {
      case 'abrir': {
        const j = juegoDe(id);
        if (!j) return;
        st.abierto = j.id;
        window.open(j.url, '_blank', 'noopener');
        break;
      }
      case 'verjuego':
        verJuego(id, 'hoy');
        break;
      case 'verrecords':
        verJuego(id, 'records');
        break;
      case 'verjugador':
        if (Date.now() - (st.recienAbierto || 0) > 600) verJugador(b.dataset.n); // soltar después de dejar apretado un mensaje no cuenta
        break;
      case 'responder':
        responderA(id);
        break;
      case 'picker':
        st.picker = id;
        pintar();
        break;
      case 'reaccionar':
        st.picker = null;
        st.pop = { id, e: b.dataset.e };
        Datos.reaccionar(id, st.yo, b.dataset.e);
        break;
      case 'notif':
        st.notif[b.dataset.k] = !st.notif[b.dataset.k];
        localStorage.setItem('yj-notif', JSON.stringify(st.notif));
        b.setAttribute('aria-pressed', String(st.notif[b.dataset.k]));
        sincronizarAvisos(true);
        break;
      case 'bienvenida':
        abrirBienvenida(esIOS && !instalada ? 'instalar' : 'avisos');
        break;
      case 'activar-avisos':
        sincronizarAvisos(true).then(pintar);
        break;
      case 'foto':
        $('#archivo-foto').value = '';
        $('#archivo-foto').click();
        break;
      case 'cambiar-nombre':
        pedirNombre();
        break;
    }
  });

  // Con teclado, Enter o espacio abren la ficha igual que un toque
  document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.matches('[data-acc="verjugador"]')) return;
    e.preventDefault();
    e.target.click();
  });

  $('#composer').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('#mensaje').value.trim();
    if (!t || !st.yo) return;
    if (esResultadoCompleto(t)) { $('#mensaje').value = ''; $('#sugerencias').hidden = true; publicarResultado(t); return; }
    Datos.publicar({ tipo: 'mensaje', dia: hoy(), autor: st.yo, texto: t, cita: st.respondiendo, menciones: mencionesDe(t) });
    $('#mensaje').value = '';
    st.respondiendo = null;
    $('#sugerencias').hidden = true;
    st.irAbajo = true;
    pintar();
  });
  $('#mensaje').addEventListener('input', pintarSugerencias);
  $('#sugerencias').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nombre]');
    if (!b) return;
    const inp = $('#mensaje');
    inp.value = inp.value.replace(/@[^@\s]*$/, '@' + b.dataset.nombre + ' ');
    $('#sugerencias').hidden = true;
    inp.focus();
  });
  $('#resp-cancelar').addEventListener('click', () => { st.respondiendo = null; pintarRespuesta(); });

  // Un resultado completo escrito o pegado en el chat va como tarjeta, no como mensaje (Ian, 2026-12-23).
  // Solo si trae todas las rondas: hablar de un puntaje sigue siendo un mensaje.
  function esResultadoCompleto(t) {
    t = conSaltos(t);
    const r = leerResultado(t, juegos());
    return r.puntaje != null && !problemaDe(r, t);
  }

  // Pegar un resultado con Ctrl+V en cualquier parte. En los campos de texto se pega normal,
  // salvo un resultado completo en el cuadro de mensaje.
  document.addEventListener('paste', (e) => {
    const t = e.clipboardData && e.clipboardData.getData('text');
    const campo = e.target.closest && e.target.closest('input, textarea');
    if (!t && e.clipboardData && [...e.clipboardData.files].some((f) => f.type.startsWith('image/'))) {
      // La imagen no se puede leer: decirlo, en vez de que no pase nada
      e.preventDefault();
      if ($('#dlg-pegar').open) $('#pegar-nota').textContent = 'Eso es una imagen y no puedo leerla. ' + COMO_TEXTO;
      else avisar('Eso es una imagen y no puedo leerla. ' + COMO_TEXTO, 5000);
      return;
    }
    if (!t || (campo && !(campo.id === 'mensaje' && esResultadoCompleto(t)))) return;
    e.preventDefault();
    publicarResultado(t);
  });

  $('#form-pegar').addEventListener('submit', () => {
    const t = $('#txt-pegar').value;
    const igual = !!st.raro && t === st.raro; // ya vio el problema y no cambió nada
    setTimeout(() => publicarResultado(t, { igual }), 0);
  });
  $('#pegar-cancelar').addEventListener('click', () => $('#dlg-pegar').close());

  $('#form-nombre').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!Datos.tieneGrupo) {
      // sin código no hay grupo: se guarda y se parte de nuevo, ya conectado
      const c = $('#codigo-grupo').value.trim().replace(/^.*[?&]g=/, '').replace(/&.*$/, '');
      if (!c) return;
      localStorage.setItem('yj-grupo', c);
      const n = $('#nombre-nuevo').value.trim().replace(/\s+/g, ' ');
      if (n) localStorage.setItem('yj-yo', n);
      location.reload();
      return;
    }
    entrarComo($('#nombre-nuevo').value);
  });
  $('#lista-miembros').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nombre]');
    if (b) entrarComo(b.dataset.nombre);
  });
  $('#dlg-nombre').addEventListener('cancel', (e) => { if (!st.yo) e.preventDefault(); });

  // Al volver del juego, ofrecer pegar el resultado
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !st.abierto) return;
    const j = juegoDe(st.abierto);
    if (!j || jugadosHoy(st.yo).has(j.id)) { st.abierto = null; return; }
    $('#volver-txt').textContent = '¿Terminaste ' + j.nombre + '?';
    $('#volver').hidden = false;
  });
  $('#volver-pegar').addEventListener('click', pegarDelPortapapeles);
  // El navegador solo deja leer con la app en primer plano, y eso a veces llega después de hacerse visible
  document.addEventListener('visibilitychange', pegarSolo);
  window.addEventListener('focus', pegarSolo);
  $('#volver-cerrar').addEventListener('click', () => { $('#volver').hidden = true; st.abierto = null; });

  Datos.alCambiar(pintar);
  escritorio.addEventListener('change', pintar);

  // Resultado que llega por el menú Compartir de Android (share_target del manifest)
  const q = new URLSearchParams(location.search);
  const compartido = ['title', 'text', 'url'].map((k) => q.get(k)).filter(Boolean).join('\n');
  if (compartido) history.replaceState(null, '', location.pathname);

  Datos.alFallar(avisar);
  st.irAbajo = true;
  pintar();
  if (!Datos.tieneGrupo) { st.pendiente = compartido || null; pedirNombre(); }
  else Datos.listo.then(() => {
    st.cargando = false;
    st.irAbajo = true;
    pintar();
    // si tu nombre no está en el grupo (por ejemplo, se borró), se vuelve a guardar
    if (st.yo && Datos.conectado && !miembros().some((m) => m.nombre === st.yo)) Datos.agregarMiembro(st.yo);
    if (!st.yo) { st.pendiente = compartido || null; pedirNombre(); }
    else if (compartido) publicarResultado(compartido);
    sincronizarAvisos(false).then(() => {
      if (st.yo && !bienvenidaHecha()) abrirBienvenida();
      else { pintar(); pegarSolo(); }
    });
  });

  // A medianoche cambia el día del hilo
  // Se repinta cuando cambia el día en Chile o el de algún juego (Krillion cambia a las 2:00 o 1:00 de Chile)
  const claveDias = () => hoy() + juegos().map((j) => diaJuego(j.id)).join();
  let diaActual = claveDias();
  setInterval(() => { const k = claveDias(); if (k !== diaActual) { diaActual = k; pintar(); } }, 60000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Se actualiza sola: al volver a la app busca versión nueva y, si la hay, recarga una vez
    const habiaVersion = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    let recargada = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habiaVersion || recargada) return;
      recargada = true;
      location.reload();
    });
  }
})();
pruebaDeLaRevision();
