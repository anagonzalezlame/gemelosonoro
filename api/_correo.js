// Avisos por correo con Resend. Si no hay RESEND_API_KEY, no hace nada.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function plantilla(a, sitio) {
  const pie = 'Para dejar de recibir avisos, entrá al sitio, tocá "Editar mis datos" y borrá tu correo.';
  const volver = 'Si entrás desde otro dispositivo, usá el enlace personal que te mandamos en el primer correo.';
  switch (a.tipo) {
    case 'bienvenida':
      return {
        asunto: 'Tu acceso al buscador de doble sonoro',
        parrafos: [`Hola, ${a.alias}. Tu perfil quedó guardado y te vamos a escribir a este correo si aparece tu doble sonoro.`,
          'Este enlace abre tu perfil desde cualquier dispositivo. Guardalo y no lo compartas:'],
        enlace: a.enlace, pie
      };
    case 'match':
      return {
        asunto: a.nivel === 'fuerte' ? '¡Apareció tu doble sonoro!' : 'Apareció un posible doble sonoro',
        parrafos: [`${a.alias} se sumó al buscador y sus datos coinciden con los de tu tarjeta.`,
          'Entrá para ver el match y decidir si compartís tu contacto.', volver],
        enlace: sitio, pie
      };
    case 'acepta':
      return {
        asunto: `${a.alias} quiere compartir su contacto con vos`,
        parrafos: [`${a.alias}, tu posible doble sonoro, ya aceptó compartir su contacto.`,
          'Si vos también aceptás, cada una de las dos personas va a ver el contacto de la otra.', volver],
        enlace: sitio, pie
      };
    case 'contacto':
      return {
        asunto: `Ya podés ver el contacto de ${a.alias}`,
        parrafos: [`${a.alias} también aceptó compartir su contacto. Ya lo podés ver en el sitio.`, volver],
        enlace: sitio, pie
      };
    default: return null;
  }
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
<p><a href="${esc(t.enlace)}" style="display:inline-block;background:#2438d0;color:#fff;text-decoration:none;padding:12px 20px;border-radius:99px;font-weight:bold">Abrir el buscador</a></p>
<p style="font-size:13px;color:#55608f">${esc(t.pie)}<br>Sitio no oficial, sin relación con Spotify.</p></div>`;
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
