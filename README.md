# WMS Tienda · Bloque 1B

Login, rutas por rol y panel de administrador (bodegas, cuentas, catálogo). Next.js 14.2.35 + React 18.3.1 + Tailwind 3.4.19 + Supabase (`@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0).

## Variables de entorno (en Vercel o en `.env.local`)
| Variable | Dónde se obtiene |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Misma pantalla, llave `anon` / publishable |
| `SUPABASE_SERVICE_ROLE_KEY` | Misma pantalla, llave `service_role` (secreta, solo servidor) |

## Subir a GitHub
1. En github.com: New repository → nombre `wms-tienda` → Private → Create.
2. En el repositorio: Add file → Upload files → arrastra TODO el contenido de esta carpeta (sin `node_modules`) → Commit changes.

## Publicar en Vercel
1. En vercel.com: Add New → Project → importa `wms-tienda`.
2. Antes de Deploy, abre Environment Variables y agrega las 3 variables de arriba.
3. Pulsa Deploy. Al terminar, entra con `admin@wms.test`.

## Probar en tu PC (opcional)
Copia `.env.example` a `.env.local`, llena las llaves y ejecuta `npm install` y `npm run dev`.
