/**
 * Copia de la pantalla de inicio en este dispositivo, para enseñar algo útil
 * mientras llegan los datos al abrir la app. Nunca sale del navegador y se
 * borra al cerrar sesión o al pasar por la pantalla de acceso.
 */
export const CLAVE_ULTIMO_VISTO = "finanzas:ultimo-visto-v1";
const FILAS = 12;

const estilos = () => Array.from(document.querySelectorAll('link[rel="stylesheet"]'), l => l.getAttribute("href")).join();

/** Guarda el inicio tal como se ve ahora. `mes` ("2026-12") evita enseñar en enero las cifras de diciembre. */
export function guardarUltimoVisto(mes: string): void {
  const original = document.querySelector("#contenido")?.closest("main.dashboard-shell--home");
  if (!original || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
  const copia = original.cloneNode(true) as HTMLElement;
  copia.querySelectorAll('script, iframe, .skip-link, .toast-region, [role="status"]:not(.connection-status)').forEach(e => e.remove());
  Array.from(copia.querySelectorAll("#movimientos [data-movimiento]")).slice(FILAS).forEach(e => e.remove());
  copia.querySelectorAll("details[open]").forEach(e => e.removeAttribute("open"));
  copia.querySelectorAll(".animate-in").forEach(e => e.classList.remove("animate-in"));
  // Los identificadores pertenecen a la pantalla real, que llega mientras esta copia sigue a la vista.
  copia.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
  const conexion = copia.querySelector(".connection-status");
  if (conexion) conexion.textContent = "Actualizando…";
  try {
    localStorage.setItem(CLAVE_ULTIMO_VISTO, JSON.stringify({ mes, estilos: estilos(), visto: Date.now(), html: copia.outerHTML }));
  } catch {
    // Sin espacio o sin permiso, la app abre como siempre.
  }
}

export function olvidarUltimoVisto(): void {
  try { localStorage.removeItem(CLAVE_ULTIMO_VISTO); } catch { /* Sin almacenamiento no hay nada que borrar. */ }
}

const enLinea = (codigo: string) => `<script>(function(){try{${codigo}}catch(e){}})()</script>`;

/**
 * Se ejecuta al leer el HTML, antes de descargar el JavaScript de la app. Si la
 * copia es de otro mes o de otra versión (cambió la hoja de estilos), no se usa.
 */
export const guionMostrar = (mes: string) => enLinea(
  `var g=JSON.parse(localStorage.getItem(${JSON.stringify(CLAVE_ULTIMO_VISTO)})),` +
  `s=Array.from(document.querySelectorAll('link[rel="stylesheet"]'),function(l){return l.getAttribute("href")}).join();` +
  `if(g&&g.mes===${JSON.stringify(mes)}&&g.estilos===s){document.getElementById("ultimo-visto").innerHTML=g.html;` +
  `document.getElementById("ultimo-visto-aviso").textContent="Actualizando · visto el "+new Date(g.visto).toLocaleString("es-MX",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}`,
);

export const guionOlvidar = enLinea(`localStorage.removeItem(${JSON.stringify(CLAVE_ULTIMO_VISTO)})`);
