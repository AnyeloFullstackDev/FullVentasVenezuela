export type Moneda = {
  codigo: string;
  nombre: string;
  simbolo: string;
  activa: boolean;
  created_at?: string;
};

export type TasaCambioEmpresa = {
  id: string;
  empresa_id: string;
  moneda_origen: string;
  moneda_destino: string;
  tasa: number;
  fecha_efectiva: string;
  created_at?: string;
};

export type TasaVigente = {
  moneda_origen: string;
  moneda_destino: string;
  tasa: number;
  fecha_efectiva: string;
  origen: 'empresa' | 'global' | 'inversa';
};

export type Presentacion = {
  id: string;
  empresa_id: string;
  producto_id: string;
  nombre: string;
  codigo_barras?: string | null;
  factor_conversion: number;
  precio_venta?: number | null;
  es_predeterminada: boolean;
  activa: boolean;
  created_at?: string;
  updated_at?: string;
};

export type MetodosPagoTienda = {
  mostrar_en_web?: boolean;
  pago_movil?: {
    activo?: boolean;
    banco?: string;
    documento?: string;
    telefono?: string;
    titular?: string;
  };
  transferencia?: {
    activo?: boolean;
    banco?: string;
    numero_cuenta?: string;
    documento?: string;
    titular?: string;
  };
  binance?: {
    activo?: boolean;
    pay_id?: string;
    titular?: string;
  };
  zinli?: {
    activo?: boolean;
    correo?: string;
    titular?: string;
  };
  efectivo?: {
    activo?: boolean;
    nota?: string;
  };
  otro?: {
    activo?: boolean;
    nombre?: string;
    detalles?: string;
  };
};

export type Empresa = {
  id: string;
  nombre: string;
  identificacion_fiscal?: string | null;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  moneda_principal: string;
  activa: boolean;
  slug?: string | null;
  tienda_publica_activa?: boolean;
  mostrar_stock_publico?: boolean;
  whatsapp_pedidos?: string | null;
  horario_apertura?: string | null;
  horario_cierre?: string | null;
  dias_atencion?: number[] | null;
  zona_horaria?: string | null;
  metodos_pago_tienda?: MetodosPagoTienda | null;
  created_at?: string;
  updated_at?: string;
};

export type UsuarioEmpresa = {
  id: string;
  user_id: string;
  empresa_id: string;
  rol: 'admin' | 'operador';
  activo: boolean;
  created_at?: string;
  updated_at?: string;
};

export type UbicacionDeposito = {
  id: string;
  empresa_id: string;
  nombre: string;
  direccion?: string | null;
  ciudad?: string | null;
  estado_provincia?: string | null;
  codigo_postal?: string | null;
  activa: boolean;
  created_at?: string;
  updated_at?: string;
};

export type Deposito = {
  id: string;
  empresa_id: string;
  ubicacion_id: string;
  nombre: string;
  codigo?: string | null;
  descripcion?: string | null;
  activo: boolean;
  created_at?: string;
  updated_at?: string;
};

export type DepositoConUbicacion = Deposito & {
  ubicacion?: Pick<UbicacionDeposito, 'id' | 'nombre' | 'ciudad' | 'activa'> | null;
};

export type Categoria = {
  id: string;
  empresa_id: string;
  nombre: string;
  descripcion?: string | null;
  activa: boolean;
  created_at?: string;
  updated_at?: string;
};

export type Producto = {
  id: string;
  empresa_id: string;
  categoria_id?: string | null;
  sku?: string | null;
  codigo_barras?: string | null;
  nombre: string;
  descripcion?: string | null;
  unidad_medida: string;
  precio_base: number;
  costo_base: number;
  imagen_url?: string | null;
  activo: boolean;
  deleted_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type ProductoConDetalles = Producto & {
  categoria?: Pick<Categoria, 'id' | 'nombre' | 'activa'> | null;
  stock_total: number;
};

export type InventarioStock = {
  id: string;
  empresa_id: string;
  deposito_id: string;
  producto_id: string;
  cantidad: number;
  stock_minimo: number;
  stock_maximo: number;
  created_at?: string;
  updated_at?: string;
};

export type StockPorDeposito = InventarioStock & {
  producto?: Pick<Producto, 'id' | 'nombre' | 'sku' | 'unidad_medida' | 'activo'> | null;
  deposito?: Pick<Deposito, 'id' | 'nombre' | 'codigo' | 'activo'> | null;
};

export type TipoMovimiento =
  | 'ENTRADA'
  | 'SALIDA'
  | 'TRANSFERENCIA'
  | 'AJUSTE_POSITIVO'
  | 'AJUSTE_NEGATIVO';

export type MovimientoInventario = {
  id: string;
  empresa_id: string;
  producto_id: string;
  deposito_origen_id?: string | null;
  deposito_destino_id?: string | null;
  usuario_id: string;
  tipo_movimiento: TipoMovimiento;
  cantidad: number;
  costo_unitario: number;
  tasa_cambio_usada: number;
  referencia?: string | null;
  observaciones?: string | null;
  client_mutation_id?: string | null;
  presentacion_id?: string | null;
  cantidad_presentacion?: number | null;
  factor_conversion_usado?: number;
  created_at?: string;
  sincronizado?: boolean;
};

export type MovimientoConDetalles = MovimientoInventario & {
  producto?: Pick<Producto, 'id' | 'nombre' | 'sku' | 'unidad_medida'> | null;
  deposito_origen?: Pick<Deposito, 'id' | 'nombre' | 'codigo'> | null;
  deposito_destino?: Pick<Deposito, 'id' | 'nombre' | 'codigo'> | null;
  presentacion?: Pick<Presentacion, 'id' | 'nombre' | 'factor_conversion'> | null;
};

export type MovimientoInventarioPayload = {
  empresa_id: string;
  producto_id: string;
  deposito_origen_id?: string | null;
  deposito_destino_id?: string | null;
  tipo_movimiento: TipoMovimiento;
  cantidad: number;
  costo_unitario?: number;
  tasa_cambio_usada?: number;
  referencia?: string | null;
  observaciones?: string | null;
  presentacion_id?: string | null;
};

export type OfflineQueueStatus = 'pending' | 'conflict';

export type OfflineMutationItem = {
  client_mutation_id: string;
  expected_user_id: string;
  expected_empresa_id: string;
  client_created_at: string;
  status: OfflineQueueStatus;
  last_error?: string | null;
  attempts: number;
  payload: MovimientoInventarioPayload;
};

export type RegistroOwnerParams = {
  email: string;
  password: string;
  nombreEmpresa: string;
  identificacionFiscal?: string;
  telefono?: string;
  emailEmpresa?: string;
  direccion?: string;
  monedaPrincipal?: string;
};

export type RegistroInvitadoParams = {
  email: string;
  password: string;
  codigoInvitacion: string;
};

export type EstadoSuscripcionCodigo =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'expired'
  | 'canceled'
  | 'suspended';

export type PlanComercial = {
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  activo: boolean;
  es_trial: boolean;
  precio_mensual: number;
  precio_anual?: number | null;
  moneda: string;
  duracion_dias: number;
  max_productos: number;
  max_depositos: number;
  max_usuarios: number;
  permite_multimoneda: boolean;
  permite_ventas: boolean;
  permite_ia_texto: boolean;
  permite_ia_voz: boolean;
  permite_tasa_bcv_auto?: boolean;
  permite_escaner_barras?: boolean;
  cuota_ia_mensual: number;
  es_ilimitado_comercial: boolean;
  orden: number;
};

export type EstadoSuscripcion = {
  tiene_suscripcion: boolean;
  suscripcion_id?: string;
  empresa_id?: string;
  plan_codigo?: string;
  plan_nombre?: string;
  es_trial?: boolean;
  es_ilimitado_comercial?: boolean;
  estado_guardado?: EstadoSuscripcionCodigo;
  estado_efectivo: EstadoSuscripcionCodigo;
  vencida: boolean;
  en_gracia?: boolean;
  dias_gracia_restantes?: number;
  gracia_ends_at?: string | null;
  inicio_at?: string | null;
  vence_at?: string | null;
  dias_restantes: number;
  mostrar_aviso_vencimiento?: boolean;
  server_now_utc?: string;
  limites?: {
    max_productos: number;
    max_depositos: number;
    max_usuarios: number;
    permite_multimoneda: boolean;
    permite_ventas: boolean;
    permite_ia_texto: boolean;
    permite_ia_voz: boolean;
    permite_tasa_bcv_auto?: boolean;
    permite_escaner_barras?: boolean;
    cuota_ia_mensual: number;
  };
  uso?: {
    productos: number;
    depositos: number;
    usuarios: number;
  };
};

export type MetodoPagoVenta =
  | 'EFECTIVO_USD'
  | 'EFECTIVO_VES'
  | 'PAGO_MOVIL'
  | 'PUNTO_VENTA'
  | 'ZELLE'
  | 'TRANSFERENCIA'
  | 'BINANCE'
  | 'ZINLI'
  | 'OTRO'
  | 'MIXTO';

export type EstadoVenta = 'COMPLETADA' | 'ANULADA';

export type VentaDetalle = {
  id: string;
  empresa_id: string;
  venta_id: string;
  producto_id: string;
  presentacion_id?: string | null;
  nombre_producto_snapshot: string;
  nombre_presentacion_snapshot?: string | null;
  unidad_medida_snapshot: string;
  cantidad: number;
  factor_conversion_usado: number;
  cantidad_base: number;
  precio_unitario: number;
  costo_unitario_base: number;
  subtotal: number;
  costo_total: number;
  created_at?: string;
};

export type Venta = {
  id: string;
  empresa_id: string;
  deposito_id: string;
  usuario_id: string;
  numero_venta: string;
  estado: EstadoVenta;
  metodo_pago: MetodoPagoVenta;
  moneda: string;
  tasa_cambio_usada: number;
  subtotal: number;
  total: number;
  total_ves: number;
  costo_total: number;
  margen_bruto: number;
  cliente_nombre?: string | null;
  cliente_identificacion?: string | null;
  observaciones?: string | null;
  client_mutation_id?: string | null;
  anulada_at?: string | null;
  anulada_por?: string | null;
  motivo_anulacion?: string | null;
  created_at: string;
};

export type VentaConDetalles = Venta & {
  deposito?: Pick<Deposito, 'id' | 'nombre' | 'codigo'> | null;
  detalles: VentaDetalle[];
};

export type RegistrarVentaItemInput = {
  producto_id: string;
  presentacion_id?: string | null;
  cantidad: number;
};

export type ResumenVentas = {
  cantidad_ventas: number;
  cantidad_anuladas: number;
  total_vendido: number;
  total_ves: number;
  costo_total: number | null;
  margen_bruto: number | null;
  desglose_metodos_pago: {
    metodo_pago: MetodoPagoVenta;
    cantidad: number;
    total: number;
    total_ves: number;
  }[];
  top_productos: {
    producto_id: string;
    nombre: string;
    unidad_medida: string;
    unidades_base: number;
    total: number;
  }[];
};

export type CanalBot = 'telegram' | 'whatsapp';

export type CanalUsuarioBot = {
  id: string;
  empresa_id: string;
  user_id: string;
  canal: CanalBot;
  external_user_id: string;
  external_username?: string | null;
  etiqueta?: string | null;
  activo: boolean;
  vinculado_at: string;
  revocado_at?: string | null;
  created_at: string;
};

export type CodigoVinculacionBot = {
  codigo: string;
  canal: CanalBot;
  expira_at: string;
};

export type MiembroEquipo = {
  id: string;
  user_id: string;
  email: string;
  rol: 'admin' | 'operador';
  activo: boolean;
  created_at: string;
};

export type InvitacionEquipo = {
  id: string;
  email_invitado?: string | null;
  rol: 'admin' | 'operador';
  expira_at: string;
  created_at: string;
};

export type CodigoInvitacionGenerado = {
  id: string;
  codigo: string;
  email_invitado?: string | null;
  rol: 'admin' | 'operador';
  expira_at: string;
};

export type EquipoEmpresaResponse = {
  miembros: MiembroEquipo[];
  invitaciones: InvitacionEquipo[];
};

export type PresentacionPublica = {
  id: string;
  nombre: string;
  factor_conversion: number;
  precio_venta: number | null;
};

export type ProductoPublico = {
  producto_id: string;
  categoria_id: string | null;
  categoria_nombre: string | null;
  nombre: string;
  descripcion: string | null;
  sku: string | null;
  unidad_medida: string;
  precio_base: number;
  stock_disponible: number | null;
  agotado: boolean;
  updated_at: string;
  presentaciones: PresentacionPublica[];
};

export type EmpresaPublicaInfo = {
  id: string;
  slug: string;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  moneda_principal: string;
  mostrar_stock_publico: boolean;
  whatsapp_pedidos: string | null;
  horario_apertura?: string | null;
  horario_cierre?: string | null;
  dias_atencion?: number[] | null;
  zona_horaria?: string | null;
};

export type TiendaPublicaData = {
  encontrada: boolean;
  empresa?: EmpresaPublicaInfo;
  tasa_ves?: number | null;
  categorias?: { id: string; nombre: string }[];
  productos?: ProductoPublico[];
};

export type CatalogoPublicoRealtimeRow = {
  producto_id: string;
  empresa_id: string;
  empresa_slug: string;
  categoria_id: string | null;
  categoria_nombre: string | null;
  nombre: string;
  descripcion: string | null;
  sku: string | null;
  unidad_medida: string;
  precio_base: number;
  stock_disponible: number | null;
  agotado: boolean;
  activo: boolean;
  updated_at: string;
};
