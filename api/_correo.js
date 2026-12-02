// Avisos por correo con Resend, en el idioma de quien los recibe. Si no hay RESEND_API_KEY, no hace nada.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXTOS = {
  es: {
    pie: 'Para dejar de recibir avisos, entrá al sitio, tocá "Editar mis datos" y borrá tu correo.',
    volver: 'Si entrás desde otro dispositivo, usá el enlace personal que te mandamos en el primer correo.',
    boton: 'Abrir el buscador', legal: 'Sitio no oficial, sin relación con Spotify.',
    bienvenida: (a) => ({
      asunto: 'Tu acceso al buscador de doble sonoro',
      parrafos: [`Hola, ${a.alias}. Tu perfil quedó guardado y te vamos a escribir a este correo si aparece tu doble sonoro.`,
        'Este enlace abre tu perfil desde cualquier dispositivo. Guardalo y no lo compartas:']
    }),
    match: (a, T) => ({
      asunto: a.nivel === 'fuerte' ? '¡Apareció tu doble sonoro!' : 'Apareció un posible doble sonoro',
      parrafos: [`${a.alias} se sumó al buscador y sus datos coinciden con los de tu tarjeta.`,
        'Entrá para ver el match y decidir si compartís tu contacto.', T.volver]
    }),
    acepta: (a, T) => ({
      asunto: `${a.alias} quiere compartir su contacto con vos`,
      parrafos: [`${a.alias}, tu posible doble sonoro, ya aceptó compartir su contacto.`,
        'Si vos también aceptás, cada una de las dos personas va a ver el contacto de la otra.', T.volver]
    }),
    contacto: (a, T) => ({
      asunto: `Ya podés ver el contacto de ${a.alias}`,
      parrafos: [`${a.alias} también aceptó compartir su contacto. Ya lo podés ver en el sitio.`, T.volver]
    })
  },
  en: {
    pie: 'To stop getting these emails, open the site, tap "Edit my details" and delete your email.',
    volver: 'If you open it on another device, use the personal link from the first email we sent you.',
    boton: 'Open the site', legal: 'Unofficial site, not affiliated with Spotify.',
    bienvenida: (a) => ({
      asunto: 'Your access to the audio twin finder',
      parrafos: [`Hi, ${a.alias}. Your profile is saved and we’ll write to this address if your audio twin shows up.`,
        'This link opens your profile from any device. Keep it and don’t share it:']
    }),
    match: (a, T) => ({
      asunto: a.nivel === 'fuerte' ? 'Your audio twin showed up!' : 'A possible audio twin showed up',
      parrafos: [`${a.alias} joined the site and their details match your card.`,
        'Open the site to see the match and decide whether to share your contact.', T.volver]
    }),
    acepta: (a, T) => ({
      asunto: `${a.alias} wants to share their contact with you`,
      parrafos: [`${a.alias}, your possible audio twin, has agreed to share their contact.`,
        'If you agree too, each of you will see the other’s contact.', T.volver]
    }),
    contacto: (a, T) => ({
      asunto: `You can now see ${a.alias}’s contact`,
      parrafos: [`${a.alias} also agreed to share their contact. You can see it on the site now.`, T.volver]
    })
  }
};

function plantilla(a, sitio) {
  const T = TEXTOS[a.idioma === 'en' ? 'en' : 'es'];
  const f = T[a.tipo];
  if (!f) return null;
  return { ...f(a, T), enlace: a.tipo === 'bienvenida' ? a.enlace : sitio, pie: T.pie, boton: T.boton, legal: T.legal };
}

export async function enviarAvisos(avisos, sitio) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !avisos?.length) return;
  const from = process.env.MAIL_FROM || 'Doble sonoro <avisos@sonoro.anagonzalez.uy>';
  await Promise.allSettled(avisos.map(async (a) => {
    const t = plantilla(a, sitio);
    if (!t) return;
    const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#141a3a;max-width:520px">
${t.parrafos.map((p) => `<p>${esc(p)}</p>`).join('\n')}
<p><a href="${esc(t.enlace)}" style="display:inline-block;background:#2438d0;color:#fff;text-decoration:none;padding:12px 20px;border-radius:99px;font-weight:bold">${esc(t.boton)}</a></p>
<p style="font-size:13px;color:#55608f">${esc(t.pie)}<br>${esc(t.legal)}</p></div>`;
    const text = `${t.parrafos.join('\n\n')}\n\n${t.enlace}\n\n${t.pie}`;
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(a.clave ? { 'Idempotency-Key': a.clave.slice(0, 256) } : {}) },
      body: JSON.stringify({ from, to: [a.to], subject: t.asunto, html, text }),
      signal: AbortSignal.timeout(6000)
    });
    if (!r.ok) console.error('resend', a.tipo, r.status, (await r.text()).slice(0, 300));
  }));
}
