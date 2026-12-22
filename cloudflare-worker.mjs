/**
 * Entrada del Worker en Cloudflare: la app que genera OpenNext, sin cambios, más
 * un "despertador". Cloudflare descarga el servidor cuando pasa un rato sin visitas
 * y la siguiente espera a que vuelva a arrancar; una visita por minuto lo evita.
 *
 * Es .mjs y no .ts porque `next build` revisa los tipos antes de que exista `.open-next`.
 */
import app from "./.open-next/worker.js";

export * from "./.open-next/worker.js";

const worker = {
  fetch: app.fetch,

  // La tarea programada corre en cualquier parte del mundo. Llamar a la app por su enlace interno
  // hace que la visita llegue al servidor junto a la base, el mismo que atiende a las personas.
  // Se pide /login porque recorre Next.js completo sin sesión y sin consultar la base de datos.
  async scheduled(_evento, env) {
    const respuesta = await env.WORKER_SELF_REFERENCE.fetch("https://fin.internal/login", {
      headers: { "user-agent": "fin-despertador" },
    });
    await respuesta.arrayBuffer();
    if (!respuesta.ok) throw new Error(`El despertador recibió ${respuesta.status} de /login`);
  },
};

export default worker;
