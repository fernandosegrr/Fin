# Pruebas en navegador

Ejecutan la app compilada para producción en Chrome o Edge, contra un Supabase local en memoria (PGlite) con las migraciones y las políticas RLS reales. No usan ni pueden tocar los datos de producción.

| Comando | Qué hace |
| --- | --- |
| `npm run test:e2e` | Compila y ejecuta toda la suite |
| `npm run test:e2e:rapido` | Ejecuta la suite sobre la última compilación |
| `npx tsx e2e/entorno.ts dev` | Abre la app con datos de prueba en http://localhost:3100 |

Variables opcionales: `E2E_CAPTURAS=carpeta` guarda capturas de cada pantalla; `E2E_CANAL=msedge` elige el navegador.

- `supabase-local.ts`: doble de Auth y PostgREST. Realtime no está implementado, así que esa conexión falla en local.
- `datos.ts`: usuarios y seis meses de movimientos de ejemplo. Solo se cargan aquí.
- `entorno.ts`: arranque. La salida va a `.next-e2e`, separada del `.next` que se despliega.
- `flujos.test.ts`: los totales esperados se calculan con SQL, sin pasar por el código de la app.
  También vigila el rendimiento: peso del JavaScript inicial, consultas por guardado y que volver a un mes visto sea inmediato. Si una de esas pruebas falla, algo pesado entró en la carga inicial o una acción volvió a pedir datos de más.
  Al guardar un gasto o ingreso, la pantalla se adelanta y el formulario queda oculto hasta que el servidor confirma: antes de consultar la base en una prueba, espera a `confirmado(p)`.
