/* ======================== محرك المزامنة السحابية اللحظية (Firebase Firestore + GitHub Pages) ======================== */
(function () {
  const CLIENT_ID_KEY = 'arzaq_sync_client_id';
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyAWnfnVovPtkQoWEt4-yhErn4hpvLy0_lg",
    authDomain: "arzakstor.firebaseapp.com",
    projectId: "arzakstor",
    storageBucket: "arzakstor.firebasestorage.app",
    messagingSenderId: "360896825495",
    appId: "1:360896825495:web:d8c1894b0980b9f87041d2",
    measurementId: "G-KT3850W5FB"
  };

  const DOC_COLLECTION = 'erp_stores';
  const DOC_ID = 'main';

  let _db = null;
  let _docRef = null;
  let _unsubscribe = null;
  let _saveTimer = null;
  let _lastKnownVersion = 0;
  let _lastUpdatedAt = '';
  let _isApplyingRemote = false;
  let _isSyncConnected = false;
  let _lastError = '';

  function getClientId() {
    try {
      let id = sessionStorage.getItem(CLIENT_ID_KEY);
      if (!id) {
        id = 'dev-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
        sessionStorage.setItem(CLIENT_ID_KEY, id);
      }
      return id;
    } catch (e) {
      return 'dev-' + Math.random().toString(36).slice(2, 10);
    }
  }

  const CLIENT_ID = getClientId();

  function updateStorageBadge(mode, label) {
    const el = document.getElementById('storage-status-badge');
    if (!el) return;
    if (mode === 'live') {
      el.className = 'px-2.5 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer';
      el.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse inline-block"></span><span class="hidden sm:inline">${label || 'سحابي لحظي ✓'}</span><span class="sm:hidden">مباشر</span>`;
      el.title = 'متصل بقاعدة بيانات Firebase (مزامنة لحظية بين اللاب والموبايل)';
    } else if (mode === 'saving') {
      el.className = 'px-2.5 py-2 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer';
      el.innerHTML = `<span class="w-2 h-2 rounded-full bg-sky-400 animate-ping inline-block"></span><span class="hidden sm:inline">${label || 'جاري الحفظ...'}</span>`;
    } else if (mode === 'error') {
      el.className = 'px-2.5 py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer';
      el.innerHTML = `<span class="w-2 h-2 rounded-full bg-rose-400 inline-block"></span><span class="hidden sm:inline">${label || 'خطأ في السحابة'}</span>`;
      el.title = _lastError || 'اضغط لعرض التفاصيل';
    } else {
      el.className = 'px-2.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer';
      el.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span><span class="hidden sm:inline">${label || 'جاري الاتصال...'}</span>`;
    }
    if (typeof refreshIcons === 'function') refreshIcons();
  }

  function ensureFirebaseInit() {
    if (_db && _docRef) return true;
    if (typeof window.firebase === 'undefined' || !window.firebase.firestore) {
      _lastError = 'تعذر تحميل مكتبة Firebase (تأكد من الاتصال بالإنترنت)';
      updateStorageBadge('error', 'أوفلاين');
      return false;
    }
    try {
      if (!firebase.apps || firebase.apps.length === 0) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      _db = firebase.firestore();
      _docRef = _db.collection(DOC_COLLECTION).doc(DOC_ID);
      return true;
    } catch (e) {
      _lastError = e && e.message ? e.message : String(e);
      updateStorageBadge('error', 'خطأ اتصال');
      return false;
    }
  }

  function applyRemoteState(data, meta, showNotice) {
    if (!data || !Array.isArray(data.inventory)) return false;
    _isApplyingRemote = true;
    try {
      const ver = Number((meta && meta._syncVersion) || data._syncVersion || 0);
      if (ver) _lastKnownVersion = Math.max(_lastKnownVersion, ver);
      if (meta && meta._updatedAt) _lastUpdatedAt = meta._updatedAt;
      state = data;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {}
      if (typeof renderAll === 'function') renderAll();
      if (showNotice && typeof showToast === 'function') {
        showToast('🔄 تم تحديث البيانات لحظياً من جهاز آخر');
      }
      return true;
    } finally {
      _isApplyingRemote = false;
    }
  }

  async function pushStateToCloud(dataObj) {
    if (_isApplyingRemote) return false;
    if (!ensureFirebaseInit()) return false;

    const version = Math.max(Date.now(), _lastKnownVersion + 1);
    const updatedAt = new Date().toISOString();
    const cleanCopy = Object.assign({}, dataObj, {
      _syncVersion: version,
      _updatedAt: updatedAt,
      _clientId: CLIENT_ID
    });
    if (Array.isArray(cleanCopy.activityLogs) && cleanCopy.activityLogs.length > 500) {
      cleanCopy.activityLogs = cleanCopy.activityLogs.slice(0, 500);
    }

    updateStorageBadge('saving');
    try {
      const payloadStr = JSON.stringify(cleanCopy);
      await _docRef.set({
        payload: payloadStr,
        _syncVersion: version,
        _updatedAt: updatedAt,
        _clientId: CLIENT_ID
      });
      _lastKnownVersion = version;
      _lastUpdatedAt = updatedAt;
      _lastError = '';
      _isSyncConnected = true;
      state._syncVersion = version;
      state._updatedAt = updatedAt;
      updateStorageBadge('live');
      return true;
    } catch (e) {
      _lastError = e && e.message ? e.message : String(e);
      updateStorageBadge('error', 'فشل الحفظ السحابي');
      return false;
    }
  }

  async function loadSeedIfEmpty() {
    try {
      const res = await fetch('./seed-db.json?t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        const seed = await res.json();
        if (seed && Array.isArray(seed.inventory)) {
          applyRemoteState(seed, {}, false);
          await pushStateToCloud(seed);
          return true;
        }
      }
    } catch (e) {}
    await pushStateToCloud(state);
    return true;
  }

  function startRealtimeListener() {
    if (!ensureFirebaseInit()) return;
    if (_unsubscribe) {
      try { _unsubscribe(); } catch (e) {}
      _unsubscribe = null;
    }

    _unsubscribe = _docRef.onSnapshot(
      async (snap) => {
        _isSyncConnected = true;
        _lastError = '';
        if (!snap.exists) {
          // أول مرة: رفع البيانات الأولية من seed-db.json أو من المتصفح
          await loadSeedIfEmpty();
          return;
        }
        const doc = snap.data() || {};
        const remoteVer = Number(doc._syncVersion || 0);
        const remoteClient = doc._clientId || '';

        if (remoteClient === CLIENT_ID && remoteVer <= _lastKnownVersion) {
          updateStorageBadge('live');
          return;
        }
        if (remoteVer > 0 && remoteVer <= _lastKnownVersion && _lastKnownVersion > 0) {
          updateStorageBadge('live');
          return;
        }

        if (doc.payload) {
          try {
            const parsed = JSON.parse(doc.payload);
            const showNotice = _lastKnownVersion > 0 && remoteClient !== CLIENT_ID;
            applyRemoteState(parsed, doc, showNotice);
          } catch (e) {}
        }
        updateStorageBadge('live');
      },
      (err) => {
        _isSyncConnected = false;
        _lastError = err && err.message ? err.message : String(err);
        updateStorageBadge('error', 'خطأ صلاحيات Firebase');
      }
    );
  }

  function showCloudSyncModal() {
    let existing = document.getElementById('modal-realtime-sync');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'modal-realtime-sync';
      existing.className = 'hidden fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-3';
      existing.innerHTML = `
        <div class="dark-card w-full max-w-md rounded-2xl border border-emerald-500/40 p-5 space-y-4 text-right" dir="rtl">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 class="font-black text-sm text-emerald-300">☁️ المزامنة السحابية اللحظية (Firebase)</h3>
            <button type="button" onclick="document.getElementById('modal-realtime-sync').classList.add('hidden')" class="text-slate-400 hover:text-white font-bold px-2">✕</button>
          </div>
          <div id="rt-sync-body" class="space-y-3 text-xs"></div>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="window.syncNowFromServer && window.syncNowFromServer()" class="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-xs transition">🔄 سحب أحدث نسخة</button>
            <button type="button" onclick="window.forceUploadToCloud && window.forceUploadToCloud()" class="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-black rounded-xl text-xs transition">⬆️ رفع بياناتي الآن</button>
            <button type="button" onclick="document.getElementById('modal-realtime-sync').classList.add('hidden')" class="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition">إغلاق</button>
          </div>
        </div>
      `;
      document.body.appendChild(existing);
    }

    const bodyEl = document.getElementById('rt-sync-body');
    const url = location.href.split('#')[0];
    const timeLabel = _lastUpdatedAt ? new Date(_lastUpdatedAt).toLocaleString('ar-EG') : 'لسه لم يتم التحديث';
    const statusHtml = _isSyncConnected
      ? `<span class="text-emerald-400 font-black">● متصل لحظياً (شغال 24 ساعة)</span>`
      : `<span class="text-rose-400 font-black">● غير متصل</span>`;

    const errHtml = _lastError
      ? `<div class="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-[11px] leading-relaxed">
          <b>التفاصيل:</b> ${_lastError}<br>
          تأكد إنك فعّلت <b>Cloud Firestore</b> من لوحة Firebase في وضع الاختبار (<b>Test mode</b>).
        </div>`
      : '';

    bodyEl.innerHTML = `
      <div class="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
        <div class="flex items-center justify-between"><span class="text-slate-400 font-bold">الحالة:</span>${statusHtml}</div>
        <div class="flex items-center justify-between"><span class="text-slate-400 font-bold">المشروع:</span><span class="font-mono text-indigo-300 font-bold">arzakstor</span></div>
        <div class="flex items-center justify-between"><span class="text-slate-400 font-bold">آخر مزامنة:</span><span class="text-slate-200 font-mono text-[11px]">${timeLabel}</span></div>
      </div>
      ${errHtml}
      <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
        <div class="font-bold text-emerald-200">افتح نفس الرابط ده على الموبايل من أي مكان (4G/5G أو واي فاي):</div>
        <div class="flex items-center gap-2">
          <input id="rt-mobile-url-input" type="text" readonly value="${url}" dir="ltr" class="dark-input flex-1 p-2 font-mono font-bold text-xs text-center text-emerald-300">
          <button type="button" onclick="(function(){const inp=document.getElementById('rt-mobile-url-input'); inp.select(); navigator.clipboard?.writeText(inp.value); if(typeof showToast==='function') showToast('تم نسخ الرابط ✓');})()" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs whitespace-nowrap">نسخ</button>
        </div>
      </div>
    `;
    existing.classList.remove('hidden');
  }

  window.syncNowFromServer = async function () {
    if (!ensureFirebaseInit()) return;
    try {
      const snap = await _docRef.get();
      if (snap.exists && snap.data()?.payload) {
        const parsed = JSON.parse(snap.data().payload);
        applyRemoteState(parsed, snap.data(), false);
        updateStorageBadge('live');
        if (typeof showToast === 'function') showToast('تمت المزامنة من Firebase بنجاح ✓');
      } else {
        if (typeof showToast === 'function') showToast('لا توجد بيانات محفوظة على السحابة بعد', true);
      }
    } catch (e) {
      _lastError = e && e.message ? e.message : String(e);
      updateStorageBadge('error');
      if (typeof showToast === 'function') showToast('تعذر الاتصال بـ Firebase: ' + _lastError, true);
    }
  };

  window.forceUploadToCloud = async function () {
    const ok = await pushStateToCloud(state);
    if (typeof showToast === 'function') {
      showToast(ok ? 'تم رفع بياناتك الحالية إلى السحابة ✓' : 'تعذر الرفع — تأكد من تفعيل Firestore', !ok);
    }
  };

  window.openSyncInfoOrLink = function () {
    showCloudSyncModal();
  };

  window.persistStateExternal = function (stateObj) {
    if (_isApplyingRemote) return;
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(() => { pushStateToCloud(stateObj); }, 250);
  };

  window.linkExternalDbFile = function () {
    showCloudSyncModal();
  };

  window.initExternalStorage = async function () {
    updateStorageBadge('connecting', 'جاري الاتصال...');
    startRealtimeListener();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !_unsubscribe) {
        startRealtimeListener();
      }
    });
  };
})();
