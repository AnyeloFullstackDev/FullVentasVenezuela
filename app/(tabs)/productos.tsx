import BarcodeScannerModal from '@/components/ui/BarcodeScannerModal';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { confirmAction, notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import {
  actualizarProducto,
  cambiarEstadoProducto,
  crearProducto,
  eliminarProductoLogico,
  exportarTodosProductosConStock,
  getProductosConStockPaginados,
} from '@/services/articulosService';
import {
  actualizarCategoria,
  cambiarEstadoCategoria,
  crearCategoria,
  getCategorias,
} from '@/services/categoriasService';
import { resolveMediaUrl, subirFotoProducto } from '@/services/mediaService';
import {
  actualizarPresentacion,
  cambiarEstadoPresentacion,
  crearPresentacion,
  getPresentacionesPorProductos,
} from '@/services/presentacionesService';
import {
  exportarCsvReporte,
  generarCsvInventario,
  generarNombreArchivoCsv,
} from '@/services/reportesService';
import { convertirMonto, getTasaVigente } from '@/services/tasasService';
import {
  Categoria,
  Presentacion,
  ProductoConDetalles,
  TasaVigente,
} from '@/types/database.types';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

type SectionTab = 'productos' | 'categorias';

const PAGE_SIZE_PRODUCTOS = 30;
const UNIDADES_RAPIDAS = ['UND', 'KG', 'LT', 'CAJA', 'BULTO', 'PAQ'];

function parseDecimal(value: string): number {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return 0;
  return Number(normalized);
}

export default function ProductosScreen() {
  const { empresaId, empresa, rol, suscripcion } = useAuth();
  const router = useRouter();
  const isAdmin = rol === 'admin';
  const moneda = empresa?.moneda_principal || 'USD';
  const permiteEscaner = Boolean(suscripcion?.limites?.permite_escaner_barras);

  const [activeTab, setActiveTab] = useState<SectionTab>('productos');
  const [productos, setProductos] = useState<ProductoConDetalles[]>([]);
  const [totalProductos, setTotalProductos] = useState(0);
  const [hasMoreProductos, setHasMoreProductos] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchingProductos, setSearchingProductos] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [presentaciones, setPresentaciones] = useState<Presentacion[]>([]);
  const [tasaVes, setTasaVes] = useState<TasaVigente | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal de Presentaciones por producto
  const [presModalProd, setPresModalProd] = useState<ProductoConDetalles | null>(null);
  const [editingPres, setEditingPres] = useState<Presentacion | null>(null);
  const [presNombre, setPresNombre] = useState('');
  const [presFactor, setPresFactor] = useState('');
  const [presPrecio, setPresPrecio] = useState('');
  const [presBarcode, setPresBarcode] = useState('');
  const [presFormError, setPresFormError] = useState('');
  const [savingPres, setSavingPres] = useState(false);

  // Filtros de productos (búsqueda y categoría delegados al servidor)
  const [busqueda, setBusqueda] = useState('');
  const [debouncedBusqueda, setDebouncedBusqueda] = useState('');
  const [filtroCategoriaId, setFiltroCategoriaId] = useState<string>('ALL');
  const requestSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const filtersRef = useRef({ searchTerm: '', categoriaId: 'ALL' });

  useEffect(() => {
    filtersRef.current = { searchTerm: debouncedBusqueda, categoriaId: filtroCategoriaId };
  }, [debouncedBusqueda, filtroCategoriaId]);

  // Modal de Producto
  const [prodModalVisible, setProdModalVisible] = useState(false);
  const [editingProd, setEditingProd] = useState<ProductoConDetalles | null>(null);
  const [prodNombre, setProdNombre] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCodigoBarras, setProdCodigoBarras] = useState('');
  const [scannerTarget, setScannerTarget] = useState<'producto' | 'presentacion' | null>(null);
  const [prodDescripcion, setProdDescripcion] = useState('');
  const [prodUnidad, setProdUnidad] = useState('UND');
  const [prodPrecio, setProdPrecio] = useState('');
  const [prodCosto, setProdCosto] = useState('');
  const [prodCategoriaId, setProdCategoriaId] = useState<string | null>(null);
  const [prodImagenUrl, setProdImagenUrl] = useState<string | null>(null);
  const [pendingPhotoBase64, setPendingPhotoBase64] = useState<string | null>(null);
  const [pendingPhotoPreviewUri, setPendingPhotoPreviewUri] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [prodFormError, setProdFormError] = useState('');
  const [savingProd, setSavingProd] = useState(false);

  // Modal de Categoría
  const [catModalVisible, setCatModalVisible] = useState(false);
  const [editingCat, setEditingCat] = useState<Categoria | null>(null);
  const [catNombre, setCatNombre] = useState('');
  const [catDescripcion, setCatDescripcion] = useState('');
  const [catFormError, setCatFormError] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedBusqueda(busqueda.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [busqueda]);

  const cargarPaginaProductos = useCallback(
    async (opts: {
      offset: number;
      append: boolean;
      searchTerm: string;
      categoriaId: string;
      silent?: boolean;
    }) => {
      if (!empresaId) return;
      const seq = ++requestSeqRef.current;
      if (opts.append) {
        setLoadingMore(true);
      } else if (!opts.silent) {
        setSearchingProductos(true);
      }

      try {
        const res = await getProductosConStockPaginados(empresaId, {
          limit: PAGE_SIZE_PRODUCTOS,
          offset: opts.offset,
          busqueda: opts.searchTerm,
          categoriaId: opts.categoriaId,
        });
        if (seq !== requestSeqRef.current) return;

        const presBatch = await getPresentacionesPorProductos(
          empresaId,
          res.items.map((p) => p.id)
        ).catch(() => [] as Presentacion[]);
        if (seq !== requestSeqRef.current) return;

        setTotalProductos(res.total);
        setHasMoreProductos(res.hasMore);

        if (opts.append) {
          setProductos((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const nuevos = res.items.filter((p) => !seen.has(p.id));
            return [...prev, ...nuevos];
          });
          setPresentaciones((prev) => {
            const seen = new Set(prev.map((pr) => pr.id));
            const nuevas = presBatch.filter((pr) => !seen.has(pr.id));
            return [...prev, ...nuevas];
          });
        } else {
          setProductos(res.items);
          setPresentaciones(presBatch);
        }
      } catch (e: unknown) {
        if (seq !== requestSeqRef.current) return;
        setLoadError(
          e instanceof Error ? e.message : 'No se pudo cargar el catálogo de productos.'
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setLoadingMore(false);
          setSearchingProductos(false);
        }
      }
    },
    [empresaId]
  );

  const cargarDatos = useCallback(
    async (isRefresh = false) => {
      if (!empresaId) return;
      if (isRefresh) {
        setRefreshing(true);
      } else if (!hasLoadedOnceRef.current) {
        setLoading(true);
      }
      setLoadError(null);

      try {
        const [listaCats, tasa] = await Promise.all([
          getCategorias(empresaId),
          moneda !== 'VES'
            ? getTasaVigente(empresaId, moneda, 'VES').catch(() => null)
            : Promise.resolve(null),
        ]);
        setCategorias(listaCats);
        setTasaVes(tasa);
        await cargarPaginaProductos({
          offset: 0,
          append: false,
          searchTerm: filtersRef.current.searchTerm,
          categoriaId: filtersRef.current.categoriaId,
          silent: true,
        });
        hasLoadedOnceRef.current = true;
      } catch (e: unknown) {
        setLoadError(
          e instanceof Error ? e.message : 'No se pudo cargar el catálogo de productos.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, moneda, cargarPaginaProductos]
  );

  useFocusEffect(
    useCallback(() => {
      cargarDatos(hasLoadedOnceRef.current);
    }, [cargarDatos])
  );

  useEffect(() => {
    if (!hasLoadedOnceRef.current || !empresaId) return;
    void cargarPaginaProductos({
      offset: 0,
      append: false,
      searchTerm: debouncedBusqueda,
      categoriaId: filtroCategoriaId,
    });
  }, [empresaId, debouncedBusqueda, filtroCategoriaId, cargarPaginaProductos]);

  const handleCargarMasProductos = () => {
    if (loadingMore || !hasMoreProductos) return;
    void cargarPaginaProductos({
      offset: productos.length,
      append: true,
      searchTerm: debouncedBusqueda,
      categoriaId: filtroCategoriaId,
    });
  };

  const handleExportarInventarioCsv = async () => {
    if (!empresaId || exportingCsv) return;
    setExportingCsv(true);
    try {
      const todos = await exportarTodosProductosConStock(empresaId);
      if (todos.length === 0) {
        notifyMessage('Sin datos', 'Aún no tienes productos registrados para exportar.');
        return;
      }
      const csv = generarCsvInventario({
        productos: todos,
        moneda,
        tasaVes,
      });
      const filename = generarNombreArchivoCsv('inventario', empresa?.nombre);
      const result = await exportarCsvReporte({
        filename,
        content: csv,
        title: `Inventario valorizado (${todos.length} artículos)`,
      });
      if (result === 'downloaded') {
        notifyMessage(
          'Reporte descargado',
          `Se exportaron ${todos.length} artículos a ${filename} (compatible con Excel).`
        );
      }
    } catch (e: unknown) {
      notifyMessage(
        'Error al exportar',
        e instanceof Error ? e.message : 'No se pudo generar el reporte de inventario.'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const categoriasActivas = useMemo(
    () => categorias.filter((c) => c.activa),
    [categorias]
  );

  const conteoPorCategoria = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of productos) {
      if (p.categoria_id) {
        map[p.categoria_id] = (map[p.categoria_id] || 0) + 1;
      }
    }
    return map;
  }, [productos]);

  const presentacionesPorProducto = useMemo(() => {
    const map: Record<string, Presentacion[]> = {};
    for (const pr of presentaciones) {
      if (!map[pr.producto_id]) map[pr.producto_id] = [];
      map[pr.producto_id].push(pr);
    }
    return map;
  }, [presentaciones]);

  const productosFiltrados = productos;

  // --- Handlers Producto ---
  const abrirCrearProducto = () => {
    setEditingProd(null);
    setProdNombre('');
    setProdSku('');
    setProdCodigoBarras('');
    setProdDescripcion('');
    setProdUnidad('UND');
    setProdPrecio('');
    setProdCosto('');
    setProdCategoriaId(null);
    setProdImagenUrl(null);
    setPendingPhotoBase64(null);
    setPendingPhotoPreviewUri(null);
    setProdFormError('');
    setProdModalVisible(true);
  };

  const abrirEditarProducto = (prod: ProductoConDetalles) => {
    setEditingProd(prod);
    setProdNombre(prod.nombre);
    setProdSku(prod.sku || '');
    setProdCodigoBarras(prod.codigo_barras || '');
    setProdDescripcion(prod.descripcion || '');
    setProdUnidad(prod.unidad_medida || 'UND');
    setProdPrecio(String(prod.precio_base));
    setProdCosto(String(prod.costo_base));
    setProdCategoriaId(prod.categoria_id ?? null);
    setProdImagenUrl(prod.imagen_url ?? null);
    setPendingPhotoBase64(null);
    setPendingPhotoPreviewUri(null);
    setProdFormError('');
    setProdModalVisible(true);
  };

  const procesarImagenSeleccionada = async (dataUrl: string, previewUri: string) => {
    if (!empresaId || !isAdmin) return;

    // Si estamos creando un producto nuevo, guardamos la foto para subirla apenas se cree el registro
    if (!editingProd) {
      setPendingPhotoBase64(dataUrl);
      setPendingPhotoPreviewUri(previewUri);
      setProdFormError('');
      return;
    }

    setProdFormError('');
    setUploadingPhoto(true);
    try {
      const res = await subirFotoProducto({
        empresaId,
        productoId: editingProd.id,
        imageBase64: dataUrl,
      });
      setProdImagenUrl(res.imagen_url);
      setPendingPhotoBase64(null);
      setPendingPhotoPreviewUri(null);
      await cargarDatos(true);
      notifyMessage(
        'Foto actualizada',
        `Imagen comprimida (${Math.max(1, Math.round(res.size_bytes / 1024))} KB) y publicada en tu tienda web.`
      );
    } catch (err: unknown) {
      setProdFormError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSeleccionarFotoProducto = async (origen: 'camara' | 'galeria') => {
    if (!empresaId || !isAdmin) return;
    setProdFormError('');

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      if (origen === 'camara') {
        input.setAttribute('capture', 'environment');
      }
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) {
            setProdFormError('No se pudo leer el archivo seleccionado.');
            return;
          }
          void procesarImagenSeleccionada(dataUrl, dataUrl);
        };
        reader.onerror = () => setProdFormError('No se pudo leer el archivo de imagen.');
        reader.readAsDataURL(file);
      };
      input.click();
      return;
    }

    try {
      if (origen === 'camara') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          notifyMessage(
            'Permiso de cámara',
            'Necesitas permitir el acceso a la cámara para tomar la foto del producto.'
          );
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          notifyMessage(
            'Permiso de galería',
            'Necesitas permitir el acceso a tus fotos para seleccionar una imagen del producto.'
          );
          return;
        }
      }

      // En cámara Android desactivamos allowsEditing para evitar abrir una 2.ª Activity de recorte
      // que provoca cierres por memoria (OOM / Activity kill) al pulsar el check de confirmación.
      const pickerOptions: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: origen !== 'camara',
        aspect: [1, 1],
        quality: origen === 'camara' ? 0.55 : 0.78,
        base64: true,
        exif: false,
      };

      const result =
        origen === 'camara'
          ? await ImagePicker.launchCameraAsync(pickerOptions)
          : await ImagePicker.launchImageLibraryAsync(pickerOptions);

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      if (!asset.base64) {
        setProdFormError('No se pudo procesar la imagen capturada.');
        return;
      }

      // Validar tamaño aproximado (<= 3 MB en binario, alineado con /api/upload)
      if (asset.base64.length * 0.75 > 3 * 1024 * 1024) {
        setProdFormError('La imagen es demasiado pesada (máximo 3 MB).');
        return;
      }

      const mime = asset.mimeType || 'image/jpeg';
      const dataUrl = `data:${mime};base64,${asset.base64}`;
      await procesarImagenSeleccionada(dataUrl, asset.uri);
    } catch (err: unknown) {
      setProdFormError(
        err instanceof Error ? err.message : 'No se pudo abrir la cámara o galería.'
      );
    }
  };

  const guardarProducto = async () => {
    if (!empresaId) return;
    if (prodNombre.trim().length < 2) {
      setProdFormError('El nombre del producto debe tener al menos 2 caracteres.');
      return;
    }
    if (!prodUnidad.trim()) {
      setProdFormError('Indica la unidad de medida (ej. UND, KG, LT).');
      return;
    }

    const precio = parseDecimal(prodPrecio);
    const costo = parseDecimal(prodCosto);

    if (!Number.isFinite(precio) || precio < 0) {
      setProdFormError('Ingresa un precio base válido (mayor o igual a 0).');
      return;
    }
    if (!Number.isFinite(costo) || costo < 0) {
      setProdFormError('Ingresa un costo base válido (mayor o igual a 0).');
      return;
    }

    setProdFormError('');
    setSavingProd(true);

    try {
      if (editingProd) {
        await actualizarProducto(empresaId, editingProd.id, {
          nombre: prodNombre,
          sku: prodSku || null,
          codigo_barras: permiteEscaner ? prodCodigoBarras || null : undefined,
          descripcion: prodDescripcion || null,
          unidad_medida: prodUnidad,
          precio_base: precio,
          costo_base: costo,
          categoria_id: prodCategoriaId,
        });
      } else {
        const creado = await crearProducto({
          empresa_id: empresaId,
          nombre: prodNombre,
          sku: prodSku || null,
          codigo_barras: permiteEscaner ? prodCodigoBarras || null : null,
          descripcion: prodDescripcion || null,
          unidad_medida: prodUnidad,
          precio_base: precio,
          costo_base: costo,
          categoria_id: prodCategoriaId,
          activo: true,
        });

        if (pendingPhotoBase64 && creado?.id) {
          try {
            await subirFotoProducto({
              empresaId,
              productoId: creado.id,
              imageBase64: pendingPhotoBase64,
            });
          } catch (photoErr: unknown) {
            notifyMessage(
              'Producto creado (sin foto)',
              photoErr instanceof Error
                ? `El producto se creó, pero no se pudo subir la foto: ${photoErr.message}`
                : 'El producto se creó, pero no se pudo subir la foto. Puedes cargarla desde Editar.'
            );
          }
        }
      }

      setPendingPhotoBase64(null);
      setPendingPhotoPreviewUri(null);
      setProdModalVisible(false);
      await cargarDatos(true);
    } catch (e: unknown) {
      setProdFormError(
        e instanceof Error ? e.message : 'No se pudo guardar el producto.'
      );
    } finally {
      setSavingProd(false);
    }
  };

  const toggleEstadoProducto = (prod: ProductoConDetalles) => {
    if (!empresaId) return;
    const nuevoEstado = !prod.activo;
    confirmAction({
      title: nuevoEstado ? 'Activar producto' : 'Desactivar producto',
      message: nuevoEstado
        ? `¿Deseas volver a activar "${prod.nombre}"?`
        : `¿Deseas desactivar "${prod.nombre}"? No podrá usarse en nuevos movimientos, pero se conservará su historial.`,
      confirmText: nuevoEstado ? 'Activar' : 'Desactivar',
      destructive: !nuevoEstado,
      onConfirm: async () => {
        try {
          await cambiarEstadoProducto(empresaId, prod.id, nuevoEstado);
          await cargarDatos(true);
        } catch (e: unknown) {
          notifyMessage(
            'Error',
            e instanceof Error ? e.message : 'No se pudo actualizar el estado.'
          );
        }
      },
    });
  };

  const handleEliminarProducto = (prod: ProductoConDetalles) => {
    if (!empresaId) return;
    confirmAction({
      title: 'Eliminar producto',
      message: `Se realizará un borrado lógico de "${prod.nombre}". Sus movimientos históricos se conservarán para auditoría.`,
      confirmText: 'Eliminar',
      destructive: true,
      onConfirm: async () => {
        try {
          await eliminarProductoLogico(empresaId, prod.id);
          await cargarDatos(true);
        } catch (e: unknown) {
          notifyMessage(
            'Error',
            e instanceof Error ? e.message : 'No se pudo eliminar el producto.'
          );
        }
      },
    });
  };

  // --- Handlers Presentaciones ---
  const abrirPresentacionesProducto = (prod: ProductoConDetalles) => {
    setPresModalProd(prod);
    setEditingPres(null);
    setPresNombre('');
    setPresFactor('');
    setPresPrecio('');
    setPresBarcode('');
    setPresFormError('');
  };

  const cargarEdicionPresentacion = (pres: Presentacion) => {
    setEditingPres(pres);
    setPresNombre(pres.nombre);
    setPresFactor(String(pres.factor_conversion));
    setPresPrecio(pres.precio_venta !== null && pres.precio_venta !== undefined ? String(pres.precio_venta) : '');
    setPresBarcode(pres.codigo_barras || '');
    setPresFormError('');
  };

  const resetFormPresentacion = () => {
    setEditingPres(null);
    setPresNombre('');
    setPresFactor('');
    setPresPrecio('');
    setPresBarcode('');
    setPresFormError('');
  };

  const guardarPresentacion = async () => {
    if (!empresaId || !presModalProd) return;
    if (presNombre.trim().length < 2) {
      setPresFormError('El nombre de la presentación debe tener al menos 2 caracteres.');
      return;
    }

    const factor = parseDecimal(presFactor);
    if (!Number.isFinite(factor) || factor <= 0) {
      setPresFormError('El factor de conversión debe ser mayor a cero (ej: 12 o 0.5).');
      return;
    }

    const precioVenta = presPrecio.trim() === '' ? null : parseDecimal(presPrecio);
    if (precioVenta !== null && (!Number.isFinite(precioVenta) || precioVenta < 0)) {
      setPresFormError('El precio de venta debe ser mayor o igual a cero.');
      return;
    }

    setPresFormError('');
    setSavingPres(true);
    try {
      if (editingPres) {
        await actualizarPresentacion(empresaId, editingPres.id, {
          nombre: presNombre,
          factor_conversion: factor,
          precio_venta: precioVenta,
          codigo_barras: presBarcode || null,
        });
      } else {
        await crearPresentacion({
          empresaId,
          producto_id: presModalProd.id,
          nombre: presNombre,
          factor_conversion: factor,
          precio_venta: precioVenta,
          codigo_barras: presBarcode || null,
        });
      }
      resetFormPresentacion();
      await cargarDatos(true);
    } catch (e: unknown) {
      setPresFormError(
        e instanceof Error ? e.message : 'No se pudo guardar la presentación.'
      );
    } finally {
      setSavingPres(false);
    }
  };

  const toggleEstadoPresentacion = (pres: Presentacion) => {
    if (!empresaId) return;
    const nuevoEstado = !pres.activa;
    confirmAction({
      title: nuevoEstado ? 'Activar presentación' : 'Desactivar presentación',
      message: nuevoEstado
        ? `¿Activar "${pres.nombre}"?`
        : `¿Desactivar "${pres.nombre}"? No podrá seleccionarse en nuevos movimientos.`,
      confirmText: nuevoEstado ? 'Activar' : 'Desactivar',
      destructive: !nuevoEstado,
      onConfirm: async () => {
        try {
          await cambiarEstadoPresentacion(empresaId, pres.id, nuevoEstado);
          await cargarDatos(true);
        } catch (e: unknown) {
          notifyMessage(
            'Error',
            e instanceof Error ? e.message : 'No se pudo actualizar la presentación.'
          );
        }
      },
    });
  };

  // --- Handlers Categoría ---
  const abrirCrearCategoria = () => {
    setEditingCat(null);
    setCatNombre('');
    setCatDescripcion('');
    setCatFormError('');
    setCatModalVisible(true);
  };

  const abrirEditarCategoria = (cat: Categoria) => {
    setEditingCat(cat);
    setCatNombre(cat.nombre);
    setCatDescripcion(cat.descripcion || '');
    setCatFormError('');
    setCatModalVisible(true);
  };

  const guardarCategoria = async () => {
    if (!empresaId) return;
    if (catNombre.trim().length < 2) {
      setCatFormError('El nombre de la categoría debe tener al menos 2 caracteres.');
      return;
    }

    setCatFormError('');
    setSavingCat(true);
    try {
      if (editingCat) {
        await actualizarCategoria(empresaId, editingCat.id, {
          nombre: catNombre,
          descripcion: catDescripcion || null,
        });
      } else {
        await crearCategoria({
          empresaId,
          nombre: catNombre,
          descripcion: catDescripcion || null,
        });
      }
      setCatModalVisible(false);
      await cargarDatos(true);
    } catch (e: unknown) {
      setCatFormError(
        e instanceof Error ? e.message : 'No se pudo guardar la categoría.'
      );
    } finally {
      setSavingCat(false);
    }
  };

  const toggleEstadoCategoria = (cat: Categoria) => {
    if (!empresaId) return;
    const nuevoEstado = !cat.activa;
    confirmAction({
      title: nuevoEstado ? 'Activar categoría' : 'Desactivar categoría',
      message: nuevoEstado
        ? `¿Deseas activar nuevamente la categoría "${cat.nombre}"?`
        : `¿Deseas desactivar la categoría "${cat.nombre}"? Los productos ya asignados conservarán su referencia.`,
      confirmText: nuevoEstado ? 'Activar' : 'Desactivar',
      destructive: !nuevoEstado,
      onConfirm: async () => {
        try {
          await cambiarEstadoCategoria(empresaId, cat.id, nuevoEstado);
          await cargarDatos(true);
        } catch (e: unknown) {
          notifyMessage(
            'Error',
            e instanceof Error ? e.message : 'No se pudo actualizar la categoría.'
          );
        }
      },
    });
  };

  return (
    <View style={styles.screen}>
      {/* Selector superior Productos / Categorías */}
      <View style={styles.topBar}>
        <View style={styles.segmentContainer}>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'productos' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('productos')}
          >
            <Text
              style={[
                styles.segmentText,
                activeTab === 'productos' && styles.segmentTextActive,
              ]}
            >
              Productos ({totalProductos})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'categorias' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('categorias')}
          >
            <Text
              style={[
                styles.segmentText,
                activeTab === 'categorias' && styles.segmentTextActive,
              ]}
            >
              Categorías ({categorias.length})
            </Text>
          </TouchableOpacity>
        </View>

        {!isAdmin && (
          <View style={styles.readOnlyBanner}>
            <Ionicons name="lock-closed-outline" size={14} color={Colors.accent} />
            <Text style={styles.readOnlyText}>
              Modo solo lectura (Operador). Solo un administrador puede crear o editar catálogo.
            </Text>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : loadError ? (
        <View style={styles.centered}>
          <Text style={styles.errorBannerText}>{loadError}</Text>
          <Button
            title="Reintentar"
            onPress={() => cargarDatos()}
            style={styles.retryBtn}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => cargarDatos(true)}
              tintColor={Colors.primary}
            />
          }
        >
          {activeTab === 'productos' ? (
            <View style={styles.contentWrapper}>
              {isAdmin && (
                <View style={styles.topActionsRow}>
                  <View style={styles.topActionMain}>
                    <Button
                      title="+ Nuevo Producto"
                      onPress={abrirCrearProducto}
                    />
                  </View>
                  <TouchableOpacity
                    style={[
                      styles.exportBtn,
                      exportingCsv && styles.exportBtnDisabled,
                    ]}
                    onPress={handleExportarInventarioCsv}
                    disabled={exportingCsv}
                    activeOpacity={0.85}
                  >
                    {exportingCsv ? (
                      <ActivityIndicator size="small" color={Colors.primary} />
                    ) : (
                      <Ionicons name="download-outline" size={18} color={Colors.primary} />
                    )}
                    <Text style={styles.exportBtnText}>
                      {exportingCsv ? 'Exportando...' : 'Excel / CSV'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <Input
                placeholder="Buscar por nombre, SKU o código de barras..."
                value={busqueda}
                onChangeText={setBusqueda}
              />

              <View style={styles.paginationSummaryRow}>
                <Text style={styles.paginationSummaryText}>
                  Mostrando {productosFiltrados.length} de {totalProductos} artículo(s)
                </Text>
                {searchingProductos ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : null}
              </View>

              {/* Filtro por categoría */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.filterRow}
              >
                <TouchableOpacity
                  style={[
                    styles.chip,
                    filtroCategoriaId === 'ALL' && styles.chipActive,
                  ]}
                  onPress={() => setFiltroCategoriaId('ALL')}
                >
                  <Text
                    style={[
                      styles.chipText,
                      filtroCategoriaId === 'ALL' && styles.chipTextActive,
                    ]}
                  >
                    Todas
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.chip,
                    filtroCategoriaId === 'NONE' && styles.chipActive,
                  ]}
                  onPress={() => setFiltroCategoriaId('NONE')}
                >
                  <Text
                    style={[
                      styles.chipText,
                      filtroCategoriaId === 'NONE' && styles.chipTextActive,
                    ]}
                  >
                    Sin categoría
                  </Text>
                </TouchableOpacity>
                {categorias.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[
                      styles.chip,
                      filtroCategoriaId === c.id && styles.chipActive,
                    ]}
                    onPress={() => setFiltroCategoriaId(c.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        filtroCategoriaId === c.id && styles.chipTextActive,
                      ]}
                    >
                      {c.nombre}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {productosFiltrados.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="cube-outline" size={36} color={Colors.textMuted} />
                  <Text style={styles.emptyTitle}>Sin productos para mostrar</Text>
                  <Text style={styles.emptySubtitle}>
                    {productos.length === 0
                      ? 'Crea tu primer producto para empezar a controlar tu inventario.'
                      : 'No hay productos que coincidan con tu búsqueda o filtro.'}
                  </Text>
                </View>
              ) : (
                productosFiltrados.map((prod) => {
                  const thumbUrl = resolveMediaUrl(prod.imagen_url, { width: 200 });
                  return (
                    <View key={prod.id} style={styles.card}>
                      <View style={styles.cardHeader}>
                        {thumbUrl ? (
                          <ExpoImage
                            source={{ uri: thumbUrl }}
                            style={styles.productThumb}
                            contentFit="cover"
                            cachePolicy="memory-disk"
                            transition={150}
                          />
                        ) : (
                          <View style={styles.productThumbPlaceholder}>
                            <Ionicons name="cube-outline" size={20} color={Colors.textMuted} />
                          </View>
                        )}
                        <View style={styles.cardTitleWrap}>
                          <Text style={styles.cardTitle}>{prod.nombre}</Text>
                          <Text style={styles.cardMeta}>
                            {prod.sku ? `SKU: ${prod.sku} · ` : ''}
                            {prod.codigo_barras ? `Cód: ${prod.codigo_barras} · ` : ''}
                            {prod.categoria?.nombre || 'Sin categoría'} · {prod.unidad_medida}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.statusPill,
                            prod.activo ? styles.statusActive : styles.statusInactive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              prod.activo ? styles.statusActiveText : styles.statusInactiveText,
                            ]}
                          >
                            {prod.activo ? 'Activo' : 'Inactivo'}
                          </Text>
                        </View>
                      </View>

                      {prod.descripcion ? (
                        <Text style={styles.cardDescription}>{prod.descripcion}</Text>
                      ) : null}

                      <View style={styles.metricsRow}>
                        <View style={styles.metricBox}>
                          <Text style={styles.metricLabel}>Precio ({moneda})</Text>
                          <Text style={styles.metricValuePrimary}>
                            {prod.precio_base.toFixed(2)}
                          </Text>
                          {tasaVes && moneda !== 'VES' ? (
                            <Text style={styles.metricSub}>
                              ≈ {convertirMonto(prod.precio_base, tasaVes.tasa).toFixed(2)} Bs.
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.metricBox}>
                          <Text style={styles.metricLabel}>Costo ({moneda})</Text>
                          <Text style={styles.metricValue}>{prod.costo_base.toFixed(2)}</Text>
                        </View>
                        <View style={styles.metricBox}>
                          <Text style={styles.metricLabel}>Stock total</Text>
                          <Text style={styles.metricValue}>
                            {prod.stock_total} {prod.unidad_medida}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.cardActions}>
                        <TouchableOpacity
                          style={styles.actionChip}
                          onPress={() => abrirPresentacionesProducto(prod)}
                        >
                          <Ionicons name="layers-outline" size={16} color={Colors.primary} />
                          <Text style={styles.actionChipText}>
                            Presentaciones ({(presentacionesPorProducto[prod.id] || []).length})
                          </Text>
                        </TouchableOpacity>
                        {isAdmin && (
                          <>
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => abrirEditarProducto(prod)}
                            >
                              <Ionicons name="create-outline" size={16} color={Colors.primary} />
                              <Text style={styles.actionChipText}>Editar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => toggleEstadoProducto(prod)}
                            >
                              <Ionicons
                                name={prod.activo ? 'pause-circle-outline' : 'play-circle-outline'}
                                size={16}
                                color={Colors.accent}
                              />
                              <Text style={styles.actionChipTextWarn}>
                                {prod.activo ? 'Desactivar' : 'Activar'}
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => handleEliminarProducto(prod)}
                            >
                              <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                              <Text style={styles.actionChipTextDanger}>Eliminar</Text>
                            </TouchableOpacity>
                          </>
                        )}
                      </View>
                    </View>
                  );
                })
              )}

              {hasMoreProductos && (
                <View style={styles.loadMoreBox}>
                  <Button
                    title={
                      loadingMore
                        ? 'Cargando artículos...'
                        : `Cargar más (${productosFiltrados.length} / ${totalProductos})`
                    }
                    variant="outline"
                    onPress={handleCargarMasProductos}
                    loading={loadingMore}
                  />
                </View>
              )}
            </View>
          ) : (
            <View style={styles.contentWrapper}>
              {isAdmin && (
                <Button
                  title="+ Nueva Categoría"
                  onPress={abrirCrearCategoria}
                  style={styles.addBtn}
                />
              )}

              {categorias.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="pricetags-outline" size={36} color={Colors.textMuted} />
                  <Text style={styles.emptyTitle}>Sin categorías registradas</Text>
                  <Text style={styles.emptySubtitle}>
                    Organiza tu catálogo creando categorías como Alimentos, Bebidas o Ferretería.
                  </Text>
                </View>
              ) : (
                categorias.map((cat) => (
                  <View key={cat.id} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <View style={styles.cardTitleWrap}>
                        <Text style={styles.cardTitle}>{cat.nombre}</Text>
                        <Text style={styles.cardMeta}>
                          {conteoPorCategoria[cat.id] || 0} producto(s) asociado(s)
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusPill,
                          cat.activa ? styles.statusActive : styles.statusInactive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            cat.activa ? styles.statusActiveText : styles.statusInactiveText,
                          ]}
                        >
                          {cat.activa ? 'Activa' : 'Inactiva'}
                        </Text>
                      </View>
                    </View>

                    {cat.descripcion ? (
                      <Text style={styles.cardDescription}>{cat.descripcion}</Text>
                    ) : null}

                    {isAdmin && (
                      <View style={styles.cardActions}>
                        <TouchableOpacity
                          style={styles.actionChip}
                          onPress={() => abrirEditarCategoria(cat)}
                        >
                          <Ionicons name="create-outline" size={16} color={Colors.primary} />
                          <Text style={styles.actionChipText}>Editar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.actionChip}
                          onPress={() => toggleEstadoCategoria(cat)}
                        >
                          <Ionicons
                            name={cat.activa ? 'pause-circle-outline' : 'play-circle-outline'}
                            size={16}
                            color={Colors.secondaryLight}
                          />
                          <Text style={styles.actionChipTextWarn}>
                            {cat.activa ? 'Desactivar' : 'Activar'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* Modal Crear / Editar Producto */}
      <Modal
        visible={prodModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setProdModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingProd ? 'Editar Producto' : 'Nuevo Producto'}
              </Text>
              <TouchableOpacity onPress={() => setProdModalVisible(false)}>
                <Ionicons name="close" size={24} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              <Input
                label="Nombre del producto *"
                placeholder="Ej: Harina de Maíz Precocida 1Kg"
                value={prodNombre}
                onChangeText={setProdNombre}
              />

              <Input
                label="SKU / Código (opcional)"
                placeholder="Ej: HAR-001"
                value={prodSku}
                onChangeText={setProdSku}
                autoCapitalize="characters"
              />

              {permiteEscaner ? (
                <View style={styles.barcodeRow}>
                  <View style={styles.barcodeInputWrap}>
                    <Input
                      label="Código de barras (opcional)"
                      placeholder="Escanea o escribe EAN / UPC"
                      value={prodCodigoBarras}
                      onChangeText={setProdCodigoBarras}
                      autoCapitalize="characters"
                    />
                  </View>
                  <TouchableOpacity
                    style={styles.scanInlineBtn}
                    onPress={() => setScannerTarget('producto')}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="barcode-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.scanInlineBtnText}>Escanear</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.scanLockedCard}
                  activeOpacity={0.85}
                  onPress={() => {
                    confirmAction({
                      title: 'Escáner no disponible',
                      message:
                        'Tu plan actual no tiene activo el escáner de código de barras con cámara o tu suscripción venció. ¿Deseas ver los planes disponibles?',
                      confirmText: 'Ver planes',
                      cancelText: 'Ahora no',
                      onConfirm: () => {
                        setProdModalVisible(false);
                        router.push('/planes');
                      },
                    });
                  }}
                >
                  <Ionicons name="lock-closed-outline" size={16} color={Colors.accent} />
                  <Text style={styles.scanLockedText}>
                    Activa o renueva tu plan para usar el escáner de código de barras
                  </Text>
                </TouchableOpacity>
              )}

              <Text style={styles.fieldLabel}>Categoría</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.modalChipsRow}
              >
                <TouchableOpacity
                  style={[styles.chip, prodCategoriaId === null && styles.chipActive]}
                  onPress={() => setProdCategoriaId(null)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      prodCategoriaId === null && styles.chipTextActive,
                    ]}
                  >
                    Sin categoría
                  </Text>
                </TouchableOpacity>
                {categoriasActivas.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.chip, prodCategoriaId === c.id && styles.chipActive]}
                    onPress={() => setProdCategoriaId(c.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        prodCategoriaId === c.id && styles.chipTextActive,
                      ]}
                    >
                      {c.nombre}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>Unidad de medida base *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.modalChipsRow}
              >
                {UNIDADES_RAPIDAS.map((u) => (
                  <TouchableOpacity
                    key={u}
                    style={[
                      styles.chip,
                      prodUnidad.toUpperCase() === u && styles.chipActive,
                    ]}
                    onPress={() => setProdUnidad(u)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        prodUnidad.toUpperCase() === u && styles.chipTextActive,
                      ]}
                    >
                      {u}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Input
                placeholder="UND, KG, LT..."
                value={prodUnidad}
                onChangeText={setProdUnidad}
                autoCapitalize="characters"
              />

              <View style={styles.twoColRow}>
                <View style={styles.halfCol}>
                  <Input
                    label={`Precio base (${moneda}) *`}
                    placeholder="0.00"
                    value={prodPrecio}
                    onChangeText={setProdPrecio}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={styles.halfCol}>
                  <Input
                    label={`Costo base (${moneda}) *`}
                    placeholder="0.00"
                    value={prodCosto}
                    onChangeText={setProdCosto}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>

              <Input
                label="Descripción (opcional)"
                placeholder="Detalle breve del producto"
                value={prodDescripcion}
                onChangeText={setProdDescripcion}
                multiline
                numberOfLines={2}
              />

              {isAdmin ? (
                <View style={styles.photoUploadBox}>
                  <Text style={styles.fieldLabel}>Foto del producto (WebP ligero)</Text>
                  <View style={styles.photoRow}>
                    {pendingPhotoPreviewUri || resolveMediaUrl(prodImagenUrl, { width: 400 }) ? (
                      <ExpoImage
                        source={{
                          uri:
                            pendingPhotoPreviewUri ||
                            (resolveMediaUrl(prodImagenUrl, { width: 400 }) as string),
                        }}
                        style={styles.photoPreview}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={150}
                      />
                    ) : (
                      <View style={styles.photoPlaceholder}>
                        <Ionicons name="camera-outline" size={24} color={Colors.textMuted} />
                      </View>
                    )}
                    <View style={styles.photoActions}>
                      <Text style={styles.photoHint}>
                        Toma una foto o elige de tu galería; se comprime automáticamente para tu
                        catálogo.
                      </Text>
                      <View style={styles.photoButtonsRow}>
                        <TouchableOpacity
                          style={styles.photoActionBtn}
                          disabled={uploadingPhoto || savingProd}
                          onPress={() => {
                            void handleSeleccionarFotoProducto('camara');
                          }}
                        >
                          <Ionicons name="camera-outline" size={16} color={Colors.primary} />
                          <Text style={styles.photoActionBtnText}>Tomar foto</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.photoActionBtn}
                          disabled={uploadingPhoto || savingProd}
                          onPress={() => {
                            void handleSeleccionarFotoProducto('galeria');
                          }}
                        >
                          <Ionicons name="images-outline" size={16} color={Colors.primary} />
                          <Text style={styles.photoActionBtnText}>Galería</Text>
                        </TouchableOpacity>
                      </View>
                      {uploadingPhoto ? (
                        <Text style={styles.photoUploadingText}>Subiendo y comprimiendo foto...</Text>
                      ) : pendingPhotoPreviewUri && !editingProd ? (
                        <TouchableOpacity
                          onPress={() => {
                            setPendingPhotoBase64(null);
                            setPendingPhotoPreviewUri(null);
                          }}
                        >
                          <Text style={styles.photoRemoveText}>Quitar foto seleccionada</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                </View>
              ) : null}

              {prodFormError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{prodFormError}</Text>
                </View>
              ) : null}

              <Button
                title={editingProd ? 'Guardar cambios' : 'Crear producto'}
                onPress={guardarProducto}
                loading={savingProd}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Presentaciones del Producto */}
      <Modal
        visible={presModalProd !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setPresModalProd(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.cardTitleWrap}>
                <Text style={styles.modalTitle}>Presentaciones</Text>
                <Text style={styles.cardMeta}>
                  {presModalProd?.nombre} · Unidad base: {presModalProd?.unidad_medida}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPresModalProd(null)}>
                <Ionicons name="close" size={24} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              {presModalProd &&
                (presentacionesPorProducto[presModalProd.id] || []).length === 0 ? (
                <Text style={styles.presEmptyText}>
                  Aún no hay presentaciones configuradas (ej. Bulto x 12 = 12{' '}
                  {presModalProd.unidad_medida}).
                </Text>
              ) : (
                (presModalProd ? presentacionesPorProducto[presModalProd.id] || [] : []).map(
                  (pres) => {
                    const precioCalc =
                      pres.precio_venta !== null && pres.precio_venta !== undefined
                        ? pres.precio_venta
                        : (presModalProd?.precio_base || 0) * pres.factor_conversion;
                    return (
                      <View key={pres.id} style={styles.presRowCard}>
                        <View style={styles.cardHeader}>
                          <View style={styles.cardTitleWrap}>
                            <Text style={styles.presRowTitle}>{pres.nombre}</Text>
                            <Text style={styles.cardMeta}>
                              1 {pres.nombre} = {pres.factor_conversion}{' '}
                              {presModalProd?.unidad_medida} · {precioCalc.toFixed(2)} {moneda}
                              {tasaVes && moneda !== 'VES'
                                ? ` (≈ ${convertirMonto(precioCalc, tasaVes.tasa).toFixed(2)} Bs.)`
                                : ''}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.statusPill,
                              pres.activa ? styles.statusActive : styles.statusInactive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusPillText,
                                pres.activa
                                  ? styles.statusActiveText
                                  : styles.statusInactiveText,
                              ]}
                            >
                              {pres.activa ? 'Activa' : 'Inactiva'}
                            </Text>
                          </View>
                        </View>
                        {isAdmin && (
                          <View style={styles.presActionsRow}>
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => cargarEdicionPresentacion(pres)}
                            >
                              <Ionicons name="create-outline" size={14} color={Colors.primary} />
                              <Text style={styles.actionChipText}>Editar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => toggleEstadoPresentacion(pres)}
                            >
                              <Ionicons
                                name={pres.activa ? 'pause-circle-outline' : 'play-circle-outline'}
                                size={14}
                                color={Colors.accent}
                              />
                              <Text style={styles.actionChipTextWarn}>
                                {pres.activa ? 'Desactivar' : 'Activar'}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    );
                  }
                )
              )}

              {isAdmin && presModalProd && (
                <View style={styles.presFormBox}>
                  <Text style={styles.fieldLabel}>
                    {editingPres ? `Editar "${editingPres.nombre}"` : 'Agregar nueva presentación'}
                  </Text>
                  <Input
                    label="Nombre *"
                    placeholder="Ej: Bulto x 12, Caja x 24, Medio Kilo"
                    value={presNombre}
                    onChangeText={setPresNombre}
                  />
                  <View style={styles.twoColRow}>
                    <View style={styles.halfCol}>
                      <Input
                        label={`Equivale en ${presModalProd.unidad_medida} *`}
                        placeholder="Ej: 12"
                        value={presFactor}
                        onChangeText={setPresFactor}
                        keyboardType="decimal-pad"
                      />
                    </View>
                    <View style={styles.halfCol}>
                      <Input
                        label={`Precio (${moneda}, opc.)`}
                        placeholder="Auto si vacío"
                        value={presPrecio}
                        onChangeText={setPresPrecio}
                        keyboardType="decimal-pad"
                      />
                    </View>
                  </View>
                  <View style={styles.barcodeRow}>
                    <View style={styles.barcodeInputWrap}>
                      <Input
                        label="Código de barras (opcional)"
                        placeholder="EAN / UPC"
                        value={presBarcode}
                        onChangeText={setPresBarcode}
                      />
                    </View>
                    {permiteEscaner && (
                      <TouchableOpacity
                        style={styles.scanInlineBtn}
                        onPress={() => setScannerTarget('presentacion')}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="barcode-outline" size={20} color="#FFFFFF" />
                        <Text style={styles.scanInlineBtnText}>Escanear</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {presFormError ? (
                    <View style={styles.errorBox}>
                      <Text style={styles.errorText}>{presFormError}</Text>
                    </View>
                  ) : null}
                  <Button
                    title={editingPres ? 'Guardar presentación' : 'Agregar presentación'}
                    onPress={guardarPresentacion}
                    loading={savingPres}
                  />
                  {editingPres && (
                    <Button
                      title="Cancelar edición"
                      variant="outline"
                      onPress={resetFormPresentacion}
                      style={styles.cancelEditBtn}
                    />
                  )}
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Crear / Editar Categoría */}
      <Modal
        visible={catModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCatModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingCat ? 'Editar Categoría' : 'Nueva Categoría'}
              </Text>
              <TouchableOpacity onPress={() => setCatModalVisible(false)}>
                <Ionicons name="close" size={24} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              <Input
                label="Nombre de la categoría *"
                placeholder="Ej: Alimentos, Bebidas, Limpieza"
                value={catNombre}
                onChangeText={setCatNombre}
              />

              <Input
                label="Descripción (opcional)"
                placeholder="Breve descripción de la categoría"
                value={catDescripcion}
                onChangeText={setCatDescripcion}
                multiline
                numberOfLines={2}
              />

              {catFormError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{catFormError}</Text>
                </View>
              ) : null}

              <Button
                title={editingCat ? 'Guardar cambios' : 'Crear categoría'}
                onPress={guardarCategoria}
                loading={savingCat}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BarcodeScannerModal
        visible={scannerTarget !== null}
        mode="single"
        title="Escanear código de barras"
        subtitle="Apunta al código de barras del empaque para registrarlo automáticamente."
        onClose={() => setScannerTarget(null)}
        onScanned={(code) => {
          if (scannerTarget === 'presentacion') {
            setPresBarcode(code.toUpperCase());
          } else {
            setProdCodigoBarras(code.toUpperCase());
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: Radius.md,
    padding: 4,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: Colors.primary,
  },
  segmentText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: Colors.onPrimary,
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    padding: 9,
    borderRadius: Radius.sm,
    backgroundColor: Colors.accentSoft,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  readOnlyText: {
    color: Colors.textPrimary,
    fontSize: 12,
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  contentWrapper: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorBannerText: {
    color: Colors.danger,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 14,
  },
  retryBtn: {
    maxWidth: 220,
  },
  addBtn: {
    marginBottom: 14,
  },
  topActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  topActionMain: {
    flex: 1,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  exportBtnDisabled: {
    opacity: 0.65,
  },
  exportBtnText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  paginationSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  paginationSummaryText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  loadMoreBox: {
    marginTop: 6,
    marginBottom: 12,
  },
  filterRow: {
    marginBottom: 14,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: Colors.onPrimary,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 8,
    ...Shadows.subtle,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 4,
  },
  emptySubtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  cardMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  cardDescription: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 8,
    lineHeight: 18,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  statusActive: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.secondary,
  },
  statusInactive: {
    backgroundColor: Colors.neutralSoft,
    borderColor: Colors.border,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusActiveText: {
    color: Colors.success,
  },
  statusInactiveText: {
    color: Colors.textSecondary,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  metricBox: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 10,
    borderRadius: Radius.sm,
  },
  metricLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
  },
  metricValuePrimary: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  metricSub: {
    color: Colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  metricValue: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  presEmptyText: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginBottom: 14,
    lineHeight: 19,
  },
  presRowCard: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  presRowTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  presActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  presFormBox: {
    marginTop: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  cancelEditBtn: {
    marginTop: 8,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  actionChipText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  actionChipTextWarn: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  actionChipTextDanger: {
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 20,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.modal,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  fieldLabel: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  modalChipsRow: {
    marginBottom: 14,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
  },
  errorBox: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: 14,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
  productThumb: {
    width: 52,
    height: 52,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  productThumbPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoUploadBox: {
    marginBottom: 14,
    padding: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  photoPreview: {
    width: 72,
    height: 72,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  photoPlaceholder: {
    width: 72,
    height: 72,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: {
    flex: 1,
    gap: 8,
  },
  photoHint: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 16,
  },
  photoButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  photoActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  photoUploadingText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },
  photoRemoveText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.danger,
  },
  barcodeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  barcodeInputWrap: {
    flex: 1,
  },
  scanInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    marginBottom: 14,
    paddingHorizontal: 14,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  scanInlineBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  scanLockedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  scanLockedText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
});
