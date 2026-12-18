/* ==========================================================================
   PatunganPrint — student.js
   Halaman mahasiswa: upload PDF (PDF.js), kalkulator harga real-time,
   kode order, pembayaran QRIS (simulasi), dan pelacakan status real-time.
   ========================================================================== */
(() => {
  'use strict';

  const C = PP_CONFIG;
  const U = PPUtils;
  const S = PPStore;
  const $ = (sel) => document.querySelector(sel);
  const ACTIVE_KEY = 'pp_active_order';

  // PDF.js worker
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  /* ---------------- State ---------------- */
  const state = {
    file: null,
    fileName: '',
    fileSize: 0,
    pages: 0,
    copies: 1,
    printType: 'bw',
    paperSize: 'A4',
    binding: 'none',
    atk: {},              // { pulpen: 2, ... }
    zone: localStorage.getItem('pp_zone') || 'gerbang',
    statuses: {},         // status online penyedia
    pendingCode: null,    // kode order saat modal QRIS terbuka
    trackingCode: null,   // kode order yang sedang dilacak
    lastStatus: null,
  };
  let countdownTimer = null;
  let pollTimer = null;

  // Mode Supabase: mahasiswa tidak login, jadi status dicek berkala (setiap 4 detik)
  // lewat fungsi aman get_order_public. Mode lokal tetap real-time via BroadcastChannel.
  function startPolling() {
    stopPolling();
    if (S.mode !== 'supabase') return;
    pollTimer = setInterval(() => { if (!document.hidden) onStoreChange(); }, 4000);
  }
  function stopPolling() {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  /* ---------------- Toast ---------------- */
  function toast(msg, type = 'info') {
    const colors = {
      info: 'bg-slate-900 text-white',
      success: 'bg-emerald-600 text-white',
      error: 'bg-rose-600 text-white',
      violet: 'bg-violet-700 text-white',
    };
    const el = document.createElement('div');
    el.className = `toast pointer-events-auto rounded-2xl px-4 py-3 text-sm font-semibold ${colors[type] || colors.info}`;
    el.textContent = msg;
    $('#toastWrap').appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      setTimeout(() => el.remove(), 300);
    }, 3200);
  }

  /* ---------------- Render pilihan (pill) ---------------- */
  function renderOptionGroup(containerId, options, key) {
    const wrap = $(containerId);
    wrap.innerHTML = Object.entries(options).map(([value, opt]) => {
      const desc = opt.desc ?? (opt.price !== undefined ? (opt.price ? '+' + U.rupiah(opt.price) : 'Gratis') : '');
      return `<button type="button" class="opt-pill" data-key="${key}" data-value="${value}">
                <span class="opt-label">${opt.label}</span>
                <span class="opt-desc">${desc}</span>
              </button>`;
    }).join('');
    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.opt-pill');
      if (!btn) return;
      state[key] = btn.dataset.value;
      syncOptionGroups();
      update();
    });
  }

  function syncOptionGroups() {
    document.querySelectorAll('.opt-pill').forEach((btn) => {
      btn.classList.toggle('is-active', state[btn.dataset.key] === btn.dataset.value);
      btn.classList.toggle('is-disabled', !state.pages);
    });
  }

  /* ---------------- Katalog ATK ---------------- */
  function renderAtk() {
    $('#atkList').innerHTML = C.ATK_CATALOG.map((item) => `
      <div class="flex items-center gap-3 py-2.5">
        <div class="w-10 h-10 rounded-xl bg-violet-50 grid place-items-center text-xl">${item.icon}</div>
        <div class="flex-1 min-w-0">
          <p class="font-semibold text-sm text-slate-800">${item.name}</p>
          <p class="text-xs text-violet-700 font-bold">${U.rupiah(item.price)}</p>
        </div>
        <div class="flex items-center gap-2.5">
          <button class="qty-btn minus" data-atk="${item.id}" data-delta="-1" aria-label="Kurangi ${item.name}">−</button>
          <span class="w-5 text-center font-extrabold text-slate-800" id="atk-qty-${item.id}">0</span>
          <button class="qty-btn plus" data-atk="${item.id}" data-delta="1" aria-label="Tambah ${item.name}">+</button>
        </div>
      </div>`).join('');

    $('#atkList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-atk]');
      if (!btn) return;
      const id = btn.dataset.atk;
      const next = Math.max(0, Math.min(20, (state.atk[id] || 0) + Number(btn.dataset.delta)));
      state.atk[id] = next;
      update();
    });
  }

  /* ---------------- Kalkulasi & ringkasan ---------------- */
  function getPricing() {
    return U.calculatePrice({
      pages: state.pages, copies: state.copies, printType: state.printType,
      binding: state.binding, atk: state.atk,
    });
  }

  function getRoute() {
    const atkCount = Object.values(state.atk).reduce((a, b) => a + b, 0);
    return U.routeOrder({
      pages: state.pages, copies: state.copies, printType: state.printType,
      paperSize: state.paperSize, binding: state.binding, atkCount, zone: state.zone,
    }, state.statuses);
  }

  function renderRoute() {
    const r = getRoute();
    const box = $('#routePreview');
    if (!r.provider) {
      box.innerHTML = `<p>${U.escapeHtml(r.reason)}</p>`;
      return;
    }
    const t = C.PROVIDER_TYPES[r.provider.type];
    const zoneLabel = C.ZONES[r.provider.zone]?.label || '';
    box.innerHTML = `
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-2xl ${r.provider.type === 'pro' ? 'bg-amber-100' : 'bg-emerald-100'} grid place-items-center text-xl shrink-0">${t.icon}</div>
        <div class="min-w-0">
          <p class="text-[11px] font-bold uppercase tracking-wide ${r.provider.type === 'pro' ? 'text-amber-700' : 'text-emerald-700'}">${t.label}</p>
          <p class="font-bold text-slate-800 truncate">${U.escapeHtml(r.provider.name)}</p>
          <p class="text-xs text-slate-500">📍 Ambil di ${U.escapeHtml(r.provider.pickup)} · ${U.escapeHtml(zoneLabel)}</p>
        </div>
      </div>
      <p class="mt-3 text-xs font-semibold rounded-lg px-2.5 py-2 ${r.fallback ? 'bg-amber-50 text-amber-800' : 'bg-violet-50 text-violet-800'}">🔀 ${U.escapeHtml(r.reason)}</p>`;
  }

  async function refreshStatuses() {
    try { state.statuses = await S.getProviderStatuses(); }
    catch (e) { console.warn(e); }
    renderRoute();
  }

  function update() {
    const p = getPricing();

    // qty ATK
    C.ATK_CATALOG.forEach((a) => {
      const q = state.atk[a.id] || 0;
      $(`#atk-qty-${a.id}`).textContent = q;
      document.querySelector(`[data-atk="${a.id}"][data-delta="-1"]`).disabled = q === 0;
    });

    // rangkap
    $('#copiesVal').textContent = state.copies;
    $('#copiesMinus').disabled = state.copies <= 1 || !state.pages;
    $('#copiesPlus').disabled = !state.pages;

    // ringkasan
    const rows = [];
    if (state.pages) {
      const pt = C.PRINT_TYPES[state.printType];
      rows.push([`Cetak ${pt.label} · ${state.pages} hal × ${state.copies} rangkap (${state.paperSize})`, p.print]);
      if (p.binding) rows.push([`Jilid ${C.BINDING[state.binding].label} × ${state.copies}`, p.binding]);
    }
    p.atkItems.forEach((a) => rows.push([`${a.name} × ${a.qty}`, a.subtotal]));
    if (p.service) rows.push(['Biaya Layanan Platform', p.service]);

    $('#summaryRows').innerHTML = rows.length
      ? rows.map(([label, val]) => `
          <div class="flex justify-between gap-3">
            <span class="text-slate-600">${U.escapeHtml(label)}</span>
            <span class="font-semibold text-slate-800 shrink-0">${U.rupiah(val)}</span>
          </div>`).join('')
      : `<p class="text-slate-400 text-sm text-center py-2">Belum ada item. Upload PDF atau pilih ATK.</p>`;

    $('#summaryTotal').textContent = U.rupiah(p.total);
    $('#bottomTotal').textContent = U.rupiah(p.total);

    const itemCount = (state.pages ? 1 : 0) + p.atkItems.length;
    $('#bottomHint').textContent = itemCount
      ? `${state.pages ? state.pages * state.copies + ' hal cetak' : 'Tanpa cetak'}${p.atkItems.length ? ' · ' + p.atkItems.reduce((s, a) => s + a.qty, 0) + ' ATK' : ''}`
      : 'Upload PDF atau pilih ATK';
    $('#payBtn').disabled = p.total === 0;

    syncOptionGroups();
    renderRoute();
  }

  /* ---------------- Upload & baca PDF ---------------- */
  async function handleFile(file) {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!isPdf) return toast('File harus berformat PDF', 'error');
    if (file.size > C.MAX_FILE_MB * 1024 * 1024) return toast(`Ukuran file maksimal ${C.MAX_FILE_MB} MB`, 'error');
    if (!window.pdfjsLib) return toast('PDF.js gagal dimuat. Cek koneksi internet.', 'error');

    $('#dropzone').classList.add('hidden');
    $('#fileInfo').classList.add('hidden');
    $('#fileLoading').classList.remove('hidden');

    try {
      const buffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

      state.file = file;
      state.fileName = file.name;
      state.fileSize = file.size;
      state.pages = pdf.numPages;

      await renderThumb(pdf);
      pdf.destroy();

      $('#fileName').textContent = file.name;
      $('#fileMeta').textContent = `${U.formatBytes(file.size)} · PDF`;
      $('#filePages').textContent = state.pages;
      $('#fileInfo').classList.remove('hidden');
      toast(`PDF terbaca: ${state.pages} halaman`, 'success');
    } catch (err) {
      console.error(err);
      clearFile();
      toast(err?.name === 'PasswordException' ? 'PDF terkunci password, tidak bisa dibaca' : 'Gagal membaca PDF. File mungkin rusak.', 'error');
    } finally {
      $('#fileLoading').classList.add('hidden');
      update();
    }
  }

  async function renderThumb(pdf) {
    try {
      const page = await pdf.getPage(1);
      const vp0 = page.getViewport({ scale: 1 });
      const scale = 160 / vp0.height;
      const vp = page.getViewport({ scale });
      const canvas = $('#pdfThumb');
      canvas.width = vp.width;
      canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    } catch (e) { console.warn('Thumbnail gagal', e); }
  }

  function clearFile() {
    state.file = null;
    state.fileName = '';
    state.fileSize = 0;
    state.pages = 0;
    state.copies = 1;
    $('#fileInput').value = '';
    $('#fileInfo').classList.add('hidden');
    $('#dropzone').classList.remove('hidden');
    update();
  }

  /* ---------------- PDF contoh 10 halaman (dibuat di browser) ---------------- */
  function buildSamplePdf(totalPages = 10) {
    const objects = [];        // index 0 => obj 1
    const pageIds = [];
    const FONT_ID = 3;
    let nextId = 4;

    const pageEntries = [];
    for (let i = 1; i <= totalPages; i++) {
      const pageId = nextId++;
      const contentId = nextId++;
      pageIds.push(pageId);
      const stream = [
        '0.427 0.157 0.851 RG 3 w 36 36 523 770 re S',
        '0.427 0.157 0.851 rg 36 736 523 70 re f',
        `BT /F1 26 Tf 1 1 1 rg 56 762 Td (PatunganPrint - Dokumen Contoh) Tj ET`,
        `BT /F1 120 Tf 0.427 0.157 0.851 rg 230 400 Td (${i}) Tj ET`,
        `BT /F1 16 Tf 0.2 0.2 0.3 rg 56 300 Td (Halaman ${i} dari ${totalPages}) Tj ET`,
        `BT /F1 12 Tf 0.4 0.4 0.5 rg 56 276 Td (File ini dibuat otomatis untuk uji coba cetak tanpa antre.) Tj ET`,
      ].join('\n');
      pageEntries.push({ pageId, contentId, stream });
    }

    objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] /Count ${totalPages} >>`;
    objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
    pageEntries.forEach(({ pageId, contentId, stream }) => {
      objects[pageId - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${FONT_ID} 0 R >> >> /Contents ${contentId} 0 R >>`;
      objects[contentId - 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });

    let pdf = '%PDF-1.4\n';
    const offsets = [];
    objects.forEach((body, idx) => {
      offsets.push(pdf.length);
      pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((off) => { pdf += String(off).padStart(10, '0') + ' 00000 n \n'; });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    return new Blob([pdf], { type: 'application/pdf' });
  }

  /* ---------------- Pembayaran QRIS ---------------- */
  function openPayment() {
    const name = $('#custName').value.trim();
    const p = getPricing();
    if (!p.total) return toast('Upload PDF atau pilih ATK dulu', 'error');
    if (!name) {
      $('#custName').focus();
      $('#custName').classList.add('anim-shake');
      setTimeout(() => $('#custName').classList.remove('anim-shake'), 400);
      return toast('Isi nama pemesan dulu ya', 'error');
    }

    if (!getRoute().provider) return toast('Belum ada penyedia yang bisa mengerjakan pesanan ini', 'error');

    state.pendingCode = U.generateOrderCode();
    $('#payCode').textContent = state.pendingCode;
    $('#payTotal').textContent = U.rupiah(p.total);

    // QR (payload simulasi, bukan QRIS sungguhan)
    const qrBox = $('#qrBox');
    qrBox.innerHTML = '';
    const payload = `00020101021226PATUNGANPRINT5204599953033605404${p.total}5802ID5913PATUNGANPRINT6007KAMPUS62${String(state.pendingCode.length + 4).padStart(2, '0')}01${state.pendingCode}6304SIMU`;
    if (window.QRCode) {
      new QRCode(qrBox, { text: payload, width: 220, height: 220, colorDark: '#1e1b4b', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
    } else {
      qrBox.innerHTML = '<p class="text-xs text-slate-500 text-center">QR gagal dimuat (offline). Tetap bisa simulasi bayar.</p>';
    }

    // Countdown
    let remaining = C.PAYMENT_TIMEOUT_SEC;
    const tick = () => {
      const m = String(Math.floor(remaining / 60)).padStart(2, '0');
      const s = String(remaining % 60).padStart(2, '0');
      $('#payCountdown').textContent = `${m}:${s}`;
      if (remaining-- <= 0) {
        closePayment();
        toast('Waktu pembayaran habis. Silakan ulangi.', 'error');
      }
    };
    clearInterval(countdownTimer);
    tick();
    countdownTimer = setInterval(tick, 1000);

    setStepper(2);
    $('#payModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closePayment() {
    clearInterval(countdownTimer);
    $('#payModal').classList.add('hidden');
    document.body.style.overflow = '';
    state.pendingCode = null;
    const btn = $('#confirmPayBtn');
    btn.disabled = false;
    btn.innerHTML = '✓ Saya Sudah Bayar (Simulasi)';
    setStepper(1);
  }

  async function confirmPayment() {
    const btn = $('#confirmPayBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Memverifikasi pembayaran…';

    const code = state.pendingCode;
    const p = getPricing();
    await refreshStatuses();
    const route = getRoute();
    if (!route.provider) {
      btn.disabled = false;
      btn.innerHTML = '✓ Saya Sudah Bayar (Simulasi)';
      return toast('Belum ada penyedia yang bisa mengerjakan pesanan ini', 'error');
    }
    const now = Date.now();
    const order = {
      code,
      customerName: $('#custName').value.trim(),
      customerPhone: $('#custPhone').value.trim(),
      note: $('#custNote').value.trim(),
      hasDocument: state.pages > 0,
      fileName: state.fileName || null,
      fileSize: state.fileSize || 0,
      pages: state.pages,
      copies: state.pages ? state.copies : 0,
      printType: state.printType,
      paperSize: state.paperSize,
      binding: state.binding,
      atkItems: p.atkItems,
      zone: state.zone,
      providerId: route.provider.id,
      providerType: route.provider.type,
      providerName: route.provider.name,
      pickup: route.provider.pickup,
      routeReason: route.reason,
      pricing: {
        print: p.print, binding: p.binding, atk: p.atk, service: p.service,
        mitraTotal: p.mitraTotal, commission: p.commission, providerEarning: p.providerEarning, total: p.total,
      },
      payment: { method: 'QRIS', paidAt: now, simulated: true },
      status: 'paid',
      createdAt: now,
      updatedAt: now,
      history: [{ status: 'paid', at: now }],
    };

    try {
      await new Promise((r) => setTimeout(r, 1100)); // efek verifikasi
      await S.createOrder(order, state.file);
      localStorage.setItem(ACTIVE_KEY, code);
      clearInterval(countdownTimer);
      $('#payModal').classList.add('hidden');
      document.body.style.overflow = '';
      state.pendingCode = null;
      btn.disabled = false;
      btn.innerHTML = '✓ Saya Sudah Bayar (Simulasi)';
      resetForm();
      toast('Pembayaran diterima! Pesanan dikirim ke mitra.', 'success');
      showTracker(code);
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      btn.innerHTML = '✓ Saya Sudah Bayar (Simulasi)';
      toast(err.message || 'Gagal menyimpan pesanan', 'error');
    }
  }

  function resetForm() {
    clearFile();
    state.atk = {};
    state.printType = 'bw';
    state.paperSize = 'A4';
    state.binding = 'none';
    $('#custNote').value = '';
    update();
  }

  /* ---------------- Tracker ---------------- */
  function setStepper(step) {
    document.querySelectorAll('#stepper .step-item').forEach((el) => {
      const s = Number(el.dataset.step);
      const dot = el.querySelector('span');
      el.classList.toggle('opacity-60', s > step);
      dot.className = 'w-6 h-6 rounded-full grid place-items-center ' + (s <= step ? 'bg-white text-violet-700' : 'bg-white/20');
      dot.textContent = s < step ? '✓' : s;
    });
  }

  async function showTracker(code) {
    let order = null;
    try { order = await S.getOrder(code); }
    catch (err) { toast(err.message, 'error'); return false; }
    if (!order) {
      toast('Kode pesanan tidak ditemukan', 'error');
      return false;
    }
    state.trackingCode = code;
    state.lastStatus = order.status;
    $('#viewOrder').classList.add('hidden');
    $('#bottomBar').classList.add('hidden');
    $('#viewTrack').classList.remove('hidden');
    renderTracker(order);
    startPolling();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }

  function showOrderForm() {
    state.trackingCode = null;
    stopPolling();
    $('#viewTrack').classList.add('hidden');
    $('#viewOrder').classList.remove('hidden');
    $('#bottomBar').classList.remove('hidden');
    setStepper(1);
    refreshActiveBanner();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderTracker(order) {
    const st = C.STATUS[order.status];
    $('#trackCode').textContent = order.code;
    setStepper(order.status === 'done' ? 4 : 3);

    const badgeColors = {
      paid: 'bg-amber-50 text-amber-700', printing: 'bg-blue-50 text-blue-700',
      ready: 'bg-emerald-50 text-emerald-700', done: 'bg-slate-100 text-slate-600',
    };
    const badge = $('#trackStatusBadge');
    badge.className = `inline-flex mt-3 items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full ${badgeColors[order.status]}`;
    badge.querySelector('span:last-child').textContent = st.label;

    const steps = [
      { key: 'paid',     icon: '💳', title: 'Pembayaran Diterima', desc: 'Pesanan sudah masuk ke antrean mitra.' },
      { key: 'printing', icon: '🖨️', title: 'Sedang Dicetak',      desc: order.hasDocument ? 'Dokumenmu sedang diproses mitra.' : 'Mitra sedang menyiapkan ATK-mu.' },
      { key: 'ready',    icon: '✅', title: 'Siap Diambil',        desc: 'Ambil di lokasi mitra, sebutkan kode pesanan.' },
    ];
    const currentStep = st.step;
    const timeOf = (key) => (order.history || []).find((h) => h.status === key)?.at;

    $('#timeline').innerHTML = steps.map((s, i) => {
      const stepNo = i + 1;
      const reached = currentStep >= stepNo;
      const isCurrent = currentStep === stepNo;
      const t = timeOf(s.key);
      const cls = isCurrent ? 'is-current' : (reached ? 'is-done' : '');
      return `
        <div class="timeline-step ${cls}">
          <div class="timeline-dot">${reached && !isCurrent ? '✓' : s.icon}</div>
          <div class="pt-0.5">
            <p class="font-bold text-sm ${reached ? 'text-slate-800' : 'text-slate-400'}">${s.title}</p>
            <p class="text-xs ${reached ? 'text-slate-500' : 'text-slate-300'}">${s.desc}</p>
            ${t ? `<p class="text-[11px] text-violet-600 font-semibold mt-0.5">${U.formatTime(t)}</p>` : ''}
          </div>
        </div>`;
    }).join('');

    $('#doneBanner').classList.toggle('hidden', order.status !== 'done');

    // Detail
    const rows = [];
    rows.push(['Nama', U.escapeHtml(order.customerName)]);
    if (order.hasDocument) {
      rows.push(['File', `<span class="truncate inline-block max-w-[200px] align-bottom">${U.escapeHtml(order.fileName)}</span>`]);
      rows.push(['Cetak', `${C.PRINT_TYPES[order.printType].label} · ${order.paperSize} · ${order.pages} hal × ${order.copies}`]);
      rows.push(['Jilid', C.BINDING[order.binding].label]);
    }
    if (order.atkItems?.length) rows.push(['ATK', order.atkItems.map((a) => `${U.escapeHtml(a.name)} ×${a.qty}`).join(', ')]);
    if (order.note) rows.push(['Catatan', U.escapeHtml(order.note)]);
    rows.push(['Dibayar', `${U.formatDateTime(order.payment.paidAt)} · QRIS`]);

    const prov = U.getProvider(order.providerId) || C.PROVIDERS.find((x) => x.type === 'pro');
    const type = C.PROVIDER_TYPES[order.providerType || prov.type];
    $('#trackProvider').innerHTML = `
      <p class="font-bold text-slate-700">${type.icon} Dikerjakan oleh ${type.label}</p>
      <p class="text-slate-800 font-semibold mt-1">${U.escapeHtml(order.providerName || prov.name)}</p>
      <p class="text-slate-600">📍 Ambil di ${U.escapeHtml(order.pickup || prov.pickup)}</p>
      ${order.routeReason ? `<p class="text-xs text-violet-700 mt-2">🔀 ${U.escapeHtml(order.routeReason)}</p>` : ''}`;

    $('#trackDetail').innerHTML = rows.map(([k, v]) => `
      <div class="flex justify-between gap-4">
        <span class="text-slate-500 shrink-0">${k}</span>
        <span class="font-semibold text-slate-800 text-right">${v}</span>
      </div>`).join('') + `
      <div class="flex justify-between border-t border-dashed border-violet-200 pt-2 mt-2">
        <span class="font-bold">Total</span>
        <span class="font-extrabold text-violet-700">${U.rupiah(order.pricing.total)}</span>
      </div>`;
  }

  function playStatusChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const t = ctx.currentTime;
      [[660, 0], [990, 0.14]].forEach(([f, d]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + d);
        g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.3);
        o.connect(g).connect(ctx.destination);
        o.start(t + d);
        o.stop(t + d + 0.35);
      });
      setTimeout(() => ctx.close(), 800);
    } catch { /* browser memblokir audio tanpa interaksi */ }
  }

  async function onStoreChange(msg) {
    if (msg?.type === 'provider:status') { refreshStatuses(); return; }
    refreshActiveBanner().catch(console.error);
    if (!state.trackingCode) return;
    let order;
    try { order = await S.getOrder(state.trackingCode); }
    catch (err) { return console.error(err); }
    if (!order) {
      toast('Data pesanan dihapus oleh mitra (reset demo)', 'error');
      localStorage.removeItem(ACTIVE_KEY);
      showOrderForm();
      return;
    }
    if (order.status !== state.lastStatus) {
      state.lastStatus = order.status;
      const msg = {
        printing: '🖨️ Pesananmu sedang dicetak!',
        ready: '✅ Pesananmu SIAP DIAMBIL!',
        done: '🎉 Pesanan selesai. Terima kasih!',
      }[order.status];
      if (msg) toast(msg, 'violet');
      playStatusChime();
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
      if (order.status === 'done') { localStorage.removeItem(ACTIVE_KEY); stopPolling(); }
    }
    renderTracker(order);
  }

  async function refreshActiveBanner() {
    const code = localStorage.getItem(ACTIVE_KEY);
    const banner = $('#activeOrderBanner');
    if (!code) return banner.classList.add('hidden');
    const order = await S.getOrder(code);
    if (!order || order.status === 'done') {
      localStorage.removeItem(ACTIVE_KEY);
      return banner.classList.add('hidden');
    }
    $('#activeOrderBannerText').textContent = `${order.code} · ${C.STATUS[order.status].label}`;
    banner.classList.remove('hidden');
  }

  /* ---------------- Event binding ---------------- */
  function bindEvents() {
    const dz = $('#dropzone');
    $('#fileInput').addEventListener('change', (e) => handleFile(e.target.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('is-drag'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('is-drag'); }));
    dz.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));

    $('#removeFileBtn').addEventListener('click', clearFile);
    $('#sampleBtn').addEventListener('click', () => {
      const blob = buildSamplePdf(10);
      const file = new File([blob], 'contoh-dokumen-10-hal.pdf', { type: 'application/pdf' });
      handleFile(file);
    });

    $('#copiesMinus').addEventListener('click', () => { state.copies = Math.max(1, state.copies - 1); update(); });
    $('#copiesPlus').addEventListener('click', () => { state.copies = Math.min(50, state.copies + 1); update(); });

    $('#payBtn').addEventListener('click', openPayment);
    $('#confirmPayBtn').addEventListener('click', confirmPayment);
    $('#cancelPayBtn').addEventListener('click', closePayment);
    $('#payModal').addEventListener('click', (e) => { if (e.target.id === 'payModal') closePayment(); });

    $('#newOrderBtn').addEventListener('click', showOrderForm);
    $('#copyCodeBtn').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(state.trackingCode); toast('Kode disalin', 'success'); }
      catch { toast(state.trackingCode); }
    });

    $('#activeOrderBanner').addEventListener('click', () => showTracker(localStorage.getItem(ACTIVE_KEY)));

    $('#trackForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $('#trackInput').value.trim().toUpperCase();
      if (!code) return;
      if (await showTracker(code)) $('#trackInput').value = '';
    });

    // Ingat nama & WA pemesan di perangkat ini
    ['custName', 'custPhone'].forEach((id) => {
      const el = $('#' + id);
      el.value = localStorage.getItem('pp_' + id) || '';
      el.addEventListener('input', () => localStorage.setItem('pp_' + id, el.value));
    });

    S.subscribe(onStoreChange);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.trackingCode) onStoreChange(); // langsung cek saat tab dibuka lagi
    });
  }

  /* ---------------- Init ---------------- */
  async function init() {
    // Pilihan area
    $('#custZone').innerHTML = Object.entries(C.ZONES)
      .map(([k, z]) => `<option value="${k}" ${k === state.zone ? 'selected' : ''}>${z.label}</option>`).join('');
    $('#custZone').addEventListener('change', (e) => {
      state.zone = e.target.value;
      localStorage.setItem('pp_zone', state.zone);
      renderRoute();
    });
    renderOptionGroup('#printTypeGroup', C.PRINT_TYPES, 'printType');
    renderOptionGroup('#paperGroup', C.PAPER_SIZES, 'paperSize');
    renderOptionGroup('#bindingGroup', C.BINDING, 'binding');
    renderAtk();
    bindEvents();
    update();
    refreshStatuses();

    // Pulihkan pesanan aktif (mis. setelah refresh)
    const active = localStorage.getItem(ACTIVE_KEY);
    if (active) {
      const order = await S.getOrder(active);
      if (order && order.status !== 'done') showTracker(active);
      else localStorage.removeItem(ACTIVE_KEY);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
