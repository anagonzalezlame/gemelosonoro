// Lógica compartida entre el navegador y la API: normalización, lectura de tarjetas y matches.

export const SIGNOS = {
  aries: 'Aries', tauro: 'Tauro', geminis: 'Géminis', cancer: 'Cáncer', leo: 'Leo', virgo: 'Virgo',
  libra: 'Libra', escorpio: 'Escorpio', sagitario: 'Sagitario', capricornio: 'Capricornio',
  acuario: 'Acuario', piscis: 'Piscis'
};
const SIGNO_ALIAS = {
  taurus: 'tauro', touro: 'tauro', gemini: 'geminis', gemeos: 'geminis', scorpio: 'escorpio',
  escorpiao: 'escorpio', sagittarius: 'sagitario', capricorn: 'capricornio', aquarius: 'acuario',
  aquario: 'acuario', pisces: 'piscis', peixes: 'piscis', leao: 'leo', escorpion: 'escorpio'
};

// Orden importante: "anochecer" contiene "noche".
export const FRANJAS = [
  ['trasnoche', 'De madrugada', ['trasnoche', 'madrugada', 'late night', 'latenight']],
  ['anochecer', 'Al anochecer', ['anochecer', 'evening', 'dusk', 'sunset', 'anoitecer', 'entardecer']],
  ['amanecer', 'Al amanecer', ['amanecer', 'dawn', 'sunrise', 'amanhecer']],
  ['mediodia', 'Al mediodía', ['mediodia', 'midday', 'noon', 'meio dia']],
  ['manana', 'Por la mañana', ['manana', 'morning', 'manha']],
  ['tarde', 'Por la tarde', ['tarde', 'afternoon']],
  ['noche', 'De noche', ['noche', 'night', 'noite']]
];

const MESES = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8,
  september: 9, october: 10, november: 11, december: 12,
  janeiro: 1, fevereiro: 2, marco: 3, maio: 5, junho: 6, julho: 7, setembro: 9,
  outubro: 10, novembro: 11, dezembro: 12
};

const PAISES = {
  spain: 'espana', espanha: 'espana', 'estados unidos': 'eeuu', usa: 'eeuu', us: 'eeuu', eua: 'eeuu',
  'united states': 'eeuu', 'estados unidos de america': 'eeuu', uk: 'reino unido',
  'united kingdom': 'reino unido', brazil: 'brasil', germany: 'alemania', alemanha: 'alemania',
  france: 'francia', franca: 'francia', italy: 'italia', netherlands: 'paises bajos',
  holanda: 'paises bajos', japan: 'japon', japao: 'japon', mexico: 'mexico', uruguai: 'uruguay',
  argentine: 'argentina', chile: 'chile', peru: 'peru', colombia: 'colombia', canada: 'canada',
  australia: 'australia', portugal: 'portugal', ireland: 'irlanda', sweden: 'suecia', suecia: 'suecia',
  philippines: 'filipinas', 'puerto rico': 'puerto rico'
};

export function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ').replace(/ñ/g, 'n').trim();
}
export const paisKey = (p) => { const n = norm(p); return PAISES[n] || n; };
export function signoKey(s) {
  const n = norm(s).replace(/ /g, '');
  if (SIGNOS[n]) return n;
  return SIGNO_ALIAS[n] || '';
}
export function franjaKey(s) {
  const n = norm(s).replace(/ /g, '');
  if (!n) return '';
  for (const [k, , words] of FRANJAS) if (words.some((w) => n.includes(w.replace(/ /g, '')))) return k;
  return '';
}
export const franjaLabel = (k) => (FRANJAS.find((f) => f[0] === k) || [])[1] || '';
export function ciudadEq(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(y + ' ') || y.startsWith(x + ' ');
}

const limpia = (s) => String(s || '').replace(/[^\p{L}\p{N} .,'’&\-]/gu, '').replace(/\s+/g, ' ').trim();

// Lee el texto de UNA captura (tarjeta "Mi doble sonoro" o "Cómo nos conectamos").
export function parseCard(text) {
  const lines = String(text || '').split(/\n/).map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/spotify\.?com/i.test(l));
  const flat = lines.join(' ');
  const nflat = norm(flat);
  const out = { doble: {}, conexion: {} };

  // Tarjeta de conexión
  const art = flat.match(/\bde\s+(.+?)\s+a\s+(.+?)\s+sin\b/i) || flat.match(/\bfrom\s+(.+?)\s+to\s+(.+?)\s+without\b/i)
    || flat.match(/\bde\s+(.+?)\s+(?:a|para)\s+(.+?)\s+sem\b/i);
  if (art) out.conexion.artistas = [limpia(art[1]), limpia(art[2])];
  const cant = flat.match(/(\d{1,3})\s+(?:de\s+los\s+mismos|de\s+nuestros|of\s+the\s+same|of\s+our|dos\s+mesmos|dos\s+nossos|top)/i)
    || flat.match(/(?:coincidimos en|we share|share)\s+(\d{1,3})/i);
  if (cant) out.conexion.cantidad = Number(cant[1]);

  // Tarjeta del doble
  const iCerca = lines.findIndex((l) => /cerca de|\bnear\b|close to|perto de/.test(norm(l)));
  let lugar = iCerca >= 0 ? lines[iCerca + 1] : lines.find((l) => /,/.test(l) && !/[.!?]$/.test(l));
  if (lugar && /,/.test(lugar)) {
    const k = lugar.lastIndexOf(',');
    out.doble.ciudad = limpia(lugar.slice(0, k));
    out.doble.pais = limpia(lugar.slice(k + 1));
  }
  for (const l of lines) {
    const m = l.match(/^(\d{2})\s+(\p{L}+)/u);
    if (m && signoKey(m[2])) { out.doble.edad = Number(m[1]); out.doble.signo = signoKey(m[2]); break; }
  }
  if (!out.doble.signo) {
    for (const w of nflat.split(' ')) { const k = signoKey(w); if (k) { out.doble.signo = k; break; } }
  }
  if (!out.doble.edad && iCerca >= 0) {
    const m = lines.slice(iCerca + 2).join(' ').match(/(?<!\d)(1[3-9]|[2-9]\d)(?!\d)/);
    if (m) out.doble.edad = Number(m[1]);
  }
  const iEsc = lines.findIndex((l) => /escuchar|listen|ouvir|ouve/.test(norm(l)));
  if (iEsc >= 0) {
    const f = franjaKey(lines.slice(iEsc + 1, iEsc + 3).join(' '));
    if (f) out.doble.franja = f;
  }
  const ing = nflat.match(new RegExp('(' + Object.keys(MESES).join('|') + ')\\s*(?:de\\s*|of\\s*)?((?:19|20)\\d\\d)'));
  if (ing) out.doble.ingreso = ing[2] + '-' + String(MESES[ing[1]]).padStart(2, '0');
  return out;
}

export function mergeCards(list) {
  const res = { doble: {}, conexion: {} };
  for (const c of list) {
    for (const k of ['doble', 'conexion']) for (const [a, v] of Object.entries(c[k] || {})) if (v != null && v !== '' && res[k][a] == null) res[k][a] = v;
  }
  return res;
}

// ---------- Matches ----------
function datosEq(d, y) {
  if (!d || !y) return false;
  if (!d.pais || !d.ciudad || !d.edad || !d.signo) return false;
  if (paisKey(d.pais) !== paisKey(y.pais)) return false;
  if (!ciudadEq(d.ciudad, y.ciudad)) return false;
  if (Math.abs(Number(d.edad) - Number(y.edad)) > 1) return false;
  if (d.signo !== y.signo) return false;
  if (d.franja && y.franja && d.franja !== y.franja) return false;
  if (d.ingreso && y.ingreso && d.ingreso !== y.ingreso) return false;
  return true;
}
export function conexionEq(a, b) {
  if (!a || !b || !Array.isArray(a.artistas) || !Array.isArray(b.artistas)) return false;
  if (a.artistas.length !== 2 || b.artistas.length !== 2) return false;
  if (a.cantidad != null && b.cantidad != null && Number(a.cantidad) !== Number(b.cantidad)) return false;
  const s = (x) => x.artistas.map(norm).sort().join('|');
  return s(a) === s(b);
}
// A busca; B es otra persona. Devuelve null si no hay match.
export function compara(A, B) {
  const directo = datosEq(A.doble, B.yo);   // la tarjeta de A describe a B
  const inverso = datosEq(B.doble, A.yo);   // la tarjeta de B describe a A
  if (!directo && !inverso) return null;
  const conexion = conexionEq(A.conexion, B.conexion);
  const nivel = (directo && inverso) || conexion ? 'fuerte' : 'posible';
  return { nivel, directo, inverso, conexion };
}
