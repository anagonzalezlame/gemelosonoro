# Buscá a tu doble sonoro

Sitio no oficial para encontrar a tu doble sonoro del Wrapped 2026. Cada persona carga sus datos y las capturas de sus tarjetas "Mi doble sonoro" y "Cómo nos conectamos"; las capturas se leen en el navegador con Tesseract.js y no se suben.

## Publicarlo en Vercel

1. En Vercel, **Add New → Project** e importá este repositorio. Framework: **Other**, sin comando de build.
2. En el proyecto, andá a **Storage → Create → Blob**, elegí acceso **Private** y conectalo al proyecto (Production y Preview). Eso agrega la variable `BLOB_READ_WRITE_TOKEN`.
3. En **Deployments**, hacé **Redeploy** del último despliegue para que la API tome la variable. Desde ahí, cada push a `main` se publica solo.

## Cómo funciona

- `index.html`: la página. Lee las capturas, arma el formulario y muestra los resultados.
- `lib/core.js`: lectura del texto de las tarjetas y reglas de match (compartido entre página y API).
- `api/perfil.js`: guarda los perfiles en un único `indice.json` privado en Vercel Blob, con escritura condicional para que no se pisen cambios simultáneos.

Reglas de match: hay match cuando la tarjeta de una persona describe a la otra (país, ciudad, edad con un año de margen, signo; franja horaria y fecha de ingreso solo cuentan si las dos partes las tienen). Es un match confirmado si además coincide la tarjeta "Cómo nos conectamos" o si cada tarjeta describe a la otra persona.

Privacidad: no hay login. Cada perfil recibe una clave que queda en el navegador (y un enlace personal para recuperarla). El servidor guarda solo el hash de esa clave. El medio de contacto se muestra únicamente cuando las dos personas del match aceptan compartirlo. La API nunca devuelve la lista completa de perfiles, solo los matches de quien consulta.

Límite: 5000 perfiles, para no salir del plan gratuito de Blob.
