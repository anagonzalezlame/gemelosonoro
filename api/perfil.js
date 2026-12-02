import { put, get, head, BlobPreconditionFailedError, BlobNotFoundError } from '@vercel/blob';
import crypto from 'node:crypto';
import { compara, signoKey, franjaKey, SIGNOS } from '../lib/core.js';
import { enviarAvisos } from './_correo.js';

const EN = {
  "Falta tu nombre o alias.": "Your name or nickname is missing.",
  "Falta un medio de contacto.": "A way to reach you is missing.",
  "Completá tu ciudad, país, edad y signo.": "Fill in your city, country, age and sign.",
  "Completá ciudad, país, edad y signo de tu doble.": "Fill in your twin’s city, country, age and sign.",
  "Método no permitido": "Method not allowed",
  "Demasiados datos.": "Too much data.",
  "No pudimos verificar tu perfil.": "We couldn’t verify your profile.",
  "El sitio llegó a su límite de perfiles.": "The site has reached its profile limit.",
  "No encontramos tu perfil.": "We couldn’t find your profile.",
  "Ese match ya no existe.": "That match no longer exists.",
  "Acción desconocida.": "Unknown action.",
  "Algo falló en el servidor. Probá de nuevo en un rato.": "Something went wrong on the server. Try again in a while."
};
const tr = (m, L) => (L === 'en' && EN[m]) || m;

const INDICE = 'indice.json';
const MAX_PERFILES = 5000;
let cache = { etag: null, datos: { perfiles: {} }, leido: 0 };

async function leer(fresco = false) {
  if (!fresco && Date.now() - cache.leido < 10000) return cache;
  const r = await get(INDICE, { access: 'private', useCache: false, ifNoneMatch: cache.etag || undefined });
  if (!r) { cache = { etag: null, datos: { perfiles: {} }, leido: Date.now() }; return cache; }
  if (r.statusCode === 304) { cache.leido = Date.now(); return cache; }
  const txt = await new Response(r.stream).text();
  cache = { etag: r.blob.etag, datos: JSON.parse(txt), leido: Date.now() };
  return cache;
}

// Lee el índice para escribirlo. La ETag sale de head(), que usa el mismo formato que put(ifMatch);
// la de get() viene del encabezado HTTP y no sirve para escritura condicional.
async function leerParaEscribir() {
  let meta = null;
  try { meta = await head(INDICE); } catch (e) { if (!(e instanceof BlobNotFoundError)) throw e; }
  if (!meta) return { etag: null, datos: { perfiles: {} } };
  const r = await get(INDICE, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { etag: null, datos: { perfiles: {} } };
  return { etag: meta.etag, datos: JSON.parse(await new Response(r.stream).text()) };
}

// Aplica un cambio al índice con escritura condicional (reintenta si otra persona escribió a la vez).
async function modificar(fn) {
  let ultimoError;
  for (let i = 0; i < 5; i++) {
    const c = await leerParaEscribir();
    const datos = c.datos;
    const res = fn(datos);
    try {
      const opts = { access: 'private', contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 60 };
      if (c.etag) opts.ifMatch = c.etag; else opts.allowOverwrite = false;
      await put(INDICE, JSON.stringify(datos), opts);
      cache = { etag: null, datos, leido: Date.now() };
      return res;
    } catch (e) {
      ultimoError = e;
      if (e instanceof BlobPreconditionFailedError || /exists|precondition/i.test(String(e?.message))) {
        console.warn('indice: conflicto de escritura, reintento', i + 1, String(e?.message).slice(0, 200));
        await new Promise((r) => setTimeout(r, 80 + Math.random() * 300));
        continue;
      }
      throw e;
    }
  }
  throw new Error('ocupado: ' + String(ultimoError?.message || '').slice(0, 150));
}

const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
function tokenOk(p, token) {
  if (!p || typeof token !== 'string') return false;
  const a = Buffer.from(p.tokenHash, 'hex'), b = Buffer.from(hash(token), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
function edad(v) { const n = Math.round(Number(v)); return n >= 13 && n <= 100 ? n : null; }
function datos(d = {}) {
  const r = { ciudad: txt(d.ciudad, 60), pais: txt(d.pais, 60), edad: edad(d.edad), signo: signoKey(d.signo) || (SIGNOS[d.signo] ? d.signo : '') };
  const f = franjaKey(d.franja) || ''; if (f) r.franja = f;
  if (/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(String(d.ingreso || ''))) r.ingreso = d.ingreso;
  return r;
}
function correo(v) {
  const s = String(v ?? '').trim().toLowerCase().slice(0, 200);
  return /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/.test(s) ? s : '';
}
// Marca un aviso por par de personas, para no repetirlo.
function marcar(p, otroId, tipo) {
  p.avisos = p.avisos || {};
  const prev = p.avisos[otroId] || [];
  if (prev.includes(tipo)) return false;
  p.avisos[otroId] = [...prev, tipo];
  return true;
}
// Avisa a quienes ya estaban y ahora tienen match con este perfil.
function avisosDeMatch(d, yo) {
  const out = [];
  for (const otro of Object.values(d.perfiles)) {
    if (otro.id === yo.id || !otro.email) continue;
    const m = compara(otro, yo);
    if (m && marcar(otro, yo.id, 'match')) out.push({ to: otro.email, idioma: otro.idioma, tipo: 'match', alias: yo.alias, nivel: m.nivel, clave: `match:${otro.id}:${yo.id}` });
  }
  return out;
}
const sitioDe = (req) => process.env.SITE_URL || `https://${req.headers?.['x-forwarded-host'] || req.headers?.host || 'sonoro.anagonzalez.uy'}`;
const completo = (d) => d.ciudad && d.pais && d.edad && d.signo;

function validar(b, L) {
  const p = {
    alias: txt(b.alias, 40), contacto: txt(b.contacto, 120), email: correo(b.email),
    idioma: L,
    yo: datos(b.yo), doble: datos(b.doble), conexion: {}
  };
  const c = b.conexion || {};
  if (Array.isArray(c.artistas) && c.artistas.length === 2 && c.artistas.every((a) => txt(a, 80))) p.conexion.artistas = c.artistas.map((a) => txt(a, 80));
  const n = Math.round(Number(c.cantidad)); if (n >= 1 && n <= 100) p.conexion.cantidad = n;
  if (!p.alias) return tr('Falta tu nombre o alias.', L);
  if (!p.contacto) return tr('Falta un medio de contacto.', L);
  if (!completo(p.yo)) return tr('Completá tu ciudad, país, edad y signo.', L);
  if (!completo(p.doble)) return tr('Completá ciudad, país, edad y signo de tu doble.', L);
  return p;
}

function vista(todos, yo) {
  const matches = [];
  for (const otro of Object.values(todos)) {
    if (otro.id === yo.id) continue;
    const m = compara(yo, otro);
    if (!m) continue;
    const acepto = yo.acepta.includes(otro.id), aceptaElle = otro.acepta.includes(yo.id);
    matches.push({
      id: otro.id, alias: otro.alias, yo: otro.yo, nivel: m.nivel, directo: m.directo, inverso: m.inverso,
      conexionIgual: m.conexion, acepto, aceptaElle,
      contacto: acepto && aceptaElle ? otro.contacto : null
    });
  }
  matches.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'fuerte' ? -1 : 1));
  const { tokenHash, avisos, ...perfil } = yo;
  return { perfil, matches, total: Object.keys(todos).length };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  let L = 'es';
  try {
    if (req.method === 'GET') {
      const c = await leer();
      return res.status(200).json({ total: Object.keys(c.datos.perfiles).length });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: tr('Método no permitido', L) });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    L = b.idioma === 'en' ? 'en' : 'es';
    if (JSON.stringify(b).length > 6000) return res.status(413).json({ error: tr('Demasiados datos.', L) });
    const { accion, id, token } = b;

    if (accion === 'guardar') {
      const p = validar(b.perfil || {}, L);
      if (typeof p === 'string') return res.status(400).json({ error: p });
      const nuevoToken = crypto.randomBytes(24).toString('base64url');
      const sitio = sitioDe(req);
      const r = await modificar((d) => {
        const previo = id && d.perfiles[id];
        let pid, ptok;
        if (previo) {
          if (!tokenOk(previo, token)) return { error: tr('No pudimos verificar tu perfil.', L) };
          d.perfiles[id] = { ...previo, ...p, actualizado: Date.now() };
          pid = id; ptok = token;
        } else {
          if (Object.keys(d.perfiles).length >= MAX_PERFILES) return { error: tr('El sitio llegó a su límite de perfiles.', L) };
          pid = crypto.randomBytes(6).toString('base64url'); ptok = nuevoToken;
          d.perfiles[pid] = { id: pid, tokenHash: hash(nuevoToken), ...p, acepta: [], creado: Date.now(), actualizado: Date.now() };
        }
        const avisos = avisosDeMatch(d, d.perfiles[pid]);
        if (p.email && p.email !== previo?.email) avisos.push({ to: p.email, idioma: p.idioma, tipo: 'bienvenida', alias: p.alias, enlace: `${sitio}/#k=${pid}.${ptok}`, clave: `bienvenida:${pid}:${p.email}` });
        return { id: pid, token: ptok, avisos };
      });
      if (r.error) return res.status(400).json(r);
      await enviarAvisos(r.avisos, sitio);
      return res.status(200).json({ id: r.id, token: r.token, ...vista(cache.datos.perfiles, cache.datos.perfiles[r.id]) });
    }

    const c = await leer(accion !== 'ver');
    const yo = c.datos.perfiles[id];
    if (!tokenOk(yo, token)) return res.status(404).json({ error: tr('No encontramos tu perfil.', L), perdido: true });

    if (accion === 'ver') return res.status(200).json(vista(c.datos.perfiles, yo));

    if (accion === 'aceptar') {
      const otro = String(b.otro || '');
      const r = await modificar((d) => {
        const p = d.perfiles[id];
        if (!tokenOk(p, token)) return { error: tr('No encontramos tu perfil.', L) };
        if (!d.perfiles[otro] || !compara(p, d.perfiles[otro])) return { error: tr('Ese match ya no existe.', L) };
        const s = new Set(p.acepta);
        if (b.valor === false) s.delete(otro); else s.add(otro);
        p.acepta = [...s];
        const o = d.perfiles[otro], avisos = [];
        if (b.valor !== false && o.email) {
          const tipo = o.acepta.includes(id) ? 'contacto' : 'acepta';
          if (marcar(o, id, tipo)) avisos.push({ to: o.email, idioma: o.idioma, tipo, alias: p.alias, clave: `${tipo}:${o.id}:${id}` });
        }
        return { avisos };
      });
      if (r.error) return res.status(400).json(r);
      await enviarAvisos(r.avisos, sitioDe(req));
      return res.status(200).json(vista(cache.datos.perfiles, cache.datos.perfiles[id]));
    }

    if (accion === 'borrar') {
      await modificar((d) => {
        if (!tokenOk(d.perfiles[id], token)) return;
        delete d.perfiles[id];
        for (const p of Object.values(d.perfiles)) p.acepta = p.acepta.filter((x) => x !== id);
      });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: tr('Acción desconocida.', L) });
  } catch (e) {
    console.error(e);
    const detalle = `${e?.name || 'Error'}: ${String(e?.message || e).slice(0, 200)}`;
    return res.status(500).json({ error: tr('Algo falló en el servidor. Probá de nuevo en un rato.', L), detalle });
  }
}
