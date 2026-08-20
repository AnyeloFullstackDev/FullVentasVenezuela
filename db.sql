-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.empresa (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  nombre character varying NOT NULL,
  identificacion_fiscal character varying,
  telefono character varying,
  email character varying,
  direccion text,
  moneda_principal character varying NOT NULL DEFAULT 'USD'::character varying,
  activa boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT empresa_pkey PRIMARY KEY (id)
);
CREATE TABLE public.usuarios_empresa (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  rol character varying NOT NULL DEFAULT 'operador'::character varying CHECK (rol::text = ANY (ARRAY['admin'::character varying, 'operador'::character varying]::text[])),
  activo boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT usuarios_empresa_pkey PRIMARY KEY (id),
  CONSTRAINT usuarios_empresa_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id),
  CONSTRAINT usuarios_empresa_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id)
);
CREATE TABLE public.ubicacion_depositos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  nombre character varying NOT NULL,
  direccion text,
  ciudad character varying,
  estado_provincia character varying,
  codigo_postal character varying,
  activa boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT ubicacion_depositos_pkey PRIMARY KEY (id),
  CONSTRAINT ubicacion_depositos_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id)
);
CREATE TABLE public.depositos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  ubicacion_id uuid NOT NULL,
  nombre character varying NOT NULL,
  codigo character varying,
  descripcion text,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT depositos_pkey PRIMARY KEY (id),
  CONSTRAINT depositos_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id),
  CONSTRAINT depositos_ubicacion_id_fkey FOREIGN KEY (ubicacion_id) REFERENCES public.ubicacion_depositos(id)
);
CREATE TABLE public.monedas (
  codigo character varying(3) NOT NULL,
  nombre character varying NOT NULL,
  simbolo character varying NOT NULL DEFAULT '$'::character varying,
  activa boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT monedas_pkey PRIMARY KEY (codigo)
);
CREATE TABLE public.tasas_cambio_globales (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  moneda_origen character varying NOT NULL,
  moneda_destino character varying NOT NULL,
  tasa numeric NOT NULL,
  fecha date NOT NULL DEFAULT CURRENT_DATE,
  fuente character varying,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT tasas_cambio_globales_pkey PRIMARY KEY (id),
  CONSTRAINT tasas_cambio_globales_moneda_origen_fkey FOREIGN KEY (moneda_origen) REFERENCES public.monedas(codigo),
  CONSTRAINT tasas_cambio_globales_moneda_destino_fkey FOREIGN KEY (moneda_destino) REFERENCES public.monedas(codigo)
);
CREATE TABLE public.tasas_cambio_empresa (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  moneda_origen character varying NOT NULL,
  moneda_destino character varying NOT NULL,
  tasa numeric NOT NULL,
  fecha_efectiva timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT tasas_cambio_empresa_pkey PRIMARY KEY (id),
  CONSTRAINT tasas_cambio_empresa_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id),
  CONSTRAINT tasas_cambio_empresa_moneda_origen_fkey FOREIGN KEY (moneda_origen) REFERENCES public.monedas(codigo),
  CONSTRAINT tasas_cambio_empresa_moneda_destino_fkey FOREIGN KEY (moneda_destino) REFERENCES public.monedas(codigo)
);
CREATE TABLE public.categorias (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  nombre character varying NOT NULL,
  descripcion text,
  activa boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT categorias_pkey PRIMARY KEY (id),
  CONSTRAINT categorias_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id)
);
CREATE TABLE public.productos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  categoria_id uuid,
  sku character varying,
  nombre character varying NOT NULL,
  descripcion text,
  unidad_medida character varying NOT NULL DEFAULT 'UND'::character varying,
  precio_base numeric NOT NULL DEFAULT 0,
  costo_base numeric NOT NULL DEFAULT 0,
  activo boolean NOT NULL DEFAULT true,
  deleted_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT productos_pkey PRIMARY KEY (id),
  CONSTRAINT productos_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id),
  CONSTRAINT productos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias(id)
);
CREATE TABLE public.inventario_stock (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  deposito_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  cantidad numeric NOT NULL DEFAULT 0 CHECK (cantidad >= 0::numeric),
  stock_minimo numeric NOT NULL DEFAULT 0,
  stock_maximo numeric DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT inventario_stock_pkey PRIMARY KEY (id),
  CONSTRAINT inventario_stock_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id),
  CONSTRAINT inventario_stock_deposito_id_fkey FOREIGN KEY (deposito_id) REFERENCES public.depositos(id),
  CONSTRAINT inventario_stock_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES public.productos(id)
);
CREATE TABLE public.movimientos_inventario (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  deposito_origen_id uuid,
  deposito_destino_id uuid,
  usuario_id uuid NOT NULL,
  tipo_movimiento character varying NOT NULL CHECK (tipo_movimiento::text = ANY (ARRAY['ENTRADA'::character varying, 'SALIDA'::character varying, 'TRANSFERENCIA'::character varying, 'AJUSTE_POSITIVO'::character varying, 'AJUSTE_NEGATIVO'::character varying]::text[])),
  cantidad numeric NOT NULL CHECK (cantidad > 0::numeric),
  costo_unitario numeric NOT NULL DEFAULT 0,
  tasa_cambio_usada numeric NOT NULL DEFAULT 1,
  referencia character varying,
  observaciones text,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT movimientos_inventario_pkey PRIMARY KEY (id),
  CONSTRAINT movimientos_inventario_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa(id),
  CONSTRAINT movimientos_inventario_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES public.productos(id),
  CONSTRAINT movimientos_inventario_deposito_origen_id_fkey FOREIGN KEY (deposito_origen_id) REFERENCES public.depositos(id),
  CONSTRAINT movimientos_inventario_deposito_destino_id_fkey FOREIGN KEY (deposito_destino_id) REFERENCES public.depositos(id),
  CONSTRAINT movimientos_inventario_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES auth.users(id)
);
