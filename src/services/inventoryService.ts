/**
 * StockApp — Capa de servicios de inventario desacoplada (TypeScript / Vite-ready)
 *
 * Por defecto usa localStorage para demo instantánea sin backend.
 * Para activar sincronización multi-dispositivo con Supabase, define:
 *   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
 *   VITE_SUPABASE_ANON_KEY=tu-clave-anon
 */

export interface Movement {
  id: string;
  timestamp: number;
  delta: number;
  stockResultante: number;
  motivo: string;
  quick?: boolean;
}

export interface Product {
  id: string;
  nombre: string;
  sku: string;
  categoria: string;
  ubicacion: string;
  stock: number;
  stockMinimo: number;
  precioCoste: number;
  proveedor: string;
  telefonoProveedor: string;
  fechaCaducidad?: string;
  imagen?: string;
  notas: string;
  movimientos: Movement[];
}

export interface InventoryAdapter {
  readonly mode: 'local' | 'supabase';
  getProducts(): Promise<Product[]>;
  saveProduct(product: Product): Promise<Product>;
  deleteProduct(productId: string): Promise<void>;
  adjustStock(
    productId: string,
    delta: number,
    motivo?: string
  ): Promise<{ product: Product | null; applied: number }>;
  getMovements(productId: string): Promise<Movement[]>;
}

const STORAGE_KEY = 'stockapp_demo_products_v2';

function createLocalStorageAdapter(): InventoryAdapter {
  const readAll = (): Product[] => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Product[]) : [];
    } catch {
      return [];
    }
  };

  const writeAll = (items: Product[]): void => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  };

  return {
    mode: 'local',
    async getProducts() {
      return readAll();
    },
    async saveProduct(product) {
      const list = readAll();
      const idx = list.findIndex((p) => p.id === product.id);
      if (idx >= 0) {
        list[idx] = product;
      } else {
        list.unshift(product);
      }
      writeAll(list);
      return product;
    },
    async deleteProduct(productId) {
      const list = readAll().filter((p) => p.id !== productId);
      writeAll(list);
    },
    async adjustStock(productId, delta, motivo = 'Ajuste manual') {
      const list = readAll();
      const target = list.find((p) => p.id === productId);
      if (!target) return { product: null, applied: 0 };
      const prev = Number(target.stock) || 0;
      const next = Math.max(0, prev + delta);
      const applied = next - prev;
      if (applied === 0) return { product: target, applied: 0 };

      target.stock = next;
      target.movimientos = [
        {
          id: 'mov-' + Date.now().toString(36),
          timestamp: Date.now(),
          delta: applied,
          stockResultante: next,
          motivo
        },
        ...(target.movimientos || [])
      ].slice(0, 50);

      writeAll(list);
      return { product: target, applied };
    },
    async getMovements(productId) {
      const target = readAll().find((p) => p.id === productId);
      return target?.movimientos ?? [];
    }
  };
}

function createSupabaseAdapter(url: string, anonKey: string): InventoryAdapter {
  const base = url.replace(/\/+$/, '') + '/rest/v1';
  const headers: Record<string, string> = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation'
  };

  const toRow = (p: Product) => ({
    id: p.id,
    nombre: p.nombre,
    sku: p.sku,
    categoria: p.categoria,
    ubicacion: p.ubicacion,
    stock: p.stock,
    stock_minimo: p.stockMinimo,
    precio_coste: p.precioCoste,
    proveedor: p.proveedor,
    telefono_proveedor: p.telefonoProveedor,
    fecha_caducidad: p.fechaCaducidad || null,
    imagen: p.imagen || '',
    notas: p.notas
  });

  const fromRow = (row: Record<string, unknown>): Product => ({
    id: String(row.id),
    nombre: String(row.nombre ?? ''),
    sku: String(row.sku ?? ''),
    categoria: String(row.categoria ?? 'Otros'),
    ubicacion: String(row.ubicacion ?? ''),
    stock: Number(row.stock ?? 0),
    stockMinimo: Number(row.stock_minimo ?? 0),
    precioCoste: Number(row.precio_coste ?? 0),
    proveedor: String(row.proveedor ?? ''),
    telefonoProveedor: String(row.telefono_proveedor ?? ''),
    fechaCaducidad: row.fecha_caducidad ? String(row.fecha_caducidad) : '',
    imagen: String(row.imagen ?? ''),
    notas: String(row.notas ?? ''),
    movimientos: []
  });

  return {
    mode: 'supabase',
    async getProducts() {
      const res = await fetch(`${base}/products?select=*&order=created_at.desc`, { headers });
      if (!res.ok) throw new Error(`Supabase getProducts error: ${res.status}`);
      const rows = (await res.json()) as Record<string, unknown>[];
      return rows.map(fromRow);
    },
    async saveProduct(product) {
      const res = await fetch(`${base}/products?on_conflict=id`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(toRow(product))
      });
      if (!res.ok) throw new Error(`Supabase saveProduct error: ${res.status}`);
      const [saved] = (await res.json()) as Record<string, unknown>[];
      return saved ? fromRow(saved) : product;
    },
    async deleteProduct(productId) {
      const res = await fetch(`${base}/products?id=eq.${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers
      });
      if (!res.ok) throw new Error(`Supabase deleteProduct error: ${res.status}`);
    },
    async adjustStock(productId, delta, motivo = 'Ajuste manual') {
      const products = await this.getProducts();
      const target = products.find((p) => p.id === productId);
      if (!target) return { product: null, applied: 0 };
      const prev = target.stock;
      const next = Math.max(0, prev + delta);
      const applied = next - prev;
      if (applied === 0) return { product: target, applied: 0 };

      target.stock = next;
      await this.saveProduct(target);
      await fetch(`${base}/movements`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          product_id: productId,
          delta: applied,
          stock_resultante: next,
          motivo
        })
      });
      return { product: target, applied };
    },
    async getMovements(productId) {
      const res = await fetch(
        `${base}/movements?product_id=eq.${encodeURIComponent(productId)}&order=created_at.desc&limit=50`,
        { headers }
      );
      if (!res.ok) throw new Error(`Supabase getMovements error: ${res.status}`);
      const rows = (await res.json()) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        timestamp: new Date(String(r.created_at)).getTime(),
        delta: Number(r.delta ?? 0),
        stockResultante: Number(r.stock_resultante ?? 0),
        motivo: String(r.motivo ?? 'Ajuste manual')
      }));
    }
  };
}

// Activación automática si existen VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;

export const inventoryService: InventoryAdapter =
  supabaseUrl && supabaseAnonKey
    ? createSupabaseAdapter(supabaseUrl, supabaseAnonKey)
    : createLocalStorageAdapter();
