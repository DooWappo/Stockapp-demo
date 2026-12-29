/**
 * StockApp — Capa de servicio de inventario en tiempo de ejecución (JS)
 *
 * Abstrae: getProducts, saveProduct, deleteProduct, adjustStock, getMovements.
 * Por defecto usa localStorage (demo instantánea y 100 % offline).
 *
 * Para activar Supabase multi-dispositivo en producción, define antes de cargar app.js:
 *   window.STOCKAPP_ENV = {
 *     VITE_SUPABASE_URL: 'https://tu-proyecto.supabase.co',
 *     VITE_SUPABASE_ANON_KEY: 'tu-clave-anon'
 *   };
 */
(function (global) {
  'use strict';

  const Data = global.StockData;

  function createLocalAdapter() {
    function getProducts(templateId) {
      return Data.loadProducts(templateId);
    }

    function saveAllProducts(products) {
      Data.saveProducts(products);
    }

    function saveProduct(products, productData, editingId) {
      if (editingId) {
        const idx = products.findIndex((p) => p.id === editingId);
        if (idx !== -1) {
          const current = products[idx];
          const prevStock = Number(current.stock) || 0;
          const updated = Object.assign({}, current, productData);
          const diff = (Number(updated.stock) || 0) - prevStock;
          if (diff !== 0) {
            appendMovement(updated, diff, 'Ajuste manual');
          }
          products[idx] = updated;
          saveAllProducts(products);
          return { product: updated, isNew: false };
        }
      }

      const created = Object.assign(
        {
          id: Data.generateId('prod'),
          movimientos: []
        },
        productData
      );
      if ((Number(created.stock) || 0) > 0) {
        appendMovement(created, Number(created.stock) || 0, 'Stock inicial');
      }
      products.unshift(created);
      saveAllProducts(products);
      return { product: created, isNew: true };
    }

    function deleteProduct(products, productId) {
      const target = products.find((p) => p.id === productId) || null;
      const next = products.filter((p) => p.id !== productId);
      saveAllProducts(next);
      return { products: next, deleted: target };
    }

    function appendMovement(product, delta, motivo, options) {
      if (!delta) return;
      if (!Array.isArray(product.movimientos)) {
        product.movimientos = [];
      }
      const now = Date.now();
      const isQuick = Boolean(options && options.quick);
      const latest = product.movimientos[0];

      if (
        isQuick &&
        latest &&
        latest.quick &&
        Math.sign(latest.delta) === Math.sign(delta) &&
        now - latest.timestamp < 4000
      ) {
        latest.delta += delta;
        latest.stockResultante = product.stock;
        latest.timestamp = now;
        return;
      }

      product.movimientos.unshift({
        id: Data.generateId('mov'),
        timestamp: now,
        delta,
        stockResultante: product.stock,
        motivo: motivo || 'Ajuste manual',
        quick: isQuick
      });

      if (product.movimientos.length > 50) {
        product.movimientos = product.movimientos.slice(0, 50);
      }
    }

    function adjustStock(products, productId, delta, motivo, options) {
      const item = products.find((p) => p.id === productId);
      if (!item) return { product: null, applied: 0 };
      const prev = Number(item.stock) || 0;
      const next = Math.max(0, prev + delta);
      const applied = next - prev;
      if (applied === 0) return { product: item, applied: 0 };

      item.stock = next;
      appendMovement(item, applied, motivo || (applied > 0 ? 'Entrada rápida' : 'Salida rápida'), options);
      saveAllProducts(products);
      return { product: item, applied };
    }

    function getMovements(products, productId) {
      const item = products.find((p) => p.id === productId);
      return item && Array.isArray(item.movimientos) ? item.movimientos : [];
    }

    return {
      mode: 'local',
      getProducts,
      saveAllProducts,
      saveProduct,
      deleteProduct,
      adjustStock,
      appendMovement,
      getMovements
    };
  }

  /**
   * Adaptador opcional para sincronización en la nube con Supabase.
   * Mantiene caché local inmediata para funcionamiento offline-first.
   */
  function createSupabaseBridge(url, anonKey) {
    const local = createLocalAdapter();
    const base = String(url).replace(/\/+$/, '') + '/rest/v1';
    const headers = {
      apikey: anonKey,
      Authorization: 'Bearer ' + anonKey,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    };

    function syncProductAsync(p) {
      if (!navigator.onLine || !p) return;
      fetch(base + '/products?on_conflict=id', {
        method: 'POST',
        headers,
        body: JSON.stringify({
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
        })
      }).catch(() => {});
    }

    return Object.assign({}, local, {
      mode: 'supabase',
      saveProduct(products, productData, editingId) {
        const res = local.saveProduct(products, productData, editingId);
        syncProductAsync(res.product);
        return res;
      },
      deleteProduct(products, productId) {
        const res = local.deleteProduct(products, productId);
        if (navigator.onLine && productId) {
          fetch(base + '/products?id=eq.' + encodeURIComponent(productId), {
            method: 'DELETE',
            headers
          }).catch(() => {});
        }
        return res;
      },
      adjustStock(products, productId, delta, motivo, options) {
        const res = local.adjustStock(products, productId, delta, motivo, options);
        if (res.applied !== 0 && res.product) {
          syncProductAsync(res.product);
          if (navigator.onLine) {
            fetch(base + '/movements', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                product_id: productId,
                delta: res.applied,
                stock_resultante: res.product.stock,
                motivo: motivo || 'Ajuste manual'
              })
            }).catch(() => {});
          }
        }
        return res;
      }
    });
  }

  const env = global.STOCKAPP_ENV || {};
  const hasSupabase = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);

  global.InventoryService = hasSupabase
    ? createSupabaseBridge(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
    : createLocalAdapter();
})(window);
