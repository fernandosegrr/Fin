import assert from "node:assert/strict";
import test from "node:test";
import { MODELO_ASESOR } from "./advisor/config";
import { construirSystemPrompt } from "./advisor/prompt";
import type { BalanceMensual } from "./dashboard/balance";
import type { Categoria } from "./types";

test("el asesor usa el modelo gpt-6-luna", () => {
  assert.equal(MODELO_ASESOR, "gpt-6-luna");
});

test("el asesor recibe el arrastre, el detalle de cada compra y distingue la variación del saldo disponible", () => {
  const balance = {
    actual: {
      anio: 2026,
      mes: 9,
      nombreMes: "septiembre de 2026",
      ingresos: 100,
      egresos: 600,
      saldoInicial: 500,
      balance: -500,
      saldoTotalDisponible: 0,
      totalesEfectivo: { ingresos: 0, egresos: 150, neto: -150, saldo: 0 },
      totalesTarjeta: { ingresos: 100, egresos: 450, neto: -350, saldo: 0 },
      transferencias: [],
      egresosFijos: 0,
      egresosVariables: 600,
      egresosPorCategoria: [{ categoria_id: "cat-1", nombre: "Comida", monto: 600 }],
      ingresosPorCliente: [],
      recurrentesCobrados: [],
      transacciones: [
        {
          id: "tx-123",
          user_id: "u-1",
          categoria_id: "cat-1",
          monto: 450,
          fecha: "2026-09-14",
          descripcion: "Supermercado HEB despensa semanal",
          metodo_pago: "tarjeta",
          creado_en: "2026-09-14T12:00:00Z",
          categoria: { id: "cat-1", nombre: "Comida", tipo: "egreso", grupo: "variable" },
        },
        {
          id: "tx-124",
          user_id: "u-1",
          categoria_id: "cat-1",
          monto: 150,
          fecha: "2026-09-10",
          descripcion: "Pollo asado domingo",
          metodo_pago: "efectivo",
          creado_en: "2026-09-10T14:00:00Z",
          categoria: { id: "cat-1", nombre: "Comida", tipo: "egreso", grupo: "variable" },
        },
      ],
      totalTransaccionesMes: 2,
    },
  } satisfies BalanceMensual;

  const prompt = construirSystemPrompt({
    balance,
    presupuestos: [],
    gastosRecurrentes: [],
    tendencia: [],
    notas: [],
    esMesEnCurso: true,
    categorias: [{ nombre: "Comida\nOtra", tipo: "egreso" } as Categoria],
    clientes: [],
    metaNombre: null,
    metaObjetivo: null,
  });

  assert.match(prompt, /Saldo al iniciar el mes \(arrastre\):.*500/);
  assert.match(prompt, /Variación del mes .*-[\s\S]*500/);
  assert.match(prompt, /Saldo total disponible:.*0/);
  assert.match(prompt, /Comida Otra/);
  assert.doesNotMatch(prompt, /Comida\nOtra/);
  assert.match(prompt, /Supermercado HEB despensa semanal/);
  assert.match(prompt, /Pollo asado domingo/);
  assert.match(prompt, /id:tx-123/);
  assert.match(prompt, /TOP 5 COMPRAS INDIVIDUALES/);
});

test("el prompt incluye notas con id, meta vinculada a cuenta y funciones nuevas", () => {
  const balance = {
    actual: {
      anio: 2026,
      mes: 12,
      nombreMes: "diciembre de 2026",
      ingresos: 12000,
      egresos: 4500,
      saldoInicial: 1000,
      balance: 7500,
      saldoTotalDisponible: 8500,
      totalesEfectivo: { ingresos: 0, egresos: 500, neto: -500, saldo: 1000 },
      totalesTarjeta: { ingresos: 12000, egresos: 4000, neto: 8000, saldo: 7500 },
      transferencias: [],
      egresosFijos: 1500,
      egresosVariables: 3000,
      egresosPorCategoria: [],
      ingresosPorCliente: [],
      recurrentesCobrados: [],
      transacciones: [],
      totalTransaccionesMes: 0,
      finanzas: {
        ingresosTrabajo: 12000,
        apoyos: 0,
        rendimientosNetos: 42,
        rendimientosBrutos: 44,
        consumo: 4500,
        reembolsos: 0,
        ahorro: 9000,
        disponible: 8500,
        patrimonio: 17500,
        activos: 17500,
        deuda: 0,
        prestamosRecibidos: 0,
        pagosDeuda: 0,
        deudasPendientes: [],
        retenciones: 2,
        rendimientosSinDesglose: { cantidad: 0, neto: 0 },
        estimacionRendimientos: { hasta: "2026-12-09", desdePorCuenta: { "cta-ahorro": "2026-12-08" }, cuentas: [] },
        ajustes: 0,
        entradasPorIdentificar: 0,
        salidasPorIdentificar: 0,
        aportacionesAhorro: 2000,
        retirosAhorro: 0,
        pendientes: 0,
        historicoIngresos: { trabajo: 50000, apoyos: 0, rendimientos: 100, total: 50100, entradas: 12, desde: "2026-01-01" },
        comparativaMesAnterior: {
          nombreMesAnterior: "noviembre de 2026",
          ingresosAnterior: 10000,
          gastosAnterior: 5000,
          rendimientoAnterior: 30,
          deltaIngresosPct: 20,
          deltaGastosPct: -10,
        },
        cuentas: [
          {
            id: "cta-ahorro",
            user_id: "u-1",
            codigo: "ahorro",
            nombre: "Fondo Nu",
            tipo: "ahorro",
            metodo_pago: "tarjeta",
            banco: "Nu",
            excluida_disponible: true,
            archivada: false,
            grupo_rendimiento: "cuenta-cta-ahorro",
            rendimiento_desde: "2026-01-01",
            rendimiento_automatico: true,
            tasa_anual: 12,
            tasa_excedente: 12,
            tasa_superior: 12,
            retencion_anual: 0.5,
            limite_preferente: 25000,
            limite_segundo_tramo: 1000000,
            plan: null,
            saldo: 3200,
            saldoInicial: 1200,
            variacion: 2000,
            rendimientosMes: 42,
            retencionesMes: 2,
          },
        ],
        compras: { cantidad: 0, promedio: 0, mayores: [] },
      },
    },
  } satisfies BalanceMensual;

  const prompt = construirSystemPrompt({
    balance,
    presupuestos: [],
    gastosRecurrentes: [],
    tendencia: [{ nombreMes: "diciembre de 2026", ingresos: 12000, egresos: 4500 }],
    notas: [{ id: "11111111-1111-1111-1111-111111111111", contenido: "Prefiere pagar en efectivo los tacos" }],
    esMesEnCurso: true,
    categorias: [],
    clientes: [],
    metaNombre: "Fondo Emergencia",
    metaObjetivo: 10000,
    metaCuentaId: "cta-ahorro",
    metaFechaLimite: "2027-06-01",
  });

  assert.match(prompt, /\[id:11111111-1111-1111-1111-111111111111\] Prefiere pagar en efectivo los tacos/);
  assert.match(prompt, /Fondo Emergencia.*3,200.*10,000.*Fondo Nu/);
  assert.match(prompt, /2027-06-01/);
  assert.match(prompt, /"rendimientoAutomatico":true/);
  assert.match(prompt, /"comparativaMesAnterior":/);
  assert.match(prompt, /configurar_rendimiento_automatico/);
  assert.match(prompt, /marcar_recurrente_pagado/);
  assert.match(prompt, /eliminar_nota_memoria/);
});
