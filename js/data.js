/**
 * Modelo de datos, 4 plantillas de negocio demo, historial de movimientos,
 * proveedores/WhatsApp, ubicaciones, almacenamiento localStorage y CSV Excel.
 */
(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    PRODUCTS: 'stockapp_demo_products_v3',
    SETTINGS: 'stockapp_demo_settings_v3'
  };

  const MOVEMENT_REASONS = ['Venta', 'Reposición', 'Rotura', 'Otro'];
  const EXPIRY_WARNING_DAYS = 15;

  function offsetDateIso(daysFromToday) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + daysFromToday);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return yyyy + '-' + mm + '-' + dd;
  }

  /**
   * Icono y paleta visual diferenciada por categoría cuando el producto no tiene foto.
   */
  const CATEGORY_VISUALS = {
    Herramientas: { icon: 'wrench', bg: '#eef2ff', color: '#4f46e5' },
    Consumibles: { icon: 'layers', bg: '#f1f5f9', color: '#475569' },
    Electricidad: { icon: 'zap', bg: '#fef3c7', color: '#b45309' },
    Otros: { icon: 'package', bg: '#f1f5f9', color: '#64748b' },

    Coloración: { icon: 'droplet', bg: '#fce7f3', color: '#be185d' },
    'Cuidado capilar': { icon: 'sparkles', bg: '#f3e8ff', color: '#7e22ce' },
    Estética: { icon: 'heart', bg: '#ffe4e6', color: '#e11d48' },
    Desechables: { icon: 'package', bg: '#ccfbf1', color: '#0f766e' },

    'Café y té': { icon: 'coffee', bg: '#fef3c7', color: '#92400e' },
    'Lácteos y bebidas': { icon: 'droplet', bg: '#e0f2fe', color: '#0369a1' },
    'Para llevar': { icon: 'shoppingBag', bg: '#d1fae5', color: '#047857' },
    Despensa: { icon: 'layers', bg: '#ffedd5', color: '#c2410c' },

    'Lubricantes y fluidos': { icon: 'droplet', bg: '#fef3c7', color: '#b45309' },
    Frenos: { icon: 'disc', bg: '#fee2e2', color: '#b91c1c' },
    'Iluminación y batería': { icon: 'zap', bg: '#fef9c3', color: '#a16207' },
    'Filtros y recambios': { icon: 'wrench', bg: '#dbeafe', color: '#1d4ed8' }
  };

  function getCategoryVisual(category) {
    if (category && CATEGORY_VISUALS[category]) {
      return CATEGORY_VISUALS[category];
    }
    return { icon: 'package', bg: '#eef2ff', color: '#4f46e5' };
  }

  function makeSeedMovements(list) {
    const now = Date.now();
    return (list || []).map((m, idx) => ({
      id: 'mov-seed-' + idx + '-' + Math.random().toString(36).slice(2, 6),
      timestamp: now - m.minutesAgo * 60000,
      delta: m.delta,
      stockResultante: m.stockResultante,
      motivo: m.motivo
    }));
  }

  /**
   * 4 plantillas completas para cambiar la demo en 1 clic.
   * Cada una incluye 11-12 productos realistas, ubicaciones, proveedores con teléfono
   * y al menos 1 agotado + 3-4 en stock bajo para mostrar alertas inmediatas.
   */
  const TEMPLATES = {
    ferreteria: {
      id: 'ferreteria',
      label: 'Ferretería',
      subtitle: 'Tornillería, herramientas y electricidad',
      icon: 'wrench',
      businessName: 'Ferretería Demo',
      categories: ['Herramientas', 'Consumibles', 'Electricidad', 'Otros'],
      products: [
        {
          id: 'fer-1',
          nombre: 'Cinta aislante negra 19mm × 20m',
          sku: 'ELE-014',
          categoria: 'Electricidad',
          ubicacion: 'Pasillo 3 - Estantería A',
          stock: 0,
          stockMinimo: 12,
          precioCoste: 1.4,
          proveedor: 'ElectroNorte S.L.',
          telefonoProveedor: '34600112233',
          notas: 'Alta rotación · Pedir en cajas de 20 rollos',
          seedMovs: [
            { minutesAgo: 95, delta: -4, stockResultante: 0, motivo: 'Venta' },
            { minutesAgo: 1560, delta: -6, stockResultante: 4, motivo: 'Venta' }
          ]
        },
        {
          id: 'fer-2',
          nombre: 'Bombilla LED E27 12W Luz Neutra',
          sku: 'ELE-031',
          categoria: 'Electricidad',
          ubicacion: 'Expositor entrada',
          stock: 5,
          stockMinimo: 15,
          precioCoste: 2.9,
          proveedor: 'ElectroNorte S.L.',
          telefonoProveedor: '34600112233',
          notas: '4000K · 1055 lm · Garantía 3 años',
          seedMovs: [
            { minutesAgo: 180, delta: -3, stockResultante: 5, motivo: 'Venta' }
          ]
        },
        {
          id: 'fer-3',
          nombre: 'Silicona neutra transparente 300ml',
          sku: 'CON-008',
          categoria: 'Consumibles',
          ubicacion: 'Pasillo 2 - Estantería B',
          stock: 2,
          stockMinimo: 6,
          precioCoste: 3.95,
          proveedor: 'Suministros Ibérica',
          telefonoProveedor: '34611223344',
          expiryOffsetDays: 9,
          notas: 'Caducidad 12 meses · Revisar lote al reponer',
          seedMovs: [
            { minutesAgo: 240, delta: -2, stockResultante: 2, motivo: 'Venta' },
            { minutesAgo: 2880, delta: 6, stockResultante: 4, motivo: 'Reposición' }
          ]
        },
        {
          id: 'fer-4',
          nombre: 'Discos de corte metal 115mm (Pack 5)',
          sku: 'CON-022',
          categoria: 'Consumibles',
          ubicacion: 'Mostrador trasero',
          stock: 3,
          stockMinimo: 8,
          precioCoste: 6.5,
          proveedor: 'Suministros Ibérica',
          telefonoProveedor: '34611223344',
          notas: 'Espesor 1,0 mm · Corte rápido acero inox',
          seedMovs: [
            { minutesAgo: 65, delta: -1, stockResultante: 3, motivo: 'Venta' }
          ]
        },
        {
          id: 'fer-5',
          nombre: 'Tornillos madera 4×40mm (Caja 200 uds)',
          sku: 'FER-001',
          categoria: 'Consumibles',
          ubicacion: 'Pasillo 1 - Tornillería',
          stock: 4,
          stockMinimo: 10,
          precioCoste: 4.85,
          proveedor: 'Fijaciones del Sur',
          telefonoProveedor: '34622334455',
          notas: 'Cabeza avellanada PZ2 · Caja azul',
          seedMovs: [
            { minutesAgo: 310, delta: -2, stockResultante: 4, motivo: 'Venta' }
          ]
        },
        {
          id: 'fer-6',
          nombre: 'Taladro percutor 18V sin escobillas',
          sku: 'HER-002',
          categoria: 'Herramientas',
          ubicacion: 'Vitrina principal',
          stock: 6,
          stockMinimo: 3,
          precioCoste: 64.0,
          proveedor: 'Herramientas ProMax',
          telefonoProveedor: '34633445566',
          notas: 'Incluye maletín y 2 baterías 2.0Ah',
          seedMovs: [
            { minutesAgo: 1440, delta: 4, stockResultante: 6, motivo: 'Reposición' }
          ]
        },
        {
          id: 'fer-7',
          nombre: 'Martillo de carpintero mango fibra',
          sku: 'HER-005',
          categoria: 'Herramientas',
          ubicacion: 'Panel herramientas manuales',
          stock: 9,
          stockMinimo: 4,
          precioCoste: 11.2,
          proveedor: 'Herramientas ProMax',
          telefonoProveedor: '34633445566',
          notas: 'Peso 450 g · Mango antideslizante'
        },
        {
          id: 'fer-8',
          nombre: 'Juego destornilladores precisión 6 pzs',
          sku: 'HER-012',
          categoria: 'Herramientas',
          ubicacion: 'Vitrina central',
          stock: 14,
          stockMinimo: 5,
          precioCoste: 14.5,
          proveedor: 'Herramientas ProMax',
          telefonoProveedor: '34633445566',
          notas: 'Punta imantada · Acero cromo-vanadio'
        },
        {
          id: 'fer-9',
          nombre: 'Flexómetro profesional 5m magnético',
          sku: 'HER-019',
          categoria: 'Herramientas',
          ubicacion: 'Gancho mostrador',
          stock: 11,
          stockMinimo: 5,
          precioCoste: 7.8,
          proveedor: 'Herramientas ProMax',
          telefonoProveedor: '34633445566',
          notas: 'Freno rápido y clip de cinturón'
        },
        {
          id: 'fer-10',
          nombre: 'Regleta 6 tomas con interruptor 1,5m',
          sku: 'ELE-007',
          categoria: 'Electricidad',
          ubicacion: 'Pasillo 3 - Estantería C',
          stock: 8,
          stockMinimo: 4,
          precioCoste: 8.9,
          proveedor: 'ElectroNorte S.L.',
          telefonoProveedor: '34600112233',
          notas: 'Protección infantil · Blanco mate'
        },
        {
          id: 'fer-11',
          nombre: 'Guantes de trabajo nitrilo Talla L',
          sku: 'OTR-003',
          categoria: 'Otros',
          ubicacion: 'Zona EPI - Fondo',
          stock: 22,
          stockMinimo: 10,
          precioCoste: 2.3,
          proveedor: 'Suministros Ibérica',
          telefonoProveedor: '34611223344',
          notas: 'Reposición mensual · Talla más vendida'
        },
        {
          id: 'fer-12',
          nombre: 'Tacos nylon Ø6mm con tornillo (50 uds)',
          sku: 'CON-035',
          categoria: 'Consumibles',
          ubicacion: 'Pasillo 1 - Fijaciones',
          stock: 18,
          stockMinimo: 8,
          precioCoste: 3.4,
          proveedor: 'Fijaciones del Sur',
          telefonoProveedor: '34622334455',
          notas: 'Blíster expositor listo para colgar'
        }
      ]
    },

    peluqueria: {
      id: 'peluqueria',
      label: 'Peluquería / Estética',
      subtitle: 'Tintes, champús, mascarillas y desechables',
      icon: 'scissors',
      businessName: 'Peluquería & Estética Demo',
      categories: ['Coloración', 'Cuidado capilar', 'Estética', 'Desechables'],
      products: [
        {
          id: 'pel-1',
          nombre: 'Tinte permanente Rubio Medio 7.0 (60ml)',
          sku: 'COL-007',
          categoria: 'Coloración',
          ubicacion: 'Mueble tintes - Fila 2',
          stock: 0,
          stockMinimo: 8,
          precioCoste: 4.6,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          expiryOffsetDays: 120,
          notas: 'Tono base muy demandado · Sin amoníaco',
          seedMovs: [
            { minutesAgo: 70, delta: -2, stockResultante: 0, motivo: 'Venta' },
            { minutesAgo: 1320, delta: -3, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'pel-2',
          nombre: 'Agua oxigenada crema 20 vol. (1000ml)',
          sku: 'COL-020',
          categoria: 'Coloración',
          ubicacion: 'Laboratorio color',
          stock: 2,
          stockMinimo: 6,
          precioCoste: 5.2,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          expiryOffsetDays: 6,
          notas: 'Uso diario en mezclas de coloración',
          seedMovs: [
            { minutesAgo: 210, delta: -1, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'pel-3',
          nombre: 'Toallas desechables Spunlace 40×80 (Pack 50)',
          sku: 'DES-010',
          categoria: 'Desechables',
          ubicacion: 'Almacén fondo - Balda 1',
          stock: 2,
          stockMinimo: 5,
          precioCoste: 7.4,
          proveedor: 'Higiene & Salón Express',
          telefonoProveedor: '34655667788',
          notas: 'Alta absorción · Color blanco',
          seedMovs: [
            { minutesAgo: 145, delta: -1, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'pel-4',
          nombre: 'Champú nutritivo sin sulfatos 1L',
          sku: 'CAP-011',
          categoria: 'Cuidado capilar',
          ubicacion: 'Zona lavacabezas',
          stock: 3,
          stockMinimo: 6,
          precioCoste: 11.8,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          notas: 'Con dosificador · Ideal tras keratina',
          seedMovs: [
            { minutesAgo: 320, delta: -1, stockResultante: 3, motivo: 'Venta' }
          ]
        },
        {
          id: 'pel-5',
          nombre: 'Guantes nitrilo negro sin polvo (Caja 100)',
          sku: 'DES-004',
          categoria: 'Desechables',
          ubicacion: 'Laboratorio color',
          stock: 4,
          stockMinimo: 6,
          precioCoste: 5.9,
          proveedor: 'Higiene & Salón Express',
          telefonoProveedor: '34655667788',
          notas: 'Talla M · Uso en tintes y decoloración'
        },
        {
          id: 'pel-6',
          nombre: 'Mascarilla reparadora queratina 500ml',
          sku: 'CAP-018',
          categoria: 'Cuidado capilar',
          ubicacion: 'Zona lavacabezas',
          stock: 9,
          stockMinimo: 4,
          precioCoste: 13.5,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          expiryOffsetDays: 12,
          notas: 'También se vende formato cliente en recepción',
          seedMovs: [
            { minutesAgo: 1500, delta: 6, stockResultante: 9, motivo: 'Reposición' }
          ]
        },
        {
          id: 'pel-7',
          nombre: 'Tinte permanente Castaño Oscuro 3.0 (60ml)',
          sku: 'COL-003',
          categoria: 'Coloración',
          ubicacion: 'Mueble tintes - Fila 1',
          stock: 11,
          stockMinimo: 5,
          precioCoste: 4.6,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          notas: 'Cobertura total de canas'
        },
        {
          id: 'pel-8',
          nombre: 'Cera tibia roll-on azuleno 100ml',
          sku: 'EST-005',
          categoria: 'Estética',
          ubicacion: 'Cabina estética 1',
          stock: 14,
          stockMinimo: 6,
          precioCoste: 1.95,
          proveedor: 'Estética Levante',
          telefonoProveedor: '34666778899',
          expiryOffsetDays: -3,
          notas: 'Pieles sensibles · Calentador estándar'
        },
        {
          id: 'pel-9',
          nombre: 'Sérum aceite de argán brillo 100ml',
          sku: 'CAP-025',
          categoria: 'Cuidado capilar',
          ubicacion: 'Expositor recepción',
          stock: 8,
          stockMinimo: 4,
          precioCoste: 9.4,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          notas: 'PVP recomendado cliente: 22,00 €'
        },
        {
          id: 'pel-10',
          nombre: 'Bandas depilatorias papel 100 uds',
          sku: 'EST-012',
          categoria: 'Estética',
          ubicacion: 'Cabina estética 1',
          stock: 10,
          stockMinimo: 4,
          precioCoste: 3.1,
          proveedor: 'Estética Levante',
          telefonoProveedor: '34666778899',
          notas: 'Tejido no tejido resistente'
        },
        {
          id: 'pel-11',
          nombre: 'Laca fijación flexible profesional 500ml',
          sku: 'CAP-030',
          categoria: 'Cuidado capilar',
          ubicacion: 'Tocador 1 y 2',
          stock: 7,
          stockMinimo: 3,
          precioCoste: 6.8,
          proveedor: 'Cosmética Pro Salón',
          telefonoProveedor: '34644556677',
          notas: 'Secado rápido sin residuos'
        }
      ]
    },

    cafeteria: {
      id: 'cafeteria',
      label: 'Cafetería / Bar',
      subtitle: 'Café, lácteos, vasos para llevar y despensa',
      icon: 'coffee',
      businessName: 'Cafetería & Bar Demo',
      categories: ['Café y té', 'Lácteos y bebidas', 'Para llevar', 'Despensa'],
      products: [
        {
          id: 'caf-1',
          nombre: 'Vasos para llevar 240ml kraft (Pack 50)',
          sku: 'LLE-001',
          categoria: 'Para llevar',
          ubicacion: 'Bajo mostrador - Derecha',
          stock: 0,
          stockMinimo: 6,
          precioCoste: 4.2,
          proveedor: 'Envases Hostelería Eco',
          telefonoProveedor: '34677889900',
          notas: 'Doble pared térmica · Compostables',
          seedMovs: [
            { minutesAgo: 50, delta: -2, stockResultante: 0, motivo: 'Venta' },
            { minutesAgo: 1200, delta: -3, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'caf-2',
          nombre: 'Tapas vaso café 80mm reciclables (Pack 100)',
          sku: 'LLE-002',
          categoria: 'Para llevar',
          ubicacion: 'Bajo mostrador - Derecha',
          stock: 2,
          stockMinimo: 5,
          precioCoste: 3.6,
          proveedor: 'Envases Hostelería Eco',
          telefonoProveedor: '34677889900',
          notas: 'Compatibles con vaso 240ml kraft',
          seedMovs: [
            { minutesAgo: 130, delta: -1, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'caf-3',
          nombre: 'Café en grano 100% Arábica tueste natural 1kg',
          sku: 'CAF-001',
          categoria: 'Café y té',
          ubicacion: 'Barra principal - Tolva',
          stock: 3,
          stockMinimo: 8,
          precioCoste: 16.9,
          proveedor: 'Tostadores Artesanos S.L.',
          telefonoProveedor: '34688990011',
          expiryOffsetDays: 95,
          notas: 'Entrega martes y viernes · Pedido mín. 6 kg',
          seedMovs: [
            { minutesAgo: 90, delta: -2, stockResultante: 3, motivo: 'Venta' },
            { minutesAgo: 2880, delta: 10, stockResultante: 5, motivo: 'Reposición' }
          ]
        },
        {
          id: 'caf-4',
          nombre: 'Bebida de avena Barista 1L (Brick)',
          sku: 'LAC-005',
          categoria: 'Lácteos y bebidas',
          ubicacion: 'Cámara fría - Balda 2',
          stock: 5,
          stockMinimo: 12,
          precioCoste: 1.55,
          proveedor: 'Distribuciones Lácteas Norte',
          telefonoProveedor: '34699001122',
          expiryOffsetDays: 11,
          notas: 'Espuma cremosa · Alta demanda desayunos',
          seedMovs: [
            { minutesAgo: 165, delta: -4, stockResultante: 5, motivo: 'Venta' }
          ]
        },
        {
          id: 'caf-5',
          nombre: 'Leche entera fresca profesional 1L',
          sku: 'LAC-001',
          categoria: 'Lácteos y bebidas',
          ubicacion: 'Cámara fría - Balda 1',
          stock: 28,
          stockMinimo: 18,
          precioCoste: 0.92,
          proveedor: 'Distribuciones Lácteas Norte',
          telefonoProveedor: '34699001122',
          expiryOffsetDays: 4,
          notas: 'Cajas de 12 bricks · Rotar FIFO',
          seedMovs: [
            { minutesAgo: 1100, delta: 24, stockResultante: 28, motivo: 'Reposición' }
          ]
        },
        {
          id: 'caf-6',
          nombre: 'Servilletas papel reciclado 20×20 (Pack 200)',
          sku: 'DES-009',
          categoria: 'Despensa',
          ubicacion: 'Almacén seco - Estantería A',
          stock: 4,
          stockMinimo: 6,
          precioCoste: 2.45,
          proveedor: 'Envases Hostelería Eco',
          telefonoProveedor: '34677889900',
          notas: 'Para barra y mesas de terraza'
        },
        {
          id: 'caf-7',
          nombre: 'Café descafeinado en grano 500g',
          sku: 'CAF-004',
          categoria: 'Café y té',
          ubicacion: 'Barra principal - Molino 2',
          stock: 7,
          stockMinimo: 4,
          precioCoste: 9.2,
          proveedor: 'Tostadores Artesanos S.L.',
          telefonoProveedor: '34688990011',
          notas: 'Proceso natural al agua'
        },
        {
          id: 'caf-8',
          nombre: 'Té Matcha ceremonial lata 100g',
          sku: 'CAF-012',
          categoria: 'Café y té',
          ubicacion: 'Estantería barra superior',
          stock: 6,
          stockMinimo: 3,
          precioCoste: 14.5,
          proveedor: 'Tostadores Artesanos S.L.',
          telefonoProveedor: '34688990011',
          notas: 'Conservar cerrado lejos de la luz'
        },
        {
          id: 'caf-9',
          nombre: 'Azúcar moreno en sobres (Caja 500 uds)',
          sku: 'DES-003',
          categoria: 'Despensa',
          ubicacion: 'Almacén seco - Estantería B',
          stock: 9,
          stockMinimo: 4,
          precioCoste: 6.4,
          proveedor: 'Distribuciones Lácteas Norte',
          telefonoProveedor: '34699001122',
          notas: 'Sobres de 5g'
        },
        {
          id: 'caf-10',
          nombre: 'Cacao puro en polvo 1kg',
          sku: 'DES-007',
          categoria: 'Despensa',
          ubicacion: 'Almacén seco - Estantería B',
          stock: 5,
          stockMinimo: 3,
          precioCoste: 7.8,
          proveedor: 'Tostadores Artesanos S.L.',
          telefonoProveedor: '34688990011',
          expiryOffsetDays: -2,
          notas: 'Para chocolate a la taza y moka'
        },
        {
          id: 'caf-11',
          nombre: 'Bolsas papel asa plana para llevar (Pack 50)',
          sku: 'LLE-008',
          categoria: 'Para llevar',
          ubicacion: 'Bajo mostrador - Izquierda',
          stock: 8,
          stockMinimo: 4,
          precioCoste: 4.9,
          proveedor: 'Envases Hostelería Eco',
          telefonoProveedor: '34677889900',
          notas: 'Tamaño desayuno / bollería'
        }
      ]
    },

    taller: {
      id: 'taller',
      label: 'Taller mecánico',
      subtitle: 'Filtros, pastillas de freno, bombillas y fluidos',
      icon: 'car',
      businessName: 'Taller Mecánico Demo',
      categories: ['Lubricantes y fluidos', 'Frenos', 'Iluminación y batería', 'Filtros y recambios'],
      products: [
        {
          id: 'tal-1',
          nombre: 'Bombilla halógena H7 12V 55W LongLife',
          sku: 'ILU-007',
          categoria: 'Iluminación y batería',
          ubicacion: 'Estantería C - Eléctrico',
          stock: 0,
          stockMinimo: 10,
          precioCoste: 3.2,
          proveedor: 'Recambios AutoSur',
          telefonoProveedor: '34612345678',
          notas: 'Cajas de 10 unidades · Muy solicitada en ITV',
          seedMovs: [
            { minutesAgo: 45, delta: -2, stockResultante: 0, motivo: 'Venta' },
            { minutesAgo: 1410, delta: -4, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'tal-2',
          nombre: 'Filtro de aceite roscado universal W712',
          sku: 'FIL-012',
          categoria: 'Filtros y recambios',
          ubicacion: 'Almacén recambios - Pasillo 1',
          stock: 3,
          stockMinimo: 10,
          precioCoste: 5.4,
          proveedor: 'Recambios AutoSur',
          telefonoProveedor: '34612345678',
          notas: 'Compatible grupo VAG / PSA',
          seedMovs: [
            { minutesAgo: 150, delta: -2, stockResultante: 3, motivo: 'Venta' }
          ]
        },
        {
          id: 'tal-3',
          nombre: 'Pastillas de freno delanteras (Juego 4)',
          sku: 'FRE-004',
          categoria: 'Frenos',
          ubicacion: 'Estantería B - Frenos',
          stock: 2,
          stockMinimo: 5,
          precioCoste: 24.5,
          proveedor: 'Frenos & Chasis Ibérica',
          telefonoProveedor: '34623456789',
          notas: 'Con testigo de desgaste · Homologación ECE R90',
          seedMovs: [
            { minutesAgo: 260, delta: -1, stockResultante: 2, motivo: 'Venta' }
          ]
        },
        {
          id: 'tal-4',
          nombre: 'Líquido refrigerante orgánico G12+ 5L',
          sku: 'LUB-015',
          categoria: 'Lubricantes y fluidos',
          ubicacion: 'Zona Fluidos - Palet 2',
          stock: 4,
          stockMinimo: 8,
          precioCoste: 8.9,
          proveedor: 'Lubricantes Hispania',
          telefonoProveedor: '34634567890',
          notas: 'Uso directo -30 °C · Color rosa',
          seedMovs: [
            { minutesAgo: 380, delta: -2, stockResultante: 4, motivo: 'Venta' }
          ]
        },
        {
          id: 'tal-5',
          nombre: 'Aceite motor sintético 5W-30 C3 (Garrafa 5L)',
          sku: 'LUB-001',
          categoria: 'Lubricantes y fluidos',
          ubicacion: 'Zona Fluidos - Palet 1',
          stock: 14,
          stockMinimo: 8,
          precioCoste: 28.5,
          proveedor: 'Lubricantes Hispania',
          telefonoProveedor: '34634567890',
          notas: 'Norma ACEA C3 / API SN',
          seedMovs: [
            { minutesAgo: 1620, delta: 12, stockResultante: 14, motivo: 'Reposición' }
          ]
        },
        {
          id: 'tal-6',
          nombre: 'Líquido de frenos DOT 4 (Bote 1L)',
          sku: 'FRE-009',
          categoria: 'Frenos',
          ubicacion: 'Estantería B - Frenos',
          stock: 9,
          stockMinimo: 5,
          precioCoste: 6.75,
          proveedor: 'Frenos & Chasis Ibérica',
          telefonoProveedor: '34623456789',
          expiryOffsetDays: 13,
          notas: 'Purgado cada 2 años recomendado'
        },
        {
          id: 'tal-7',
          nombre: 'Escobillas limpiaparabrisas 600mm (Par)',
          sku: 'FIL-028',
          categoria: 'Filtros y recambios',
          ubicacion: 'Mostrador recepción',
          stock: 11,
          stockMinimo: 5,
          precioCoste: 9.8,
          proveedor: 'Recambios AutoSur',
          telefonoProveedor: '34612345678',
          notas: 'Multi-adaptador incluido'
        },
        {
          id: 'tal-8',
          nombre: 'Batería coche 12V 70Ah Start-Stop AGM',
          sku: 'ILU-020',
          categoria: 'Iluminación y batería',
          ubicacion: 'Zona baterías - Suelo',
          stock: 5,
          stockMinimo: 3,
          precioCoste: 89.0,
          proveedor: 'Recambios AutoSur',
          telefonoProveedor: '34612345678',
          notas: 'Entregar batería usada para reciclaje'
        },
        {
          id: 'tal-9',
          nombre: 'Spray limpiador de frenos 500ml',
          sku: 'FRE-014',
          categoria: 'Frenos',
          ubicacion: 'Carro elevador 1 y 2',
          stock: 16,
          stockMinimo: 8,
          precioCoste: 2.6,
          proveedor: 'Lubricantes Hispania',
          telefonoProveedor: '34634567890',
          notas: 'Desengrasante rápido sin acetona'
        },
        {
          id: 'tal-10',
          nombre: 'Filtro de aire habitáculo carbón activo',
          sku: 'FIL-019',
          categoria: 'Filtros y recambios',
          ubicacion: 'Almacén recambios - Pasillo 2',
          stock: 8,
          stockMinimo: 4,
          precioCoste: 7.9,
          proveedor: 'Recambios AutoSur',
          telefonoProveedor: '34612345678',
          notas: 'Antipolen y antiolores'
        },
        {
          id: 'tal-11',
          nombre: 'Bujías encendido iridio (Pack 4)',
          sku: 'FIL-033',
          categoria: 'Filtros y recambios',
          ubicacion: 'Estantería C - Encendido',
          stock: 6,
          stockMinimo: 3,
          precioCoste: 22.0,
          proveedor: 'Recambios AutoSur',
          telefonoProveedor: '34612345678',
          notas: 'Larga duración 60.000 km'
        }
      ]
    }
  };

  const TEMPLATE_ORDER = ['ferreteria', 'peluqueria', 'cafeteria', 'taller'];
  const DEFAULT_TEMPLATE_ID = 'ferreteria';

  function getTemplate(templateId) {
    return TEMPLATES[templateId] || TEMPLATES[DEFAULT_TEMPLATE_ID];
  }

  function buildProductsFromTemplate(templateId) {
    const tpl = getTemplate(templateId);
    return tpl.products.map((p) => {
      const copy = Object.assign({}, p);
      copy.movimientos = makeSeedMovements(p.seedMovs);
      copy.imagen = copy.imagen || '';
      copy.fechaCaducidad =
        typeof p.expiryOffsetDays === 'number'
          ? offsetDateIso(p.expiryOffsetDays)
          : (p.fechaCaducidad || '');
      delete copy.seedMovs;
      delete copy.expiryOffsetDays;
      return copy;
    });
  }

  function buildDefaultSettings(templateId) {
    const tpl = getTemplate(templateId || DEFAULT_TEMPLATE_ID);
    return {
      businessName: tpl.businessName,
      activeTemplate: tpl.id,
      categories: tpl.categories.slice(),
      trackExpiry: true
    };
  }

  function normalizeProduct(p) {
    return Object.assign(
      {
        id: generateId(),
        nombre: '',
        sku: '',
        categoria: 'Otros',
        ubicacion: '',
        stock: 0,
        stockMinimo: 0,
        precioCoste: 0,
        proveedor: '',
        telefonoProveedor: '',
        fechaCaducidad: '',
        imagen: '',
        notas: '',
        movimientos: []
      },
      p,
      {
        movimientos: Array.isArray(p && p.movimientos) ? p.movimientos : []
      }
    );
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!raw) {
        const def = buildDefaultSettings(DEFAULT_TEMPLATE_ID);
        saveSettings(def);
        return def;
      }
      const parsed = JSON.parse(raw);
      const tpl = getTemplate(parsed && parsed.activeTemplate);
      return {
        businessName: (parsed && parsed.businessName) || tpl.businessName,
        activeTemplate: tpl.id,
        categories:
          Array.isArray(parsed && parsed.categories) && parsed.categories.length
            ? parsed.categories
            : tpl.categories.slice(),
        trackExpiry: parsed && typeof parsed.trackExpiry === 'boolean' ? parsed.trackExpiry : true
      };
    } catch (_) {
      return buildDefaultSettings(DEFAULT_TEMPLATE_ID);
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (_) {}
  }

  function loadProducts(activeTemplateId) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      if (!raw) {
        const seeded = buildProductsFromTemplate(activeTemplateId || DEFAULT_TEMPLATE_ID);
        saveProducts(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        const seeded = buildProductsFromTemplate(activeTemplateId || DEFAULT_TEMPLATE_ID);
        saveProducts(seeded);
        return seeded;
      }
      return parsed.map(normalizeProduct);
    } catch (_) {
      return buildProductsFromTemplate(activeTemplateId || DEFAULT_TEMPLATE_ID);
    }
  }

  function saveProducts(products) {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyTemplate(templateId) {
    const tpl = getTemplate(templateId);
    const products = buildProductsFromTemplate(tpl.id);
    const settings = buildDefaultSettings(tpl.id);
    saveProducts(products);
    saveSettings(settings);
    return { products, settings, template: tpl };
  }

  function resetCurrentTemplate(currentTemplateId) {
    return applyTemplate(currentTemplateId || DEFAULT_TEMPLATE_ID);
  }

  function getStockStatus(product) {
    const stock = Number(product.stock) || 0;
    const min = Number(product.stockMinimo) || 0;
    if (stock <= 0) {
      return { code: 'out', label: 'Agotado', badgeClass: 'badge-danger' };
    }
    if (stock <= min) {
      return { code: 'low', label: 'Stock bajo', badgeClass: 'badge-warning' };
    }
    return { code: 'ok', label: 'OK', badgeClass: 'badge-success' };
  }

  function parseIsoDateLocal(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') return null;
    const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function getExpiryStatus(fechaCaducidad) {
    const target = parseIsoDateLocal(fechaCaducidad);
    if (!target) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);

    if (diffDays < 0) {
      return {
        code: 'expired',
        days: diffDays,
        label: 'Caducado',
        detailLabel:
          Math.abs(diffDays) === 1
            ? 'Caducó ayer'
            : 'Caducó hace ' + Math.abs(diffDays) + ' días',
        badgeClass: 'badge-danger'
      };
    }
    if (diffDays <= EXPIRY_WARNING_DAYS) {
      return {
        code: 'soon',
        days: diffDays,
        label: diffDays === 0 ? 'Caduca hoy' : 'Caduca en ' + diffDays + (diffDays === 1 ? ' día' : ' días'),
        detailLabel:
          diffDays === 0
            ? 'Caduca hoy'
            : 'Caduca en ' + diffDays + (diffDays === 1 ? ' día' : ' días'),
        badgeClass: 'badge-warning'
      };
    }
    return {
      code: 'ok',
      days: diffDays,
      label: formatDateEs(fechaCaducidad),
      detailLabel: 'Vence el ' + formatDateEs(fechaCaducidad),
      badgeClass: 'badge-success'
    };
  }

  function getExpiringProducts(products) {
    return products
      .filter((p) => {
        const exp = getExpiryStatus(p.fechaCaducidad);
        return exp && (exp.code === 'expired' || exp.code === 'soon');
      })
      .sort((a, b) => {
        const ea = getExpiryStatus(a.fechaCaducidad);
        const eb = getExpiryStatus(b.fechaCaducidad);
        return (ea ? ea.days : 9999) - (eb ? eb.days : 9999);
      });
  }

  function formatDateEs(isoStr) {
    const d = parseIsoDateLocal(isoStr);
    if (!d) return isoStr || '';
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(d);
  }

  function getSuggestedOrderQty(product) {
    const stock = Math.max(0, Number(product.stock) || 0);
    const min = Math.max(1, Number(product.stockMinimo) || 1);
    const target = Math.max(min * 2, min + 4);
    return Math.max(1, target - stock);
  }

  function getAlertProducts(products) {
    return products
      .filter((p) => (Number(p.stock) || 0) <= (Number(p.stockMinimo) || 0))
      .sort((a, b) => {
        const aOut = a.stock <= 0 ? 0 : 1;
        const bOut = b.stock <= 0 ? 0 : 1;
        if (aOut !== bOut) return aOut - bOut;
        const ratioA = a.stockMinimo > 0 ? a.stock / a.stockMinimo : 0;
        const ratioB = b.stockMinimo > 0 ? b.stock / b.stockMinimo : 0;
        if (ratioA !== ratioB) return ratioA - ratioB;
        return (a.nombre || '').localeCompare(b.nombre || '', 'es');
      });
  }

  function groupAlertsBySupplier(alertProducts) {
    const map = new Map();
    alertProducts.forEach((p) => {
      const name = (p.proveedor || '').trim() || 'Sin proveedor asignado';
      const phone = sanitizePhone(p.telefonoProveedor);
      const key = name.toLowerCase() + '||' + phone;
      if (!map.has(key)) {
        map.set(key, {
          supplierName: name,
          phone,
          rawPhone: (p.telefonoProveedor || '').trim(),
          products: [],
          hasOut: false
        });
      }
      const group = map.get(key);
      group.products.push(p);
      if (p.stock <= 0) group.hasOut = true;
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.hasOut !== b.hasOut) return a.hasOut ? -1 : 1;
      if (a.supplierName === 'Sin proveedor asignado') return 1;
      if (b.supplierName === 'Sin proveedor asignado') return -1;
      return b.products.length - a.products.length;
    });
  }

  function sanitizePhone(phone) {
    return String(phone || '').replace(/[^\d]/g, '');
  }

  function formatPhoneDisplay(phone) {
    const digits = sanitizePhone(phone);
    if (!digits) return '';
    if (digits.startsWith('34') && digits.length === 11) {
      return '+34 ' + digits.slice(2, 5) + ' ' + digits.slice(5, 8) + ' ' + digits.slice(8);
    }
    return '+' + digits;
  }

  function buildWhatsAppUrl(phone, supplierName, businessName, products) {
    const cleanPhone = sanitizePhone(phone);
    if (!cleanPhone) return '';
    const saludo = supplierName && supplierName !== 'Sin proveedor asignado'
      ? 'Hola ' + supplierName + ','
      : 'Hola,';
    const lines = [
      saludo + ' te paso pedido de reposición para ' + (businessName || 'nuestro negocio') + ':'
    ];
    products.forEach((p) => {
      const qty = getSuggestedOrderQty(p);
      const skuPart = p.sku ? ' [' + p.sku + ']' : '';
      lines.push('- ' + p.nombre + skuPart + ' (pedir ' + qty + ' uds)');
    });
    lines.push('¡Muchas gracias!');
    return 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  function formatEuro(amount) {
    const value = Number(amount) || 0;
    try {
      const formatted = new Intl.NumberFormat('es-ES', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        useGrouping: 'always'
      }).format(value);
      // Fallback para navegadores que omiten el punto de miles en 4 dígitos (1000-9999) en es-ES
      if (Math.abs(value) >= 1000 && !/\d\.\d{3}/.test(formatted)) {
        return formatted.replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1.');
      }
      return formatted;
    } catch (_) {
      const fixed = value.toFixed(2).replace('.', ',');
      return fixed.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €';
    }
  }

  function formatMovementTime(timestamp) {
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const timeStr = new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(d);

    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startToday - startTarget) / 86400000);

    if (diffDays === 0) return 'Hoy, ' + timeStr;
    if (diffDays === 1) return 'Ayer, ' + timeStr;

    const dateStr = new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short'
    }).format(d);
    return dateStr + ', ' + timeStr;
  }

  function formatOrderListText(alertProducts, businessName) {
    const today = new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date());

    const groups = groupAlertsBySupplier(alertProducts);
    const lines = [
      'Pedido de reposición — ' + (businessName || 'StockApp') + ' (' + today + '):'
    ];

    groups.forEach((g) => {
      lines.push('');
      lines.push('▸ ' + g.supplierName + (g.phone ? ' (' + formatPhoneDisplay(g.phone) + ')' : ''));
      g.products.forEach((p) => {
        const qty = getSuggestedOrderQty(p);
        const estado = p.stock <= 0 ? 'agotado' : 'quedan ' + p.stock;
        const skuTag = p.sku ? ' [' + p.sku + ']' : '';
        lines.push('- ' + p.nombre + skuTag + ' (pedir ' + qty + ' uds · ' + estado + ')');
      });
    });

    return lines.join('\n');
  }

  function escapeCsvCell(value) {
    const str = String(value == null ? '' : value);
    if (/[";\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildInventoryCsv(products) {
    const headers = [
      'SKU',
      'Producto',
      'Categoría',
      'Ubicación',
      'Stock actual',
      'Stock mínimo',
      'Estado',
      'Precio coste (€)',
      'Valor en stock (€)',
      'Fecha de caducidad',
      'Proveedor',
      'Teléfono',
      'Notas'
    ];

    const rows = products.map((p) => {
      const status = getStockStatus(p).label;
      const cost = (Number(p.precioCoste) || 0).toFixed(2).replace('.', ',');
      const total = ((Number(p.stock) || 0) * (Number(p.precioCoste) || 0))
        .toFixed(2)
        .replace('.', ',');
      return [
        p.sku || '',
        p.nombre || '',
        p.categoria || 'Otros',
        p.ubicacion || '',
        p.stock,
        p.stockMinimo,
        status,
        cost,
        total,
        p.fechaCaducidad || '',
        p.proveedor || '',
        p.telefonoProveedor || '',
        p.notas || ''
      ]
        .map(escapeCsvCell)
        .join(';');
    });

    return '\uFEFF' + [headers.map(escapeCsvCell).join(';')].concat(rows).join('\r\n');
  }

  function generateId(prefix) {
    return (prefix || 'prod') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  /* ========================================================================
     Importador inteligente de archivos CSV / Excel
     ======================================================================== */

  function normalizeHeader(str) {
    return String(str || '')
      .replace(/^\uFEFF/, '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function detectCsvDelimiter(text) {
    const firstLine = (text.split(/\r\n|\n|\r/).find((l) => l.trim().length > 0) || '');
    let inQuotes = false;
    const counts = { ';': 0, ',': 0, '\t': 0 };
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && counts[ch] !== undefined) {
        counts[ch]++;
      }
    }
    if (counts[';'] >= counts[','] && counts[';'] >= counts['\t'] && counts[';'] > 0) return ';';
    if (counts['\t'] > counts[','] && counts['\t'] > 0) return '\t';
    return ',';
  }

  function parseCsvRows(text, delimiter) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const clean = String(text || '').replace(/^\uFEFF/, '');

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field.trim());
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field.trim());
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field.trim());
      rows.push(row);
    }

    return rows.filter((r) => r.some((cell) => cell !== ''));
  }

  function parseLocaleNumber(raw, fallback) {
    if (raw == null || raw === '') return fallback;
    let s = String(raw)
      .replace(/[€$£\s]/g, '')
      .replace(/eur|uds|ud|unid|unidades|pcs/gi, '')
      .trim();
    if (!s) return fallback;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma !== -1 && lastDot !== -1) {
      if (lastComma > lastDot) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (lastComma !== -1) {
      s = s.replace(',', '.');
    }

    const num = parseFloat(s);
    return Number.isFinite(num) ? Math.max(0, num) : fallback;
  }

  function detectColumnMap(headers) {
    const norm = headers.map(normalizeHeader);
    const map = {};

    const rules = [
      {
        field: 'sku',
        exact: ['sku', 'codigo', 'cod', 'ref', 'referencia', 'ean', 'codigo barras', 'barcode', 'id'],
        includes: ['sku', 'codigo', 'referencia', 'barcode', 'ean']
      },
      {
        field: 'nombre',
        exact: ['producto', 'nombre', 'nombre producto', 'articulo', 'descripcion', 'item', 'product', 'name', 'titulo'],
        includes: ['producto', 'nombre', 'articul', 'descrip', 'name', 'item']
      },
      {
        field: 'categoria',
        exact: ['categoria', 'familia', 'seccion', 'tipo', 'grupo', 'departamento', 'category'],
        includes: ['categ', 'famil', 'secci', 'depart', 'grupo']
      },
      {
        field: 'ubicacion',
        exact: ['ubicacion', 'pasillo', 'estanteria', 'almacen', 'zona', 'lugar', 'location', 'localizacion'],
        includes: ['ubicac', 'pasillo', 'estanter', 'almacen', 'locat', 'zona']
      },
      {
        field: 'stockMinimo',
        exact: ['stock minimo', 'minimo', 'min', 'alerta', 'stock min', 'min stock', 'punto pedido'],
        includes: ['minim', 'min stock', 'stock min', 'alerta', 'reposic']
      },
      {
        field: 'stock',
        exact: ['stock actual', 'stock', 'cantidad', 'unidades', 'existencias', 'uds', 'qty', 'quantity', 'disponible'],
        includes: ['stock', 'cantid', 'unidad', 'existen', 'qty', 'disponib']
      },
      {
        field: 'precioCoste',
        exact: ['precio coste', 'precio de coste', 'coste', 'costo', 'precio', 'pvp', 'precio unitario', 'price', 'cost', 'tarifa'],
        includes: ['coste', 'costo', 'precio', 'price', 'cost', 'tarifa', 'pvp']
      },
      {
        field: 'proveedor',
        exact: ['proveedor', 'distribuidor', 'fabricante', 'marca', 'supplier', 'vendor'],
        includes: ['proveed', 'distrib', 'fabric', 'suppl', 'vendor']
      },
      {
        field: 'telefonoProveedor',
        exact: ['telefono', 'tel', 'tlf', 'movil', 'whatsapp', 'telefono proveedor', 'phone', 'contacto'],
        includes: ['telef', 'whatsapp', 'movil', 'phone', 'tlf']
      },
      {
        field: 'fechaCaducidad',
        exact: ['fecha de caducidad', 'fecha caducidad', 'caducidad', 'vencimiento', 'expiry', 'expiration'],
        includes: ['caduc', 'vencim', 'expir']
      },
      {
        field: 'notas',
        exact: ['notas', 'nota', 'observaciones', 'comentarios', 'detalle', 'notes'],
        includes: ['nota', 'observ', 'coment', 'detall']
      }
    ];

    const usedCols = new Set();

    // Primera pasada: coincidencias exactas
    rules.forEach((rule) => {
      for (let i = 0; i < norm.length; i++) {
        if (usedCols.has(i)) continue;
        if (rule.exact.includes(norm[i])) {
          map[rule.field] = i;
          usedCols.add(i);
          break;
        }
      }
    });

    // Segunda pasada: coincidencias parciales (evitando confundir "valor en stock" con stock o precio)
    rules.forEach((rule) => {
      if (map[rule.field] !== undefined) return;
      for (let i = 0; i < norm.length; i++) {
        if (usedCols.has(i)) continue;
        const h = norm[i];
        if (h.includes('valor') && (rule.field === 'stock' || rule.field === 'precioCoste')) continue;
        if (rule.includes.some((kw) => h.includes(kw))) {
          map[rule.field] = i;
          usedCols.add(i);
          break;
        }
      }
    });

    return map;
  }

  function normalizeCsvDate(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      return dmy[3] + '-' + dmy[2].padStart(2, '0') + '-' + dmy[1].padStart(2, '0');
    }
    return '';
  }

  function parseAndAdaptCsv(text) {
    const delimiter = detectCsvDelimiter(text);
    const rows = parseCsvRows(text, delimiter);
    if (!rows.length) {
      return { error: 'El archivo CSV está vacío.' };
    }

    let colMap = detectColumnMap(rows[0]);
    const matchedFields = Object.keys(colMap);
    let dataRows = rows.slice(1);
    let hasHeader = matchedFields.length > 0;

    // Si no se detectó ninguna cabecera reconocible, tratar todas las filas como datos
    if (!hasHeader) {
      dataRows = rows;
      colMap = { nombre: 0 };
      if (rows[0].length >= 2) colMap.stock = 1;
      if (rows[0].length >= 3) colMap.precioCoste = 2;
      if (rows[0].length >= 4) colMap.categoria = 3;
    } else if (colMap.nombre === undefined) {
      // Buscar primera columna libre para el nombre del producto
      const used = new Set(Object.values(colMap));
      for (let i = 0; i < rows[0].length; i++) {
        if (!used.has(i)) {
          colMap.nombre = i;
          break;
        }
      }
      if (colMap.nombre === undefined && colMap.sku !== undefined) {
        colMap.nombre = colMap.sku;
      }
    }

    const now = Date.now();
    const products = [];
    const categoriesSet = new Set();
    let skipped = 0;

    dataRows.forEach((r, idx) => {
      const getVal = (field) => {
        const i = colMap[field];
        return i !== undefined && r[i] != null ? String(r[i]).trim() : '';
      };

      const nombre = getVal('nombre') || getVal('sku');
      if (!nombre) {
        skipped++;
        return;
      }

      const rawSku = getVal('sku');
      const sku = rawSku
        ? rawSku.toUpperCase()
        : 'IMP-' + String(idx + 1).padStart(3, '0');

      const categoria = getVal('categoria') || 'General';
      categoriesSet.add(categoria);

      const stockVal = Math.round(parseLocaleNumber(getVal('stock'), 0));
      const hasMinCol = colMap.stockMinimo !== undefined && getVal('stockMinimo') !== '';
      const minVal = hasMinCol
        ? Math.round(parseLocaleNumber(getVal('stockMinimo'), 5))
        : 5;
      const precioVal = Math.round(parseLocaleNumber(getVal('precioCoste'), 0) * 100) / 100;

      const product = {
        id: generateId('csv') + '-' + idx,
        nombre: nombre.slice(0, 80),
        sku: sku.slice(0, 24),
        categoria: categoria.slice(0, 40),
        ubicacion: getVal('ubicacion').slice(0, 60),
        stock: stockVal,
        stockMinimo: minVal,
        precioCoste: precioVal,
        proveedor: getVal('proveedor').slice(0, 60),
        telefonoProveedor: sanitizePhone(getVal('telefonoProveedor')),
        fechaCaducidad: normalizeCsvDate(getVal('fechaCaducidad')),
        imagen: '',
        notas: getVal('notas').slice(0, 220),
        movimientos: [
          {
            id: generateId('mov') + '-' + idx,
            timestamp: now,
            delta: stockVal,
            stockResultante: stockVal,
            motivo: 'Importación CSV'
          }
        ]
      };

      products.push(product);
    });

    if (!products.length) {
      return {
        error: 'No se encontraron filas de productos válidas en el archivo CSV.'
      };
    }

    return {
      products,
      categories: Array.from(categoriesSet),
      delimiter,
      matchedFields: Object.keys(colMap),
      skipped,
      hasHeader
    };
  }

  function decodeCsvArrayBuffer(buffer) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (_) {
      try {
        return new TextDecoder('windows-1252').decode(buffer);
      } catch (__) {
        return new TextDecoder('utf-8').decode(buffer);
      }
    }
  }

  global.StockData = {
    TEMPLATES,
    TEMPLATE_ORDER,
    DEFAULT_TEMPLATE_ID,
    MOVEMENT_REASONS,
    getTemplate,
    getCategoryVisual,
    loadSettings,
    saveSettings,
    loadProducts,
    saveProducts,
    applyTemplate,
    resetCurrentTemplate,
    getStockStatus,
    getExpiryStatus,
    getExpiringProducts,
    formatDateEs,
    getSuggestedOrderQty,
    getAlertProducts,
    groupAlertsBySupplier,
    sanitizePhone,
    formatPhoneDisplay,
    buildWhatsAppUrl,
    formatEuro,
    formatMovementTime,
    formatOrderListText,
    buildInventoryCsv,
    parseAndAdaptCsv,
    decodeCsvArrayBuffer,
    generateId
  };
})(window);
