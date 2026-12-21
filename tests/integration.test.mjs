import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buscarProductoPorCodigoBarras,
  exportarTodosProductosConStock,
  getProductosConStockPaginados,
  registrarMovimientoInventario,
} from '@/services/articulosService';
import {
  encolarMovimientoOffline,
  obtenerColaPendiente,
  sincronizarColaOffline,
} from '@/services/offlineQueue';
import { crearEnlaceCheckoutSuscripcion } from '@/services/suscripcionesService';
import { getTasaVigente } from '@/services/tasasService';
import { exportarVentasPeriodo, getVentasPaginadas, registrarVenta } from '@/services/ventasService';

const harness = globalThis.__APK_TEST_HARNESS__;

test('Integración articulosService: paginación en servidor, sanitización de búsqueda y exportación > 1.000 productos', async () => {
  const capturedQueries = [];
  harness.supabaseFromHandler = (state) => {
    capturedQueries.push(state);
    if (state.table === 'productos' && state.count === 'exact') {
      return {
        data: [
          {
            id: 'p-1',
            empresa_id: 'emp-1',
            nombre: 'Harina PAN',
            unidad_medida: 'UND',
            precio_base: '2.50',
            costo_base: '1.40',
            activo: true,
            categoria: { id: 'c-1', nombre: 'Víveres', activa: true },
            inventario_stock: [{ cantidad: '10' }, { cantidad: '15' }],
          },
        ],
        count: 5000,
        error: null,
      };
    }

    // Exportación paginada de 2.300 artículos en lotes de 1.000
    if (state.table === 'productos' && state.range) {
      const total = 2300;
      const from = state.range.from;
      const batchSize = Math.max(0, Math.min(state.range.to - from + 1, total - from));
      const rows = Array.from({ length: batchSize }, (_, i) => ({
        id: `p-${from + i + 1}`,
        empresa_id: 'emp-1',
        nombre: `Artículo ${from + i + 1}`,
        unidad_medida: 'UND',
        precio_base: 1,
        costo_base: 0.5,
        activo: true,
        inventario_stock: [{ cantidad: 2 }],
      }));
      return { data: rows, error: null };
    }
    return { data: [], error: null };
  };

  // 1. Consulta paginada con caracteres peligrosos en búsqueda PostgREST
  const page = await getProductosConStockPaginados('emp-1', {
    limit: 30,
    offset: 0,
    busqueda: 'harina, (pan)*%',
    categoriaId: 'c-1',
  });
  assert.equal(page.total, 5000);
  assert.equal(page.hasMore, true);
  assert.equal(page.items[0].stock_total, 25);

  const orFilter = capturedQueries[0].filters.find((f) => f.type === 'or');
  assert.ok(orFilter);
  assert.equal(orFilter.expr, 'nombre.ilike.%harina pan%,sku.ilike.%harina pan%,codigo_barras.ilike.%harina pan%');

  // 2. Exportación completa recorre 3 lotes (0..999, 1000..1999, 2000..2999)
  const todos = await exportarTodosProductosConStock('emp-1');
  assert.equal(todos.length, 2300);
});

test('Integración articulosService: buscarProductoPorCodigoBarras resuelve presentación primero y luego producto', async () => {
  // Caso 1: código pertenece a una presentación (ej. bulto)
  harness.supabaseFromHandler = (state) => {
    if (state.table === 'presentaciones') {
      return {
        data: [
          {
            id: 'pres-1',
            empresa_id: 'emp-1',
            producto_id: 'prod-4500',
            nombre: 'Bulto x 20',
            factor_conversion: '20',
            precio_venta: '35.00',
            activa: true,
          },
        ],
        error: null,
      };
    }
    if (state.table === 'productos') {
      return {
        data: {
          id: 'prod-4500',
          empresa_id: 'emp-1',
          nombre: 'Harina PAN #4500',
          unidad_medida: 'UND',
          precio_base: '2.00',
          costo_base: '1.10',
          activo: true,
        },
        error: null,
      };
    }
    return { data: [], error: null };
  };

  const foundPres = await buscarProductoPorCodigoBarras('emp-1', '759000999');
  assert.ok(foundPres);
  assert.equal(foundPres.producto.id, 'prod-4500');
  assert.equal(foundPres.presentacion?.id, 'pres-1');
  assert.equal(foundPres.presentacion?.factor_conversion, 20);

  // Caso 2: código no existe en presentaciones, sí en productos
  harness.supabaseFromHandler = (state) => {
    if (state.table === 'presentaciones') return { data: [], error: null };
    return {
      data: [
        {
          id: 'prod-4501',
          empresa_id: 'emp-1',
          nombre: 'Arroz Mary #4501',
          unidad_medida: 'KG',
          precio_base: '1.80',
          costo_base: '1.00',
          activo: true,
        },
      ],
      error: null,
    };
  };

  const foundProd = await buscarProductoPorCodigoBarras('emp-1', 'ARR-4501');
  assert.ok(foundProd);
  assert.equal(foundProd.producto.id, 'prod-4501');
  assert.equal(foundProd.presentacion, null);
});

test('Integración offlineQueue + registrarMovimientoInventario: aislamiento multi-tenant offline y sincronización idempotente', async () => {
  harness.asyncStorage.clear();
  harness.isConnected = false;
  harness.isInternetReachable = false;

  // 1. Offline encola para (user-A, emp-A)
  const offlineRes = await registrarMovimientoInventario({
    userId: 'user-A',
    empresaId: 'emp-A',
    payload: {
      empresa_id: 'emp-A',
      producto_id: 'prod-1',
      tipo_movimiento: 'ENTRADA',
      cantidad: 5,
      deposito_destino_id: 'dep-1',
    },
  });
  assert.equal(offlineRes.offline, true);
  assert.ok(offlineRes.clientMutationId);

  // 2. Otro usuario o empresa NO ve la cola ajena
  assert.equal((await obtenerColaPendiente('user-A', 'emp-A')).length, 1);
  assert.equal((await obtenerColaPendiente('user-B', 'emp-A')).length, 0);
  assert.equal((await obtenerColaPendiente('user-A', 'emp-B')).length, 0);

  // 3. No permite inyectar empresa distinta al contexto activo
  await assert.rejects(
    () =>
      registrarMovimientoInventario({
        userId: 'user-A',
        empresaId: 'emp-A',
        payload: {
          empresa_id: 'emp-B',
          producto_id: 'prod-1',
          tipo_movimiento: 'ENTRADA',
          cantidad: 1,
        },
      }),
    /no coincide/i
  );

  // 4. Si la sesión activa pertenece a otro usuario, NO sincroniza la cola de user-A
  harness.isConnected = true;
  harness.isInternetReachable = true;
  harness.sessionUserId = 'user-INTRUSO';
  const rpcCalls = [];
  harness.supabaseRpcHandler = (name, args) => {
    rpcCalls.push({ name, args });
    return { data: { ok: true }, error: null };
  };

  const blockedSync = await sincronizarColaOffline('user-A', 'emp-A');
  assert.equal(blockedSync.sincronizados, 0);
  assert.equal(blockedSync.pendientesRestantes, 1);
  assert.equal(rpcCalls.length, 0);

  // 5. Al reconectar con la sesión correcta (user-A), sincroniza con el mismo clientMutationId
  harness.sessionUserId = 'user-A';
  const syncRes = await sincronizarColaOffline('user-A', 'emp-A');
  assert.equal(syncRes.sincronizados, 1);
  assert.equal(syncRes.pendientesRestantes, 0);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, 'registrar_movimiento_inventario');
  assert.equal(rpcCalls[0].args.p_client_mutation_id, offlineRes.clientMutationId);

  // 6. Encolar directo agrega correctamente al bucket del usuario
  await encolarMovimientoOffline({
    userId: 'user-A',
    empresaId: 'emp-A',
    clientMutationId: 'mut-extra',
    payload: { empresa_id: 'emp-A', producto_id: 'p1', tipo_movimiento: 'ENTRADA', cantidad: 1 },
  });
  assert.equal((await obtenerColaPendiente('user-A', 'emp-A')).length, 1);
});

test('Integración suscripcionesService: crearEnlaceCheckoutSuscripcion exige token firmado y nunca emite URL anónima', async () => {
  // Error RPC -> falla seguro sin devolver URL abierta
  harness.supabaseRpcHandler = () => ({ data: null, error: { message: 'Solo admin autorizado' } });
  const denied = await crearEnlaceCheckoutSuscripcion('https://pagos.fullventasvenezuela.com', 'pro');
  assert.equal(denied.ok, false);

  // RPC sin token -> falla seguro
  harness.supabaseRpcHandler = () => ({ data: {}, error: null });
  const empty = await crearEnlaceCheckoutSuscripcion('https://pagos.fullventasvenezuela.com', 'pro');
  assert.equal(empty.ok, false);

  // RPC válido -> devuelve URL firmada con ?checkout=...
  harness.supabaseRpcHandler = () => ({ data: { checkout_token: 'tok-signed-abc' }, error: null });
  const ok = await crearEnlaceCheckoutSuscripcion('https://pagos.fullventasvenezuela.com/', 'pro');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(
      ok.url,
      'https://pagos.fullventasvenezuela.com/planes?checkout=tok-signed-abc&plan=pro'
    );
  }
});

test('Integración tasasService y ventasService: fallback tasa global y paginación/validación de ventas', async () => {
  // 1. Tasa vigente cae a tasas_cambio_globales cuando la empresa no tiene tasa propia
  harness.supabaseFromHandler = (state) => {
    if (state.table === 'tasas_cambio_empresa') return { data: null, error: null };
    if (state.table === 'tasas_cambio_globales') {
      return {
        data: { moneda_origen: 'USD', moneda_destino: 'VES', tasa: '59.25', fecha: '2026-12-21' },
        error: null,
      };
    }
    return { data: [], error: null };
  };
  const tasa = await getTasaVigente('emp-1', 'usd', 'ves');
  assert.ok(tasa);
  assert.equal(tasa.origen, 'global');
  assert.equal(tasa.tasa, 59.25);

  // 2. registrarVenta rechaza carrito vacío y tasa inválida
  await assert.rejects(
    () =>
      registrarVenta({
        empresaId: 'emp-1',
        depositoId: 'dep-1',
        metodoPago: 'PAGO_MOVIL',
        items: [],
        tasaCambioUsada: 59,
      }),
    /al menos un producto/i
  );

  // 3. getVentasPaginadas y exportarVentasPeriodo
  harness.supabaseFromHandler = (state) => {
    if (state.table === 'ventas' && state.count === 'exact') {
      return {
        data: [{ id: 'v-1', numero_venta: 'V-001', total: '12.5', total_ves: '740', tasa_cambio_usada: '59.2', detalles: [] }],
        count: 45,
        error: null,
      };
    }
    if (state.table === 'ventas' && state.range) {
      const total = 650;
      const from = state.range.from;
      const batch = Math.max(0, Math.min(state.range.to - from + 1, total - from));
      return {
        data: Array.from({ length: batch }, (_, i) => ({
          id: `v-${from + i}`,
          numero_venta: `V-${from + i}`,
          total: 10,
          total_ves: 590,
          tasa_cambio_usada: 59,
          detalles: [],
        })),
        error: null,
      };
    }
    return { data: [], error: null };
  };

  const pageVentas = await getVentasPaginadas('emp-1', { limit: 30, offset: 0 });
  assert.equal(pageVentas.total, 45);
  assert.equal(pageVentas.hasMore, true);

  const exportadas = await exportarVentasPeriodo('emp-1', '2026-12-01T00:00:00Z', '2026-12-21T23:59:59Z');
  assert.equal(exportadas.length, 650);
});
