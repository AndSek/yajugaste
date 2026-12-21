// Datos de la app, guardados en Supabase para que el grupo se vea entre sí.
// La app sigue leyendo de una copia en memoria (las funciones de abajo responden al tiro)
// y cada cambio se manda a Supabase. Cuando alguien publica, avisa por un canal en vivo
// y los demás vuelven a pedir lo nuevo. Sin cuentas: cada pedido lleva el código del grupo,
// que llega en el link del grupo (?g=...) y queda guardado en el teléfono.

const SUPABASE_URL = 'https://lwwduxbhqkguhqusjbro.supabase.co';
const SUPABASE_KEY = 'sb_publishable_w722l8rcFumSbtdCNA6RGg_3HVXE2Uj'; // pública: va dentro de la app
const FUNCION_AVISOS = SUPABASE_URL + '/functions/v1/avisos';

const Datos = (() => {
  const q = new URLSearchParams(location.search);
  if (q.get('g')) localStorage.setItem('yj-grupo', q.get('g'));
  const codigo = localStorage.getItem('yj-grupo') || '';

  const d = { miembros: [], juegos: [], posts: [], reacciones: [] };
  const oyentes = [];
  const errores = [];
  const avisar = () => oyentes.forEach((f) => f());
  const fallo = (t) => errores.forEach((f) => f(t));
  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const DIAS_ATRAS = 120; // lo que se baja al abrir: alcanza para el torneo del mes y la racha
  let ultimoCreado = ''; // hora del servidor del último post bajado (no depende del reloj de cada teléfono)
  let sb = null;
  let canal = null;

  if (codigo && window.supabase) {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { 'x-grupo': codigo } },
    });
  }

  const diaDesde = () => {
    const x = new Date(Date.now() - DIAS_ATRAS * 864e5);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(x);
  };

  // Pide todas las filas aunque pasen de 1.000 (el tope por pedido)
  async function todo(armar) {
    const filas = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await armar().range(i, i + 999);
      if (error) throw error;
      filas.push(...data);
      if (data.length < 1000) return filas;
    }
  }

  const aPost = (r) => ({
    id: r.id, ts: Number(r.ts), dia: r.dia, tipo: r.tipo, autor: r.autor, juego: r.juego,
    numero: r.numero, puntaje: r.puntaje, max: r.max, rondas: r.rondas, texto: r.texto,
    cita: r.cita, menciones: r.menciones || [],
  });

  let conFoto = true;
  let pidiendo = null;
  let otraVez = false;
  async function refrescar() {
    if (!sb) return;
    if (pidiendo) { otraVez = true; return pidiendo; }
    pidiendo = (async () => {
      try {
        const [mi, ju, ps] = await Promise.all([
          // con foto si la columna ya existe (04_fotos.sql); si no, solo los nombres
          todo(() => sb.from('miembros').select(conFoto ? 'nombre,foto' : 'nombre').order('creado')).catch((e) => {
            if (!conFoto) throw e;
            conFoto = false;
            return todo(() => sb.from('miembros').select('nombre').order('creado'));
          }),
          todo(() => sb.from('juegos').select('id,nombre,url').order('creado')),
          todo(() => (ultimoCreado
            ? sb.from('posts').select('*').gt('creado', ultimoCreado)
            : sb.from('posts').select('*').gte('dia', diaDesde())).order('creado')),
        ]);
        d.miembros = mi.map((m) => ({ nombre: m.nombre, foto: m.foto || null }));
        d.juegos = ju.map((j) => ({ id: j.id, nombre: j.nombre, url: j.url, base: false }));
        const ids = new Set(d.posts.map((p) => p.id));
        ps.forEach((r) => { if (!ids.has(r.id)) d.posts.push(aPost(r)); });
        d.posts.sort((a, b) => a.ts - b.ts);
        ps.forEach((r) => { if (r.creado > ultimoCreado) ultimoCreado = r.creado; });

        // reacciones solo de los posts de hoy y ayer, que son los que se ven
        const recientes = d.posts.filter((p) => Date.now() - p.ts < 2 * 864e5).map((p) => p.id);
        const reacs = [];
        for (let i = 0; i < recientes.length; i += 150) {
          const parte = recientes.slice(i, i + 150);
          reacs.push(...await todo(() => sb.from('reacciones').select('post,autor,emoji').in('post', parte)));
        }
        d.reacciones = reacs;
        Datos.conectado = true;
        avisar();
      } catch (e) {
        Datos.conectado = false;
        fallo('Sin conexión con el grupo. Reintentando…');
      }
    })();
    await pidiendo;
    pidiendo = null;
    if (otraVez) { otraVez = false; return refrescar(); }
  }

  function conectarCanal() {
    if (!sb) return;
    canal = sb.channel('yj-' + codigo, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'cambio' }, () => refrescar())
      .subscribe();
  }
  const contar = () => { if (canal) canal.send({ type: 'broadcast', event: 'cambio', payload: {} }).catch(() => {}); };

  // Manda una escritura, una detrás de otra (así tu nombre queda guardado antes que tu primer post).
  // Si falla, la saca de la copia en memoria y avisa.
  let cola = Promise.resolve();
  function mandar(pedir, deshacer) {
    const r = cola.then(() => enviar(pedir, deshacer));
    cola = r.catch(() => {});
    return r;
  }
  async function enviar(pedir, deshacer) {
    if (!sb) return false;
    const { error } = await pedir();
    if (error) {
      if (deshacer) deshacer();
      avisar();
      fallo(error.code === '23505' ? 'Eso ya estaba anotado.' : 'No se pudo guardar. Revisa la conexión.');
      return false;
    }
    contar();
    return true;
  }

  const listo = (async () => {
    await refrescar();
    conectarCanal();
    // Por si se perdió un aviso del canal: al volver a la app y cada minuto
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refrescar(); });
    setInterval(() => { if (document.visibilityState === 'visible') refrescar(); }, 60000);
  })();

  return {
    modo: 'supabase',
    sb,
    codigo,
    tieneGrupo: !!sb,
    conectado: false,
    listo,
    refrescar,
    alCambiar(f) { oyentes.push(f); },
    alFallar(f) { errores.push(f); },

    miembros() { return d.miembros; },
    agregarMiembro(nombre) {
      if (d.miembros.some((m) => m.nombre === nombre)) return Promise.resolve(true);
      d.miembros.push({ nombre });
      avisar();
      return mandar(() => sb.from('miembros').upsert({ nombre }, { onConflict: 'nombre', ignoreDuplicates: true }), null);
    },

    fotoDe(nombre) { const m = d.miembros.find((x) => x.nombre === nombre); return m ? m.foto : null; },
    cambiarFoto(nombre, foto) {
      const m = d.miembros.find((x) => x.nombre === nombre);
      if (!m) return Promise.resolve(false);
      const antes = m.foto;
      m.foto = foto;
      avisar();
      return mandar(() => sb.from('miembros').update({ foto }).eq('nombre', nombre), () => { m.foto = antes; });
    },

    juegos() { return JUEGOS_BASE.concat(d.juegos); },
    agregarJuego(nombre, url) {
      const j = { id: 'j-' + nuevoId(), nombre, url, base: false };
      d.juegos.push(j);
      avisar();
      return mandar(() => sb.from('juegos').insert({ id: j.id, nombre, url }), () => { d.juegos = d.juegos.filter((x) => x !== j); });
    },

    posts() { return d.posts; },
    publicar(p) {
      const post = Object.assign({ id: nuevoId(), ts: Date.now(), menciones: [] }, p);
      d.posts.push(post);
      avisar();
      const fila = {
        id: post.id, ts: post.ts, dia: post.dia, tipo: post.tipo, autor: post.autor, juego: post.juego || null,
        numero: post.numero == null ? null : post.numero, puntaje: post.puntaje == null ? null : post.puntaje,
        max: post.max == null ? null : post.max, rondas: post.rondas || null, texto: post.texto,
        cita: post.cita || null, menciones: post.menciones || [],
      };
      mandar(() => sb.from('posts').insert(fila), () => { d.posts = d.posts.filter((x) => x !== post); }).then((ok) => {
        // una mención avisa al tiro (la función no manda nada repetido, así que da lo mismo si se llama de más)
        if (ok && fila.menciones.length) fetch(FUNCION_AVISOS, { method: 'POST', headers: { apikey: SUPABASE_KEY } }).catch(() => {});
      });
      return post;
    },

    reacciones(postId) { return d.reacciones.filter((r) => r.post === postId); },
    reaccionar(postId, autor, emoji) {
      const i = d.reacciones.findIndex((r) => r.post === postId && r.autor === autor && r.emoji === emoji);
      if (i >= 0) {
        const r = d.reacciones.splice(i, 1)[0];
        avisar();
        mandar(() => sb.from('reacciones').delete().match({ post: postId, autor, emoji }), () => d.reacciones.push(r));
      } else {
        const r = { post: postId, autor, emoji };
        d.reacciones.push(r);
        avisar();
        mandar(() => sb.from('reacciones').insert(r), () => { d.reacciones = d.reacciones.filter((x) => x !== r); });
      }
    },
  };
})();
