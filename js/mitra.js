/* ==========================================================================
   PatunganPrint — mitra.js
   Dashboard penyedia (Teman Print & Mitra Pro): login PIN per penyedia,
   status online/offline, daftar pesanan real-time
   (BroadcastChannel / storage event), buka PDF asli, ubah status,
   dan notifikasi suara Web Audio API.
   ========================================================================== */
(() => {
  'use strict';

  const C = PP_CONFIG;
  const U = PPUtils;
  const S = PPStore;
  const $ = (sel) => document.querySelector(sel);

  const AUTH_KEY = 'pp_mitra_auth';
  const SOUND_KEY = 'pp_mitra_sound';

  const NEXT_ACTION = {
    paid:     { to: 'printing', label: '🖨️ Proses Cetak',        cls: 'bg-violet-600 hover:bg-violet-700' },
    printing: { to: 'ready',    label: '✅ Tandai Siap Diambil', cls: 'bg-emerald-600 hover:bg-emerald-700' },
    ready:    { to: 'done',     label: '🤝 Selesai',             cls: 'bg-slate-800 hover:bg-slate-900' },
  };

  const BADGE = {
    paid:     'bg-amber-100 text-amber-700',
    printing: 'bg-blue-100 text-blue-700',
    ready:    'bg-emerald-100 text-emerald-700',
    done:     'bg-slate-100 text-slate-500',
  };

  const FILTERS = [
    { key: 'active',   label: 'Aktif',    match: (o) => ['paid', 'printing', 'ready'].includes(o.status) },
    { key: 'paid',     label: 'Baru',     match: (o) => o.status === 'paid' },
    { key: 'printing', label: 'Dicetak',  match: (o) => o.status === 'printing' },
    { key: 'ready',    label: 'Siap',     match: (o) => o.status === 'ready' },
    { key: 'done',     label: 'Selesai',  match: (o) => o.status === 'done' },
    { key: 'all',      label: 'Semua',    match: () => true },
  ];

  let pin = '';
  let filter = 'active';
  let search = '';
  let orders = [];
  const seen = new Set();
  let soundOn = localStorage.getItem(SOUND_KEY) !== 'off';
  let audioCtx = null;
  let titleTimer = null;
  let booted = false;
  let me = null;          // penyedia yang sedang login
  let myOnline = true;

  /* ---------------- Toast ---------------- */
  function toast(msg, type = 'info') {
    const colors = {
      info: 'bg-slate-900 text-white', success: 'bg-emerald-600 text-white',
      error: 'bg-rose-600 text-white', violet: 'bg-violet-700 text-white',
    };
    const el = document.createElement('div');
    el.className = `toast pointer-events-auto rounded-2xl px-4 py-3 text-sm font-semibold ${colors[type] || colors.info}`;
    el.textContent = msg;
    $('#toastWrap').appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }, 3500);
  }

  function shakeCard() {
    const card = $('#pinCard');
    card.classList.remove('anim-shake');
    void card.offsetWidth;
    card.classList.add('anim-shake');
    if (navigator.vibrate) navigator.vibrate(150);
  }

  /* ================= LOGIN PIN (per penyedia) ================= */
  function renderPinDots() {
    document.querySelectorAll('#pinDots .pin-dot').forEach((d, i) => d.classList.toggle('is-filled', i < pin.length));
  }

  function pressKey(key) {
    $('#pinError').textContent = '';
    if (key === 'clear') pin = '';
    else if (key === 'back') pin = pin.slice(0, -1);
    else if (/^\d$/.test(key) && pin.length < 4) pin += key;
    renderPinDots();
    if (pin.length === 4) setTimeout(checkPin, 120);
  }

  function checkPin() {
    const provider = C.PROVIDERS.find((p) => p.pin === pin);
    if (provider) {
      sessionStorage.setItem(AUTH_KEY, provider.id);
      initAudio(); // interaksi pengguna -> AudioContext boleh aktif
      unlock(provider);
    } else {
      $('#pinError').textContent = 'PIN salah, coba lagi';
      shakeCard();
      pin = '';
      renderPinDots();
    }
  }

  function unlock(provider) {
    me = provider;
    const t = C.PROVIDER_TYPES[me.type];
    $('#lockScreen').classList.add('hidden');
    $('#dashboard').classList.remove('hidden');
    $('#mitraName').textContent = me.name;
    $('#providerBadge').textContent = `${t.icon} ${t.label}`;
    $('#providerBadge').className = `text-[11px] font-bold px-2 py-0.5 rounded-full ${me.type === 'pro' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`;
    $('#modeLabel').textContent = `Ambil di ${me.pickup} · ${S.mode === 'supabase' ? 'online' : 'mode lokal'}`;
    $('#earningLabel').textContent = `Pendapatanmu (setelah komisi ${Math.round(C.COMMISSION_RATE * 100)}%)`;
    loadMyStatus();
    boot();
  }

  function lock() {
    sessionStorage.removeItem(AUTH_KEY);
    me = null;
    pin = '';
    renderPinDots();
    $('#dashboard').classList.add('hidden');
    $('#lockScreen').classList.remove('hidden');
  }

  /* ================= STATUS ONLINE ================= */
  async function loadMyStatus() {
    if (!me) return;
    try {
      const all = await S.getProviderStatuses();
      myOnline = all[me.id]?.online !== false;
    } catch { myOnline = true; }
    renderOnlineToggle();
  }

  function renderOnlineToggle() {
    const btn = $('#onlineToggle');
    btn.innerHTML = myOnline
      ? '<span class="w-2.5 h-2.5 rounded-full bg-emerald-500 live-dot"></span> Online'
      : '<span class="w-2.5 h-2.5 rounded-full bg-slate-400"></span> Offline';
    btn.className = `flex items-center gap-2 text-sm font-bold rounded-xl px-3 py-2 border-2 transition ${myOnline ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`;
    $('#offlineBanner').classList.toggle('hidden', myOnline);
  }

  async function toggleOnline() {
    const next = !myOnline;
    try {
      await S.setProviderStatus(me.id, next);
      myOnline = next;
      renderOnlineToggle();
      toast(next ? 'Kamu online: siap menerima pesanan' : 'Kamu offline: pesanan baru dialihkan ke penyedia lain', next ? 'success' : 'info');
    } catch (err) { toast(err.message, 'error'); }
  }

  function onKeydown(e) {
    if ($('#lockScreen').classList.contains('hidden')) return;
    if (/^\d$/.test(e.key)) pressKey(e.key);
    else if (e.key === 'Backspace') pressKey('back');
    else if (e.key === 'Escape') pressKey('clear');
  }

  /* ================= AUDIO ================= */
  function initAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { console.warn('Web Audio tidak didukung', e); }
    setTimeout(updateAudioBanner, 150);
  }

  function updateAudioBanner() {
    const blocked = soundOn && (!audioCtx || audioCtx.state !== 'running');
    $('#audioBanner').classList.toggle('hidden', !blocked);
  }

  // Bunyi "ding-ding-ding" naik, diulang 2x
  function playNewOrderSound() {
    if (!soundOn) return;
    if (!audioCtx) initAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const t0 = audioCtx.currentTime + 0.02;
    const notes = [[880, 0], [1175, 0.14], [1568, 0.28], [880, 0.7], [1175, 0.84], [1568, 0.98]];
    notes.forEach(([freq, delay]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0 + delay);
      gain.gain.setValueAtTime(0.0001, t0 + delay);
      gain.gain.exponentialRampToValueAtTime(0.4, t0 + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.38);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 0.4);
    });
  }

  function renderSoundToggle() {
    const btn = $('#soundToggle');
    btn.textContent = soundOn ? '🔔' : '🔕';
    btn.title = soundOn ? 'Notifikasi suara: aktif' : 'Notifikasi suara: mati';
    updateAudioBanner();
  }

  function flashTitle(count) {
    clearInterval(titleTimer);
    const base = 'Dashboard Penyedia — PatunganPrint';
    let on = false;
    titleTimer = setInterval(() => {
      document.title = (on = !on) ? `🔔 (${count}) Pesanan Baru!` : base;
    }, 1000);
    const stop = () => {
      clearInterval(titleTimer);
      document.title = base;
      window.removeEventListener('focus', stop);
      document.removeEventListener('pointerdown', stop);
    };
    window.addEventListener('focus', stop);
    document.addEventListener('pointerdown', stop);
    if (document.hasFocus()) setTimeout(stop, 6000);
  }

  /* ================= DATA & RENDER ================= */
  // Pesanan lama tanpa providerId dianggap milik Mitra Pro pertama
  const defaultPro = () => C.PROVIDERS.find((p) => p.type === 'pro')?.id;
  const ownerOf = (o) => o.providerId || defaultPro();
  const mine = () => (me ? orders.filter((o) => ownerOf(o) === me.id) : []);
  const earningOf = (o) => o.pricing?.providerEarning ?? o.pricing?.mitraTotal ?? 0;

  async function boot() {
    if (booted) {
      try { orders = await S.getOrders(); } catch { /* biarkan data lama */ }
      seen.clear();
      orders.forEach((o) => seen.add(o.code));
      return render();
    }
    booted = true;
    $('#todayLabel').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    try {
      orders = await S.getOrders();
    } catch (err) {
      toast(err.message + ' — cek pengaturan Supabase', 'error');
      orders = [];
    }
    orders.forEach((o) => seen.add(o.code)); // pesanan lama tidak dibunyikan
    render();

    S.subscribe(onStoreChange);
    setInterval(render, 30000); // perbarui "x mnt lalu"
  }

  async function onStoreChange(msg) {
    if (msg?.type === 'provider:status') { loadMyStatus(); return; }
    try { orders = await S.getOrders(); }
    catch (err) { return toast(err.message, 'error'); }
    const fresh = orders.filter((o) => !seen.has(o.code) && me && ownerOf(o) === me.id);
    orders.forEach((o) => seen.add(o.code));
    if (msg?.type === 'orders:cleared') seen.clear();

    render(fresh.map((o) => o.code));

    if (fresh.length) {
      playNewOrderSound();
      flashTitle(fresh.length);
      const o = fresh[0];
      toast(`🔔 Pesanan baru ${o.code} dari ${o.customerName} · ${U.rupiah(earningOf(o))}`, 'violet');
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }
  }

  function renderStats() {
    const list = mine();
    const today = list.filter((o) => U.isToday(o.createdAt));
    $('#statTotal').textContent = today.length;
    $('#statPending').textContent = list.filter((o) => o.status === 'paid' || o.status === 'printing').length;
    $('#statRevenue').textContent = U.rupiah(today.reduce((s, o) => s + earningOf(o), 0));
  }

  function renderTabs() {
    $('#filterTabs').innerHTML = FILTERS.map((f) => {
      const count = mine().filter(f.match).length;
      return `<button class="tab-btn ${filter === f.key ? 'is-active' : ''}" data-filter="${f.key}">${f.label}<span class="count">${count}</span></button>`;
    }).join('');
  }

  function orderCard(o, isNew) {
    const st = C.STATUS[o.status];
    const next = NEXT_ACTION[o.status];
    const esc = U.escapeHtml;

    const docBlock = o.hasDocument ? `
      <div class="bg-violet-50/70 rounded-xl p-3">
        <div class="flex items-start gap-2.5">
          <span class="text-2xl leading-none">📄</span>
          <div class="min-w-0 flex-1">
            <p class="font-semibold text-sm truncate" title="${esc(o.fileName)}">${esc(o.fileName)}</p>
            <p class="text-xs text-slate-500">${o.pages} hal × ${o.copies} rangkap = <b>${o.pages * o.copies} lembar</b></p>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5 mt-2.5">
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ${o.printType === 'color' ? 'bg-fuchsia-100 text-fuchsia-700' : 'bg-slate-200 text-slate-700'}">${C.PRINT_TYPES[o.printType].label}</span>
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">${esc(o.paperSize)}</span>
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">${C.BINDING[o.binding].label}</span>
        </div>
        <button class="w-full mt-3 btn-ghost !py-2 text-sm" data-action="open" data-code="${o.code}">📂 Buka / Cetak PDF</button>
      </div>` : `
      <div class="bg-slate-50 rounded-xl p-3 text-xs text-slate-500">Tanpa dokumen cetak — hanya titip ATK.</div>`;

    const atkBlock = o.atkItems?.length ? `
      <div>
        <p class="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-1">Titip ATK</p>
        <ul class="text-sm space-y-0.5">
          ${o.atkItems.map((a) => `<li class="flex justify-between"><span>${esc(a.name)} <b class="text-violet-700">×${a.qty}</b></span><span class="text-slate-500">${U.rupiah(a.subtotal)}</span></li>`).join('')}
        </ul>
      </div>` : '';

    const routeBlock = o.routeReason ? `<p class="text-xs text-violet-700 bg-violet-50 rounded-lg px-2.5 py-2">🔀 ${esc(o.routeReason)}</p>` : '';
    const noteBlock = o.note ? `<p class="text-xs bg-amber-50 text-amber-800 rounded-lg px-2.5 py-2">📝 ${esc(o.note)}</p>` : '';

    return `
      <article class="pp-card flex flex-col gap-3 anim-fade-up ${isNew ? 'card-new' : ''}" data-code="${o.code}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="font-extrabold tracking-wide text-violet-800">${o.code}</p>
            <p class="text-xs text-slate-500">${U.timeAgo(o.createdAt)} · ${U.formatTime(o.createdAt)}</p>
          </div>
          <span class="text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 ${BADGE[o.status]}">${st.label}</span>
        </div>

        <div class="flex items-center gap-2 text-sm">
          <span class="w-8 h-8 rounded-full bg-violet-100 text-violet-700 font-bold grid place-items-center shrink-0">${esc(o.customerName.charAt(0).toUpperCase())}</span>
          <div class="min-w-0">
            <p class="font-semibold truncate">${esc(o.customerName)}</p>
            ${o.customerPhone ? `<a class="text-xs text-emerald-600 font-semibold" target="_blank" rel="noopener" href="https://wa.me/${esc(o.customerPhone.replace(/\D/g, '').replace(/^0/, '62'))}">WhatsApp ${esc(o.customerPhone)}</a>` : '<p class="text-xs text-slate-400">Tanpa no. WA</p>'}
          </div>
        </div>

        ${docBlock}
        ${atkBlock}
        ${routeBlock}
        ${noteBlock}

        <div class="mt-auto pt-3 border-t border-dashed border-violet-100 flex items-center justify-between">
          <div>
            <p class="text-[11px] text-slate-400">Pendapatanmu</p>
            <p class="font-extrabold text-slate-800">${U.rupiah(earningOf(o))}</p>
          </div>
          <span class="text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md">✓ Lunas QRIS</span>
        </div>

        ${next
          ? `<button class="w-full text-white font-bold rounded-xl py-3 text-sm transition ${next.cls}" data-action="next" data-code="${o.code}" data-to="${next.to}">${next.label}</button>`
          : `<p class="text-center text-xs text-slate-400 py-1">Selesai ${U.formatDateTime(o.updatedAt)}</p>`}
      </article>`;
  }

  function render(newCodes = []) {
    renderStats();
    renderTabs();

    const f = FILTERS.find((x) => x.key === filter);
    const q = search.toLowerCase();
    const list = mine()
      .filter(f.match)
      .filter((o) => !q || o.code.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q));

    $('#orderGrid').innerHTML = list.map((o) => orderCard(o, newCodes.includes(o.code))).join('');
    $('#emptyState').classList.toggle('hidden', list.length > 0);
  }

  /* ================= AKSI ================= */
  async function openPdf(code, btn) {
    // Buka tab dulu (sinkron dengan klik) agar tidak diblokir popup blocker
    const win = window.open('', '_blank');
    const original = btn.innerHTML;
    btn.innerHTML = '<span class="spinner dark"></span> Membuka…';
    try {
      const blob = await S.getFile(code);
      if (!blob) throw new Error('File PDF tidak ditemukan di perangkat ini');
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      if (win) win.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (win) win.close();
      toast(err.message, 'error');
    } finally {
      btn.innerHTML = original;
    }
  }

  async function advanceStatus(code, to, btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>';
    try {
      await S.updateOrder(code, { status: to });
      toast(`${code} → ${C.STATUS[to].label}`, 'success');
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  }

  /* ================= EVENT ================= */
  function bindEvents() {
    $('#onlineToggle').addEventListener('click', toggleOnline);

    $('#keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]');
      if (btn) pressKey(btn.dataset.key);
    });
    document.addEventListener('keydown', onKeydown);

    $('#orderGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'open') openPdf(btn.dataset.code, btn);
      if (btn.dataset.action === 'next') advanceStatus(btn.dataset.code, btn.dataset.to, btn);
    });

    $('#filterTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      filter = btn.dataset.filter;
      render();
    });

    $('#searchInput').addEventListener('input', (e) => { search = e.target.value.trim(); render(); });

    $('#soundToggle').addEventListener('click', () => {
      soundOn = !soundOn;
      localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off');
      if (soundOn) { initAudio(); playNewOrderSound(); }
      renderSoundToggle();
      toast(soundOn ? 'Notifikasi suara aktif' : 'Notifikasi suara dimatikan');
    });

    const testSound = () => { initAudio(); const prev = soundOn; soundOn = true; playNewOrderSound(); soundOn = prev; };
    $('#testSoundBtn').addEventListener('click', testSound);
    $('#enableAudioBtn').addEventListener('click', () => { initAudio(); playNewOrderSound(); });

    // Aktifkan audio pada interaksi pertama (mis. setelah refresh halaman)
    document.addEventListener('pointerdown', () => { if (audioCtx?.state !== 'running') initAudio(); }, { passive: true });

    // Menu
    $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#menu').classList.toggle('hidden'); });
    document.addEventListener('click', () => $('#menu').classList.add('hidden'));
    $('#menu').addEventListener('click', async (e) => {
      const action = e.target.closest('[data-menu]')?.dataset.menu;
      if (action === 'test') testSound();
      if (action === 'logout') lock();
      if (action === 'reset') {
        if (confirm('Hapus semua pesanan & file PDF demo di browser ini?')) {
          await S.clearAll();
          toast('Data demo direset', 'success');
        }
      }
    });
  }

  /* ================= INIT ================= */
  function init() {
    bindEvents();
    renderSoundToggle();
    $('#pinHint').innerHTML = C.PROVIDERS
      .map((p) => `${C.PROVIDER_TYPES[p.type].icon} ${U.escapeHtml(p.name)}: <b>${p.pin}</b>`).join('<br>');

    const saved = U.getProvider(sessionStorage.getItem(AUTH_KEY));
    if (saved) {
      unlock(saved);
      updateAudioBanner(); // setelah refresh, suara perlu 1x ketukan
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
