import { get, list, head } from '@vercel/blob';

// Diagnóstico sin datos sensibles: qué configuración ve la función y si puede leer el almacenamiento.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const env = process.env;
  const info = {
    token_blob: Boolean(env.BLOB_READ_WRITE_TOKEN),
    store_id: Boolean(env.BLOB_STORE_ID),
    oidc: Boolean(env.VERCEL_OIDC_TOKEN || req.headers['x-vercel-oidc-token']),
    variables_blob: Object.keys(env).filter((k) => /BLOB/i.test(k)),
    node: process.version
  };
  for (const access of ['private', 'public']) {
    try {
      const r = await get('indice.json', { access, useCache: false });
      info['lectura_' + access] = r ? 'ok (existe)' : 'ok (vacío)';
    } catch (e) {
      info['lectura_' + access] = `${e?.name || 'Error'}: ${String(e?.message || e).slice(0, 300)}`;
    }
  }
  try {
    const h = await head('indice.json');
    const g = await get('indice.json', { access: 'private', useCache: false });
    info.etag_head = h?.etag ?? null;
    info.etag_get = g?.blob?.etag ?? null;
  } catch (e) {
    info.etags = `${e?.name || 'Error'}: ${String(e?.message || e).slice(0, 200)}`;
  }
  try {
    const l = await list({ limit: 5 });
    info.listado = l.blobs.map((b) => b.pathname);
  } catch (e) {
    info.listado = `${e?.name || 'Error'}: ${String(e?.message || e).slice(0, 300)}`;
  }
  res.status(200).json(info);
}
