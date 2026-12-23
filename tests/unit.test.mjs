import assert from 'node:assert/strict';
import test from 'node:test';
import {
  abrirReciboWhatsApp,
  compartirReciboTexto,
  construirReciboVentaTexto,
  escaparCeldaCsv,
  generarCsvInventario,
  generarCsvVentas,
  generarNombreArchivoCsv,
  ventaAReciboInput,
} from '@/services/reportesService';
import {
  buildPlanHighlights,
  construirResumenPlanesCompartible,
  crearEnlaceWhatsAppSuscripcion,
  formatearErrorSuscripcion,
} from '@/services/suscripcionesService';
import { convertirMonto } from '@/services/tasasService';
import { resolveMediaUrl } from '@/services/mediaService';
import { formatAppError, isNetworkError, OFFLINE_ERROR_MESSAGE } from '@/services/networkErrors';

const harness = globalThis.__APK_TEST_HARNESS__;

test('reportesService: construirReciboVentaTexto genera nota de entrega completa y marca anuladas', () => {
  const ventaCompletada = {
    id: 'v-1',
    empresa_id: 'emp-1',
    deposito_id: 'dep-1',
    usuario_id: 'u-1',
    numero_venta: 'V-00014',
    metodo_pago: 'PAGO_MOVIL',
    moneda: 'USD',
    tasa_cambio_usada: 60.5,
    subtotal: 25,
    total: 25,
    total_ves: 1512.5,
    costo_total: 15,
    margen_bruto: 10,
    estado: 'COMPLETADA',
    cliente_nombre: 'María Pérez',
    cliente_identificacion: 'V-18500123',
    observaciones: 'Ref 998811',
    created_at: '2026-12-21T15:00:00Z',
    deposito: { id: 'dep-1', nombre: 'Tienda Centro', codigo: 'T-01' },
    detalles: [
      {
        id: 'd-1',
        venta_id: 'v-1',
        producto_id: 'p-1',
        nombre_producto_snapshot: 'Harina PAN 1Kg',
        nombre_presentacion_snapshot: 'Bulto x 12',
        unidad_medida_snapshot: 'UND',
        cantidad: 1,
        factor_conversion_usado: 12,
        cantidad_base: 12,
        precio_unitario: 25,
        costo_unitario_base: 1.25,
        subtotal: 25,
        costo_total: 15,
      },
    ],
  };

  const reciboInput = ventaAReciboInput(ventaCompletada);
  const texto = construirReciboVentaTexto({
    empresa: {
      nombre: 'Distribuidora Omagon',
      identificacion_fiscal: 'J-40123456-7',
      telefono: '0414-1234567',
      direccion: 'Valencia',
    },
    venta: reciboInput,
  });

  assert.match(texto, /\*Distribuidora Omagon\*/);
  assert.match(texto, /RIF: J-40123456-7/);
  assert.match(texto, /NOTA DE ENTREGA \/ RECIBO #V-00014/);
  assert.match(texto, /Pago: Pago Móvil/);
  assert.match(texto, /María Pérez \(V-18500123\)/);
  assert.match(texto, /1 Bulto x 12 x Harina PAN 1Kg — 25\.00 USD/);
  assert.match(texto, /\*TOTAL: 25\.00 USD\*/);
  assert.match(texto, /1512\.50 Bs\./);

  const textoAnulado = construirReciboVentaTexto({
    empresa: { nombre: 'Omagon' },
    venta: { ...reciboInput, estado: 'ANULADA' },
  });
  assert.match(textoAnulado, /COMPROBANTE ANULADO #V-00014/);
});

test('reportesService: abrirReciboWhatsApp y compartirReciboTexto usan wa.me y Share nativo', async () => {
  harness.platformOS = 'android';
  harness.linkingCalls = [];
  harness.shareCalls = [];

  await abrirReciboWhatsApp('Recibo #1', '+58 414-123.4567');
  assert.equal(harness.linkingCalls.length, 1);
  assert.match(harness.linkingCalls[0], /^https:\/\/wa\.me\/584141234567\?text=Recibo/);

  await abrirReciboWhatsApp('Recibo #2');
  assert.match(harness.linkingCalls[1], /^https:\/\/wa\.me\/\?text=Recibo/);

  const res = await compartirReciboTexto('Recibo #1', 'Recibo V-001');
  assert.equal(res, 'shared');
  assert.equal(harness.shareCalls.length, 1);
  assert.equal(harness.shareCalls[0].message, 'Recibo #1');
});

test('reportesService: escaparCeldaCsv mitiga OWASP CSV Formula Injection conservando números reales', () => {
  assert.equal(escaparCeldaCsv('=CMD|\' /C calc\'!A0').startsWith("'="), true);
  assert.equal(escaparCeldaCsv('+1+1'), "'+1+1");
  assert.equal(escaparCeldaCsv('-2+3'), "'-2+3");
  assert.equal(escaparCeldaCsv('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(escaparCeldaCsv(125.5), '125.5');
  assert.equal(escaparCeldaCsv('Harina, "PAN"'), '"Harina, ""PAN"""');
  assert.equal(escaparCeldaCsv(null), '');
});

test('reportesService: generarCsvInventario y generarCsvVentas generan BOM UTF-8 y totales correctos', () => {
  const csvInv = generarCsvInventario({
    moneda: 'USD',
    tasaVes: { moneda_origen: 'USD', moneda_destino: 'VES', tasa: 50, fecha_efectiva: '2026-12-21', origen: 'empresa' },
    productos: [
      {
        id: 'p1',
        empresa_id: 'e1',
        nombre: 'Harina PAN',
        sku: 'HAR-1',
        codigo_barras: '75910001',
        unidad_medida: 'UND',
        precio_base: 2,
        costo_base: 1.2,
        activo: true,
        stock_total: 10,
        categoria: { id: 'c1', nombre: 'Víveres', activa: true },
      },
      {
        id: 'p2',
        empresa_id: 'e1',
        nombre: '=EVIL()',
        sku: 'EVL-1',
        unidad_medida: 'UND',
        precio_base: 5,
        costo_base: 3,
        activo: false,
        stock_total: 4,
      },
    ],
  });

  assert.equal(csvInv.startsWith('\uFEFF'), true);
  assert.match(csvInv, /Precio_Bs/);
  assert.match(csvInv, /'=EVIL\(\)/);
  // Valor al costo = (10*1.2) + (4*3) = 24; valor a venta = (10*2) + (4*5) = 40
  assert.match(csvInv, /TOTALES,,,2 artículos,14,,,,24,40/);

  const csvVentas = generarCsvVentas({
    moneda: 'USD',
    ventas: [
      {
        id: 'v1',
        numero_venta: 'V-001',
        created_at: '2026-12-21T12:00:00Z',
        estado: 'COMPLETADA',
        metodo_pago: 'EFECTIVO_USD',
        moneda: 'USD',
        tasa_cambio_usada: 50,
        total: 30,
        total_ves: 1500,
        costo_total: 18,
        margen_bruto: 12,
        detalles: [],
      },
      {
        id: 'v2',
        numero_venta: 'V-002',
        created_at: '2026-12-21T13:00:00Z',
        estado: 'ANULADA',
        metodo_pago: 'PAGO_MOVIL',
        moneda: 'USD',
        tasa_cambio_usada: 50,
        total: 99,
        total_ves: 4950,
        costo_total: 50,
        margen_bruto: 49,
        detalles: [],
      },
    ],
  });

  assert.equal(csvVentas.startsWith('\uFEFF'), true);
  // La venta anulada NO debe sumarse en TOTALES_VALIDAS
  assert.match(csvVentas, /TOTALES_VALIDAS,,1 completadas,,,,,USD,,30,1500,18,12,,/);
  assert.match(generarNombreArchivoCsv('inventario', 'Abastos Ñoño C.A.'), /^inventario_abastos-nono-c-a_\d{4}-\d{2}-\d{2}\.csv$/);
});

test('suscripcionesService y tasasService: formateo de errores, bondades de planes, WhatsApp y conversión', () => {
  assert.equal(
    formatearErrorSuscripcion(new Error('SUBSCRIPTION_EXPIRED: Tu plan venció'), 'fallback'),
    'Tu plan venció'
  );
  assert.equal(
    formatearErrorSuscripcion(new Error('QUOTA_EXCEEDED: Límite de 500 productos'), 'fallback'),
    'Límite de 500 productos'
  );
  // Supabase PostgrestError es un objeto plano, NO instanceof Error
  assert.equal(
    formatearErrorSuscripcion({ message: 'QUOTA_EXCEEDED: Límite de 1 depósito en tu plan', code: 'P0001' }, 'fallback'),
    'Límite de 1 depósito en tu plan'
  );
  assert.match(
    formatearErrorSuscripcion({ message: 'Stock insuficiente en el depósito origen.', code: 'P0001' }, 'fallback'),
    /Cantidad no disponible en inventario/
  );

  const planPro = {
    codigo: 'pro',
    nombre: 'Premium Pro',
    activo: true,
    es_trial: false,
    precio_mensual: 19,
    precio_anual: 190,
    moneda: 'USD',
    duracion_dias: 30,
    max_productos: 5000,
    max_depositos: 5,
    max_usuarios: 10,
    permite_multimoneda: true,
    permite_ventas: true,
    permite_ia_texto: true,
    permite_ia_voz: true,
    permite_tasa_bcv_auto: true,
    permite_escaner_barras: true,
    cuota_ia_mensual: 1500,
    es_ilimitado_comercial: false,
    orden: 3,
  };

  const highlights = buildPlanHighlights(planPro);
  assert.ok(highlights.some((h) => h.includes('Tasa BCV automática')));
  assert.ok(highlights.some((h) => h.includes('3 días de gracia')));
  assert.ok(highlights.some((h) => h.includes('Texto + Voz')));

  const waUrl = crearEnlaceWhatsAppSuscripcion({
    plan: planPro,
    empresaNombre: 'Omagon',
    empresaRif: 'J-12345',
  });
  assert.match(waUrl, /^https:\/\/wa\.me\/\d+\?text=/);
  assert.match(decodeURIComponent(waUrl), /Premium Pro/);

  const resumen = construirResumenPlanesCompartible([planPro]);
  assert.match(resumen, /PLANES OFICIALES/);

  assert.equal(convertirMonto(12.34, 55.5), 684.87);
  assert.equal(convertirMonto(10, 0), 0);
  assert.equal(convertirMonto(10, -5), 0);
  assert.equal(convertirMonto(Number.NaN, 50), 0);
});

test('mediaService: resolveMediaUrl respeta URLs absolutas R2 y agrega ?w= en móvil para rutas relativas', () => {
  harness.platformOS = 'android';
  assert.equal(
    resolveMediaUrl('https://media.fullventasvenezuela.com/productos/a.webp', { width: 200 }),
    'https://media.fullventasvenezuela.com/productos/a.webp'
  );
  assert.match(resolveMediaUrl('/media/productos/a.webp', { width: 200 }) || '', /\?w=200$/);

  harness.platformOS = 'web';
  assert.equal(
    (resolveMediaUrl('/media/productos/a.webp', { width: 200 }) || '').includes('?w=200'),
    false
  );
});

test('networkErrors: oculta UnknownHostException/hostnames de Android y devuelve mensaje limpio offline', () => {
  const androidErr = new TypeError(
    'fetch failed: java.net.UnknownHostException: Unable to resolve host "swepj.supabase.co": No address associated with hostname'
  );
  assert.equal(isNetworkError(androidErr), true);
  assert.equal(formatAppError(androidErr, 'fallback'), OFFLINE_ERROR_MESSAGE);
  assert.equal(formatearErrorSuscripcion(androidErr, 'fallback'), OFFLINE_ERROR_MESSAGE);
  assert.equal(formatAppError(androidErr, 'fallback').includes('supabase.co'), false);
});
