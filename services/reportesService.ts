import { Linking, Platform, Share } from 'react-native';
import { METODO_PAGO_LABEL } from './ventasService';
import { convertirMonto } from './tasasService';
import {
  Empresa,
  MetodoPagoVenta,
  ProductoConDetalles,
  TasaVigente,
  VentaConDetalles,
} from '@/types/database.types';

export type ReciboVentaItem = {
  nombre_producto: string;
  nombre_presentacion?: string | null;
  unidad_medida: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
};

export type ReciboVentaInput = {
  numero_venta: string;
  fecha_iso?: string | null;
  metodo_pago: MetodoPagoVenta;
  moneda: string;
  tasa_cambio_usada: number;
  total: number;
  total_ves: number;
  deposito_nombre?: string | null;
  cliente_nombre?: string | null;
  cliente_identificacion?: string | null;
  observaciones?: string | null;
  estado?: 'COMPLETADA' | 'ANULADA';
  items: ReciboVentaItem[];
};

function formatFechaCorta(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return iso || '';
  return date.toLocaleString('es-VE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatNum(value: number, decimals = 2): string {
  const n = Number.isFinite(value) ? value : 0;
  return n.toFixed(decimals);
}

/**
 * Convierte una venta registrada del historial al formato de recibo compartible.
 */
export function ventaAReciboInput(venta: VentaConDetalles): ReciboVentaInput {
  return {
    numero_venta: venta.numero_venta,
    fecha_iso: venta.created_at,
    metodo_pago: venta.metodo_pago,
    moneda: venta.moneda,
    tasa_cambio_usada: venta.tasa_cambio_usada,
    total: venta.total,
    total_ves: venta.total_ves,
    deposito_nombre: venta.deposito?.nombre ?? null,
    cliente_nombre: venta.cliente_nombre ?? null,
    cliente_identificacion: venta.cliente_identificacion ?? null,
    observaciones: venta.observaciones ?? null,
    estado: venta.estado,
    items: (venta.detalles || []).map((d) => ({
      nombre_producto: d.nombre_producto_snapshot,
      nombre_presentacion: d.nombre_presentacion_snapshot ?? null,
      unidad_medida: d.unidad_medida_snapshot,
      cantidad: d.cantidad,
      precio_unitario: d.precio_unitario,
      subtotal: d.subtotal,
    })),
  };
}

/**
 * Construye el texto limpio de un recibo / nota de entrega listo para WhatsApp o Share.
 */
export function construirReciboVentaTexto(params: {
  empresa: Pick<
    Empresa,
    'nombre' | 'identificacion_fiscal' | 'telefono' | 'direccion'
  > | null;
  venta: ReciboVentaInput;
}): string {
  const { empresa, venta } = params;
  const lineas: string[] = [];

  lineas.push(`*${(empresa?.nombre || 'FullVentas Venezuela').trim()}*`);
  if (empresa?.identificacion_fiscal?.trim()) {
    lineas.push(`RIF: ${empresa.identificacion_fiscal.trim()}`);
  }
  if (empresa?.telefono?.trim()) {
    lineas.push(`Tel: ${empresa.telefono.trim()}`);
  }
  if (empresa?.direccion?.trim()) {
    lineas.push(`Dir: ${empresa.direccion.trim()}`);
  }

  lineas.push('--------------------------------');
  lineas.push(
    venta.estado === 'ANULADA'
      ? `*COMPROBANTE ANULADO #${venta.numero_venta}*`
      : `*NOTA DE ENTREGA / RECIBO #${venta.numero_venta}*`
  );
  lineas.push(`Fecha: ${formatFechaCorta(venta.fecha_iso)}`);
  if (venta.deposito_nombre) {
    lineas.push(`Sucursal/Depósito: ${venta.deposito_nombre}`);
  }
  lineas.push(`Pago: ${METODO_PAGO_LABEL[venta.metodo_pago] || venta.metodo_pago}`);

  if (venta.cliente_nombre?.trim()) {
    const doc = venta.cliente_identificacion?.trim()
      ? ` (${venta.cliente_identificacion.trim()})`
      : '';
    lineas.push(`Cliente: ${venta.cliente_nombre.trim()}${doc}`);
  }

  lineas.push('--------------------------------');
  for (const item of venta.items) {
    const unidad = item.nombre_presentacion?.trim() || item.unidad_medida;
    lineas.push(
      `• ${item.cantidad} ${unidad} x ${item.nombre_producto} — ${formatNum(item.subtotal)} ${venta.moneda}`
    );
  }

  lineas.push('--------------------------------');
  lineas.push(`*TOTAL: ${formatNum(venta.total)} ${venta.moneda}*`);
  if (venta.moneda !== 'VES') {
    lineas.push(
      `Equivalente: *${formatNum(venta.total_ves)} Bs.* (Tasa ${formatNum(venta.tasa_cambio_usada)})`
    );
  }
  if (venta.observaciones?.trim()) {
    lineas.push(`Nota: ${venta.observaciones.trim()}`);
  }
  lineas.push('');
  lineas.push('Gracias por su compra.');

  return lineas.join('\n');
}

/**
 * Abre WhatsApp con el recibo precargado (a un número específico o al selector de chats).
 */
export async function abrirReciboWhatsApp(
  textoRecibo: string,
  telefonoDestino?: string | null
): Promise<void> {
  const digits = (telefonoDestino || '').replace(/[^0-9]/g, '');
  const url = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(textoRecibo)}`
    : `https://wa.me/?text=${encodeURIComponent(textoRecibo)}`;

  const canOpen = await Linking.canOpenURL(url).catch(() => true);
  if (!canOpen && Platform.OS !== 'web') {
    throw new Error('No se pudo abrir WhatsApp en este dispositivo.');
  }
  await Linking.openURL(url);
}

/**
 * Comparte el recibo por la hoja nativa de compartir (Android/iOS) o Web Share / portapapeles.
 */
export async function compartirReciboTexto(
  textoRecibo: string,
  titulo = 'Recibo de venta'
): Promise<'shared' | 'copied'> {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: titulo, text: textoRecibo });
        return 'shared';
      } catch {
        // Usuario canceló o navegador no permitió share: intentamos copiar
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(textoRecibo);
      return 'copied';
    }
    throw new Error('Tu navegador no soporta compartir ni copiar automáticamente.');
  }

  await Share.share({
    title: titulo,
    message: textoRecibo,
  });
  return 'shared';
}

/**
 * Escape RFC-4180 + mitigación OWASP contra CSV Formula Injection en Excel/Sheets.
 * Los valores numéricos legítimos se conservan como números para que Excel los sume.
 */
export function escaparCeldaCsv(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  let text = String(value).replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  if (/^[=+\-@\t]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",;\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function construirFilasCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escaparCeldaCsv).join(','),
    ...rows.map((row) => row.map(escaparCeldaCsv).join(',')),
  ];
  // UTF-8 BOM para que Microsoft Excel reconozca acentos y ñ automáticamente
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Genera el CSV de inventario valorizado listo para Excel.
 */
export function generarCsvInventario(params: {
  productos: ProductoConDetalles[];
  moneda: string;
  tasaVes?: TasaVigente | null;
}): string {
  const { productos, moneda, tasaVes } = params;
  const incluirBs = moneda !== 'VES' && Boolean(tasaVes?.tasa);

  const headers = [
    'SKU',
    'Codigo_Barras',
    'Nombre',
    'Categoria',
    'Unidad',
    'Estado',
    'Stock_Total',
    `Precio_${moneda}`,
    ...(incluirBs ? ['Precio_Bs'] : []),
    `Costo_${moneda}`,
    `Valor_Costo_${moneda}`,
    `Valor_Venta_${moneda}`,
  ];

  let totalValorCosto = 0;
  let totalValorVenta = 0;
  let totalUnidades = 0;

  const rows = productos.map((p) => {
    const stock = Number(p.stock_total ?? 0);
    const precio = Number(p.precio_base ?? 0);
    const costo = Number(p.costo_base ?? 0);
    const valorCosto = Math.round(stock * costo * 100) / 100;
    const valorVenta = Math.round(stock * precio * 100) / 100;
    totalValorCosto += valorCosto;
    totalValorVenta += valorVenta;
    totalUnidades += stock;

    return [
      p.sku || '',
      p.codigo_barras || '',
      p.nombre,
      p.categoria?.nombre || 'Sin categoría',
      p.unidad_medida,
      p.activo ? 'Activo' : 'Inactivo',
      stock,
      Number(precio.toFixed(2)),
      ...(incluirBs && tasaVes ? [Number(convertirMonto(precio, tasaVes.tasa).toFixed(2))] : []),
      Number(costo.toFixed(2)),
      Number(valorCosto.toFixed(2)),
      Number(valorVenta.toFixed(2)),
    ];
  });

  rows.push([
    '',
    '',
    'TOTALES',
    '',
    '',
    `${productos.length} artículos`,
    Number(totalUnidades.toFixed(2)),
    '',
    ...(incluirBs ? [''] : []),
    '',
    Number(totalValorCosto.toFixed(2)),
    Number(totalValorVenta.toFixed(2)),
  ]);

  return construirFilasCsv(headers, rows);
}

/**
 * Genera el CSV de ventas del período listo para Excel.
 */
export function generarCsvVentas(params: {
  ventas: VentaConDetalles[];
  moneda: string;
}): string {
  const { ventas, moneda } = params;

  const headers = [
    'Numero_Venta',
    'Fecha',
    'Estado',
    'Deposito',
    'Cliente',
    'CI_RIF',
    'Metodo_Pago',
    'Moneda',
    'Tasa_Cambio',
    `Total_${moneda}`,
    'Total_Bs',
    `Costo_Total_${moneda}`,
    `Margen_Bruto_${moneda}`,
    'Detalle_Articulos',
    'Observaciones',
  ];

  let sumaTotal = 0;
  let sumaVes = 0;
  let sumaCosto = 0;
  let sumaMargen = 0;

  const rows = ventas.map((v) => {
    const anulada = v.estado === 'ANULADA';
    if (!anulada) {
      sumaTotal += Number(v.total ?? 0);
      sumaVes += Number(v.total_ves ?? 0);
      sumaCosto += Number(v.costo_total ?? 0);
      sumaMargen += Number(v.margen_bruto ?? 0);
    }

    const detalleTexto = (v.detalles || [])
      .map(
        (d) =>
          `${d.cantidad} ${d.nombre_presentacion_snapshot || d.unidad_medida_snapshot} ${d.nombre_producto_snapshot}`
      )
      .join(' | ');

    return [
      v.numero_venta,
      formatFechaCorta(v.created_at),
      anulada ? 'ANULADA' : 'COMPLETADA',
      v.deposito?.nombre || '',
      v.cliente_nombre || '',
      v.cliente_identificacion || '',
      METODO_PAGO_LABEL[v.metodo_pago] || v.metodo_pago,
      v.moneda,
      Number(Number(v.tasa_cambio_usada ?? 1).toFixed(4)),
      Number(Number(v.total ?? 0).toFixed(2)),
      Number(Number(v.total_ves ?? 0).toFixed(2)),
      Number(Number(v.costo_total ?? 0).toFixed(2)),
      Number(Number(v.margen_bruto ?? 0).toFixed(2)),
      detalleTexto,
      v.observaciones || '',
    ];
  });

  rows.push([
    'TOTALES_VALIDAS',
    '',
    `${ventas.filter((v) => v.estado !== 'ANULADA').length} completadas`,
    '',
    '',
    '',
    '',
    moneda,
    '',
    Number(sumaTotal.toFixed(2)),
    Number(sumaVes.toFixed(2)),
    Number(sumaCosto.toFixed(2)),
    Number(sumaMargen.toFixed(2)),
    '',
    '',
  ]);

  return construirFilasCsv(headers, rows);
}

export function generarNombreArchivoCsv(prefijo: string, empresaNombre?: string | null): string {
  const fecha = new Date().toISOString().slice(0, 10);
  const slug = (empresaNombre || 'fullventas')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  return `${prefijo}_${slug || 'empresa'}_${fecha}.csv`;
}

/**
 * Descarga el CSV directamente en navegador web, o abre la hoja nativa de compartir
 * en Android/iOS (compatible con correo, WhatsApp, Drive, Excel) sin requerir plugins nativos extra.
 */
export async function exportarCsvReporte(params: {
  filename: string;
  content: string;
  title: string;
}): Promise<'downloaded' | 'shared'> {
  const { filename, content, title } = params;

  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    return 'downloaded';
  }

  await Share.share({
    title: `${title} (${filename})`,
    message: content,
  });
  return 'shared';
}
