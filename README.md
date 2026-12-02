# Buscá a tu doble sonoro

Sitio no oficial para encontrar a tu doble sonoro del Wrapped 2026. Cada persona carga sus datos y las capturas de sus tarjetas "Mi doble sonoro" y "Cómo nos conectamos"; las capturas se leen en el navegador con Tesseract.js y no se suben.

## Publicarlo en Vercel

1. En Vercel, **Add New → Project** e importá este repositorio. Framework: **Other**, sin comando de build.
2. En el proyecto, andá a **Storage → Create → Blob**, elegí acceso **Private** y conectalo al proyecto (Production y Preview). Eso agrega la variable `BLOB_READ_WRITE_TOKEN`.
3. En **Deployments**, hacé **Redeploy** del último despliegue para que la API tome la variable. Desde ahí, cada push a `main` se publica solo.

## Avisos por correo (opcional)

Si la persona deja un correo, el sitio le manda su enlace personal y le avisa cuando aparece un match, cuando su doble acepta compartir el contacto y cuando ya puede verlo. Cada aviso se manda una sola vez por par de personas. El correo nunca se muestra a otras personas.

1. En Resend, el dominio de envío es `sonoro.anagonzalez.uy` (región sa-east-1, sin seguimiento de aperturas ni clics). Sus registros DNS van en Cloudflare como "DNS only".
2. Creá una API key con permiso de envío (Sending access) restringida a ese dominio.
3. En Vercel, Settings → Environment Variables: `RESEND_API_KEY` con esa clave. Opcional: `MAIL_FROM` (por defecto `Doble sonoro <avisos@sonoro.anagonzalez.uy>`) y `SITE_URL` (por defecto, el dominio desde el que se usa el sitio).
4. Redeploy.

Sin `RESEND_API_KEY` el sitio funciona igual y no manda correos.

## Cómo funciona

- `index.html`: la página. Lee las capturas, arma el formulario y muestra los resultados.
- `lib/core.js`: lectura del texto de las tarjetas y reglas de match (compartido entre página y API).
- `api/perfil.js`: guarda los perfiles en un único `indice.json` privado en Vercel Blob, con escritura condicional para que no se pisen cambios simultáneos.

Reglas de match: hay match cuando la tarjeta de una persona describe a la otra (país, ciudad, edad con un año de margen, signo; franja horaria y fecha de ingreso solo cuentan si las dos partes las tienen). Es un match confirmado si además coincide la tarjeta "Cómo nos conectamos" o si cada tarjeta describe a la otra persona.

Privacidad: no hay login. Cada perfil recibe una clave que queda en el navegador (y un enlace personal para recuperarla). El servidor guarda solo el hash de esa clave. El medio de contacto se muestra únicamente cuando las dos personas del match aceptan compartirlo. La API nunca devuelve la lista completa de perfiles, solo los matches de quien consulta.

Límite: 5000 perfiles, para no salir del plan gratuito de Blob.
