import assert from "node:assert/strict";
import test from "node:test";
import { describirError, errorDeBaseDatos, MENSAJE_ERROR_INESPERADO } from "./dashboard/errors";

const deBase = (code: string, message: string) => describirError(errorDeBaseDatos({ code, message } as { message: string }));

test("una validación propia llega tal cual y un fallo del programa no expone detalles", () => {
  assert.deepEqual(describirError(new Error("Selecciona una cuenta.")), { mensaje: "Selecciona una cuenta.", esperado: true });
  assert.deepEqual(describirError(new TypeError("Cannot read properties of undefined")), { mensaje: MENSAJE_ERROR_INESPERADO, esperado: false });
  assert.deepEqual(describirError("texto suelto"), { mensaje: MENSAJE_ERROR_INESPERADO, esperado: false });
});

test("los errores de la base se traducen sin revelar tablas ni restricciones", () => {
  assert.equal(deBase("P0001", "La cuenta está archivada").mensaje, "La cuenta está archivada.");
  assert.match(deBase("23505", 'duplicate key value violates unique constraint "transacciones_recurrente_mes"').mensaje, /recurrente ya está registrado/);
  assert.match(deBase("22003", "numeric field overflow").mensaje, /demasiado grande/);
  assert.match(deBase("", "TypeError: fetch failed").mensaje, /conexión/);
  const interno = deBase("42703", 'column "secreta" of relation "transacciones" does not exist');
  assert.equal(interno.mensaje, MENSAJE_ERROR_INESPERADO);
  assert.equal(interno.esperado, false);
});
