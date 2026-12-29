/**
 * StockApp — Controlador principal de la PWA
 * Incluye fotos comprimidas en cliente, escáner de códigos de barras/QR (html5-qrcode),
 * control opcional de caducidades, modo offline-first, Extras CSV, historial de movimientos,
 * pedidos por WhatsApp, 4 plantillas de negocio, Ajustes con PIN 1234 y capa Supabase-ready.
 */
(function () {
  'use strict';

  const { icon } = window.StockIcons;
  const Data = window.StockData;
  const Service = window.InventoryService;
  const SETTINGS_PIN = '1234';

  const initialSettings = Data.loadSettings();
  const state = {
    settings: initialSettings,
    products: Service.getProducts(initialSettings.activeTemplate),
    activeTab: 'resumen',
    searchQuery: '',
    selectedCategory: 'Todos',
    settingsUnlocked: false,
    pinBuffer: '',
    pinError: false,
    csvPreview: null,
    csvError: '',
    modal: null
  };

  let activeScanner = null;
  let scannerLock = false;

  const TAB_TITLES = {
    resumen: 'Resumen',
    inventario: 'Inventario',
    alertas: 'Alertas',
    extras: 'Extras',
    ajustes: 'Ajustes'
  };

  const els = {
    headerBusinessName: document.getElementById('header-business-name'),
    headerViewSubtitle: document.getElementById('header-view-subtitle'),
    sidebarBusinessName: document.getElementById('sidebar-business-name'),
    headerAddBtn: document.getElementById('header-add-btn'),
    offlineBanner: document.getElementById('offline-banner'),
    mainContent: document.getElementById('main-content'),
    navItems: Array.from(document.querySelectorAll('.nav-item')),
    alertBadges: Array.from(document.querySelectorAll('[data-alert-badge]')),
    modalRoot: document.getElementById('modal-root'),
    toastContainer: document.getElementById('toast-container')
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getActiveCategories() {
    const base =
      Array.isArray(state.settings.categories) && state.settings.categories.length
        ? state.settings.categories.slice()
        : Data.getTemplate(state.settings.activeTemplate).categories.slice();
    state.products.forEach((p) => {
      if (p.categoria && !base.includes(p.categoria)) {
        base.push(p.categoria);
      }
    });
    return base;
  }

  function isTrackExpiryEnabled() {
    return state.settings.trackExpiry !== false;
  }

  /* ========================================================================
     Miniaturas de producto (foto comprimida o icono diferenciado por categoría)
     ======================================================================== */

  function renderProductThumbHtml(product, small) {
    const cls = small ? 'product-thumb product-thumb-sm' : 'product-thumb';
    if (product && product.imagen) {
      return (
        '<div class="' + cls + '">' +
          '<img class="product-thumb-img" src="' + escapeHtml(product.imagen) + '" alt="" loading="lazy">' +
        '</div>'
      );
    }
    const vis = Data.getCategoryVisual(product ? product.categoria : 'Otros');
    const iconSize = small ? 20 : 23;
    return (
      '<div class="' + cls + '" style="background:' + vis.bg + ';color:' + vis.color + ';">' +
        icon(vis.icon, iconSize) +
      '</div>'
    );
  }

  function renderExpiryPillHtml(product) {
    if (!isTrackExpiryEnabled() || !product || !product.fechaCaducidad) return '';
    const exp = Data.getExpiryStatus(product.fechaCaducidad);
    if (!exp || exp.code === 'ok') return '';
    return (
      '<span class="badge-expiry ' + exp.badgeClass + '">' +
        icon('calendar', 11) + '<span>' + escapeHtml(exp.label) + '</span>' +
      '</span>'
    );
  }

  /* ========================================================================
     Compresión de imágenes en el navegador (máx. 400×400px en JPEG/WebP)
     ======================================================================== */

  function compressProductImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('El archivo seleccionado no es una imagen válida.'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
        img.onload = () => {
          const MAX = 400;
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > MAX || height > MAX) {
            const ratio = Math.min(MAX / width, MAX / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let dataUrl = '';
          try {
            const webp = canvas.toDataURL('image/webp', 0.78);
            dataUrl = webp.startsWith('data:image/webp')
              ? webp
              : canvas.toDataURL('image/jpeg', 0.78);
          } catch (_) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          }
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ========================================================================
     Toasts flotantes & Modo Offline
     ======================================================================== */

  function showToast(message, type) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    const iconName = type === 'info' ? 'sparkles' : 'checkCircle';
    const iconCls = type === 'info' ? 'toast-icon-info' : 'toast-icon-success';
    toast.innerHTML =
      '<span class="' + iconCls + '">' + icon(iconName, 18) + '</span>' +
      '<span>' + escapeHtml(message) + '</span>';

    els.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 220);
    }, 2700);
  }

  function updateOfflineBanner(notifyOnline) {
    if (!els.offlineBanner) return;
    const offline = navigator.onLine === false;
    els.offlineBanner.hidden = !offline;
    if (!offline && notifyOnline) {
      showToast('Conexión restablecida');
    }
  }

  /* ========================================================================
     Portapapeles y exportación CSV
     ======================================================================== */

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  function downloadInventoryCsv() {
    const csv = Data.buildInventoryCsv(state.products);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const slug = (state.settings.businessName || 'inventario')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const dateStr = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventario-' + (slug || 'stockapp') + '-' + dateStr + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Excel (CSV) exportado con caducidades y proveedores');
  }

  /* ========================================================================
     Operaciones de inventario mediante InventoryService
     ======================================================================== */

  function persistProducts() {
    const ok = Data.saveProducts(state.products);
    if (!ok) {
      showToast('Memoria local llena: prueba a quitar alguna foto antigua', 'info');
    }
    updateGlobalChrome();
  }

  function adjustStock(productId, delta, customReason) {
    const res = Service.adjustStock(
      state.products,
      productId,
      delta,
      customReason || (delta > 0 ? 'Entrada rápida' : 'Salida rápida'),
      { quick: !customReason }
    );
    if (!res.applied) return res;
    updateGlobalChrome();

    if (state.activeTab === 'inventario') {
      renderInventoryListOnly();
    } else {
      renderActiveTab();
    }
    return res;
  }

  function restockProduct(productId, amount) {
    const qty = Math.max(1, parseInt(amount, 10) || 1);
    const res = Service.adjustStock(state.products, productId, qty, 'Reposición');
    if (!res.product) return;
    updateGlobalChrome();
    closeModal();
    renderActiveTab();
    showToast('+' + qty + ' uds añadidas a ' + res.product.nombre);
  }

  function recordManualMovement(productId, direction, amount, reason, customNote) {
    const qty = Math.max(1, parseInt(amount, 10) || 1);
    const rawDelta = direction === 'in' ? qty : -qty;
    const noteClean = (customNote || '').trim();
    let finalReason = reason || 'Otro';
    if (noteClean) {
      finalReason = reason === 'Otro' ? noteClean : reason + ' · ' + noteClean;
    }

    const res = Service.adjustStock(state.products, productId, rawDelta, finalReason);
    if (!res.applied) {
      showToast('El stock ya está en 0 uds', 'info');
      return;
    }

    updateGlobalChrome();
    renderActiveTab();
    openProductModal(productId, 'historial');
    const signStr = res.applied > 0 ? '+' + res.applied : String(res.applied);
    showToast('Movimiento registrado: ' + signStr + ' uds (' + finalReason + ')');
  }

  function saveProductForm(productData, editingId) {
    const res = Service.saveProduct(state.products, productData, editingId);
    updateGlobalChrome();
    closeModal();
    renderActiveTab();
    showToast(
      res.isNew
        ? 'Producto «' + res.product.nombre + '» añadido'
        : 'Producto actualizado correctamente'
    );
  }

  function deleteProduct(productId) {
    const res = Service.deleteProduct(state.products, productId);
    state.products = res.products;
    updateGlobalChrome();
    closeModal();
    renderActiveTab();
    showToast(res.deleted ? 'Producto eliminado: ' + res.deleted.nombre : 'Producto eliminado', 'info');
  }

  function updateBusinessName(newName) {
    const clean = newName.trim();
    const tpl = Data.getTemplate(state.settings.activeTemplate);
    state.settings.businessName = clean || tpl.businessName;
    Data.saveSettings(state.settings);
    els.headerBusinessName.textContent = state.settings.businessName;
    if (els.sidebarBusinessName) {
      els.sidebarBusinessName.textContent = state.settings.businessName;
    }
  }

  function toggleTrackExpiry(enabled) {
    state.settings.trackExpiry = Boolean(enabled);
    Data.saveSettings(state.settings);
    updateGlobalChrome();
    showToast(
      state.settings.trackExpiry
        ? 'Control de caducidades activado'
        : 'Control de caducidades desactivado',
      'info'
    );
  }

  function handleSelectTemplate(templateId) {
    const prevTrackExpiry = isTrackExpiryEnabled();
    const applied = Data.applyTemplate(templateId);
    applied.settings.trackExpiry = prevTrackExpiry;
    Data.saveSettings(applied.settings);

    state.products = applied.products;
    state.settings = applied.settings;
    state.searchQuery = '';
    state.selectedCategory = 'Todos';
    updateGlobalChrome();
    renderActiveTab();
    showToast('Plantilla «' + applied.template.label + '» activada (' + applied.products.length + ' productos)');
  }

  function handleResetCurrentTemplate() {
    const prevTrackExpiry = isTrackExpiryEnabled();
    const restored = Data.resetCurrentTemplate(state.settings.activeTemplate);
    restored.settings.trackExpiry = prevTrackExpiry;
    Data.saveSettings(restored.settings);

    state.products = restored.products;
    state.settings = restored.settings;
    state.searchQuery = '';
    state.selectedCategory = 'Todos';
    closeModal();
    updateGlobalChrome();
    renderActiveTab();
    showToast('Plantilla «' + restored.template.label + '» restaurada al estado inicial');
  }

  /* ========================================================================
     Importación CSV (Extras)
     ======================================================================== */

  function readFileAsArrayBuffer(file) {
    if (file && typeof file.arrayBuffer === 'function') {
      return file.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
      reader.readAsArrayBuffer(file);
    });
  }

  async function handleCsvFileSelected(file) {
    if (!file) return;
    state.csvError = '';
    try {
      const buffer = await readFileAsArrayBuffer(file);
      const text = Data.decodeCsvArrayBuffer(buffer);
      const result = Data.parseAndAdaptCsv(text);
      if (result.error) {
        state.csvPreview = null;
        state.csvError = result.error;
      } else {
        state.csvPreview = {
          fileName: file.name || 'archivo.csv',
          result,
          mode: 'replace'
        };
      }
    } catch (_) {
      state.csvPreview = null;
      state.csvError = 'No se pudo leer el archivo seleccionado. Comprueba que sea un CSV válido.';
    }
    renderExtras();
  }

  function applyImportedCsv() {
    if (!state.csvPreview || !state.csvPreview.result) return;
    const { result, mode } = state.csvPreview;
    const incoming = result.products;

    if (mode === 'replace') {
      state.products = incoming.map((p) => Object.assign({}, p));
      state.settings.categories = result.categories.length ? result.categories.slice() : ['General'];
      Data.saveSettings(state.settings);
      state.selectedCategory = 'Todos';
      state.searchQuery = '';
      state.csvPreview = null;
      state.csvError = '';
      persistProducts();
      switchTab('inventario');
      showToast(incoming.length + ' productos importados desde el CSV');
      return;
    }

    let added = 0;
    let updated = 0;
    const cats = new Set(getActiveCategories());

    incoming.forEach((imp) => {
      if (imp.categoria) cats.add(imp.categoria);
      const existing = state.products.find(
        (p) =>
          (imp.sku && p.sku && p.sku.toLowerCase() === imp.sku.toLowerCase()) ||
          (p.nombre && imp.nombre && p.nombre.toLowerCase() === imp.nombre.toLowerCase())
      );

      if (existing) {
        const prevStock = Number(existing.stock) || 0;
        const diff = imp.stock - prevStock;
        existing.nombre = imp.nombre || existing.nombre;
        existing.categoria = imp.categoria || existing.categoria;
        if (imp.ubicacion) existing.ubicacion = imp.ubicacion;
        existing.stock = imp.stock;
        existing.stockMinimo = imp.stockMinimo;
        if (imp.precioCoste > 0) existing.precioCoste = imp.precioCoste;
        if (imp.proveedor) existing.proveedor = imp.proveedor;
        if (imp.telefonoProveedor) existing.telefonoProveedor = imp.telefonoProveedor;
        if (imp.fechaCaducidad) existing.fechaCaducidad = imp.fechaCaducidad;
        if (imp.notas) existing.notas = imp.notas;
        if (diff !== 0) {
          Service.appendMovement(existing, diff, 'Importación CSV');
        }
        updated++;
      } else {
        state.products.unshift(Object.assign({}, imp));
        added++;
      }
    });

    state.settings.categories = Array.from(cats);
    Data.saveSettings(state.settings);
    state.csvPreview = null;
    state.csvError = '';
    persistProducts();
    switchTab('inventario');
    showToast('CSV combinado: ' + added + ' nuevos, ' + updated + ' actualizados');
  }

  /* ========================================================================
     Cabecera, navegación inferior y botón flotante
     ======================================================================== */

  function getTotalAlertCount() {
    const stockAlerts = Data.getAlertProducts(state.products);
    const ids = new Set(stockAlerts.map((p) => p.id));
    if (isTrackExpiryEnabled()) {
      Data.getExpiringProducts(state.products).forEach((p) => ids.add(p.id));
    }
    return ids.size;
  }

  function updateGlobalChrome() {
    const tpl = Data.getTemplate(state.settings.activeTemplate);
    const bizName = state.settings.businessName || tpl.businessName;
    els.headerBusinessName.textContent = bizName;
    if (els.sidebarBusinessName) {
      els.sidebarBusinessName.textContent = bizName;
    }
    if (els.headerViewSubtitle) {
      els.headerViewSubtitle.textContent = 'StockApp · ' + (TAB_TITLES[state.activeTab] || 'Resumen');
    }

    const totalAlerts = getTotalAlertCount();
    const badgeText = totalAlerts > 99 ? '99+' : String(totalAlerts);
    els.alertBadges.forEach((badge) => {
      if (totalAlerts > 0) {
        badge.textContent = badgeText;
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    });

    els.navItems.forEach((btn) => {
      const isActive = btn.dataset.tab === state.activeTab;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  function switchTab(tab) {
    if (!tab) return;
    if (tab !== 'ajustes') {
      state.settingsUnlocked = false;
      state.pinBuffer = '';
      state.pinError = false;
    }
    state.activeTab = tab;
    updateGlobalChrome();
    renderActiveTab();
    window.scrollTo(0, 0);
  }

  /* ========================================================================
     Pantalla 1 — Resumen (Dashboard)
     ======================================================================== */

  function renderResumen() {
    const totalProducts = state.products.length;
    const totalUnits = state.products.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
    const totalValue = state.products.reduce(
      (acc, p) => acc + (Number(p.stock) || 0) * (Number(p.precioCoste) || 0),
      0
    );
    const alerts = Data.getAlertProducts(state.products);
    const outCount = alerts.filter((p) => p.stock <= 0).length;
    const lowCount = alerts.length - outCount;
    const expiringCount = isTrackExpiryEnabled()
      ? Data.getExpiringProducts(state.products).length
      : 0;
    const urgentTop = alerts.slice(0, 4);

    let alertSub = 'Todo el stock al día';
    if (alerts.length > 0 || expiringCount > 0) {
      const parts = [];
      if (outCount > 0) parts.push(outCount + (outCount === 1 ? ' agotado' : ' agotados'));
      if (lowCount > 0) parts.push(lowCount + (lowCount === 1 ? ' bajo' : ' bajos'));
      if (expiringCount > 0) parts.push(expiringCount + ' caduc.');
      alertSub = parts.join(' · ');
    }

    const urgentHtml = urgentTop.length
      ? '<div class="urgent-list">' +
        urgentTop
          .map((p) => {
            const st = Data.getStockStatus(p);
            const pct = p.stockMinimo > 0 ? Math.min(100, Math.round((p.stock / p.stockMinimo) * 100)) : 0;
            const isOut = st.code === 'out';
            return (
              '<article class="urgent-card ' + (isOut ? 'is-out' : '') + '" data-edit-id="' + escapeHtml(p.id) + '">' +
                renderProductThumbHtml(p, true) +
                '<div class="urgent-info">' +
                  '<div class="urgent-title-row">' +
                    '<span class="urgent-name">' + escapeHtml(p.nombre) + '</span>' +
                    '<span class="badge ' + st.badgeClass + '"><span class="badge-dot"></span>' + st.label + '</span>' +
                  '</div>' +
                  '<div class="urgent-meta tabular">' +
                    '<span><strong>' + p.stock + '</strong> / mín. ' + p.stockMinimo + ' uds</span>' +
                    (p.sku ? '<span>· ' + escapeHtml(p.sku) + '</span>' : '') +
                  '</div>' +
                  (p.ubicacion
                    ? '<div class="location-line">' + icon('mapPin', 13) + '<span>' + escapeHtml(p.ubicacion) + '</span></div>'
                    : '') +
                  '<div class="stock-bar"><div class="stock-bar-fill" style="width:' + (isOut ? 8 : Math.max(12, pct)) + '%"></div></div>' +
                '</div>' +
                '<button type="button" class="btn-restock" data-restock-id="' + escapeHtml(p.id) + '">' +
                  icon('plus', 16) + '<span>Reponer</span>' +
                '</button>' +
              '</article>'
            );
          })
          .join('') +
        '</div>'
      : '<div class="empty-state">' +
          '<div class="empty-icon">' + icon('checkCircle', 24) + '</div>' +
          '<h3 class="empty-title">Sin alertas de reposición</h3>' +
          '<p class="empty-desc">Todos tus productos superan el stock mínimo configurado.</p>' +
        '</div>';

    els.mainContent.innerHTML =
      '<section class="view-section">' +
        '<div class="metrics-grid">' +
          '<button type="button" class="metric-card" data-goto-tab="inventario">' +
            '<div class="metric-top">' +
              '<span class="metric-label">Total de productos</span>' +
              '<span class="metric-icon metric-icon-indigo">' + icon('package', 18) + '</span>' +
            '</div>' +
            '<div class="metric-value tabular">' + totalProducts + '</div>' +
            '<div class="metric-sub tabular">' + totalUnits + ' uds en almacén</div>' +
          '</button>' +

          '<button type="button" class="metric-card ' + (alerts.length > 0 ? 'metric-card-alert ' + (outCount > 0 ? 'has-danger' : '') : '') + '" data-goto-tab="alertas">' +
            '<div class="metric-top">' +
              '<span class="metric-label">Alertas de stock bajo</span>' +
              '<span class="metric-icon ' + (outCount > 0 ? 'metric-icon-red' : 'metric-icon-amber') + '">' + icon('alertTriangle', 18) + '</span>' +
            '</div>' +
            '<div class="metric-value tabular ' + (alerts.length > 0 ? 'metric-value-alert' : '') + '">' + alerts.length + '</div>' +
            '<div class="metric-sub">' + alertSub + '</div>' +
          '</button>' +

          '<div class="metric-card metric-card-wide">' +
            '<div class="metric-top">' +
              '<span class="metric-label">Valor total del inventario</span>' +
              '<span class="metric-icon metric-icon-slate">' + icon('euro', 18) + '</span>' +
            '</div>' +
            '<div class="metric-value tabular">' + Data.formatEuro(totalValue) + '</div>' +
            '<div class="metric-sub">Calculado según stock actual × precio de coste</div>' +
          '</div>' +
        '</div>' +

        '<div class="section-header">' +
          '<h2 class="section-title">Requieren reposición urgente</h2>' +
          (alerts.length > 0 || expiringCount > 0
            ? '<button type="button" class="section-link" data-goto-tab="alertas">Ver alertas (' + getTotalAlertCount() + ')' + icon('chevronRight', 16) + '</button>'
            : '') +
        '</div>' +
        urgentHtml +
      '</section>';
  }

  /* ========================================================================
     Pantalla 2 — Inventario (Miniaturas + Botón Escanear + Caducidad + Ubicación)
     ======================================================================== */

  function getFilteredProducts() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.products.filter((p) => {
      const matchCat = state.selectedCategory === 'Todos' || p.categoria === state.selectedCategory;
      if (!matchCat) return false;
      if (!q) return true;
      return (
        (p.nombre || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q) ||
        (p.ubicacion || '').toLowerCase().includes(q) ||
        (p.proveedor || '').toLowerCase().includes(q)
      );
    });
  }

  function buildProductCardsHtml(list) {
    if (!list.length) {
      return (
        '<div class="empty-state" style="grid-column:1 / -1;">' +
          '<div class="empty-icon neutral">' + icon('search', 22) + '</div>' +
          '<h3 class="empty-title">No se han encontrado productos</h3>' +
          '<p class="empty-desc">Prueba con otro nombre, SKU, ubicación o proveedor, o añade uno nuevo ahora.</p>' +
          '<button type="button" class="btn btn-secondary empty-action-btn" data-open-new="1">' +
            icon('plus', 16) + '<span>Añadir producto</span>' +
          '</button>' +
        '</div>'
      );
    }

    return list
      .map((p) => {
        const st = Data.getStockStatus(p);
        const valCls = st.code === 'out' ? 'is-out' : st.code === 'low' ? 'is-low' : '';
        const expPill = renderExpiryPillHtml(p);
        return (
          '<article class="product-card" data-edit-id="' + escapeHtml(p.id) + '" role="button" tabindex="0">' +
            '<div class="product-card-top">' +
              '<div class="product-card-lead">' +
                renderProductThumbHtml(p, false) +
                '<div class="product-card-titles">' +
                  '<h3 class="product-name">' + escapeHtml(p.nombre) + '</h3>' +
                  '<div class="product-tags">' +
                    (p.sku ? '<span class="sku-tag tabular">' + escapeHtml(p.sku) + '</span>' : '') +
                    '<span class="cat-tag">' + escapeHtml(p.categoria || 'Otros') + '</span>' +
                  '</div>' +
                  (p.ubicacion
                    ? '<div class="location-line">' + icon('mapPin', 13) + '<span>' + escapeHtml(p.ubicacion) + '</span></div>'
                    : '') +
                '</div>' +
              '</div>' +
              '<div class="badges-col">' +
                '<span class="badge ' + st.badgeClass + '"><span class="badge-dot"></span>' + st.label + '</span>' +
                expPill +
              '</div>' +
            '</div>' +

            '<div class="product-card-bottom">' +
              '<div class="product-numbers tabular">' +
                '<span class="product-price">' + Data.formatEuro(p.precioCoste) + ' / ud</span>' +
                '<span>Mín: ' + p.stockMinimo + ' uds' + (p.proveedor ? ' · ' + escapeHtml(p.proveedor) : '') + '</span>' +
              '</div>' +

              '<div class="stepper" data-stepper-stop="1">' +
                '<button type="button" class="stepper-btn" data-step-id="' + escapeHtml(p.id) + '" data-step-delta="-1" aria-label="Restar una unidad"' + (p.stock <= 0 ? ' disabled' : '') + '>' +
                  icon('minus', 16) +
                '</button>' +
                '<div class="stepper-value tabular ' + valCls + '">' +
                  '<span>' + p.stock + '</span>' +
                  '<span class="stepper-unit">uds</span>' +
                '</div>' +
                '<button type="button" class="stepper-btn stepper-btn-plus" data-step-id="' + escapeHtml(p.id) + '" data-step-delta="1" aria-label="Sumar una unidad">' +
                  icon('plus', 16) +
                '</button>' +
              '</div>' +
            '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function renderInventoryListOnly() {
    const listEl = document.getElementById('inventory-list');
    const countEl = document.getElementById('inventory-count-label');
    const clearBtn = document.getElementById('search-clear-btn');
    if (!listEl) return;

    const filtered = getFilteredProducts();
    listEl.innerHTML = buildProductCardsHtml(filtered);
    if (countEl) {
      countEl.textContent =
        filtered.length + (filtered.length === 1 ? ' producto mostrado' : ' productos mostrados');
    }
    if (clearBtn) {
      clearBtn.hidden = state.searchQuery.length === 0;
    }

    const cats = getActiveCategories();
    const counts = { Todos: state.products.length };
    cats.forEach((c) => {
      counts[c] = state.products.filter((p) => p.categoria === c).length;
    });
    document.querySelectorAll('.chip[data-cat]').forEach((chip) => {
      const cat = chip.dataset.cat;
      chip.classList.toggle('active', cat === state.selectedCategory);
      const badge = chip.querySelector('.chip-count');
      if (badge) badge.textContent = String(counts[cat] || 0);
    });
  }

  function renderInventario() {
    const cats = getActiveCategories();
    const allCats = ['Todos'].concat(cats);
    if (!allCats.includes(state.selectedCategory)) {
      state.selectedCategory = 'Todos';
    }
    const counts = { Todos: state.products.length };
    cats.forEach((c) => {
      counts[c] = state.products.filter((p) => p.categoria === c).length;
    });
    const filtered = getFilteredProducts();

    els.mainContent.innerHTML =
      '<section class="view-section">' +
        '<div class="inventory-sticky-bar">' +
          '<div class="inventory-toolbar">' +
            '<div class="search-box">' +
              '<span class="search-icon">' + icon('search', 17) + '</span>' +
              '<input id="inventory-search" type="search" class="search-input" placeholder="Buscar nombre, SKU, ubicación o proveedor…" value="' + escapeHtml(state.searchQuery) + '" autocomplete="off">' +
              '<button type="button" id="search-clear-btn" class="search-clear" aria-label="Limpiar búsqueda"' + (state.searchQuery ? '' : ' hidden') + '>' +
                icon('x', 17) +
              '</button>' +
            '</div>' +
            '<button type="button" id="btn-open-scanner" class="btn-scan-primary" aria-label="Escanear código de barras o QR">' +
              icon('scanLine', 18) +
              '<span>Escanear</span>' +
            '</button>' +
          '</div>' +

          '<div class="chips-scroller" role="tablist" aria-label="Filtrar por categoría">' +
            allCats
              .map((cat) => {
                const active = state.selectedCategory === cat ? ' active' : '';
                return (
                  '<button type="button" class="chip' + active + '" data-cat="' + escapeHtml(cat) + '">' +
                    '<span>' + escapeHtml(cat) + '</span>' +
                    '<span class="chip-count tabular">' + (counts[cat] || 0) + '</span>' +
                  '</button>'
                );
              })
              .join('') +
          '</div>' +
        '</div>' +

        '<div class="inventory-meta-bar">' +
          '<span id="inventory-count-label" class="tabular">' +
            filtered.length + (filtered.length === 1 ? ' producto mostrado' : ' productos mostrados') +
          '</span>' +
          '<span>Toca una tarjeta para editar o ver historial</span>' +
        '</div>' +

        '<div id="inventory-list" class="product-list">' +
          buildProductCardsHtml(filtered) +
        '</div>' +
      '</section>';

    const searchInput = document.getElementById('inventory-search');
    const clearBtn = document.getElementById('search-clear-btn');
    const scanBtn = document.getElementById('btn-open-scanner');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderInventoryListOnly();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.searchQuery = '';
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        renderInventoryListOnly();
      });
    }

    if (scanBtn) {
      scanBtn.addEventListener('click', () => openScannerModal({ mode: 'inventory' }));
    }
  }

  /* ========================================================================
     Pantalla 3 — Alertas (Stock bajo por Proveedor + Próximos a caducar)
     ======================================================================== */

  function renderAlertas() {
    const alerts = Data.getAlertProducts(state.products);
    const outCount = alerts.filter((p) => p.stock <= 0).length;
    const expiring = isTrackExpiryEnabled() ? Data.getExpiringProducts(state.products) : [];

    if (!alerts.length && !expiring.length) {
      els.mainContent.innerHTML =
        '<section class="view-section">' +
          '<div class="empty-state" style="margin-top:12px;">' +
            '<div class="empty-icon">' + icon('checkCircle', 26) + '</div>' +
            '<h2 class="empty-title">¡Todo el inventario está al día!</h2>' +
            '<p class="empty-desc">No hay productos agotados, bajo mínimos ni próximos a caducar.</p>' +
          '</div>' +
        '</section>';
      return;
    }

    let stockSectionHtml = '';
    if (alerts.length) {
      const groups = Data.groupAlertsBySupplier(alerts);
      const summaryText =
        alerts.length +
        (alerts.length === 1 ? ' producto bajo mínimos' : ' productos bajo mínimos') +
        (outCount > 0 ? ' (' + outCount + (outCount === 1 ? ' agotado)' : ' agotados)') : '') +
        ' · ' +
        groups.length +
        (groups.length === 1 ? ' proveedor' : ' proveedores');

      const groupsHtml = groups
        .map((g) => {
          const waUrl = g.phone
            ? Data.buildWhatsAppUrl(g.phone, g.supplierName, state.settings.businessName, g.products)
            : '';
          const itemCountLabel =
            g.products.length + (g.products.length === 1 ? ' producto' : ' productos');

          const cardsHtml = g.products
            .map((p) => {
              const st = Data.getStockStatus(p);
              const isOut = st.code === 'out';
              const suggested = Data.getSuggestedOrderQty(p);
              const expPill = renderExpiryPillHtml(p);
              return (
                '<article class="alert-card ' + (isOut ? 'is-out' : '') + '" data-edit-id="' + escapeHtml(p.id) + '">' +
                  '<div class="alert-card-head">' +
                    '<div class="product-card-lead">' +
                      renderProductThumbHtml(p, true) +
                      '<div class="product-card-titles">' +
                        '<h3 class="product-name">' + escapeHtml(p.nombre) + '</h3>' +
                        '<div class="product-tags">' +
                          (p.sku ? '<span class="sku-tag tabular">' + escapeHtml(p.sku) + '</span>' : '') +
                          '<span class="cat-tag">' + escapeHtml(p.categoria || 'Otros') + '</span>' +
                        '</div>' +
                        (p.ubicacion
                          ? '<div class="location-line">' + icon('mapPin', 13) + '<span>' + escapeHtml(p.ubicacion) + '</span></div>'
                          : '') +
                      '</div>' +
                    '</div>' +
                    '<div class="badges-col">' +
                      '<span class="badge ' + st.badgeClass + '"><span class="badge-dot"></span>' + st.label + '</span>' +
                      expPill +
                    '</div>' +
                  '</div>' +

                  '<div class="alert-card-foot">' +
                    '<div class="alert-suggestion tabular">' +
                      'Stock: <strong>' + p.stock + '</strong> / mín. ' + p.stockMinimo + ' uds<br>' +
                      '<span>Pedir sugerido: <strong>' + suggested + ' uds</strong></span>' +
                    '</div>' +
                    '<button type="button" class="btn-restock" data-restock-id="' + escapeHtml(p.id) + '">' +
                      icon('plus', 16) + '<span>Reponer</span>' +
                    '</button>' +
                  '</div>' +
                '</article>'
              );
            })
            .join('');

          return (
            '<section class="supplier-group">' +
              '<div class="supplier-group-header">' +
                '<div class="supplier-group-top">' +
                  '<div>' +
                    '<div class="supplier-name-row">' +
                      icon('truck', 17) +
                      '<span>' + escapeHtml(g.supplierName) + '</span>' +
                    '</div>' +
                    '<div class="supplier-sub tabular">' +
                      '<span>' + itemCountLabel + '</span>' +
                      (g.phone ? '<span>· ' + escapeHtml(Data.formatPhoneDisplay(g.phone)) + '</span>' : '') +
                    '</div>' +
                  '</div>' +
                '</div>' +
                (waUrl
                  ? '<a class="btn-whatsapp btn-whatsapp-full" href="' + escapeHtml(waUrl) + '" target="_blank" rel="noopener noreferrer">' +
                      icon('messageCircle', 18) +
                      '<span>Pedir por WhatsApp</span>' +
                    '</a>'
                  : '<div class="supplier-no-phone">' +
                      icon('phone', 15) +
                      '<span>Añade un teléfono al proveedor en la ficha para pedir por WhatsApp</span>' +
                    '</div>') +
              '</div>' +
              '<div class="supplier-products">' + cardsHtml + '</div>' +
            '</section>'
          );
        })
        .join('');

      stockSectionHtml =
        '<div class="alerts-hero">' +
          '<div class="alerts-hero-top">' +
            '<div>' +
              '<h2 class="alerts-hero-title">Stock bajo / Agotado</h2>' +
              '<p class="alerts-hero-sub">' + summaryText + '. Agotados siempre primero.</p>' +
            '</div>' +
          '</div>' +
          '<button type="button" id="btn-copy-order" class="btn-copy-order">' +
            icon('copy', 17) +
            '<span>Copiar lista completa</span>' +
          '</button>' +
        '</div>' +
        '<div class="supplier-stack">' + groupsHtml + '</div>';
    }

    let expirySectionHtml = '';
    if (expiring.length) {
      const expCardsHtml = expiring
        .map((p) => {
          const exp = Data.getExpiryStatus(p.fechaCaducidad);
          const isExpired = exp && exp.code === 'expired';
          return (
            '<article class="expiry-card ' + (isExpired ? 'is-expired' : '') + '" data-edit-id="' + escapeHtml(p.id) + '">' +
              '<div class="alert-card-head">' +
                '<div class="product-card-lead">' +
                  renderProductThumbHtml(p, true) +
                  '<div class="product-card-titles">' +
                    '<h3 class="product-name">' + escapeHtml(p.nombre) + '</h3>' +
                    '<div class="product-tags">' +
                      (p.sku ? '<span class="sku-tag tabular">' + escapeHtml(p.sku) + '</span>' : '') +
                      '<span class="cat-tag tabular">' + p.stock + ' uds en stock</span>' +
                    '</div>' +
                    (p.ubicacion
                      ? '<div class="location-line">' + icon('mapPin', 13) + '<span>' + escapeHtml(p.ubicacion) + '</span></div>'
                      : '') +
                  '</div>' +
                '</div>' +
                '<span class="badge ' + exp.badgeClass + '">' +
                  icon('calendar', 12) + '<span>' + escapeHtml(exp.detailLabel) + '</span>' +
                '</span>' +
              '</div>' +
              '<div class="alert-card-foot">' +
                '<span class="alert-suggestion tabular">Fecha límite: <strong>' + escapeHtml(Data.formatDateEs(p.fechaCaducidad)) + '</strong></span>' +
                '<span class="field-hint" style="font-weight:700;color:var(--indigo-600);">Tocar para revisar →</span>' +
              '</div>' +
            '</article>'
          );
        })
        .join('');

      expirySectionHtml =
        '<div class="expiry-section">' +
          '<div class="section-header" style="margin-top:4px;">' +
            '<h2 class="section-title">' + icon('calendar', 17) + ' Próximos a caducar (' + expiring.length + ')</h2>' +
          '</div>' +
          '<div class="product-list">' + expCardsHtml + '</div>' +
        '</div>';
    }

    els.mainContent.innerHTML =
      '<section class="view-section">' +
        stockSectionHtml +
        expirySectionHtml +
      '</section>';

    const copyBtn = document.getElementById('btn-copy-order');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const currentAlerts = Data.getAlertProducts(state.products);
        const text = Data.formatOrderListText(currentAlerts, state.settings.businessName);
        const ok = await copyToClipboard(text);
        if (ok) {
          showToast('Lista de pedido copiada al portapapeles');
        } else {
          showToast('No se pudo acceder al portapapeles', 'info');
        }
      });
    }
  }

  /* ========================================================================
     Pantalla 4 — Extras (Importar CSV con adaptación automática + Exportar CSV)
     ======================================================================== */

  const FIELD_LABELS_ES = {
    nombre: 'Producto',
    sku: 'SKU',
    categoria: 'Categoría',
    ubicacion: 'Ubicación',
    stock: 'Stock',
    stockMinimo: 'Mínimo',
    precioCoste: 'Precio',
    fechaCaducidad: 'Caducidad',
    proveedor: 'Proveedor',
    telefonoProveedor: 'Teléfono',
    notas: 'Notas'
  };

  function renderExtras() {
    const preview = state.csvPreview;
    let previewHtml = '';

    if (state.csvError) {
      previewHtml =
        '<div class="csv-error-box" role="alert">' + escapeHtml(state.csvError) + '</div>';
    } else if (preview && preview.result) {
      const res = preview.result;
      const alertCount = Data.getAlertProducts(res.products).length;
      const delimName = res.delimiter === ';' ? 'punto y coma (;)' : res.delimiter === '\t' ? 'tabulación' : 'coma (,)';
      const fieldPills = res.matchedFields
        .map((f) => '<span class="csv-meta-pill">' + escapeHtml(FIELD_LABELS_ES[f] || f) + '</span>')
        .join('');
      const sampleHtml = res.products
        .slice(0, 3)
        .map((p) => {
          const st = Data.getStockStatus(p);
          return (
            '<div class="csv-sample-item">' +
              '<div style="min-width:0;flex:1;">' +
                '<div class="csv-sample-name">' + escapeHtml(p.nombre) + '</div>' +
                '<div class="csv-sample-meta">' +
                  escapeHtml(p.sku) + ' · ' + escapeHtml(p.categoria) +
                  (p.ubicacion ? ' · ' + escapeHtml(p.ubicacion) : '') +
                '</div>' +
              '</div>' +
              '<div class="csv-sample-stock tabular">' +
                '<div>' + p.stock + ' uds</div>' +
                '<span class="badge ' + st.badgeClass + '" style="margin-top:3px;">' + st.label + '</span>' +
              '</div>' +
            '</div>'
          );
        })
        .join('');

      previewHtml =
        '<div class="csv-preview-box">' +
          '<div class="csv-preview-head">' +
            '<div>' +
              '<div class="csv-preview-file">' + escapeHtml(preview.fileName) + '</div>' +
              '<div class="csv-preview-stats tabular">' +
                '<strong>' + res.products.length + ' productos</strong> adaptados · ' +
                res.categories.length + (res.categories.length === 1 ? ' categoría' : ' categorías') +
                (alertCount > 0 ? ' · ' + alertCount + ' alertas' : '') +
                ' · Separador: ' + delimName +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div>' +
            '<div class="field-hint" style="margin-bottom:6px;font-weight:700;">Columnas detectadas automáticamente:</div>' +
            '<div class="csv-chips-row">' + fieldPills + '</div>' +
          '</div>' +

          '<div class="csv-sample-list">' +
            sampleHtml +
            (res.products.length > 3
              ? '<div class="field-hint" style="text-align:center;">… y ' + (res.products.length - 3) + ' productos más listos para importar</div>'
              : '') +
          '</div>' +

          '<div>' +
            '<div class="field-hint" style="margin-bottom:6px;font-weight:700;">¿Cómo quieres importar los datos?</div>' +
            '<div class="csv-mode-grid">' +
              '<button type="button" class="csv-mode-btn' + (preview.mode === 'replace' ? ' active' : '') + '" data-csv-mode="replace">Reemplazar inventario</button>' +
              '<button type="button" class="csv-mode-btn' + (preview.mode === 'merge' ? ' active' : '') + '" data-csv-mode="merge">Añadir y combinar</button>' +
            '</div>' +
          '</div>' +

          '<div class="csv-action-row">' +
            '<button type="button" id="btn-cancel-csv" class="btn btn-secondary">Cancelar</button>' +
            '<button type="button" id="btn-confirm-csv" class="btn btn-primary">' +
              icon('check', 18) + '<span>Importar ' + res.products.length + '</span>' +
            '</button>' +
          '</div>' +
        '</div>';
    }

    const totalProducts = state.products.length;
    const totalCategories = getActiveCategories().length;
    const totalValue = state.products.reduce(
      (acc, p) => acc + (Number(p.stock) || 0) * (Number(p.precioCoste) || 0),
      0
    );

    els.mainContent.innerHTML =
      '<section class="view-section">' +
        '<div class="settings-top-bar" style="margin-bottom:16px;">' +
          '<h2 class="settings-top-title">Extras · Importar y exportar Excel</h2>' +
        '</div>' +

        '<div class="extras-grid">' +
          '<div class="settings-card extras-card">' +
            '<div class="extras-card-body">' +
              '<h3 class="settings-card-title">' + icon('upload', 18) + '<span>Subir inventario (CSV)</span></h3>' +
              '<p class="settings-card-desc">Importa cualquier archivo <strong>.csv</strong> de Excel o Google Sheets. StockApp detecta automáticamente las columnas y adapta tus categorías.</p>' +

              '<label for="csv-file-input" id="csv-dropzone" class="csv-dropzone">' +
                '<input id="csv-file-input" class="csv-file-input" type="file" accept=".csv,text/csv,application/vnd.ms-excel,text/plain">' +
                '<span class="csv-dropzone-icon">' + icon('upload', 19) + '</span>' +
                '<span class="csv-dropzone-title">Arrastra tu archivo CSV aquí</span>' +
                '<span class="csv-dropzone-sub">Compatible con separador «;» o «,», UTF-8 y Excel en español</span>' +
                '<span class="csv-dropzone-btn">Seleccionar archivo .csv</span>' +
              '</label>' +

              previewHtml +
            '</div>' +
          '</div>' +

          '<div class="settings-card extras-card">' +
            '<div class="extras-card-body">' +
              '<h3 class="settings-card-title">' + icon('fileSpreadsheet', 18) + '<span>Exportar inventario (CSV)</span></h3>' +
              '<p class="settings-card-desc">Genera una copia lista para abrir en Microsoft Excel con stock, valoración, caducidades, ubicaciones, proveedores y teléfonos.</p>' +

              '<div class="export-summary-box tabular">' +
                '<div class="export-summary-row"><span>Productos incluidos</span><strong>' + totalProducts + ' artículos</strong></div>' +
                '<div class="export-summary-row"><span>Categorías activas</span><strong>' + totalCategories + ' categorías</strong></div>' +
                '<div class="export-summary-row"><span>Valoración actual</span><strong>' + Data.formatEuro(totalValue) + '</strong></div>' +
              '</div>' +
            '</div>' +

            '<button type="button" id="btn-export-csv" class="btn btn-dark btn-full">' +
              icon('download', 17) +
              '<span>Generar y descargar CSV (Excel)</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</section>';

    const fileInput = document.getElementById('csv-file-input');
    const dropzone = document.getElementById('csv-dropzone');

    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) handleCsvFileSelected(file);
        e.target.value = '';
      });
    }

    if (dropzone) {
      ['dragenter', 'dragover'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.add('is-dragover');
        });
      });
      ['dragleave', 'drop'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.remove('is-dragover');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleCsvFileSelected(file);
      });
    }

    document.querySelectorAll('[data-csv-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.csvPreview) return;
        state.csvPreview.mode = btn.dataset.csvMode;
        renderExtras();
      });
    });

    const cancelCsvBtn = document.getElementById('btn-cancel-csv');
    if (cancelCsvBtn) {
      cancelCsvBtn.addEventListener('click', () => {
        state.csvPreview = null;
        state.csvError = '';
        renderExtras();
      });
    }

    const confirmCsvBtn = document.getElementById('btn-confirm-csv');
    if (confirmCsvBtn) {
      confirmCsvBtn.addEventListener('click', applyImportedCsv);
    }

    const exportBtn = document.getElementById('btn-export-csv');
    if (exportBtn) {
      exportBtn.addEventListener('click', downloadInventoryCsv);
    }
  }

  /* ========================================================================
     Pantalla 5 — Ajustes (protegidos con PIN 1234 + Control de caducidades)
     ======================================================================== */

  function handlePinDigit(digit) {
    if (state.activeTab !== 'ajustes' || state.settingsUnlocked || state.pinError) return;
    if (state.pinBuffer.length >= 4) return;
    state.pinBuffer += String(digit);
    updatePinDotsUI();

    if (state.pinBuffer.length === 4) {
      if (state.pinBuffer === SETTINGS_PIN) {
        state.settingsUnlocked = true;
        state.pinBuffer = '';
        state.pinError = false;
        renderAjustes();
        showToast('Ajustes desbloqueados');
      } else {
        state.pinError = true;
        updatePinDotsUI();
        setTimeout(() => {
          state.pinBuffer = '';
          state.pinError = false;
          if (state.activeTab === 'ajustes' && !state.settingsUnlocked) {
            updatePinDotsUI();
          }
        }, 650);
      }
    }
  }

  function handlePinBackspace() {
    if (state.activeTab !== 'ajustes' || state.settingsUnlocked || state.pinError) return;
    if (!state.pinBuffer.length) return;
    state.pinBuffer = state.pinBuffer.slice(0, -1);
    updatePinDotsUI();
  }

  function handlePinClear() {
    if (state.activeTab !== 'ajustes' || state.settingsUnlocked) return;
    state.pinBuffer = '';
    state.pinError = false;
    updatePinDotsUI();
  }

  function updatePinDotsUI() {
    const dotsWrap = document.getElementById('pin-dots');
    const errorEl = document.getElementById('pin-error-msg');
    if (!dotsWrap) return;

    const dots = dotsWrap.querySelectorAll('.pin-dot');
    dots.forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < state.pinBuffer.length && !state.pinError);
      dot.classList.toggle('error', state.pinError);
    });
    dotsWrap.classList.toggle('is-shake', state.pinError);
    if (errorEl) {
      errorEl.textContent = state.pinError ? 'PIN incorrecto. Inténtalo de nuevo.' : '';
    }
  }

  function renderAjustesPinScreen() {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    els.mainContent.innerHTML =
      '<section class="view-section pin-screen">' +
        '<div class="pin-card">' +
          '<div class="pin-lock-badge">' + icon('lock', 24) + '</div>' +
          '<h2 class="pin-title">Acceso restringido a Ajustes</h2>' +
          '<p class="pin-subtitle">Introduce el PIN de 4 dígitos para configurar StockApp.</p>' +
          '<div id="pin-dots" class="pin-dots" aria-label="PIN introducido">' +
            '<span class="pin-dot"></span>' +
            '<span class="pin-dot"></span>' +
            '<span class="pin-dot"></span>' +
            '<span class="pin-dot"></span>' +
          '</div>' +
          '<p id="pin-error-msg" class="pin-error-msg" role="alert"></p>' +
          '<div class="pin-keypad">' +
            keys
              .map(
                (k) =>
                  '<button type="button" class="pin-key tabular" data-pin-digit="' + k + '">' + k + '</button>'
              )
              .join('') +
            '<button type="button" class="pin-key pin-key-action" id="pin-btn-clear">Borrar</button>' +
            '<button type="button" class="pin-key tabular" data-pin-digit="0">0</button>' +
            '<button type="button" class="pin-key pin-key-action" id="pin-btn-back" aria-label="Eliminar último dígito">' +
              icon('deleteKey', 20) +
            '</button>' +
          '</div>' +
        '</div>' +
      '</section>';

    els.mainContent.querySelectorAll('[data-pin-digit]').forEach((btn) => {
      btn.addEventListener('click', () => handlePinDigit(btn.dataset.pinDigit));
    });

    const clearBtn = document.getElementById('pin-btn-clear');
    if (clearBtn) clearBtn.addEventListener('click', handlePinClear);

    const backBtn = document.getElementById('pin-btn-back');
    if (backBtn) backBtn.addEventListener('click', handlePinBackspace);

    updatePinDotsUI();
  }

  function renderAjustes() {
    if (!state.settingsUnlocked) {
      renderAjustesPinScreen();
      return;
    }

    const activeTpl = Data.getTemplate(state.settings.activeTemplate);
    const expiryChecked = isTrackExpiryEnabled();
    const templatesHtml = Data.TEMPLATE_ORDER.map((id) => {
      const tpl = Data.TEMPLATES[id];
      const isActive = tpl.id === activeTpl.id;
      return (
        '<button type="button" class="template-card' + (isActive ? ' active' : '') + '" data-select-template="' + escapeHtml(tpl.id) + '">' +
          '<span class="template-icon">' + icon(tpl.icon, 20) + '</span>' +
          '<div class="template-info">' +
            '<div class="template-name-row">' +
              '<span class="template-name">' + escapeHtml(tpl.label) + '</span>' +
              (isActive ? '<span class="template-active-pill">Activa</span>' : '') +
            '</div>' +
            '<div class="template-desc">' + escapeHtml(tpl.subtitle) + ' · ' + tpl.products.length + ' productos</div>' +
          '</div>' +
        '</button>'
      );
    }).join('');

    els.mainContent.innerHTML =
      '<section class="view-section">' +
        '<div class="settings-stack">' +
          '<div class="settings-top-bar">' +
            '<h2 class="settings-top-title">Ajustes</h2>' +
            '<button type="button" id="btn-lock-settings" class="btn-lock-settings">' +
              icon('lock', 14) + '<span>Bloquear</span>' +
            '</button>' +
          '</div>' +

          '<div class="settings-card">' +
            '<h3 class="settings-card-title">' + icon('store', 19) + '<span>Nombre del negocio</span></h3>' +
            '<p class="settings-card-desc">Se muestra al instante en la cabecera y en los pedidos enviados por WhatsApp.</p>' +
            '<div class="field">' +
              '<label for="input-business-name" class="field-label">Nombre visible en la app</label>' +
              '<input id="input-business-name" type="text" class="field-input" maxlength="48" placeholder="Ej. Ferretería San Martín" value="' + escapeHtml(state.settings.businessName) + '">' +
            '</div>' +
          '</div>' +

          '<div class="settings-card">' +
            '<div class="toggle-row">' +
              '<div>' +
                '<h3 class="settings-card-title" style="margin-bottom:4px;">' + icon('calendar', 18) + '<span>Control de caducidades</span></h3>' +
                '<p class="settings-card-desc" style="margin-bottom:0;">Muestra fechas de caducidad, avisos de 15 días en tarjetas y la sección «Próximos a caducar» en Alertas.</p>' +
              '</div>' +
              '<label class="switch" aria-label="Activar o desactivar control de caducidades">' +
                '<input id="toggle-track-expiry" type="checkbox"' + (expiryChecked ? ' checked' : '') + '>' +
                '<span class="switch-slider"></span>' +
              '</label>' +
            '</div>' +
          '</div>' +

          '<div class="settings-card">' +
            '<h3 class="settings-card-title">' + icon('sparkles', 19) + '<span>Plantilla de negocio en 1 clic</span></h3>' +
            '<p class="settings-card-desc">Cambia catálogo, categorías, ubicaciones, caducidades, proveedores y alertas al instante según el comercio.</p>' +
            '<div class="template-grid">' + templatesHtml + '</div>' +
          '</div>' +

          '<div class="settings-card">' +
            '<h3 class="settings-card-title">' + icon('rotateCcw', 18) + '<span>Resetear plantilla actual</span></h3>' +
            '<p class="settings-card-desc">Restaura los productos, el nombre por defecto y el historial inicial de la plantilla activa.</p>' +
            '<button type="button" id="btn-reset-template" class="btn-discreet">' +
              icon('rotateCcw', 16) +
              '<span>Resetear plantilla actual (' + escapeHtml(activeTpl.label) + ')</span>' +
            '</button>' +
          '</div>' +

          '<div class="settings-card">' +
            '<h3 class="settings-card-title">' + icon('smartphone', 19) + '<span>Instalar en iPhone y Android</span></h3>' +
            '<p class="settings-card-desc">Usa StockApp a pantalla completa como app nativa (100 % offline):</p>' +
            '<ul class="pwa-tip-list">' +
              '<li><strong>iPhone (Safari):</strong> pulsa <em>Compartir</em> → <em>«Añadir a pantalla de inicio»</em>.</li>' +
              '<li><strong>Android (Chrome):</strong> menú superior → <em>«Instalar aplicación»</em>.</li>' +
            '</ul>' +
          '</div>' +
        '</div>' +
      '</section>';

    const lockBtn = document.getElementById('btn-lock-settings');
    if (lockBtn) {
      lockBtn.addEventListener('click', () => {
        state.settingsUnlocked = false;
        state.pinBuffer = '';
        state.pinError = false;
        renderAjustes();
        showToast('Ajustes bloqueados', 'info');
      });
    }

    const inputName = document.getElementById('input-business-name');
    if (inputName) {
      inputName.addEventListener('input', (e) => {
        updateBusinessName(e.target.value);
      });
    }

    const expiryToggle = document.getElementById('toggle-track-expiry');
    if (expiryToggle) {
      expiryToggle.addEventListener('change', (e) => {
        toggleTrackExpiry(e.target.checked);
      });
    }

    document.querySelectorAll('[data-select-template]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleSelectTemplate(btn.dataset.selectTemplate);
      });
    });

    const resetBtn = document.getElementById('btn-reset-template');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => openConfirmResetModal());
    }
  }

  function renderActiveTab() {
    switch (state.activeTab) {
      case 'inventario':
        renderInventario();
        break;
      case 'alertas':
        renderAlertas();
        break;
      case 'extras':
        renderExtras();
        break;
      case 'ajustes':
        renderAjustes();
        break;
      case 'resumen':
      default:
        renderResumen();
        break;
    }
  }

  /* ========================================================================
     Escáner de códigos de barras y QR (html5-qrcode)
     ======================================================================== */

  async function stopActiveScanner() {
    if (!activeScanner) return;
    const instance = activeScanner;
    activeScanner = null;
    try {
      const st = typeof instance.getState === 'function' ? instance.getState() : 2;
      if (st === 2 || st === 3) {
        await instance.stop();
      }
    } catch (_) {}
    try {
      await instance.clear();
    } catch (_) {}
  }

  function openScannerModal(options) {
    const mode = (options && options.mode) || 'inventory';
    const formDraft = options && options.draft ? options.draft : null;
    const editingId = options && options.editingId ? options.editingId : null;

    scannerLock = false;
    state.modal = { type: 'scanner', mode };

    openModal(
      '<div class="modal-sheet">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h2 class="sheet-title">' + icon('scanLine', 19) + ' Escanear código</h2>' +
          '<button type="button" class="sheet-close" id="btn-close-scanner" aria-label="Cerrar escáner">' + icon('x', 20) + '</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<div class="scanner-stage">' +
            '<div class="scanner-reader-wrap" id="scanner-reader-wrap">' +
              '<div id="qr-reader" class="scanner-reader"></div>' +
            '</div>' +
            '<p class="scanner-hint" id="scanner-hint">Apunta con la cámara trasera al código de barras o QR del producto.</p>' +
            '<div id="scanner-error-zone"></div>' +
            (mode === 'sku-fill'
              ? '<button type="button" id="btn-back-to-form" class="btn btn-secondary btn-full">Volver a la ficha</button>'
              : '') +
          '</div>' +
        '</div>' +
      '</div>'
    );

    const closeBtn = document.getElementById('btn-close-scanner');
    if (closeBtn) {
      closeBtn.addEventListener('click', async () => {
        await stopActiveScanner();
        if (mode === 'sku-fill') {
          openProductModal(editingId, 'datos', formDraft);
        } else {
          closeModal();
        }
      });
    }

    const backBtn = document.getElementById('btn-back-to-form');
    if (backBtn) {
      backBtn.addEventListener('click', async () => {
        await stopActiveScanner();
        openProductModal(editingId, 'datos', formDraft);
      });
    }

    startCameraScanner(mode, editingId, formDraft);
  }

  function showScannerError(message) {
    const wrap = document.getElementById('scanner-reader-wrap');
    const hint = document.getElementById('scanner-hint');
    const errZone = document.getElementById('scanner-error-zone');
    if (wrap) wrap.hidden = true;
    if (hint) hint.hidden = true;
    if (errZone) {
      errZone.innerHTML =
        '<div class="scanner-error-card">' +
          icon('camera', 26) +
          '<strong>No se pudo abrir la cámara</strong>' +
          '<p>' + escapeHtml(message) + '</p>' +
        '</div>';
    }
  }

  async function startCameraScanner(mode, editingId, formDraft) {
    await stopActiveScanner();

    if (typeof window.Html5Qrcode === 'undefined') {
      showScannerError('La librería del escáner no está disponible en este momento. Recarga la app con conexión una vez para guardarla en caché.');
      return;
    }

    if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      showScannerError('El acceso a la cámara requiere abrir la app desde HTTPS (como tu enlace de Vercel) o en localhost.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showScannerError('Tu navegador no permite acceso directo a la cámara desde esta vista.');
      return;
    }

    const readerEl = document.getElementById('qr-reader');
    if (!readerEl) return;

    try {
      const qr = new window.Html5Qrcode('qr-reader');
      activeScanner = qr;

      await qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 240, height: 150 },
          aspectRatio: 1.333
        },
        async (decodedText) => {
          if (scannerLock) return;
          scannerLock = true;
          const cleanCode = String(decodedText || '').trim();
          if (navigator.vibrate) {
            try { navigator.vibrate(60); } catch (_) {}
          }
          await stopActiveScanner();
          handleDecodedBarcode(cleanCode, mode, editingId, formDraft);
        },
        () => {}
      );
    } catch (err) {
      activeScanner = null;
      const msg = String((err && (err.message || err.name)) || err || '');
      if (/NotAllowed|Permission|denied/i.test(msg)) {
        showScannerError('Has denegado el permiso de cámara. Actívalo en los ajustes del navegador (Safari o Chrome) y vuelve a intentarlo.');
      } else if (/NotFound|DevicesNotFound/i.test(msg)) {
        showScannerError('No se ha detectado ninguna cámara disponible en este dispositivo.');
      } else {
        showScannerError('No se ha podido iniciar la cámara trasera. Comprueba que ninguna otra app la esté usando.');
      }
    }
  }

  function handleDecodedBarcode(code, mode, editingId, formDraft) {
    if (!code) {
      closeModal();
      return;
    }

    if (mode === 'sku-fill') {
      const nextDraft = Object.assign({}, formDraft || {}, { sku: code.toUpperCase() });
      openProductModal(editingId, 'datos', nextDraft);
      showToast('Código leído: ' + code.toUpperCase());
      return;
    }

    const normalized = code.toLowerCase();
    const match = state.products.find(
      (p) => (p.sku || '').trim().toLowerCase() === normalized
    );

    if (match) {
      openQuickScanStockModal(match.id);
    } else {
      openScanNotFoundModal(code.toUpperCase());
    }
  }

  function openQuickScanStockModal(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) {
      closeModal();
      return;
    }
    const st = Data.getStockStatus(product);
    state.modal = { type: 'quick-scan', productId };

    openModal(
      '<div class="modal-sheet">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h2 class="sheet-title">Producto escaneado</h2>' +
          '<button type="button" class="sheet-close" data-close-modal="1" aria-label="Cerrar">' + icon('x', 20) + '</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<div class="quick-scan-header">' +
            renderProductThumbHtml(product, false) +
            '<div style="min-width:0;flex:1;">' +
              '<h3 class="product-name">' + escapeHtml(product.nombre) + '</h3>' +
              '<div class="product-tags">' +
                '<span class="sku-tag tabular">' + escapeHtml(product.sku) + '</span>' +
                '<span class="badge ' + st.badgeClass + '">' + st.label + '</span>' +
              '</div>' +
              (product.ubicacion
                ? '<div class="location-line">' + icon('mapPin', 13) + '<span>' + escapeHtml(product.ubicacion) + '</span></div>'
                : '') +
            '</div>' +
          '</div>' +

          '<div class="quick-scan-stepper">' +
            '<button type="button" id="qs-minus" class="stepper-btn" aria-label="Restar 1 unidad"' + (product.stock <= 0 ? ' disabled' : '') + '>' +
              icon('minus', 22) +
            '</button>' +
            '<div class="quick-scan-count tabular" id="qs-count">' +
              product.stock +
              '<span class="stepper-unit">uds (mín. ' + product.stockMinimo + ')</span>' +
            '</div>' +
            '<button type="button" id="qs-plus" class="stepper-btn stepper-btn-plus" aria-label="Sumar 1 unidad">' +
              icon('plus', 22) +
            '</button>' +
          '</div>' +

          '<div class="confirm-row">' +
            '<button type="button" id="qs-open-full" class="btn btn-secondary">Ver ficha</button>' +
            '<button type="button" id="qs-scan-again" class="btn btn-primary">' +
              icon('scanLine', 17) + '<span>Escanear otro</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    document.getElementById('qs-minus').addEventListener('click', () => {
      adjustStock(product.id, -1, 'Salida por escáner');
      openQuickScanStockModal(product.id);
    });
    document.getElementById('qs-plus').addEventListener('click', () => {
      adjustStock(product.id, 1, 'Entrada por escáner');
      openQuickScanStockModal(product.id);
    });
    document.getElementById('qs-open-full').addEventListener('click', () => {
      openProductModal(product.id, 'datos');
    });
    document.getElementById('qs-scan-again').addEventListener('click', () => {
      openScannerModal({ mode: 'inventory' });
    });
  }

  function openScanNotFoundModal(code) {
    state.modal = { type: 'scan-not-found', code };
    openModal(
      '<div class="modal-sheet">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h2 class="sheet-title">Código no encontrado</h2>' +
          '<button type="button" class="sheet-close" data-close-modal="1" aria-label="Cerrar">' + icon('x', 20) + '</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<p style="margin:0 0 14px;font-size:0.9375rem;color:var(--slate-600);line-height:1.5;">No existe ningún producto con el código <strong class="sku-tag tabular">' + escapeHtml(code) + '</strong>. ¿Quieres crear un nuevo producto con este código?</p>' +
          '<div class="sheet-actions" style="margin-top:8px;">' +
            '<button type="button" id="btn-create-from-scan" class="btn btn-primary btn-full">' +
              icon('plus', 18) + '<span>Crear nuevo producto con este código</span>' +
            '</button>' +
            '<button type="button" id="btn-rescan-code" class="btn btn-secondary btn-full">' +
              icon('scanLine', 17) + '<span>Escanear otro código</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    document.getElementById('btn-create-from-scan').addEventListener('click', () => {
      openProductModal(null, 'datos', { sku: code });
    });
    document.getElementById('btn-rescan-code').addEventListener('click', () => {
      openScannerModal({ mode: 'inventory' });
    });
  }

  /* ========================================================================
     Modales / Bottom Sheets (Producto con Fotos + Caducidad + Historial)
     ======================================================================== */

  function openModal(html) {
    els.modalRoot.innerHTML = html;
    els.modalRoot.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    stopActiveScanner();
    state.modal = null;
    els.modalRoot.hidden = true;
    els.modalRoot.innerHTML = '';
    document.body.style.overflow = '';
  }

  function openProductModal(productId, initialTab, draftOverride) {
    const existing = productId ? state.products.find((p) => p.id === productId) : null;
    const isEdit = Boolean(existing);
    const activeModalTab = isEdit && initialTab === 'historial' ? 'historial' : 'datos';
    state.modal = { type: 'product', productId: existing ? existing.id : null, tab: activeModalTab };

    const cats = getActiveCategories();
    const baseProduct = existing || {
      nombre: '',
      sku: '',
      categoria: cats[0] || 'Otros',
      ubicacion: '',
      stock: 10,
      stockMinimo: 5,
      precioCoste: '',
      proveedor: '',
      telefonoProveedor: '',
      fechaCaducidad: '',
      imagen: '',
      notas: '',
      movimientos: []
    };
    const p = Object.assign({}, baseProduct, draftOverride || {});

    const movCount = Array.isArray(p.movimientos) ? p.movimientos.length : 0;
    const tabsHtml = isEdit
      ? '<div class="modal-tabs" role="tablist">' +
          '<button type="button" class="modal-tab' + (activeModalTab === 'datos' ? ' active' : '') + '" data-modal-tab="datos">' +
            icon('package', 16) + '<span>Datos</span>' +
          '</button>' +
          '<button type="button" class="modal-tab' + (activeModalTab === 'historial' ? ' active' : '') + '" data-modal-tab="historial">' +
            icon('clock', 16) + '<span>Historial</span><span class="modal-tab-count tabular">' + movCount + '</span>' +
          '</button>' +
        '</div>'
      : '';

    let bodyHtml = '';

    if (activeModalTab === 'historial' && existing) {
      const movs = Service.getMovements(state.products, existing.id);
      const movListHtml = movs.length
        ? '<div class="mov-list">' +
          movs
            .map((m) => {
              const isPos = m.delta > 0;
              const deltaTxt = (isPos ? '+' : '') + m.delta + (Math.abs(m.delta) === 1 ? ' ud' : ' uds');
              return (
                '<div class="mov-item">' +
                  '<div class="mov-item-left">' +
                    '<span class="mov-reason">' + escapeHtml(m.motivo || 'Ajuste') + '</span>' +
                    '<span class="mov-time">' + icon('clock', 12) + '<span>' + escapeHtml(Data.formatMovementTime(m.timestamp)) + '</span></span>' +
                  '</div>' +
                  '<div class="mov-item-right tabular">' +
                    '<span class="mov-delta ' + (isPos ? 'mov-delta-pos' : 'mov-delta-neg') + '">' + deltaTxt + '</span>' +
                    '<span class="mov-after">Stock: ' + m.stockResultante + ' uds</span>' +
                  '</div>' +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        : '<div class="empty-state" style="padding:20px 14px;">' +
            '<p class="empty-desc">Aún no hay movimientos registrados para este producto.</p>' +
          '</div>';

      bodyHtml =
        '<div class="restock-summary tabular" style="margin-bottom:14px;">' +
          '<span><strong>' + escapeHtml(existing.nombre) + '</strong></span>' +
          '<span>Actual: <strong>' + existing.stock + ' uds</strong></span>' +
        '</div>' +

        '<form id="movement-form" class="mov-recorder">' +
          '<h3 class="mov-recorder-title">Registrar movimiento con motivo</h3>' +
          '<div class="mov-dir-grid">' +
            '<button type="button" class="mov-dir-btn active-out" data-mov-dir="out">' + icon('minus', 16) + '<span>Salida</span></button>' +
            '<button type="button" class="mov-dir-btn" data-mov-dir="in">' + icon('plus', 16) + '<span>Entrada</span></button>' +
          '</div>' +
          '<div class="form-row-2">' +
            '<div class="field">' +
              '<label for="m-qty" class="field-label">Unidades</label>' +
              '<input id="m-qty" type="number" inputmode="numeric" min="1" step="1" class="field-input tabular" value="1" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="m-note" class="field-label">Nota corta (opcional)</label>' +
              '<input id="m-note" type="text" maxlength="40" class="field-input" placeholder="Ej. Ticket #42">' +
            '</div>' +
          '</div>' +
          '<div class="field">' +
            '<span class="field-label">Motivo rápido</span>' +
            '<div class="reason-chips">' +
              Data.MOVEMENT_REASONS.map(
                (r, i) =>
                  '<button type="button" class="reason-chip' + (i === 0 ? ' active' : '') + '" data-mov-reason="' + escapeHtml(r) + '">' +
                    escapeHtml(r) +
                  '</button>'
              ).join('') +
            '</div>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary btn-full">' +
            icon('check', 18) + '<span>Registrar movimiento</span>' +
          '</button>' +
        '</form>' +

        '<div class="section-header" style="margin:6px 0 10px;">' +
          '<h3 class="section-title" style="font-size:0.9rem;">Últimos movimientos</h3>' +
        '</div>' +
        movListHtml;
    } else {
      const catOptions = cats
        .map(
          (cat) =>
            '<option value="' + escapeHtml(cat) + '"' + (p.categoria === cat ? ' selected' : '') + '>' +
              escapeHtml(cat) +
            '</option>'
        )
        .join('');

      const isAlertItem = isEdit && (Number(p.stock) || 0) <= (Number(p.stockMinimo) || 0);
      const waDirectUrl =
        isAlertItem && Data.sanitizePhone(p.telefonoProveedor)
          ? Data.buildWhatsAppUrl(p.telefonoProveedor, p.proveedor, state.settings.businessName, [p])
          : '';

      const waBannerHtml = waDirectUrl
        ? '<div class="wa-inline-box">' +
            '<span class="wa-inline-text">Este producto está bajo mínimos (' + p.stock + ' / ' + p.stockMinimo + ' uds). Puedes pedir reposición directa a ' + escapeHtml(p.proveedor || 'tu proveedor') + ':</span>' +
            '<a class="btn-whatsapp btn-whatsapp-full" href="' + escapeHtml(waDirectUrl) + '" target="_blank" rel="noopener noreferrer">' +
              icon('messageCircle', 18) + '<span>Pedir por WhatsApp</span>' +
            '</a>' +
          '</div>'
        : '';

      const vis = Data.getCategoryVisual(p.categoria);
      const previewInner = p.imagen
        ? '<img class="product-thumb-img" src="' + escapeHtml(p.imagen) + '" alt="Foto del producto">'
        : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:' + vis.bg + ';color:' + vis.color + ';">' +
            icon(vis.icon, 28) +
          '</div>';

      const expiryFieldHtml = isTrackExpiryEnabled()
        ? '<div class="field">' +
            '<label for="f-caducidad" class="field-label">Fecha de caducidad (opcional)</label>' +
            '<input id="f-caducidad" name="fechaCaducidad" type="date" class="field-input tabular" value="' + escapeHtml(p.fechaCaducidad || '') + '">' +
          '</div>'
        : '';

      bodyHtml =
        waBannerHtml +
        '<form id="product-form" class="form-grid">' +
          '<div class="photo-picker-row">' +
            '<div id="photo-preview-box" class="photo-preview-box">' + previewInner + '</div>' +
            '<div class="photo-picker-controls">' +
              '<span class="field-label">Foto del producto (opcional)</span>' +
              '<div class="photo-btn-group">' +
                '<label class="btn-photo btn-photo-primary">' +
                  icon('camera', 15) + '<span>Hacer foto</span>' +
                  '<input id="input-photo-camera" type="file" accept="image/*" capture="environment" class="csv-file-input">' +
                '</label>' +
                '<label class="btn-photo">' +
                  icon('image', 15) + '<span>Galería</span>' +
                  '<input id="input-photo-gallery" type="file" accept="image/*" class="csv-file-input">' +
                '</label>' +
                '<button type="button" id="btn-remove-photo" class="btn-photo btn-photo-remove"' + (p.imagen ? '' : ' hidden') + '>' +
                  icon('trash2', 14) + '<span>Quitar</span>' +
                '</button>' +
              '</div>' +
              '<span class="field-hint">Se comprime automáticamente para ahorrar espacio.</span>' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label for="f-nombre" class="field-label">Nombre del producto *</label>' +
            '<input id="f-nombre" name="nombre" type="text" class="field-input" required maxlength="80" placeholder="Ej. Llave inglesa ajustable 250mm" value="' + escapeHtml(p.nombre) + '">' +
          '</div>' +

          '<div class="form-row-2">' +
            '<div class="field">' +
              '<label for="f-sku" class="field-label">SKU / Código de barras</label>' +
              '<div class="sku-input-row">' +
                '<input id="f-sku" name="sku" type="text" class="field-input" maxlength="32" placeholder="Ej. HER-024" value="' + escapeHtml(p.sku) + '">' +
                '<button type="button" id="btn-scan-sku" class="btn-scan-inline" title="Escanear código" aria-label="Escanear código de barras">' +
                  icon('scanLine', 18) +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-categoria" class="field-label">Categoría</label>' +
              '<select id="f-categoria" name="categoria" class="field-select">' + catOptions + '</select>' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label for="f-ubicacion" class="field-label">Ubicación en el almacén</label>' +
            '<input id="f-ubicacion" name="ubicacion" type="text" class="field-input" maxlength="60" placeholder="Ej. Pasillo 2 - Estantería B, Mostrador…" value="' + escapeHtml(p.ubicacion) + '">' +
          '</div>' +

          '<div class="form-row-2">' +
            '<div class="field">' +
              '<label for="f-stock" class="field-label">Stock actual (uds) *</label>' +
              '<input id="f-stock" name="stock" type="number" inputmode="numeric" min="0" step="1" class="field-input tabular" required value="' + escapeHtml(p.stock) + '">' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-min" class="field-label">Stock mínimo *</label>' +
              '<input id="f-min" name="stockMinimo" type="number" inputmode="numeric" min="0" step="1" class="field-input tabular" required value="' + escapeHtml(p.stockMinimo) + '">' +
            '</div>' +
          '</div>' +

          '<div class="form-row-2">' +
            '<div class="field">' +
              '<label for="f-precio" class="field-label">Precio de coste (€) *</label>' +
              '<input id="f-precio" name="precioCoste" type="number" inputmode="decimal" min="0" step="0.01" class="field-input tabular" required placeholder="0.00" value="' + escapeHtml(p.precioCoste) + '">' +
            '</div>' +
            expiryFieldHtml +
          '</div>' +

          '<div class="form-divider">' + icon('truck', 14) + '<span>Proveedor y WhatsApp</span></div>' +

          '<div class="form-row-2">' +
            '<div class="field">' +
              '<label for="f-proveedor" class="field-label">Proveedor</label>' +
              '<input id="f-proveedor" name="proveedor" type="text" class="field-input" maxlength="60" placeholder="Ej. ElectroNorte S.L." value="' + escapeHtml(p.proveedor) + '">' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-telefono" class="field-label">Teléfono WhatsApp</label>' +
              '<input id="f-telefono" name="telefonoProveedor" type="tel" inputmode="tel" class="field-input tabular" maxlength="20" placeholder="34600112233" value="' + escapeHtml(p.telefonoProveedor) + '">' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label for="f-notas" class="field-label">Notas internas</label>' +
            '<textarea id="f-notas" name="notas" class="field-textarea" maxlength="220" placeholder="Ej. Pedido mínimo, formato de caja, lote…">' + escapeHtml(p.notas) + '</textarea>' +
          '</div>' +

          '<div class="sheet-actions">' +
            '<button type="submit" class="btn btn-primary btn-full">' +
              icon('check', 18) +
              '<span>' + (isEdit ? 'Guardar cambios' : 'Añadir producto') + '</span>' +
            '</button>' +
            (isEdit
              ? '<div id="delete-zone">' +
                  '<button type="button" id="btn-ask-delete" class="btn btn-danger-ghost btn-full">' +
                    icon('trash2', 17) + '<span>Eliminar producto</span>' +
                  '</button>' +
                '</div>'
              : '') +
          '</div>' +
        '</form>';
    }

    openModal(
      '<div class="modal-sheet">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h2 class="sheet-title">' + (isEdit ? 'Ficha del producto' : 'Nuevo producto') + '</h2>' +
          '<button type="button" class="sheet-close" data-close-modal="1" aria-label="Cerrar">' + icon('x', 20) + '</button>' +
        '</div>' +
        tabsHtml +
        '<div class="sheet-body">' + bodyHtml + '</div>' +
      '</div>'
    );

    if (isEdit) {
      els.modalRoot.querySelectorAll('[data-modal-tab]').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          openProductModal(existing.id, tabBtn.dataset.modalTab);
        });
      });
    }

    const movForm = document.getElementById('movement-form');
    if (movForm && existing) {
      let movDir = 'out';
      let movReason = Data.MOVEMENT_REASONS[0];

      const dirBtns = Array.from(movForm.querySelectorAll('[data-mov-dir]'));
      const reasonBtns = Array.from(movForm.querySelectorAll('[data-mov-reason]'));

      function syncMovSelection() {
        dirBtns.forEach((b) => {
          b.classList.remove('active-out', 'active-in');
          if (b.dataset.movDir === movDir) {
            b.classList.add(movDir === 'out' ? 'active-out' : 'active-in');
          }
        });
        reasonBtns.forEach((b) => {
          b.classList.toggle('active', b.dataset.movReason === movReason);
        });
      }

      dirBtns.forEach((b) => {
        b.addEventListener('click', () => {
          movDir = b.dataset.movDir;
          if (movDir === 'in' && movReason === 'Venta') movReason = 'Reposición';
          if (movDir === 'out' && movReason === 'Reposición') movReason = 'Venta';
          syncMovSelection();
        });
      });

      reasonBtns.forEach((b) => {
        b.addEventListener('click', () => {
          movReason = b.dataset.movReason;
          syncMovSelection();
        });
      });

      movForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const qty = document.getElementById('m-qty').value;
        const note = document.getElementById('m-note').value;
        recordManualMovement(existing.id, movDir, qty, movReason, note);
      });
    }

    const form = document.getElementById('product-form');
    if (form) {
      let currentImage = p.imagen || '';
      const previewBox = document.getElementById('photo-preview-box');
      const removePhotoBtn = document.getElementById('btn-remove-photo');
      const catSelect = document.getElementById('f-categoria');

      function refreshPhotoPreview() {
        if (!previewBox) return;
        if (currentImage) {
          previewBox.innerHTML = '<img class="product-thumb-img" src="' + escapeHtml(currentImage) + '" alt="Foto del producto">';
        } else {
          const v = Data.getCategoryVisual(catSelect ? catSelect.value : p.categoria);
          previewBox.innerHTML =
            '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:' + v.bg + ';color:' + v.color + ';">' +
              icon(v.icon, 28) +
            '</div>';
        }
        if (removePhotoBtn) {
          removePhotoBtn.hidden = !currentImage;
        }
      }

      async function onPhotoChosen(file) {
        if (!file) return;
        try {
          currentImage = await compressProductImage(file);
          refreshPhotoPreview();
          showToast('Foto añadida y comprimida');
        } catch (err) {
          showToast((err && err.message) || 'No se pudo procesar la imagen', 'info');
        }
      }

      const camInput = document.getElementById('input-photo-camera');
      const galInput = document.getElementById('input-photo-gallery');
      if (camInput) {
        camInput.addEventListener('change', (e) => {
          const f = e.target.files && e.target.files[0];
          if (f) onPhotoChosen(f);
          e.target.value = '';
        });
      }
      if (galInput) {
        galInput.addEventListener('change', (e) => {
          const f = e.target.files && e.target.files[0];
          if (f) onPhotoChosen(f);
          e.target.value = '';
        });
      }
      if (removePhotoBtn) {
        removePhotoBtn.addEventListener('click', () => {
          currentImage = '';
          refreshPhotoPreview();
        });
      }
      if (catSelect) {
        catSelect.addEventListener('change', () => {
          if (!currentImage) refreshPhotoPreview();
        });
      }

      function readFormDraft() {
        const fd = new FormData(form);
        return {
          nombre: String(fd.get('nombre') || ''),
          sku: String(fd.get('sku') || ''),
          categoria: String(fd.get('categoria') || cats[0] || 'Otros'),
          ubicacion: String(fd.get('ubicacion') || ''),
          stock: fd.get('stock'),
          stockMinimo: fd.get('stockMinimo'),
          precioCoste: fd.get('precioCoste'),
          fechaCaducidad: isTrackExpiryEnabled()
            ? String(fd.get('fechaCaducidad') || '')
            : (p.fechaCaducidad || ''),
          proveedor: String(fd.get('proveedor') || ''),
          telefonoProveedor: String(fd.get('telefonoProveedor') || ''),
          notas: String(fd.get('notas') || ''),
          imagen: currentImage
        };
      }

      const scanSkuBtn = document.getElementById('btn-scan-sku');
      if (scanSkuBtn) {
        scanSkuBtn.addEventListener('click', () => {
          openScannerModal({
            mode: 'sku-fill',
            editingId: existing ? existing.id : null,
            draft: readFormDraft()
          });
        });
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const nombre = String(fd.get('nombre') || '').trim();
        if (!nombre) return;
        const payload = {
          nombre,
          sku: String(fd.get('sku') || '').trim().toUpperCase(),
          categoria: String(fd.get('categoria') || cats[0] || 'Otros'),
          ubicacion: String(fd.get('ubicacion') || '').trim(),
          stock: Math.max(0, parseInt(fd.get('stock'), 10) || 0),
          stockMinimo: Math.max(0, parseInt(fd.get('stockMinimo'), 10) || 0),
          precioCoste: Math.max(0, parseFloat(String(fd.get('precioCoste') || '0').replace(',', '.')) || 0),
          fechaCaducidad: isTrackExpiryEnabled()
            ? String(fd.get('fechaCaducidad') || '').trim()
            : (p.fechaCaducidad || ''),
          imagen: currentImage,
          proveedor: String(fd.get('proveedor') || '').trim(),
          telefonoProveedor: Data.sanitizePhone(fd.get('telefonoProveedor')),
          notas: String(fd.get('notas') || '').trim()
        };
        saveProductForm(payload, existing ? existing.id : null);
      });
    }

    const askDeleteBtn = document.getElementById('btn-ask-delete');
    if (askDeleteBtn && existing) {
      askDeleteBtn.addEventListener('click', () => {
        const zone = document.getElementById('delete-zone');
        if (!zone) return;
        zone.innerHTML =
          '<div class="confirm-box">' +
            '<p>¿Seguro que quieres eliminar este producto del inventario?</p>' +
            '<div class="confirm-row">' +
              '<button type="button" id="btn-cancel-delete" class="btn btn-secondary">Cancelar</button>' +
              '<button type="button" id="btn-confirm-delete" class="btn btn-danger">Sí, eliminar</button>' +
            '</div>' +
          '</div>';
        document.getElementById('btn-cancel-delete').addEventListener('click', () => openProductModal(existing.id, 'datos'));
        document.getElementById('btn-confirm-delete').addEventListener('click', () => deleteProduct(existing.id));
      });
    }
  }

  function openRestockModal(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;
    const suggested = Data.getSuggestedOrderQty(product);
    const presets = Array.from(new Set([5, 10, suggested, 25])).slice(0, 4);
    state.modal = { type: 'restock', productId };

    openModal(
      '<div class="modal-sheet">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h2 class="sheet-title">Reposición rápida</h2>' +
          '<button type="button" class="sheet-close" data-close-modal="1" aria-label="Cerrar">' + icon('x', 20) + '</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<p style="margin:0 0 12px;font-weight:700;color:var(--slate-900);">' + escapeHtml(product.nombre) + '</p>' +
          '<div class="restock-summary tabular">' +
            '<span>Stock actual: <strong>' + product.stock + ' uds</strong></span>' +
            '<span>Nuevo stock: <strong id="restock-preview">' + (product.stock + suggested) + ' uds</strong></span>' +
          '</div>' +
          '<div class="field">' +
            '<label for="f-restock-qty" class="field-label">Unidades a añadir</label>' +
            '<input id="f-restock-qty" type="number" inputmode="numeric" min="1" step="1" class="field-input tabular" value="' + suggested + '">' +
          '</div>' +
          '<div class="restock-chips">' +
            presets
              .map(
                (q) =>
                  '<button type="button" class="restock-chip' + (q === suggested ? ' active' : '') + '" data-restock-preset="' + q + '">+' + q + '</button>'
              )
              .join('') +
          '</div>' +
          '<button type="button" id="btn-confirm-restock" class="btn btn-primary btn-full">' +
            icon('packagePlus', 18) +
            '<span id="restock-btn-label">Añadir +' + suggested + ' uds al stock</span>' +
          '</button>' +
        '</div>' +
      '</div>'
    );

    const qtyInput = document.getElementById('f-restock-qty');
    const previewEl = document.getElementById('restock-preview');
    const btnLabel = document.getElementById('restock-btn-label');

    function syncRestockUI(val) {
      const n = Math.max(1, parseInt(val, 10) || 1);
      if (previewEl) previewEl.textContent = product.stock + n + ' uds';
      if (btnLabel) btnLabel.textContent = 'Añadir +' + n + ' uds al stock';
      document.querySelectorAll('.restock-chip').forEach((chip) => {
        chip.classList.toggle('active', parseInt(chip.dataset.restockPreset, 10) === n);
      });
    }

    qtyInput.addEventListener('input', (e) => syncRestockUI(e.target.value));

    document.querySelectorAll('.restock-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const q = parseInt(chip.dataset.restockPreset, 10);
        qtyInput.value = q;
        syncRestockUI(q);
      });
    });

    document.getElementById('btn-confirm-restock').addEventListener('click', () => {
      restockProduct(product.id, qtyInput.value);
    });
  }

  function openConfirmResetModal() {
    const activeTpl = Data.getTemplate(state.settings.activeTemplate);
    state.modal = { type: 'confirm-reset' };
    openModal(
      '<div class="modal-sheet">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-header">' +
          '<h2 class="sheet-title">Resetear plantilla actual</h2>' +
          '<button type="button" class="sheet-close" data-close-modal="1" aria-label="Cerrar">' + icon('x', 20) + '</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<p style="margin:0 0 18px;font-size:0.9375rem;color:var(--slate-600);line-height:1.5;">Se restaurarán los <strong>' + activeTpl.products.length + ' productos</strong>, el historial inicial de movimientos y el nombre por defecto de la plantilla <strong>' + escapeHtml(activeTpl.label) + '</strong>.</p>' +
          '<div class="confirm-row">' +
            '<button type="button" class="btn btn-secondary" data-close-modal="1">Cancelar</button>' +
            '<button type="button" id="btn-do-reset" class="btn btn-primary">Resetear ahora</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    document.getElementById('btn-do-reset').addEventListener('click', handleResetCurrentTemplate);
  }

  /* ========================================================================
     Delegación de eventos global
     ======================================================================== */

  function bindGlobalEvents() {
    els.headerAddBtn.querySelector('.header-action-icon').innerHTML = icon('plus', 16);
    document.querySelectorAll('.nav-icon[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon, 20);
    });

    els.headerAddBtn.addEventListener('click', () => openProductModal(null, 'datos'));

    els.navItems.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    window.addEventListener('online', () => updateOfflineBanner(true));
    window.addEventListener('offline', () => updateOfflineBanner(false));

    els.mainContent.addEventListener('click', (e) => {
      if (e.target.closest('a[href]')) {
        return;
      }

      const openNewBtn = e.target.closest('[data-open-new]');
      if (openNewBtn) {
        openProductModal(null, 'datos');
        return;
      }

      const gotoBtn = e.target.closest('[data-goto-tab]');
      if (gotoBtn) {
        switchTab(gotoBtn.dataset.gotoTab);
        return;
      }

      const catChip = e.target.closest('.chip[data-cat]');
      if (catChip) {
        state.selectedCategory = catChip.dataset.cat;
        renderInventoryListOnly();
        return;
      }

      const stepBtn = e.target.closest('[data-step-id]');
      if (stepBtn) {
        e.stopPropagation();
        const delta = parseInt(stepBtn.dataset.stepDelta, 10) || 0;
        adjustStock(stepBtn.dataset.stepId, delta);
        return;
      }

      if (e.target.closest('[data-stepper-stop]')) {
        return;
      }

      const restockBtn = e.target.closest('[data-restock-id]');
      if (restockBtn) {
        e.stopPropagation();
        openRestockModal(restockBtn.dataset.restockId);
        return;
      }

      const editCard = e.target.closest('[data-edit-id]');
      if (editCard) {
        openProductModal(editCard.dataset.editId, 'datos');
      }
    });

    els.mainContent.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const editCard = e.target.closest('.product-card[data-edit-id]');
      if (editCard && !e.target.closest('button')) {
        e.preventDefault();
        openProductModal(editCard.dataset.editId, 'datos');
      }
    });

    els.modalRoot.addEventListener('click', (e) => {
      if (e.target === els.modalRoot || e.target.closest('[data-close-modal]')) {
        closeModal();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.modalRoot.hidden) {
        closeModal();
        return;
      }
      if (state.activeTab === 'ajustes' && !state.settingsUnlocked && els.modalRoot.hidden) {
        if (/^[0-9]$/.test(e.key)) {
          e.preventDefault();
          handlePinDigit(e.key);
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          handlePinBackspace();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handlePinClear();
        }
      }
    });
  }

  /* ========================================================================
     Service Worker (solo HTTP/HTTPS)
     ======================================================================== */

  function registerServiceWorker() {
    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' || window.location.protocol === 'http:')
    ) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  function init() {
    bindGlobalEvents();
    updateOfflineBanner(false);
    updateGlobalChrome();
    renderActiveTab();
    registerServiceWorker();
  }

  init();
})();
