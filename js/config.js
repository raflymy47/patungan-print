/* ==========================================================================
   PatunganPrint — config.js
   Konfigurasi harga, katalog ATK, PIN mitra, utilitas, dan LAYER PENYIMPANAN.

   Layer penyimpanan (PPStore) punya 2 mode, dipilih otomatis:
   1. MODE SUPABASE (online, antar perangkat) -> jika SUPABASE_URL & SUPABASE_KEY diisi
      - Pesanan : tabel public.orders
      - PDF     : Storage bucket "pdf"
      - Realtime: Supabase Realtime (postgres_changes)
   2. MODE LOKAL (offline, 1 browser saja) -> jika kosong
      - Pesanan : localStorage, PDF: IndexedDB, sinkron: BroadcastChannel
   ========================================================================== */

/* ==== ISI DENGAN DATA PROJECT SUPABASE KAMU ====
   Supabase Dashboard -> tombol "Connect" (atau Settings -> API Keys).
   SUPABASE_KEY = Publishable key (sb_publishable_...) atau legacy "anon" key.
   JANGAN PERNAH isi dengan secret / service_role key! */
const SUPABASE_URL = 'https://dbtqhwjknujtqyxfirdb.supabase.co';
const SUPABASE_KEY = 'sb_publishable_GS9OwnMuIB7rCEs4f5d0rg_jZzRrlEm';
const SUPABASE_BUCKET = 'pdf';

const PP_CONFIG = {
  APP_NAME: 'PatunganPrint',
  SERVICE_FEE: 1000,          // Biaya layanan platform, dibayar mahasiswa per pesanan
  COMMISSION_RATE: 0.10,      // Komisi platform dari pendapatan penyedia (10%)

  /* ---------- Area pemesan (untuk mencari Teman Print terdekat) ---------- */
  ZONES: {
    gerbang:  { label: 'Sekitar Gerbang Utama' },
    belakang: { label: 'Belakang Kampus' },
    asrama:   { label: 'Area Asrama' },
  },

  /* ---------- Penyedia jasa print ----------
     type 'teman' = Teman Print (individu dengan printer rumahan)
     type 'pro'   = Mitra Pro (tukang print / fotokopi)
     pin          = PIN login dashboard penyedia (demo)
     Data penyedia di bawah ini contoh untuk demo. */
  PROVIDERS: [
    { id: 'pro-berkah', type: 'pro',   name: 'Fotokopi Berkah Kampus', zone: 'gerbang',  pickup: 'Depan Gedung Kuliah Bersama', pin: '1234', color: true },
    { id: 'tp-andi',    type: 'teman', name: 'Andi (Kos Melati)',      zone: 'gerbang',  pickup: 'Teras Kos Melati',            pin: '1111', color: true },
    { id: 'tp-sari',    type: 'teman', name: 'Bu Sari',                zone: 'belakang', pickup: 'Warung Bu Sari',              pin: '2222', color: false },
    { id: 'tp-dimas',   type: 'teman', name: 'Dimas (Asrama Putra)',   zone: 'asrama',   pickup: 'Lobi Asrama Putra',           pin: '3333', color: true },
  ],

  PROVIDER_TYPES: {
    teman: { label: 'Teman Print', icon: '🏠' },
    pro:   { label: 'Mitra Pro',   icon: '🏪' },
  },

  /* ---------- Aturan routing ----------
     Pesanan dikirim ke Mitra Pro jika salah satu terpenuhi; selain itu ke Teman Print. */
  ROUTING: {
    MAX_TEMAN_SHEETS: 50,     // > 50 lembar (halaman × rangkap) -> Mitra Pro
    PRO_PAPER: ['F4'],        // ukuran kertas yang hanya dilayani Mitra Pro
  },
  MAX_FILE_MB: 25,            // Batas ukuran PDF
  PAYMENT_TIMEOUT_SEC: 600,   // Batas waktu bayar QRIS (10 menit)

  PRINT_TYPES: {
    bw:    { label: 'Hitam Putih', price: 500,  desc: 'Rp500/hal' },
    color: { label: 'Warna',       price: 1500, desc: 'Rp1.500/hal' },
  },

  PAPER_SIZES: {
    A4: { label: 'A4', desc: '21 × 29,7 cm' },
    F4: { label: 'F4', desc: '21,5 × 33 cm' },
  },

  BINDING: {
    none:   { label: 'Tanpa Jilid', price: 0 },
    lakban: { label: 'Lakban',      price: 3000 },
    spiral: { label: 'Spiral',      price: 5000 },
  },

  ATK_CATALOG: [
    { id: 'pulpen', name: 'Pulpen Hitam',        price: 3000, icon: '🖊️' },
    { id: 'map',    name: 'Map Plastik',         price: 4000, icon: '📁' },
    { id: 'folio',  name: 'Kertas Folio 5 Lbr',  price: 2000, icon: '📄' },
    { id: 'stabilo',name: 'Stabilo',             price: 5000, icon: '🖍️' },
  ],

  // Urutan status pesanan
  STATUS: {
    paid:     { label: 'Pembayaran Diterima', short: 'Baru',     step: 1, color: 'amber'   },
    printing: { label: 'Sedang Dicetak',      short: 'Dicetak',  step: 2, color: 'blue'    },
    ready:    { label: 'Siap Diambil',        short: 'Siap',     step: 3, color: 'emerald' },
    done:     { label: 'Selesai',             short: 'Selesai',  step: 4, color: 'slate'   },
  },
};

/* --------------------------------------------------------------------------
   Utilitas umum
   -------------------------------------------------------------------------- */
const PPUtils = {
  rupiah(n) {
    return 'Rp' + Math.round(n || 0).toLocaleString('id-ID');
  },

  escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  },

  formatBytes(b) {
    if (!b) return '0 KB';
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB';
    return (b / 1024 / 1024).toFixed(1) + ' MB';
  },

  formatTime(ts) {
    return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  },

  formatDateTime(ts) {
    return new Date(ts).toLocaleString('id-ID', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  },

  timeAgo(ts) {
    const s = Math.floor((Date.now() - ts) / 1000);
    if (s < 45) return 'baru saja';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' mnt lalu';
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' jam lalu';
    return PPUtils.formatDateTime(ts);
  },

  isToday(ts) {
    const d = new Date(ts), n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  },

  // Kode order: PP-DDMM-XXXXXX (6 karakter acak, tanpa huruf mirip 0/O, 1/I)
  // Kode ini juga jadi "kunci" mahasiswa untuk melacak pesanannya, jadi dibuat sulit ditebak.
  generateOrderCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let rand = '';
    for (let i = 0; i < 6; i++) rand += chars[Math.floor(Math.random() * chars.length)];
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `PP-${dd}${mm}-${rand}`;
  },

  // Hitung rincian harga. Dipakai di student.js (dan bisa dipakai server nanti).
  calculatePrice({ pages = 0, copies = 1, printType = 'bw', binding = 'none', atk = {} }) {
    const C = PP_CONFIG;
    const hasDoc = pages > 0;
    const print = hasDoc ? pages * copies * C.PRINT_TYPES[printType].price : 0;
    const bindingCost = hasDoc ? C.BINDING[binding].price * copies : 0;

    const atkItems = C.ATK_CATALOG
      .filter((a) => (atk[a.id] || 0) > 0)
      .map((a) => ({ id: a.id, name: a.name, price: a.price, qty: atk[a.id], subtotal: a.price * atk[a.id] }));
    const atkTotal = atkItems.reduce((s, a) => s + a.subtotal, 0);

    const hasItems = hasDoc || atkTotal > 0;
    const service = hasItems ? C.SERVICE_FEE : 0;
    const mitraTotal = print + bindingCost + atkTotal;           // nilai pekerjaan penyedia
    const commission = Math.round(mitraTotal * C.COMMISSION_RATE); // komisi platform
    const providerEarning = mitraTotal - commission;             // diterima penyedia

    return {
      print, binding: bindingCost, atk: atkTotal, atkItems, service,
      mitraTotal, commission, providerEarning, total: mitraTotal + service,
    };
  },

  getProvider(id) {
    return PP_CONFIG.PROVIDERS.find((p) => p.id === id) || null;
  },

  /* Routing otomatis: tentukan penyedia untuk sebuah pesanan.
     statuses = { providerId: { online: true/false } } (tanpa data = dianggap online) */
  routeOrder({ pages = 0, copies = 1, printType = 'bw', paperSize = 'A4', binding = 'none', atkCount = 0, zone = 'gerbang' }, statuses = {}) {
    const C = PP_CONFIG;
    const isOnline = (p) => statuses[p.id]?.online !== false;
    const pro = C.PROVIDERS.filter((p) => p.type === 'pro');
    const pickPro = (reason) => {
      const target = pro.find(isOnline) || pro[0];
      return { provider: target, reason, fallback: false };
    };

    if (!pages && atkCount) return pickPro('Hanya titip ATK → dikerjakan Mitra Pro');
    if (!pages) return { provider: null, reason: 'Upload PDF atau pilih ATK dulu', fallback: false };

    const sheets = pages * copies;
    const reasons = [];
    if (binding !== 'none') reasons.push('perlu jilid');
    if (C.ROUTING.PRO_PAPER.includes(paperSize)) reasons.push(`kertas ${paperSize}`);
    if (sheets > C.ROUTING.MAX_TEMAN_SHEETS) reasons.push(`${sheets} lembar (> ${C.ROUTING.MAX_TEMAN_SHEETS})`);
    if (atkCount) reasons.push('ada titip ATK');
    if (reasons.length) return pickPro(`Pesanan kompleks (${reasons.join(', ')}) → Mitra Pro`);

    // Print biasa -> Teman Print online, utamakan yang satu area
    const candidates = C.PROVIDERS.filter((p) => p.type === 'teman' && isOnline(p) && (printType !== 'color' || p.color));
    const sameZone = candidates.find((p) => p.zone === zone);
    if (sameZone) return { provider: sameZone, reason: 'Print biasa → Teman Print terdekat yang online', fallback: false };
    if (candidates[0]) return { provider: candidates[0], reason: 'Print biasa → Teman Print online di area lain', fallback: false };

    const res = pickPro('Tidak ada Teman Print online → dialihkan ke Mitra Pro');
    res.fallback = true;
    return res;
  },
};

/* --------------------------------------------------------------------------
   PPStore — layer penyimpanan data
   --------------------------------------------------------------------------
   API (semua async, sama untuk kedua mode):
     PPStore.mode                        -> 'supabase' | 'local'
     PPStore.getOrders()                 -> Array pesanan (terbaru dulu)
     PPStore.getOrder(code)              -> Objek pesanan / null
     PPStore.createOrder(order, file)    -> simpan pesanan + file PDF
     PPStore.updateOrder(code, patch)    -> ubah status / data pesanan
     PPStore.getFile(code)               -> Blob PDF / null
     PPStore.getProviderStatuses()       -> { providerId: { online } }
     PPStore.setProviderStatus(id, on)   -> ubah status online/offline penyedia
     PPStore.clearAll()                  -> hapus semua data demo
     PPStore.subscribe(fn)               -> dengarkan perubahan (real-time)
   -------------------------------------------------------------------------- */

/* ===================== MODE LOKAL ===================== */
function createLocalStore() {
  const ORDERS_KEY = 'pp_orders';
  const STATUS_KEY = 'pp_provider_status';
  const FILE_FALLBACK_PREFIX = 'pp_file_';
  const DB_NAME = 'patungan-print';
  const DB_STORE = 'files';
  const CHANNEL_NAME = 'patungan-print-sync';

  const listeners = new Set();
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL_NAME) : null;

  function readOrders() {
    try { return JSON.parse(localStorage.getItem(ORDERS_KEY)) || []; }
    catch { return []; }
  }
  function writeOrders(orders) {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  }

  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB tidak tersedia'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }
  function idb(mode, action) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, mode);
      const req = action(tx.objectStore(DB_STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    }));
  }
  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  async function saveFile(code, file) {
    try {
      await idb('readwrite', (s) => s.put(file, code));
    } catch (err) {
      console.warn('[PPStore] IndexedDB gagal, pakai fallback localStorage', err);
      if (file.size > 3 * 1024 * 1024) throw new Error('File terlalu besar untuk mode penyimpanan cadangan (maks 3 MB). Jalankan lewat Live Server.');
      localStorage.setItem(FILE_FALLBACK_PREFIX + code, await blobToDataURL(file));
    }
  }

  async function getFile(code) {
    try {
      const blob = await idb('readonly', (s) => s.get(code));
      if (blob) return blob;
    } catch (err) { console.warn('[PPStore] gagal membaca IndexedDB', err); }
    const dataUrl = localStorage.getItem(FILE_FALLBACK_PREFIX + code);
    if (dataUrl) return (await fetch(dataUrl)).blob();
    return null;
  }

  function notify(type, payload) {
    const msg = { type, payload, at: Date.now() };
    if (channel) channel.postMessage(msg);
    listeners.forEach((fn) => { try { fn(msg); } catch (e) { console.error(e); } });
  }
  // Pesan BroadcastChannel bisa tiba sebelum localStorage tab lain ikut ter-update,
  // jadi diberi jeda singkat. Event "storage" (yang pasti datang setelah data
  // tersimpan) juga didengarkan sebagai cadangan.
  if (channel) channel.onmessage = (e) => setTimeout(() => listeners.forEach((fn) => fn(e.data)), 200);
  window.addEventListener('storage', (e) => {
    if (e.key === ORDERS_KEY || e.key === null) listeners.forEach((fn) => fn({ type: 'sync', at: Date.now() }));
    if (e.key === STATUS_KEY) listeners.forEach((fn) => fn({ type: 'provider:status', at: Date.now() }));
  });

  return {
    mode: 'local',
    auth: null, // login penyedia memakai PIN (lihat PP_CONFIG.PROVIDERS)
    async getOrders() { return readOrders().sort((a, b) => b.createdAt - a.createdAt); },
    async getOrder(code) { return readOrders().find((o) => o.code === code) || null; },
    async createOrder(order, file) {
      if (file) await saveFile(order.code, file);
      const orders = readOrders();
      orders.unshift(order);
      writeOrders(orders);
      notify('order:created', { code: order.code });
      return order;
    },
    async updateOrder(code, patch) {
      const orders = readOrders();
      const idx = orders.findIndex((o) => o.code === code);
      if (idx === -1) throw new Error('Pesanan tidak ditemukan: ' + code);
      const current = orders[idx];
      const updated = { ...current, ...patch, updatedAt: Date.now() };
      if (patch.status && patch.status !== current.status) {
        updated.history = [...(current.history || []), { status: patch.status, at: Date.now() }];
      }
      orders[idx] = updated;
      writeOrders(orders);
      notify('order:updated', { code, status: updated.status });
      return updated;
    },
    getFile,
    async getProviderStatuses() {
      try { return JSON.parse(localStorage.getItem(STATUS_KEY)) || {}; }
      catch { return {}; }
    },
    async setProviderStatus(id, online) {
      const all = await this.getProviderStatuses();
      all[id] = { online, updatedAt: Date.now() };
      localStorage.setItem(STATUS_KEY, JSON.stringify(all));
      notify('provider:status', { id, online });
    },
    async clearAll() {
      readOrders().forEach((o) => localStorage.removeItem(FILE_FALLBACK_PREFIX + o.code));
      localStorage.removeItem(ORDERS_KEY);
      localStorage.removeItem('pp_active_order');
      try { await idb('readwrite', (s) => s.clear()); } catch { /* abaikan */ }
      notify('orders:cleared', {});
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/* ===================== MODE SUPABASE ===================== */
function createSupabaseStore(url, key) {
  const sb = window.supabase.createClient(url, key);
  const TABLE = 'orders';
  const STATUS_TABLE = 'provider_status';
  const listeners = new Set();
  let realtimeStarted = false;

  // Tabel: code (PK), status, created_at, updated_at (epoch ms), data (jsonb berisi seluruh objek pesanan)
  const toRow = (o) => ({ code: o.code, status: o.status, created_at: o.createdAt, updated_at: o.updatedAt, data: o });
  const fromRow = (r) => ({ ...r.data, code: r.code, status: r.status, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) });
  const filePath = (code) => `${code}.pdf`;

  function fail(error, context) {
    console.error(`[PPStore/Supabase] ${context}`, error);
    throw new Error(`${context}: ${error.message || error}`);
  }

  function notifyLocal(type, payload) {
    const msg = { type, payload, at: Date.now() };
    listeners.forEach((fn) => { try { fn(msg); } catch (e) { console.error(e); } });
  }

  function startRealtime() {
    if (realtimeStarted) return;
    realtimeStarted = true;
    const emit = (type, payload) => listeners.forEach((fn) => { try { fn({ type, payload, at: Date.now() }); } catch (e) { console.error(e); } });
    sb.channel('orders-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, (payload) => {
        emit(payload.eventType === 'DELETE' ? 'order:deleted' : 'order:remote', payload);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: STATUS_TABLE }, (payload) => {
        emit('provider:status', payload);
      })
      .subscribe((status) => console.info('[PPStore/Supabase] realtime:', status));
  }

  return {
    mode: 'supabase',
    auth: null, // login penyedia memakai PIN (lihat PP_CONFIG.PROVIDERS)

    async getOrders() {
      const { data, error } = await sb.from(TABLE).select('*').order('created_at', { ascending: false }).limit(500);
      if (error) fail(error, 'Gagal mengambil pesanan');
      return data.map(fromRow);
    },

    async getOrder(code) {
      const { data, error } = await sb.from(TABLE).select('*').eq('code', code).maybeSingle();
      if (error) fail(error, 'Gagal mengambil pesanan');
      return data ? fromRow(data) : null;
    },

    async createOrder(order, file) {
      if (file) {
        const { error: upErr } = await sb.storage.from(SUPABASE_BUCKET)
          .upload(filePath(order.code), file, { contentType: 'application/pdf', cacheControl: '3600' });
        if (upErr) fail(upErr, 'Gagal upload PDF');
      }
      const { error } = await sb.from(TABLE).insert(toRow(order));
      if (error) fail(error, 'Gagal menyimpan pesanan');
      notifyLocal('order:created', { code: order.code });
      return order;
    },

    async updateOrder(code, patch) {
      const current = await this.getOrder(code);
      if (!current) throw new Error('Pesanan tidak ditemukan: ' + code);
      const updated = { ...current, ...patch, updatedAt: Date.now() };
      if (patch.status && patch.status !== current.status) {
        updated.history = [...(current.history || []), { status: patch.status, at: Date.now() }];
      }
      const { error } = await sb.from(TABLE).update(toRow(updated)).eq('code', code);
      if (error) fail(error, 'Gagal mengubah status');
      notifyLocal('order:updated', { code, status: updated.status });
      return updated;
    },

    async getProviderStatuses() {
      const { data, error } = await sb.from(STATUS_TABLE).select('*');
      if (error) {
        console.warn('[PPStore/Supabase] tabel provider_status belum ada? Jalankan supabase-providers.sql', error);
        return {};
      }
      return Object.fromEntries(data.map((r) => [r.provider_id, { online: r.online, updatedAt: Number(r.updated_at) }]));
    },

    async setProviderStatus(id, online) {
      const { error } = await sb.from(STATUS_TABLE)
        .upsert({ provider_id: id, online, updated_at: Date.now() }, { onConflict: 'provider_id' });
      if (error) fail(error, 'Gagal mengubah status online (sudah menjalankan supabase-providers.sql?)');
      notifyLocal('provider:status', { id, online });
    },

    async getFile(code) {
      const { data, error } = await sb.storage.from(SUPABASE_BUCKET).download(filePath(code));
      if (error) { console.warn('[PPStore/Supabase] download gagal', error); return null; }
      return data;
    },

    async clearAll() {
      const { data: rows } = await sb.from(TABLE).select('code');
      const paths = (rows || []).map((r) => filePath(r.code));
      if (paths.length) await sb.storage.from(SUPABASE_BUCKET).remove(paths);
      const { error } = await sb.from(TABLE).delete().neq('code', '');
      if (error) fail(error, 'Gagal menghapus data');
      localStorage.removeItem('pp_active_order');
      notifyLocal('orders:cleared', {});
    },

    subscribe(fn) {
      listeners.add(fn);
      startRealtime();
      return () => listeners.delete(fn);
    },
  };
}

/* ===================== PILIH MODE ===================== */
const PPStore = (() => {
  if (SUPABASE_URL && SUPABASE_KEY) {
    if (window.supabase?.createClient) {
      console.info('[PatunganPrint] Mode SUPABASE aktif (online, antar perangkat)');
      return createSupabaseStore(SUPABASE_URL, SUPABASE_KEY);
    }
    console.error('[PatunganPrint] supabase-js gagal dimuat. Kembali ke mode lokal.');
  } else {
    console.info('[PatunganPrint] Mode LOKAL aktif (isi SUPABASE_URL & SUPABASE_KEY untuk mode online)');
  }
  return createLocalStore();
})();
