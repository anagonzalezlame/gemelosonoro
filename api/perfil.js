import { put, get, BlobPreconditionFailedError } from '@vercel/blob';
import crypto from 'node:crypto';
import { compara, signoKey, franjaKey, SIGNOS } from '../lib/core.js';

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

// Aplica un cambio al índice con escritura condicional (reintenta si otra persona escribió a la vez).
async function modificar(fn) {
  for (let i = 0; i < 5; i++) {
    const c = await leer(true);
    const datos = structuredClone(c.datos);
    const res = fn(datos);
    try {
      const opts = { access: 'private', contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 60 };
      if (c.etag) opts.ifMatch = c.etag; else opts.allowOverwrite = false;
      const p = await put(INDICE, JSON.stringify(datos), opts);
      cache = { etag: p.etag, datos, leido: Date.now() };
      return res;
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || /exists|precondition/i.test(String(e?.message))) {
        await new Promise((r) => setTimeout(r, 80 + Math.random() * 300));
        continue;
      }
      throw e;
    }
  }
  throw new Error('ocupado');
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
const completo = (d) => d.ciudad && d.pais && d.edad && d.signo;

function validar(b) {
  const p = {
    alias: txt(b.alias, 40), contacto: txt(b.contacto, 120),
    yo: datos(b.yo), doble: datos(b.doble), conexion: {}
  };
  const c = b.conexion || {};
  if (Array.isArray(c.artistas) && c.artistas.length === 2 && c.artistas.every((a) => txt(a, 80))) p.conexion.artistas = c.artistas.map((a) => txt(a, 80));
  const n = Math.round(Number(c.cantidad)); if (n >= 1 && n <= 100) p.conexion.cantidad = n;
  if (!p.alias) return 'Falta tu nombre o alias.';
  if (!p.contacto) return 'Falta un medio de contacto.';
  if (!completo(p.yo)) return 'Completá tu ciudad, país, edad y signo.';
  if (!completo(p.doble)) return 'Completá ciudad, país, edad y signo de tu doble.';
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
  const { tokenHash, ...perfil } = yo;
  return { perfil, matches, total: Object.keys(todos).length };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const c = await leer();
      return res.status(200).json({ total: Object.keys(c.datos.perfiles).length });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (JSON.stringify(b).length > 6000) return res.status(413).json({ error: 'Demasiados datos.' });
    const { accion, id, token } = b;

    if (accion === 'guardar') {
      const p = validar(b.perfil || {});
      if (typeof p === 'string') return res.status(400).json({ error: p });
      const nuevoToken = crypto.randomBytes(24).toString('base64url');
      const r = await modificar((d) => {
        const previo = id && d.perfiles[id];
        if (previo) {
          if (!tokenOk(previo, token)) return { error: 'No pudimos verificar tu perfil.' };
          d.perfiles[id] = { ...previo, ...p, actualizado: Date.now() };
          return { id, token };
        }
        if (Object.keys(d.perfiles).length >= MAX_PERFILES) return { error: 'El sitio llegó a su límite de perfiles.' };
        const nid = crypto.randomBytes(6).toString('base64url');
        d.perfiles[nid] = { id: nid, tokenHash: hash(nuevoToken), ...p, acepta: [], creado: Date.now(), actualizado: Date.now() };
        return { id: nid, token: nuevoToken };
      });
      if (r.error) return res.status(400).json(r);
      return res.status(200).json({ ...r, ...vista(cache.datos.perfiles, cache.datos.perfiles[r.id]) });
    }

    const c = await leer(accion !== 'ver');
    const yo = c.datos.perfiles[id];
    if (!tokenOk(yo, token)) return res.status(404).json({ error: 'No encontramos tu perfil.', perdido: true });

    if (accion === 'ver') return res.status(200).json(vista(c.datos.perfiles, yo));

    if (accion === 'aceptar') {
      const otro = String(b.otro || '');
      const r = await modificar((d) => {
        const p = d.perfiles[id];
        if (!tokenOk(p, token)) return { error: 'No encontramos tu perfil.' };
        if (!d.perfiles[otro] || !compara(p, d.perfiles[otro])) return { error: 'Ese match ya no existe.' };
        const s = new Set(p.acepta);
        if (b.valor === false) s.delete(otro); else s.add(otro);
        p.acepta = [...s];
        return {};
      });
      if (r.error) return res.status(400).json(r);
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
    return res.status(400).json({ error: 'Acción desconocida.' });
  } catch (e) {
    console.error(e);
    const detalle = `${e?.name || 'Error'}: ${String(e?.message || e).slice(0, 200)}`;
    return res.status(500).json({ error: 'Algo falló en el servidor. Probá de nuevo en un rato.', detalle });
  }
}
