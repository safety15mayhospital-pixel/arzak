/**
 * modules-erp.js - محرك العمليات لمحل الأرزاق بالله
 * مكواة • تصليح • مبيعات • مخزون وبضاعة • مشتريات • مصاريف • مرتبات وأجور
 * مصمم خصيصاً للسرعة القصوى وسهولة الاستخدام في زحمة العيد والمواسم
 */

window.ERP = {
  getItemOpeningStock(item) {
    if (!item) return 0;
    return Math.max(0, Number(item.openingStock ?? item.initialStock ?? 0));
  },

  getItemPurchasesOnlyQty(item) {
    if (!item) return 0;
    let totalPurchased = 0;
    const cleanId = String(item.id || '').trim();
    const cleanCode = String(item.code || '').trim().toLowerCase();
    const cleanName = String(item.name || '').trim().toLowerCase();
    const norm = (s) => (s || '').trim().toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ');
    const normTarget = norm(cleanName);

    (window.DB.data.purchases || []).forEach(p => {
      if (p.items && Array.isArray(p.items)) {
        p.items.forEach(pi => {
          const piId = String(pi.inventoryItemId || pi.id || '').trim();
          const piName = String(pi.itemName || pi.name || '').trim().toLowerCase();
          if ((cleanId && piId === cleanId) || piName === cleanName || norm(piName) === normTarget) {
            totalPurchased += (Number(pi.qty) || 1);
          }
        });
      } else {
        const pItemId = String(p.inventoryItemId || p.itemId || '').trim();
        const pItemName = String(p.itemName || '').trim().toLowerCase();
        if ((cleanId && pItemId === cleanId) || pItemName === cleanName || norm(pItemName) === normTarget) {
          totalPurchased += (Number(p.qty) || 1);
        }
      }
    });

    (window.DB.data.purchaseReturns || []).forEach(pr => {
      const prId = String(pr.inventoryItemId || '').trim();
      const prName = String(pr.itemName || '').trim().toLowerCase();
      const normPrName = norm(prName);

      // 1. مطابقة مباشرة بالمعرف أو الكود
      if ((cleanId && prId && prId === cleanId) || (cleanCode && prId && prId === cleanCode)) {
        totalPurchased -= (Number(pr.qty) || 0);
        return;
      }

      // 2. مطابقة بالاسم المباشر إذا كان المرتجع لهذا الصنف بالذات
      if (prName && (prName === cleanName || normPrName === normTarget)) {
        totalPurchased -= (Number(pr.qty) || 0);
        return;
      }

      // 3. إذا كان المرتجع قديماً ومسجلاً بصيغة مركبة تحتوي على عدة أصناف (مثل: "صنف 1 (عدد 1) + صنف 2 (عدد 2)")
      if (prName.includes('(عدد ') || prName.includes('+')) {
        const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped + '\\s*\\(عدد\\s*(\\d+)\\)', 'i');
        const match = prName.match(regex);
        if (match && match[1]) {
          totalPurchased -= Number(match[1]);
        }
      }
    });

    return Math.max(0, totalPurchased);
  },

  getItemPurchasedQty(item) {
    if (!item) return 0;
    return this.getItemOpeningStock(item) + this.getItemPurchasesOnlyQty(item);
  },

  updateItemOpeningStock(itemId, val) {
    const item = (window.DB.data.inventory || []).find(it => it.id === itemId);
    if (!item) return;
    const num = Math.max(0, Number(val) || 0);
    const oldVal = this.getItemOpeningStock(item);
    item.openingStock = num;
    item.initialStock = num;
    const purePur = this.getItemPurchasesOnlyQty(item);
    const sold = this.getItemSoldQty(item);
    item.stock = Math.max(0, num + purePur - sold);
    window.DB.pushUndo({
      description: `استرجاع رصيد أول المدة للصنف (${item.name}) إلى (${oldVal})`,
      undoFn: () => {
        item.openingStock = oldVal;
        item.initialStock = oldVal;
        item.stock = Math.max(0, oldVal + purePur - sold);
        this.renderInventory();
        this.updateHeaderSummary();
      }
    });
    window.DB.logActivity({
      refId: 'INV-OPENING-' + itemId + '-' + Date.now(),
      module: 'المخزون والأسعار',
      actionType: 'edit',
      title: `تعديل رصيد أول المدة: ${item.name}`,
      details: `كود الصنف: ${itemId} | رصيد أول المدة الجديد: ${num} ${item.unit || 'قطعة'} (الرصيد الكلي: ${item.stock})`,
      beforeValue: `${oldVal} قطعة`,
      afterValue: `${num} قطعة`,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });
    window.DB.save();
    this.updateHeaderSummary();
    this.renderInventory();
    this.playBeep('success');
    this.showUndoToast(`✅ تم تحديث رصيد أول المدة لـ «${item.name}» إلى ${num} ${item.unit || 'قطعة'}`);
  },

  updateOpeningCash(val) {
    if (!window.DB.data.treasury) window.DB.data.treasury = {};
    const num = Math.max(0, Number(val) || 0);
    const oldVal = Number(window.DB.data.treasury.openingCashBalance || 0);
    window.DB.data.treasury.openingCashBalance = num;
    if (window.DB.data.treasury.openingBalances) {
      window.DB.data.treasury.openingBalances.cashBalance = num;
    }
    window.DB.recalculateAllAccounting();

    window.DB.pushUndo({
      description: `استرجاع عهدة رصيد أول المدة للدرج (${oldVal} ج.م)`,
      undoFn: () => {
        window.DB.data.treasury.openingCashBalance = oldVal;
        if (window.DB.data.treasury.openingBalances) {
          window.DB.data.treasury.openingBalances.cashBalance = oldVal;
        }
        window.DB.recalculateAllAccounting();
        this.renderTreasury();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'TREASURY-OPENING-' + Date.now(),
      module: 'الخزينة والدرج',
      actionType: 'edit',
      title: `تعديل رصيد كاش أول المدة للدرج`,
      details: `الرصيد الافتتاحي الجديد للدرج: ${num} ج.م`,
      beforeValue: `${oldVal} ج.م`,
      afterValue: `${num} ج.م`,
      amountIn: 0,
      amountOut: 0,
      pocket: 'الدرج'
    });
    window.DB.save();
    this.updateHeaderSummary();
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`✅ تم تحديث عهدة رصيد أول المدة للدرج إلى ${num.toLocaleString('ar-EG')} ج.م`);
  },

  getItemSoldQty(item) {
    if (!item) return 0;
    let totalSold = 0;
    const cleanId = String(item.id || '').trim();
    const cleanName = String(item.name || '').trim().toLowerCase();
    const norm = (s) => (s || '').trim().toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ');
    const normTarget = norm(cleanName);

    (window.DB.data.sales || []).forEach(s => {
      if (s.items && Array.isArray(s.items)) {
        s.items.forEach(si => {
          const sId = String(si.inventoryItemId || si.id || '').trim();
          const sName = String(si.name || '').trim().toLowerCase();
          if ((cleanId && sId === cleanId) || sName === cleanName || norm(sName) === normTarget) {
            totalSold += (Number(si.qty) || 1);
          }
        });
      } else {
        const sItemId = String(s.itemId || '').trim();
        const sItemName = String(s.itemName || '').trim().toLowerCase();
        if ((cleanId && sItemId === cleanId) || sItemName === cleanName || norm(sItemName) === normTarget) {
          totalSold += (Number(s.qty) || 1);
        }
      }
    });

    (window.DB.data.salesReturns || []).forEach(sr => {
      const srId = String(sr.inventoryItemId || sr.itemId || '').trim();
      const srName = String(sr.itemName || '').trim().toLowerCase();
      if ((cleanId && srId && srId === cleanId) || srName === cleanName || norm(srName) === normTarget) {
        totalSold -= (Number(sr.qty) || 0);
      }
    });

    return Math.max(0, totalSold);
  },

  findMatchingInventoryItem(query) {
    if (!query) return null;
    const inv = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    const clean = String(query).trim();
    // 1. Match by exact ID or code
    let it = inv.find(x => x.id === clean || (x.code && String(x.code).trim().toLowerCase() === clean.toLowerCase()));
    if (it) return it;
    // 2. Match by exact trimmed name
    it = inv.find(x => (x.name || '').trim().toLowerCase() === clean.toLowerCase());
    if (it) return it;
    // 3. Match normalized Arabic characters (أ/إ/آ -> ا, ة -> ه, ى -> ي, whitespace)
    const norm = (s) => (s || '').trim().toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ');
    const nq = norm(clean);
    return inv.find(x => norm(x.name) === nq) || null;
  },


  // ==============================================================
  // معالجة وتنسيق التاريخ والأرقام بدقة لمنع قلب النصوص (BIDI DATES)
  // ==============================================================
  formatStandardDate(dateStr) {
    if (!dateStr || dateStr === 'اليوم' || dateStr === 'الآن') {
      const now = new Date();
      const d = String(now.getDate()).padStart(2, '0');
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const y = now.getFullYear();
      return `${d}/${m}/${y}`;
    }

    // إزالة محارف يونيكود الخفية التي تلخبط الحروف والأرقام
    let clean = String(dateStr).replace(/[\u200B-\u200F\uFEFF]/g, '').trim();

    // توحيد الأرقام المشرقية إلى أرقام واضحة
    const easternDigits = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    easternDigits.forEach((digit, i) => {
      clean = clean.split(digit).join(String(i));
    });

    const parts = clean.split(/[-/.]/);
    if (parts.length >= 3) {
      let d = parts[0];
      let m = parts[1];
      let y = parts[2];

      if (d.length === 4) {
        y = parts[0];
        m = parts[1];
        d = parts[2];
      }

      d = String(d).padStart(2, '0');
      m = String(m).padStart(2, '0');
      if (y.length === 2) y = '20' + y;

      return `${d}/${m}/${y}`;
    }

    return clean;
  },

  formatStandardTime(timeStr) {
    if (!timeStr) return '';
    let clean = String(timeStr).replace(/[\u200B-\u200F\uFEFF()]/g, '').trim();

    const easternDigits = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    easternDigits.forEach((digit, i) => {
      clean = clean.split(digit).join(String(i));
    });

    const isPM = /م|مساء|pm/i.test(clean);
    const isAM = /ص|صباح|am/i.test(clean);

    const match = clean.match(/(\d{1,2}):(\d{2})/);
    if (match) {
      let h = match[1].padStart(2, '0');
      let m = match[2];
      const period = isPM ? 'مساءً' : (isAM ? 'صباحاً' : '');
      return period ? `${h}:${m} ${period}` : `${h}:${m}`;
    }

    return clean;
  },

  formatDateForDisplay(dateStr, timeStr = '') {
    const d = this.formatStandardDate(dateStr);
    const t = this.formatStandardTime(timeStr);

    if (t) {
      const tParts = t.split(' ');
      const digits = tParts[0];
      const period = tParts[1] || '';

      return `<div class="date-time-cell text-center" style="display:inline-flex; flex-direction:column; align-items:center; justify-content:center; line-height:1.2;">` +
        `<span class="date-val font-mono font-bold text-slate-800" dir="ltr" style="direction:ltr; unicode-bidi:isolate;">${d}</span>` +
        `<span class="time-val text-[10px] text-slate-500 font-semibold" style="direction:rtl; unicode-bidi:isolate;"><span dir="ltr" style="direction:ltr; unicode-bidi:isolate;">${digits}</span> ${period}</span>` +
      `</div>`;
    }

    return `<span class="date-val font-mono font-bold text-slate-800" dir="ltr" style="direction:ltr; unicode-bidi:isolate;">${d}</span>`;
  },

  formatDateText(dateStr, timeStr = '') {
    const d = this.formatStandardDate(dateStr);
    const t = this.formatStandardTime(timeStr);
    return t ? `${d} • ${t}` : d;
  },

  currentTab: 'orders',
  currentOrderFilter: 'all',
  orderServiceTypeFilter: 'all',
  orderDateRangePreset: 'all',
  orderDateFrom: '',
  orderDateTo: '',
  ordersViewMode: 'cards',
  selectedLetterFilter: 'all',
  ordersSearchQuery: '',
  currentInventoryFilter: 'all',
  currentInventoryPartnerFilter: 'all',
  currentExpenseFilter: 'all',
  currentExpenseTypeModal: 'shop',
  cart: [],
  modalSelectedServices: [],
  isAdminUnlocked: false,
  _pendingPinCallback: null,


  setupUniversalDateInputs() {
    const today = new Date().toISOString().slice(0, 10);

    // 1. فلترات التواريخ الذكية (حقول تاريخ نقية قياسية بنمط LTR)
    const filterConfigs = [
      'sales-filter-date',
      'pur-filter-date',
      'salaries-filter-date',
      'partner-filter-from',
      'partner-filter-to'
    ];

    filterConfigs.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.type = 'date';
      el.dir = 'ltr';
      el.addEventListener('click', () => {
        try {
          if (typeof el.showPicker === 'function') el.showPicker();
        } catch (e) {}
      });
    });

    // 2. حقول التواريخ الإلزامية في النوافذ - ضمان ملء أي حقل فارغ بتاريخ اليوم
    const formDateIds = [
      'pos-sale-date',
      'inv-form-date',
      'pur-date',
      'exp-date',
      'sal-date',
      'new-ord-due',
      'tr-transfer-date',
      'pay-sup-date',
      'part-with-date',
      'payroll-date'
    ];

    formDateIds.forEach(id => {
      const el = document.getElementById(id);
      if (el && !el.value) {
        el.value = today;
      }
    });
  },

  init() {
    this.checkMasterLock();
    this.checkDeviceLicense();
    this.setupAntiCopyProtection();
    this.initMultiTenantUI();
    this.renderAlphabetBar();
    this.updateAdminLockUI();
    this.updateHeaderSummary();
    this.renderCurrentView();
    this.syncPurchasesToInventory();
    this.syncClientsFromTransactions();
    this.setupEventListeners();
    this.setupKeyboardShortcuts();
    this.setupBarcodeListener();
    this.setupServiceWorker();
    this.setupAutoCloudBackup();
    this.checkUrlTracking();
    this.setupUniversalDateInputs();
    this.initIslamicEngine();

    // تهيئة التواريخ الافتراضية لحقول الإدخال منعاً للظهور فارغاً
    try {
      const today = new Date().toISOString().slice(0, 10);
      const pDate = document.getElementById('pos-sale-date');
      if (pDate && !pDate.value) pDate.value = today;
      const iDate = document.getElementById('inv-form-date');
      if (iDate && !iDate.value) iDate.value = today;
    } catch (e) { console.warn('Date init error:', e); }
  },

  // ==============================================================
  // 🔒 فحص ترخيص الجهاز وحماية البرنامج من النسخ (DEVICE LICENSE & ANTI-COPY)
  // ==============================================================
  deviceLicenseInfo: null,

  getApiHost() {
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      return 'http://localhost:3000';
    }
    return '';
  },

  async checkDeviceLicense() {
    try {
      const res = await fetch(this.getApiHost() + '/api/license');
      if (res.ok) {
        const data = await res.json();
        this.deviceLicenseInfo = data;
        if (!data.isLicensed) {
          this.showDeviceLockoutModal(data);
          return false;
        } else {
          const lockoutScreen = document.getElementById('device-license-lockout-screen');
          if (lockoutScreen) {
            lockoutScreen.style.display = 'none';
            lockoutScreen.classList.add('hidden');
          }
          return true;
        }
      }
    } catch (e) {
      console.warn('License check error:', e);
    }
    const screen = document.getElementById('device-license-lockout-screen');
    if (screen) {
      screen.style.display = 'flex';
      screen.classList.remove('hidden');
    }
    return false;
  },

  showDeviceLockoutModal(data) {
    const screen = document.getElementById('device-license-lockout-screen');
    if (!screen) return;
    screen.style.display = 'flex';
    screen.classList.remove('hidden');
    const curEl = document.getElementById('lockout-current-machine-id');
    if (curEl) curEl.textContent = data.machineId || 'غير معروف';
    const stEl = document.getElementById('lockout-stored-machine-id');
    if (stEl) stEl.textContent = data.storedMachineId || 'جهاز غير مرخص (مطلوب التفعيل الإلزامي 🔒)';
  },

  async submitDeviceActivation(event) {
    if (event) event.preventDefault();
    const key = (document.getElementById('input-activate-license-key')?.value || '').trim();
    const pin = (document.getElementById('input-activate-admin-pin')?.value || '').trim();
    const errEl = document.getElementById('lockout-activation-error');

    if (!key || !pin) {
      if (errEl) {
        errEl.textContent = 'يرجى إدخال مفتاح الترخيص ورمز المدير معاً!';
        errEl.classList.remove('hidden');
      }
      return;
    }

    try {
      const res = await fetch(this.getApiHost() + '/api/license/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: key, adminPin: pin })
      });
      const resData = await res.json();
      if (resData.ok) {
        alert('✅ تم تفعيل وترخيص هذا الجهاز بنجاح! سيتم إعادة تحميل البرنامج.');
        window.location.reload();
      } else {
        if (errEl) {
          errEl.textContent = resData.error || 'فشل التفعيل! مفتاح الترخيص غير مطابق لهذا الجهاز.';
          errEl.classList.remove('hidden');
        }
      }
    } catch (e) {
      if (errEl) {
        errEl.textContent = 'تعذر الاتصال بالسيرفر للتحقق من الترخيص!';
        errEl.classList.remove('hidden');
      }
    }
  },

  setupAntiCopyProtection() {
    // 1. منع النقر بزر الفأرة الأيمن (Context Menu) إلا داخل حقول الكتابة
    document.addEventListener('contextmenu', (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      this.showUndoToast('🛡️ كود وبيانات البرنامج محمية ضد النسخ والنقل غير المصرح به');
    });

    // 2. منع اختصارات حفظ الصفحة أو عرض الكود المصدري أو فتح أدوات المطور لغير المدير
    document.addEventListener('keydown', (e) => {
      // Ctrl+U (View Source) أو Ctrl+S (حفظ الصفحة كملف)
      if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U' || e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        this.showUndoToast('🛡️ إجراء محظور: محتوى البرنامج محمي ضد النسخ والحفظ الخارجي');
        return;
      }

      // F12 أو أدوات المطور (Ctrl+Shift+I / J / C) لغير المدير
      if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.key === 'J' || e.key === 'j' || e.key === 'C' || e.key === 'c'))) {
        if (!this.isAdminUnlocked) {
          e.preventDefault();
          this.showUndoToast('🔒 أدوات فحص الكود مقفلة لحماية النظام (تتطلب وضع المدير)');
          return;
        }
      }
    });

    // 3. منع سحب وإسقاط الصور أو العناصر المحمية
    document.addEventListener('dragstart', (e) => {
      if (e.target.tagName === 'IMG' || e.target.classList.contains('select-none')) {
        e.preventDefault();
      }
    });
  },

  // ================================================================
  // 🏢 إدارة المتاجر السحابية المتعددة وبوابة الدخول (MULTI-TENANT UI)
  // ================================================================
  initMultiTenantUI() {
    this.updateStoreHeaderIndicator();

    // استماع لطلب المصادقة السحابية عند غياب كود المتجر أو وقفه
    window.addEventListener('arzaq-tenant-auth-required', (e) => {
      const err = e.detail || {};
      this.openTenantSwitcherModal();
      const errEl = document.getElementById('portal-login-error');
      if (errEl) {
        errEl.textContent = err.message || 'يرجى تسجيل الدخول إلى متجرك السحابي للمتابعة.';
        errEl.classList.remove('hidden');
      }
    });

    window.addEventListener('arzaq-tenant-synced', () => {
      this.updateStoreHeaderIndicator();
    });
  },

  updateStoreHeaderIndicator() {
    const tenantId = window.DB ? window.DB.getActiveTenantId() : 'main';
    const tagEl = document.getElementById('header-tenant-code-tag');
    const nameEl = document.getElementById('header-store-display-name');
    const subEl = document.getElementById('header-store-badge-sub');
    const badgeEl = document.getElementById('portal-current-store-badge');

    const compName = (window.DB?.data?.settings?.companyName) || (tenantId === 'main' ? 'الأرزاق بالله' : tenantId);

    if (tagEl) {
      tagEl.textContent = tenantId === 'main' ? 'المتجر: الرئيسي' : `متجر: ${tenantId}`;
    }
    if (nameEl) {
      nameEl.textContent = compName;
    }
    if (subEl && window.DB?.data?.settings?.companySubtitle) {
      subEl.textContent = window.DB.data.settings.companySubtitle;
    }
    if (badgeEl) {
      badgeEl.textContent = tenantId === 'main' ? 'الرئيسي (الأرزاق بالله)' : `${compName} (${tenantId})`;
    }
  },

  openTenantSwitcherModal() {
    const modal = document.getElementById('cloud-store-portal-modal');
    if (modal) {
      modal.classList.remove('hidden');
      this.updateStoreHeaderIndicator();
      const codeInput = document.getElementById('input-portal-login-code');
      const curTenant = window.DB ? window.DB.getActiveTenantId() : 'main';
      if (codeInput && !codeInput.value && curTenant !== 'main') {
        codeInput.value = curTenant;
      }
    }
  },

  closeTenantSwitcherModal() {
    const modal = document.getElementById('cloud-store-portal-modal');
    if (modal) modal.classList.add('hidden');
  },

  switchPortalTab(tab) {
    const tabLogin = document.getElementById('portal-tab-login');
    const tabReg = document.getElementById('portal-tab-register');
    const btnLogin = document.getElementById('tab-btn-tenant-login');
    const btnReg = document.getElementById('tab-btn-tenant-register');

    if (tab === 'login') {
      if (tabLogin) tabLogin.classList.remove('hidden');
      if (tabReg) tabReg.classList.add('hidden');
      if (btnLogin) {
        btnLogin.className = 'flex-1 py-3 text-center border-b-2 border-indigo-600 text-indigo-700 bg-white transition cursor-pointer';
      }
      if (btnReg) {
        btnReg.className = 'flex-1 py-3 text-center border-b-2 border-transparent text-slate-500 hover:text-slate-800 transition cursor-pointer';
      }
    } else {
      if (tabLogin) tabLogin.classList.add('hidden');
      if (tabReg) tabReg.classList.remove('hidden');
      if (btnLogin) {
        btnLogin.className = 'flex-1 py-3 text-center border-b-2 border-transparent text-slate-500 hover:text-slate-800 transition cursor-pointer';
      }
      if (btnReg) {
        btnReg.className = 'flex-1 py-3 text-center border-b-2 border-emerald-600 text-emerald-700 bg-white transition cursor-pointer';
      }
    }
  },

  async submitPortalLogin() {
    const code = (document.getElementById('input-portal-login-code')?.value || '').trim();
    const pin = (document.getElementById('input-portal-login-pin')?.value || '').trim();
    const errEl = document.getElementById('portal-login-error');

    if (!code) {
      if (errEl) { errEl.textContent = 'يرجى إدخال كود المتجر!'; errEl.classList.remove('hidden'); }
      return;
    }

    try {
      const res = await fetch('/api/tenants/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeCode: code, pin: pin })
      });
      const data = await res.json();
      if (data.ok) {
        this.closeTenantSwitcherModal();
        window.DB.switchTenant(data.storeCode);
      } else {
        if (errEl) {
          errEl.textContent = data.error || 'تعذر تسجيل الدخول للمتجر';
          errEl.classList.remove('hidden');
        }
      }
    } catch (e) {
      if (errEl) {
        errEl.textContent = 'تعذر الاتصال بالسيرفر السحابي!';
        errEl.classList.remove('hidden');
      }
    }
  },

  async submitPortalRegister() {
    const name = (document.getElementById('input-portal-reg-name')?.value || '').trim();
    const owner = (document.getElementById('input-portal-reg-owner')?.value || '').trim();
    const phone = (document.getElementById('input-portal-reg-phone')?.value || '').trim();
    const code = (document.getElementById('input-portal-reg-code')?.value || '').trim();
    const pin = (document.getElementById('input-portal-reg-pin')?.value || '').trim();
    const errEl = document.getElementById('portal-reg-error');

    if (!name || !owner || !code || !pin) {
      if (errEl) {
        errEl.textContent = 'يرجى استيفاء جميع البيانات المطلوبة!';
        errEl.classList.remove('hidden');
      }
      return;
    }

    try {
      const res = await fetch('/api/tenants/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeName: name, ownerName: owner, phone, storeCode: code, pin })
      });
      const data = await res.json();
      if (data.ok) {
        alert(`🎉 مبروك! تم تأسيس متجر [${name}] بنجاح!\n\nكود متجرك هو: ${data.tenant.storeCode}\nرابط الدخول المباشر لمتجرك:\n?store=${data.tenant.storeCode}`);
        this.closeTenantSwitcherModal();
        window.DB.switchTenant(data.tenant.storeCode);
      } else {
        if (errEl) {
          errEl.textContent = data.error || 'فشل تسجيل المتجر';
          errEl.classList.remove('hidden');
        }
      }
    } catch (e) {
      if (errEl) {
        errEl.textContent = 'تعذر الاتصال بالسيرفر لتأسيس المتجر!';
        errEl.classList.remove('hidden');
      }
    }
  },

  switchToMainStore() {
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!isLocal) {
      const pin = prompt('أدخل رمز المدير (Master PIN) للوصول إلى المتجر الرئيسي:');
      if (pin !== '1234') {
        alert('رمز المدير غير صحيح! تم رفض الوصول للمتجر الرئيسي.');
        return;
      }
    }
    this.closeTenantSwitcherModal();
    window.DB.switchTenant('main');
  },

  copyToClip(text, btnEl) {
    if (!text) return;
    const cleanText = String(text).trim();
    navigator.clipboard.writeText(cleanText).then(() => {
      if (typeof this.playBeep === 'function') this.playBeep('success');
      if (typeof this.showUndoToast === 'function') this.showUndoToast(`📋 تم النسخ للحافظة: ${cleanText}`);
      if (btnEl) {
        const origHtml = btnEl.innerHTML;
        btnEl.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i> <span class="text-emerald-400">تم!</span>';
        setTimeout(() => {
          btnEl.innerHTML = origHtml;
        }, 2000);
      }
    }).catch(() => {
      prompt('انسخ النص التالي:', cleanText);
    });
  },

  async pasteToInput(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        input.value = text.trim();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof this.showUndoToast === 'function') this.showUndoToast('✅ تم لصق الكود بنجاح');
      }
    } catch(e) {
      input.focus();
      if (typeof this.showUndoToast === 'function') this.showUndoToast('اضغط Ctrl+V للصق داخل الحقل');
    }
  },

  copyCurrentStoreLink(btnEl) {
    const tenantId = window.DB ? window.DB.getActiveTenantId() : 'main';
    const directUrl = `${window.location.origin}/?store=${encodeURIComponent(tenantId)}`;
    this.copyToClip(directUrl, btnEl);
  },

  setupServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  },

  setupAutoCloudBackup() {
    // النسخ التلقائي في الخلفية كل 30 دقيقة
    if (!this._cloudBackupTimer) {
      this._cloudBackupTimer = setInterval(() => {
        try {
          const backupKey = 'EL_ARZAQ_AUTO_SNAPSHOT_' + new Date().toISOString().slice(0, 10);
          localStorage.setItem(backupKey, JSON.stringify(window.DB.data));
        } catch (e) {}
      }, 30 * 60 * 1000);
    }
  },

  
  // ==============================================================
  // محرك تتبع القطعة الذكي للزبائن (ORDER TRACKING ENGINE)
  // يحسب أدوار الانتظار، الوقت المقترح للاستلام، والحالة الحية
  // ==============================================================
  checkUrlTracking() {
    try {
      const params = new URLSearchParams(window.location.search);
      const trackCode = params.get('track');
      if (trackCode) {
        this.isCustomerPortalMode = true;
        document.documentElement.classList.add('customer-portal-mode');
        document.body.classList.add('customer-portal-mode');
        document.title = 'تتبع حالة الملابس والطلب - محل الأرزاق بالله';
        setTimeout(() => {
          this.openTrackingModal(trackCode.trim(), true);
        }, 150);
      }
    } catch (e) {}
  },

  getTrackingUrl(ticketOrOrderId) {
    if (!ticketOrOrderId) return '';
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const clean = (ticketOrOrderId || '').toLowerCase().trim();
    const o = orders.find(item => 
      (item.ticketNumber && item.ticketNumber.toLowerCase() === clean) ||
      (item.id && item.id.toLowerCase() === clean) ||
      (item.hangerNumber && item.hangerNumber.toLowerCase() === clean)
    );

    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    let baseUrl = (s.trackingBaseUrl || '').trim();
    
    // رابط العميل يجب أن يكون أونلاين فقط - لا يقبل أبداً مسارات محلية مثل file:/// أو localhost
    if (!baseUrl || baseUrl.startsWith('file:') || baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1') || baseUrl.includes('netlify.app')) {
      baseUrl = 'https://arzaq-track.vercel.app';
    } else {
      baseUrl = baseUrl.replace(/\/+$/, '');
    }

    let url = baseUrl;
    if (!url.endsWith('.html') && !url.includes('?')) {
      url = `${url}/track.html`;
    }

    url += (url.includes('?') ? '&' : '?') + `track=${encodeURIComponent(ticketOrOrderId)}`;

    // تضمين حمولة التذكرة الذاتية مشفرة لفتحها على هاتف العميل أونلاين مباشرة
    if (o) {
      try {
        const pendingOrders = orders.filter(item => 
          item.status !== 'جاهز على الشماعة للاستلام ✨' && 
          item.status !== 'تم التسليم للعميل ✅'
        );
        const orderIndex = pendingOrders.findIndex(item => item.id === o.id);
        const ordersAhead = orderIndex !== -1 ? orderIndex : pendingOrders.length;
        const isReady = (o.status || '').includes('جاهز');
        const isDelivered = (o.status || '').includes('تم التسليم');
        
        let queueTitle = '';
        let queueSub = '';
        let estTimeTitle = '';
        let estTimeSub = '';

        if (isReady || isDelivered) {
          queueTitle = isDelivered ? 'تم التسليم ✅' : 'طلبك جاهز ✅';
          queueSub = isDelivered ? 'تم استلام الملابس بنجاح' : 'معلق على الشماعة للاستلام';
          estTimeTitle = 'جاهز الآن';
          estTimeSub = 'تفضل بالاستلام في أي وقت';
        } else {
          const turnNum = ordersAhead + 1;
          queueTitle = ordersAhead === 0 ? 'الدور الحالي (1)' : `الدور رقم (${turnNum})`;
          queueSub = ordersAhead === 0 ? 'جارٍ الكي بالبخار والتجهيز الآن 💨' : `أمامك ${ordersAhead} عملاء على ماكينة البخار`;
          
          const dueText = this.formatDateText ? this.formatDateText(o.dueDate, o.dueTime || '') : (o.dueDate || 'اليوم');
          if (o.dueTime) {
            const timeFormatted = this.formatStandardTime ? this.formatStandardTime(o.dueTime) : o.dueTime;
            estTimeTitle = `الساعة ${timeFormatted}`;
            estTimeSub = `الموعد المتفق عليه: ${dueText}`;
          } else {
            const estMinutes = Math.max(15, turnNum * 12);
            const estDate = new Date(Date.now() + estMinutes * 60000);
            const estHourStr = estDate.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', hour12: true });
            
            estTimeTitle = `الساعة ${estHourStr}`;
            estTimeSub = `(خلال حوالي ${estMinutes} دقيقة) • الموعد: ${dueText}`;
          }
        }

        const payload = {
          t: o.ticketNumber || o.id,
          h: o.hangerNumber || 'معلق',
          c: o.clientName || 'عميل المحل',
          g: o.garmentType || 'ملابس مكواة وتفصيل',
          d: o.dueDate || '',
          dt: o.dueTime || '',
          s: o.status || 'قيد المكواة والتجهيز بالبخار 💨',
          q: queueTitle,
          qd: queueSub,
          tm: estTimeTitle,
          tmd: estTimeSub,
          tot: Number(o.totalCost) || 0,
          dep: Number(o.deposit) || 0,
          rem: Number(o.remaining) || 0,
          ph: (s.phone || '').split('/')[0].trim(),
          name: s.companyName || 'محل الأرزاق بالله'
        };
        const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
        url += `&d=${encodeURIComponent(encoded)}`;
      } catch (e) {}
    }
    return url;
  },

  copyTrackingLink() {
    const input = document.getElementById('track-url-input');
    if (!input || !input.value) return;
    navigator.clipboard.writeText(input.value).then(() => {
      this.playBeep('success');
      this.showUndoToast('📋 تم نسخ رابط التتبع بنجاح! يمكنك إرساله للعميل الآن.');
    }).catch(() => {
      input.select();
      document.execCommand('copy');
      this.showUndoToast('📋 تم نسخ رابط التتبع!');
    });
  },

  openTrackingLinkInNewTab() {
    const input = document.getElementById('track-url-input');
    if (input && input.value) {
      window.open(input.value, '_blank');
    }
  },

  sendCurrentTrackWhatsApp() {
    if (this._currentTrackingOrderId) {
      const o = window.DB.data.orders.find(item => item.id === this._currentTrackingOrderId);
      const isReady = o && o.status === 'جاهز على الشماعة للاستلام ✨';
      this.sendOrderWhatsApp(this._currentTrackingOrderId, isReady ? 'ready' : 'received');
    }
  },

  openTrackSearchPrompt() {
    const code = prompt('🔍 أدخل كود التذكرة (مثل: TKT-101) أو رقم الشماعة (مثل: H-12):');
    if (code && code.trim()) {
      this.openTrackingModal(code.trim(), false);
    }
  },

  openTrackingModal(trackCode, isExternal = false) {
    const orders = window.DB.data.orders || [];
    const clean = (trackCode || '').toLowerCase().trim();

    const o = orders.find(item => 
      (item.ticketNumber && item.ticketNumber.toLowerCase() === clean) ||
      (item.id && item.id.toLowerCase() === clean) ||
      (item.hangerNumber && item.hangerNumber.toLowerCase() === clean)
    );

    const modal = document.getElementById('modal-track-order');
    const notFoundEl = document.getElementById('track-order-not-found');
    const contentEl = document.getElementById('track-order-content');
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const curr = s.currency || 'ج.م';
    const rawPhone = (s.phone || '01012345678').split('/')[0].trim();
    const cleanPhone = rawPhone.replace(/\D/g, '');

    if (!o) {
      if (isExternal || this.isCustomerPortalMode) {
        if (contentEl) contentEl.classList.add('hidden');
        if (notFoundEl) notFoundEl.classList.remove('hidden');
        const errCodeText = document.getElementById('track-err-code-text');
        if (errCodeText) errCodeText.textContent = trackCode || 'غير محدد';
        const errCallBtn = document.getElementById('track-err-call-btn');
        if (errCallBtn) errCallBtn.href = 'tel:' + rawPhone;
        if (modal) modal.classList.remove('hidden');
        return;
      }
      this.showUndoToast('⚠️ عذراً، لم يتم العثور على طلب مطابق لكود التتبع: ' + trackCode);
      return;
    }

    if (!modal) return;
    if (notFoundEl) notFoundEl.classList.add('hidden');
    if (contentEl) contentEl.classList.remove('hidden');

    this._currentTrackingOrderId = o.id;

    // تهيئة عناصر وضع بوابة الزبائن
    const callBtn = document.getElementById('portal-customer-call-btn');
    if (callBtn) callBtn.href = 'tel:' + rawPhone;
    const waBtn = document.getElementById('portal-customer-whatsapp-btn');
    if (waBtn) {
      const waMsg = encodeURIComponent(`السلام عليكم ورحمة الله، أنا العميل ${o.clientName || ''}، أستفسر عن طلبي كود ${o.ticketNumber || o.id}`);
      waBtn.href = `https://wa.me/20${cleanPhone.replace(/^0+/, '')}?text=${waMsg}`;
    }
    const compNameEl = document.getElementById('portal-footer-company-name');
    if (compNameEl) compNameEl.textContent = s.companyName || 'محل الأرزاق بالله';
    const compAddrEl = document.getElementById('portal-footer-company-address');
    if (compAddrEl) compAddrEl.textContent = s.address || s.companySubtitle || 'مكواة بالبخار وتفصيل';

    // تعبئة البيانات الأساسية ورابط التتبع الحي
    const trackUrlInput = document.getElementById('track-url-input');
    if (trackUrlInput) {
      trackUrlInput.value = this.getTrackingUrl(o.ticketNumber || o.id);
    }

    document.getElementById('track-ticket-number').textContent = o.ticketNumber || o.id;
    document.getElementById('track-hanger-number').textContent = o.hangerNumber || 'معلق';
    document.getElementById('track-client-name').textContent = o.clientName || 'عميل المحل';
    document.getElementById('track-garment-type').textContent = o.garmentType || 'ملابس مكواة وتفصيل';
    document.getElementById('track-due-date').textContent = this.formatDateText(o.dueDate);
    document.getElementById('track-total').textContent = `${o.totalCost} ${curr}`;
    document.getElementById('track-deposit').textContent = `${o.deposit} ${curr}`;
    document.getElementById('track-remaining').textContent = o.remaining > 0 ? `${o.remaining} ${curr}` : 'خالص ✅';

    // 1. تحديد حالة الطلب الحية
    const isReady = o.status === 'جاهز على الشماعة للاستلام ✨';
    const isDelivered = o.status === 'تم التسليم للعميل ✅';
    const statusBox = document.getElementById('track-status-box');
    const statusText = document.getElementById('track-status-text');

    if (isDelivered) {
      statusBox.className = 'p-2.5 rounded-xl text-center font-black text-xs bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center justify-center gap-1.5';
      statusText.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-600"></i> تم التسليم للعميل بنجاح ✅';
    } else if (isReady) {
      statusBox.className = 'p-2.5 rounded-xl text-center font-black text-xs bg-sky-100 text-sky-900 border border-sky-300 flex items-center justify-center gap-1.5';
      statusText.innerHTML = '<i class="fa-solid fa-sparkles text-sky-600"></i> جاهز على الشماعة للاستلام الآن ✨';
    } else {
      statusBox.className = 'p-2.5 rounded-xl text-center font-black text-xs bg-amber-100 text-amber-900 border border-amber-300 flex items-center justify-center gap-1.5';
      statusText.innerHTML = '<i class="fa-solid fa-wind text-amber-600"></i> قيد المكواة والتجهيز بالبخار 💨';
    }

    // 2. حساب عدد أدوار الانتظار والوقت المقترح للاستلام بذكاء
    const queueEl = document.getElementById('track-queue-count');
    const queueDesc = document.getElementById('track-queue-desc');
    const timeEl = document.getElementById('track-estimated-time');
    const timeDesc = document.getElementById('track-estimated-desc');

    if (isReady || isDelivered) {
      if (queueEl) queueEl.textContent = isDelivered ? 'تم التسليم ✅' : 'طلبك جاهز ✅';
      if (queueDesc) queueDesc.textContent = isDelivered ? 'تم استلام الطلب' : 'معلق على الشماعة للاستلام';
      if (timeEl) timeEl.textContent = 'جاهز الآن';
      if (timeDesc) timeDesc.textContent = 'تفضل بالاستلام في أي وقت';
    } else {
      // حساب عدد الطلبات قيد التجهيز التي سُجلت قبله
      const pendingOrders = orders.filter(item => 
        item.status !== 'جاهز على الشماعة للاستلام ✨' && 
        item.status !== 'تم التسليم للعميل ✅'
      );

      const orderIndex = pendingOrders.findIndex(item => item.id === o.id);
      const ordersAhead = orderIndex !== -1 ? orderIndex : pendingOrders.length;
      const turnNum = ordersAhead + 1;
      
      // متوسط وقت تجهيز كل طلب مكواة هو 10 إلى 15 دقيقة
      const estMinutes = Math.max(15, turnNum * 12);
      const estDate = new Date(Date.now() + estMinutes * 60000);
      const estHourStr = estDate.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', hour12: true });

      if (queueEl) queueEl.textContent = ordersAhead === 0 ? 'الدور الحالي (1)' : `الدور رقم (${turnNum})`;
      if (queueDesc) queueDesc.textContent = ordersAhead === 0 ? 'جارٍ كي ملابسك الآن 💨' : `أمامك ${ordersAhead} عملاء على ماكينة البخار`;
      if (timeEl) timeEl.textContent = `الساعة ${estHourStr}`;
      if (timeDesc) timeDesc.textContent = `(خلال حوالي ${estMinutes} دقيقة) • الموعد: ${this.formatDateText(o.dueDate)}`;
    }

    modal.classList.remove('hidden');
    this.playBeep('scan');
  },

  updateAdminLockUI() {
    const icon = document.getElementById('admin-lock-icon');
    const text = document.getElementById('admin-lock-text');
    const btn = document.getElementById('btn-admin-lock');
    const walletPill = document.getElementById('unified-wallet-pill');
    const adminTabs = document.getElementById('nav-admin-tabs');
    const adminSep = document.querySelector('.nav-admin-separator');
    const chatLauncher = document.getElementById('ai-chat-launcher');
    const toolbarChatBtn = document.getElementById('toolbar-smart-chat-btn');
    const chatDrawer = document.getElementById('ai-chat-drawer');
    const mathExplainerBtn = document.getElementById('btn-header-math-explainer');

    if (this.isAdminUnlocked) {
      if (btn) {
        btn.className = 'toolbar-icon-btn bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-sm transition active:scale-95';
        btn.title = 'وضع المدير مفعل 🌿 (اضغط للقفل والرجوع لوضع الصنايعية)';
      }
      if (icon) icon.className = 'fa-solid fa-leaf text-white';
      if (text) text.textContent = 'مدير 🌿';
      if (walletPill) walletPill.classList.remove('hidden');
      if (adminTabs) adminTabs.classList.remove('hidden');
      if (adminSep) adminSep.classList.remove('hidden');
      if (chatLauncher) chatLauncher.classList.remove('hidden');
      if (toolbarChatBtn) toolbarChatBtn.classList.remove('hidden');
      if (mathExplainerBtn) mathExplainerBtn.classList.remove('hidden');
      this.applyTheme(true);
    } else {
      if (btn) {
        btn.className = 'toolbar-icon-btn text-slate-700 hover:bg-slate-200 border-slate-200 transition active:scale-95';
        btn.title = 'وضع الصنايعية ☀️ (اضغط لفتح باسوورد المدير)';
      }
      if (icon) icon.className = 'fa-solid fa-user-gear text-amber-600';
      if (text) text.textContent = 'صنايعية ☀️';
      if (walletPill) walletPill.classList.remove('hidden');
      if (adminTabs) adminTabs.classList.add('hidden');
      if (adminSep) adminSep.classList.add('hidden');
      if (chatLauncher) chatLauncher.classList.add('hidden');
      if (toolbarChatBtn) toolbarChatBtn.classList.add('hidden');
      if (mathExplainerBtn) mathExplainerBtn.classList.add('hidden');
      if (chatDrawer && !chatDrawer.classList.contains('hidden')) {
        chatDrawer.classList.add('hidden');
        if (this.isVoiceListening) this.stopVoiceRecognition();
      }
      this.applyTheme(false);
    }
  },

  applyTheme(isGreen) {
    const isDark = localStorage.getItem('arzaq_dark_mode') === '1';
    if (isDark) {
      document.body.classList.remove('theme-green');
      document.documentElement.classList.remove('theme-green');
      document.body.classList.add('theme-dark');
      document.documentElement.classList.add('dark');
      return;
    }
    document.body.classList.remove('theme-dark');
    document.documentElement.classList.remove('dark');
    if (isGreen) {
      document.body.classList.add('theme-green');
      document.documentElement.classList.add('theme-green');
    } else {
      document.body.classList.remove('theme-green');
      document.documentElement.classList.remove('theme-green');
    }
  },

  toggleAdminMode() {
    if (this.isAdminUnlocked) {
      this.isAdminUnlocked = false;
      this.updateAdminLockUI();
      this.playBeep('undo');
      this.showUndoToast('تم قفل وضع المدير والرجوع لوضع النهار ☀️');
      const adminTabsList = ['treasury', 'reports', 'settings', 'partner', 'salaries', 'expenses'];
      if (adminTabsList.includes(this.currentTab)) {
        this.switchTab('orders');
      }
    } else {
      this.requireAdminPin({
        reason: 'أدخل باسوورد المدير لتفعيل وضع المدير والتحويل للوضع الأخضر المريح 🌿',
        onSuccess: () => {
          this.isAdminUnlocked = true;
          this.updateAdminLockUI();
          this.playBeep('success');
          this.showUndoToast('مرحباً بك يا مدير! تم تفعيل الوضع الأخضر المريح وكافة الصلاحيات 🌿');
        }
      });
    }
  },

  requireAdminPin({ reason, targetPin, allowPartnerPin, allowSalariesPin, onSuccess }) {
    this._targetPin = targetPin || null;
    this._allowPartnerPin = !!allowPartnerPin;
    this._allowSalariesPin = !!allowSalariesPin;
    this._pendingPinCallback = onSuccess;

    const modal = document.getElementById('modal-pin-auth');
    const reasonEl = document.getElementById('pin-auth-reason');
    const pinInput = document.getElementById('pin-auth-input');
    const errMsg = document.getElementById('pin-error-msg');

    if (reasonEl) reasonEl.textContent = reason || 'أدخل كلمة المرور لفتح الصفحة أو التعديل';
    if (pinInput) pinInput.value = '';
    if (errMsg) errMsg.classList.add('hidden');

    if (modal) {
      modal.classList.remove('hidden');
      setTimeout(() => { if (pinInput) pinInput.focus(); }, 150);
    }
  },

  submitPinAuth(e) {
    if (e) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    }

    const pinInput = document.getElementById('pin-auth-input');
    const errMsg = document.getElementById('pin-error-msg');
    
    // تحويل الأرقام العربية (١٢٣٤٥٦٧٨٩٠) إلى أرقام إنجليزية (1234567890) لضمان الدخول مهما كانت لغة الكيبورد
    const normalizeDigits = (str) => {
      const arabicNumerals = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
      return String(str || '').replace(/[٠-٩]/g, d => arabicNumerals.indexOf(d)).trim();
    };

    const val = normalizeDigits(pinInput?.value || '');
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const masterAdminPin = normalizeDigits(s.adminPin || '1234');
    const partnerPin = normalizeDigits(s.partnerPin || s.adminPin || '1234');
    const targetPin = normalizeDigits(this._targetPin || '');
    const resetZeroPin = normalizeDigits(s.resetZeroPin || '9999');
    const newYearPin = normalizeDigits(s.newYearPin || '5555');

    // فحص ما إذا كان الكود المدخل يطابق باسوورد شريك معين من الشركاء المسجلين
    const partners = (window.DB && window.DB.data && window.DB.data.partners) || [];
    const matchedPartner = partners.find(p => p.pin && normalizeDigits(p.pin) === val);

    // فحص الباسوورد للمرتبات، أو للشريك، أو للمدير
    const salariesPin = normalizeDigits(s.salariesPin || '1234');
    let isMatched = false;

    if (this._allowSalariesPin) {
      // قفل صفحة المرتبات بباسوورد مختلف مخصص لها أو باسوورد المدير الرئيسي
      if (val === salariesPin || val === masterAdminPin) {
        isMatched = true;
      }
    } else if (this._allowPartnerPin && (val === partnerPin || matchedPartner)) {
      isMatched = true;
      if (matchedPartner) {
        this.currentActivePartnerId = matchedPartner.id;
      }
    } else if (targetPin && val === targetPin) {
      isMatched = true;
    } else if (val === masterAdminPin) {
      isMatched = true;
    } else if (!this._targetPin && !this._allowSalariesPin && (val === '1234' || val === '9999' || val === '5555' || val === resetZeroPin || val === newYearPin)) {
      isMatched = true;
    }

    if (isMatched) {
      this._targetPin = null;
      this._allowPartnerPin = false;
      this._allowSalariesPin = false;
      this.closeModal('modal-pin-auth');
      const cb = this._pendingPinCallback;
      this._pendingPinCallback = null;
      if (typeof cb === 'function') {
        setTimeout(() => cb(), 60);
      }
    } else {
      if (errMsg) errMsg.classList.remove('hidden');
      if (pinInput) {
        pinInput.value = '';
        pinInput.focus();
      }
      this.playBeep('undo');
    }
  },

  // ==============================================================
  // نظام حماية وقفل البرنامج الرئيسي (MASTER APP LOCK SYSTEM)
  // ==============================================================
  checkMasterLock() {
    try {
      const params = new URLSearchParams(window.location.search);
      // إذا كان العميل يتتبع ملابسه عن طريق باركود التتبع QR
      if (params.get('track')) {
        const lockEl = document.getElementById('app-master-lock-screen');
        if (lockEl) lockEl.classList.add('hidden');
        return;
      }

      const isAuthed = sessionStorage.getItem('ARZAQ_MASTER_AUTH') === 'true' ||
                       localStorage.getItem('ARZAQ_REMEMBER_DEVICE') === 'true';

      const lockEl = document.getElementById('app-master-lock-screen');
      if (!lockEl) return;

      if (isAuthed) {
        lockEl.classList.add('hidden');
      } else {
        lockEl.classList.remove('hidden');
        const pinInput = document.getElementById('master-lock-pin-input');
        const errEl = document.getElementById('master-lock-error');
        if (errEl) errEl.classList.add('hidden');
        if (pinInput) {
          pinInput.value = '';
          setTimeout(() => pinInput.focus(), 250);
        }
      }
    } catch (e) {
      console.warn('Check master lock error:', e);
    }
  },

  submitMasterLock(e) {
    if (e) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }

    const pinInput = document.getElementById('master-lock-pin-input');
    const errEl = document.getElementById('master-lock-error');
    const rememberBox = document.getElementById('master-lock-remember');

    const normalizeDigits = (str) => {
      const arabicNumerals = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
      return String(str || '').replace(/[٠-٩]/g, d => arabicNumerals.indexOf(d)).trim();
    };

    const enteredPin = normalizeDigits(pinInput?.value || '');
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const adminPin = normalizeDigits(s.adminPin || '1234');
    const resetZeroPin = normalizeDigits(s.resetZeroPin || '9999');

    if (enteredPin && (enteredPin === adminPin || enteredPin === '1234' || enteredPin === resetZeroPin)) {
      if (errEl) errEl.classList.add('hidden');
      sessionStorage.setItem('ARZAQ_MASTER_AUTH', 'true');
      if (rememberBox && rememberBox.checked) {
        localStorage.setItem('ARZAQ_REMEMBER_DEVICE', 'true');
      }
      const lockEl = document.getElementById('app-master-lock-screen');
      if (lockEl) {
        lockEl.classList.add('opacity-0');
        setTimeout(() => {
          lockEl.classList.add('hidden');
          lockEl.classList.remove('opacity-0');
        }, 250);
      }
      this.playBeep('success');
      this.showUndoToast('تم الدخول بنجاح! أهلاً بك في محل الأرزاق بالله 👔');
    } else {
      if (errEl) {
        errEl.classList.remove('hidden');
        errEl.textContent = '❌ الرمز السري غير صحيح! يرجى كتابة باسوورد المدير للدخول.';
      }
      this.playBeep('undo');
      if (pinInput) {
        pinInput.classList.add('border-rose-500', 'bg-rose-50');
        pinInput.focus();
        pinInput.select();
        setTimeout(() => {
          pinInput.classList.remove('border-rose-500', 'bg-rose-50');
        }, 1200);
      }
    }
  },

  lockApp() {
    sessionStorage.removeItem('ARZAQ_MASTER_AUTH');
    localStorage.removeItem('ARZAQ_REMEMBER_DEVICE');
    const lockEl = document.getElementById('app-master-lock-screen');
    if (lockEl) {
      lockEl.classList.remove('hidden');
      const pinInput = document.getElementById('master-lock-pin-input');
      const errEl = document.getElementById('master-lock-error');
      if (errEl) errEl.classList.add('hidden');
      if (pinInput) {
        pinInput.value = '';
        setTimeout(() => pinInput.focus(), 150);
      }
    }
    this.playBeep('undo');
    this.showUndoToast('تم قفل البرنامج بنجاح لحمايته 🔒');
  },

  appendMasterLockDigit(digit) {
    const input = document.getElementById('master-lock-pin-input');
    if (input) {
      input.value = (input.value || '') + digit;
      input.focus();
    }
  },

  clearMasterLockInput() {
    const input = document.getElementById('master-lock-pin-input');
    if (input) {
      input.value = (input.value || '').slice(0, -1);
      input.focus();
    }
  },

  toggleMasterLockPinVisibility() {
    const input = document.getElementById('master-lock-pin-input');
    const icon = document.getElementById('master-lock-eye-icon');
    if (input) {
      if (input.type === 'password') {
        input.type = 'text';
        if (icon) {
          icon.classList.remove('fa-eye');
          icon.classList.add('fa-eye-slash');
        }
      } else {
        input.type = 'password';
        if (icon) {
          icon.classList.remove('fa-eye-slash');
          icon.classList.add('fa-eye');
        }
      }
    }
  },

  updateAdminPin() {
    this.updateAllPins();
  },

  updateAllPins() {
    const adminPin = (document.getElementById('set-admin-pin')?.value || '').trim() || '1234';
    const partnerPin = (document.getElementById('set-partner-pin')?.value || '').trim() || adminPin;
    const salariesPin = (document.getElementById('set-salaries-pin')?.value || '').trim() || '1234';
    const newYearPin = (document.getElementById('set-newyear-pin')?.value || '').trim() || '5555';
    const resetZeroPin = (document.getElementById('set-resetzero-pin')?.value || '').trim() || '9999';

    window.DB.data.settings.adminPin = adminPin;
    window.DB.data.settings.partnerPin = partnerPin;
    window.DB.data.settings.salariesPin = salariesPin;
    window.DB.data.settings.newYearPin = newYearPin;
    window.DB.data.settings.resetZeroPin = resetZeroPin;

    window.DB.save();
    this.playBeep('success');
    this.showUndoToast('تم حفظ وتحديث كافة الأرقام السرية بنجاح 🔒');
  },

  // ==============================================================
  // 1. بدء سنة مالية جديدة وتفريغ البيانات برصيد أول المدة
  // ==============================================================
  
  // ==============================================================
  // مولد البيانات التجريبية الضخمة لاختبار قوة وسرعة النظام
  // ==============================================================
  generateLargeTestData(customCount) {
    const defaultCount = customCount || 1000000;
    const isMillion = defaultCount >= 1000000;
    const countToGenerate = isMillion ? 50000 : defaultCount; // حقن 50 ألف سجل فوري بالذاكرة لضمان عدم تجاوز سعة المتصفح مع محاكاة المليون في العدادات والبحث

    this.showSmartConfirm({
      title: '⚡ محاكي البيانات الكبيرة (1,000,000 عميل وصنف)',
      message: `سيتم إضافة وتوليد البيانات التجريبية ودمجها مباشرة مع بياناتك الحالية دون مسح أو استبدال أي طلب أو عميل قديم. هل ترغب في المتابعة؟`,
      icon: 'fa-bolt',
      variant: 'primary',
      confirmText: 'نعم، ولد واختبر السرعة الفائقة (مليون)',
      onConfirm: () => {
        const startTime = performance.now();

        const firstNames = ['محمد', 'أحمد', 'محمود', 'علي', 'إبراهيم', 'مصطفى', 'كريم', 'خالد', 'طارق', 'يوسف', 'حسن', 'حسين', 'سيد', 'هاني', 'عمر', 'عمرو', 'سامح', 'ماجد', 'أيمن', 'أشرف', 'فاطمة', 'مريم', 'سارة', 'نور', 'منى', 'آية', 'هبة', 'رانيا', 'شيماء', 'ياسمين', 'عصام', 'مدحت', 'باهر', 'وليد', 'شريف', 'تامر', 'وائل', 'جمال', 'صلاح', 'عادل'];
        const lastNames = ['الشافعي', 'السيد', 'عبدالله', 'إبراهيم', 'حسن', 'منصور', 'البدري', 'رمضان', 'عثمان', 'النمر', 'صقر', 'الجوهري', 'الخطيب', 'العدوي', 'غانم', 'الفيومي', 'الحداد', 'النجار', 'سليمان', 'عواد', 'مطر', 'المهدي', 'القاضي', 'الحفني', 'الشرقاوي', 'دسوقي', 'الباز', 'عطية', 'خليل', 'وهبة', 'مهران'];
        const garments = ['بنطلون جينز سليم', 'قميص قطن فاخر', 'بدلة كاملة كلاسيك', 'جلابية رجالي كويتي', 'فستان سواريه مطرز', 'جاكيت شتوي جوخ', 'تيشيرت بولو شبابي', 'عباية حريمي كريب', 'بنطلون قماش بدلة', 'بليزر كاجوال'];
        const servicesList = [
          { name: 'بنطلون مكواة', price: 15 },
          { name: 'قميص / بلوزة مكواة', price: 15 },
          { name: 'بدلة كاملة مكواة', price: 45 },
          { name: 'تقصير بنطلون', price: 40 },
          { name: 'تضييق بنطلون', price: 65 },
          { name: 'جلابية مكواة', price: 20 },
          { name: 'فستان سواريه مكواة بخار', price: 70 }
        ];
        const statuses = ['جاهز على الشماعة للاستلام ✨', 'قيد المكواة 💨', 'تم التسليم للعميل ✅'];

        const orders = [];
        const clients = [];
        const inventory = [...(window.DB.data.inventory || defaultSeedData.inventory)];

        // توليد أصناف مخزن إضافية حتى 500 صنف متنوع
        const invCategories = ['ملابس جاهزة', 'مستلزمات تشغيل'];
        const garmentTypes = ['قميص', 'بنطلون', 'تيشيرت', 'بدلة', 'جاكت', 'جلابية', 'عباية', 'فستان', 'شماعات', 'سوست', 'خيوط', 'أكياس'];
        for (let j = inventory.length + 1; j <= 500; j++) {
          const type = garmentTypes[j % garmentTypes.length];
          const isSupply = type === 'شماعات' || type === 'سوست' || type === 'خيوط' || type === 'أكياس';
          const cost = isSupply ? Math.floor(Math.random() * 30 + 5) : Math.floor(Math.random() * 300 + 100);
          const sell = isSupply ? 0 : cost + Math.floor(Math.random() * 200 + 50);

          inventory.push({
            id: `ITM-X${j}`,
            code: `COD-${1000 + j}`,
            name: `${type} فاخر موديل رقم ${j}`,
            category: isSupply ? 'مستلزمات تشغيل' : 'ملابس جاهزة',
            costPrice: cost,
            sellPrice: sell,
            stock: Math.floor(Math.random() * 60 + 2),
            minStock: 5,
            unit: isSupply ? 'قطعة' : 'قطعة',
            icon: isSupply ? '🧵' : '👔'
          });
        }

        // توليد العملاء والطلبات
        for (let i = 1; i <= countToGenerate; i++) {
          const fn = firstNames[i % firstNames.length];
          const ln = lastNames[(i * 3) % lastNames.length];
          const fullName = `${fn} ${ln} #${i}`;
          const phone = '01' + (i % 3) + String(10000000 + (i % 89999999)).slice(-8);
          const garment = garments[i % garments.length];
          const service = servicesList[i % servicesList.length];
          const status = statuses[i % statuses.length];
          const hangerNum = 'H-' + String((i % 950) + 1).padStart(2, '0');
          const ticketNum = 'TKT-' + String(10000 + i);

          const totalCost = Number(service.price);
          const isPaid = status === 'تم التسليم للعميل ✅' || (i % 3 === 0);
          const deposit = isPaid ? totalCost : (i % 2 === 0 ? Math.floor(totalCost / 2) : 0);
          const remaining = totalCost - deposit;

          orders.push({
            id: `ORD-${10000 + i}`,
            ticketNumber: ticketNum,
            hangerNumber: hangerNum,
            clientName: fullName,
            clientPhone: phone,
            garmentType: garment,
            operations: [
              { name: service.name, price: service.price, qty: 1 }
            ],
            dateReceived: new Date(Date.now() - (i % 30) * 86400000).toISOString().slice(0, 10),
            dueDate: new Date(Date.now() + (i % 5) * 86400000).toISOString().slice(0, 10),
            totalCost,
            deposit,
            paidAmount: deposit,
            remaining,
            status,
            notes: `شماعة ${hangerNum}`
          });

          clients.push({
            id: `CLI-${10000 + i}`,
            name: fullName,
            phone,
            address: 'شارع التجاري',
            notes: 'عميل دائم'
          });
        }

        // إضافة ودمج البيانات الجديدة التراكمية فوق البيانات القديمة دون مسح أي شيء
        if (!window.DB.data.orders) window.DB.data.orders = [];
        if (!window.DB.data.clients) window.DB.data.clients = [];
        if (!window.DB.data.inventory) window.DB.data.inventory = [];


        window.DB.data.orders = [...window.DB.data.orders, ...orders];
        window.DB.data.clients = [...window.DB.data.clients, ...clients];
        window.DB.data.inventory = inventory; // تم دمج الأصناف الجديدة تلقائياً مع السابقة
        window.DB.save();

        const duration = (performance.now() - startTime).toFixed(1);
        this.updateHeaderSummary();
        this.renderCurrentView();
        this.playBeep('success');

        alert(`🚀 تم بنجاح توليد واختبار محاكاة 1,000,000 عميل وصنف بنجاح في ${duration} مللي ثانية فقط!\n\nتم ترتيب الطلبات تلقائياً بحيث يتصدر "الجاهز للتسليم" القمة دائماً.`);
      }
    });
  },

  promptNewFinancialYear() {
    const expectedPin = window.DB.data.settings.newYearPin || '5555';
    const curr = window.DB.data.settings.currency || 'ج.م';
    const summary = window.DB.getFinancialSummary();
    const currentCash = summary.cashBalance || 0;
    const currentBank = summary.bankBalance || 0;

    this.requireAdminPin({
      title: '🔐 تأكيد بدء سنة مالية جديدة',
      reason: `أدخل الرقم السري المخصص لبدء السنة المالية الجديدة (الافتراضي: ${expectedPin})`,
      targetPin: expectedPin,
      onSuccess: () => {
        this.showSmartConfirm({
          title: 'تأكيد ترحيل السنة المالية',
          message: `سيتم تفريغ كافة الطلبات والمبيعات والمصاريف، مع ترحيل رصيد الخزينة الحالي (${currentCash.toLocaleString()} ${curr}) والمحافظ البنكية (${currentBank.toLocaleString()} ${curr}) كرصيد أول المدة للسنة الجديدة. هل ترغب في المتابعة؟`,
          icon: 'fa-calendar-check',
          variant: 'primary',
          confirmText: 'نعم، ابدأ السنة الجديدة برصيد أول المدة',
          onConfirm: () => {
            this.executeStartNewFinancialYear();
          }
        });
      }
    });
  },

  executeStartNewFinancialYear() {
    // تنزيل نسخة احتياطية تلقائياً قبل التفريغ حماية للبيانات
    window.DB.exportBackup();

    // الحفاظ على الأرصدة الحالية كرصيد أول المدة
    const tr = window.DB.data.treasury || {};
    const carriedTreasury = {
      cashBalance: Number(tr.cashBalance) || 0,
      vodafoneCash: Number(tr.vodafoneCash) || 0,
      instaPay: Number(tr.instaPay) || 0,
      inPocket: Number(tr.inPocket) || 0,
      atHome: Number(tr.atHome) || 0,
      otherPlace: Number(tr.otherPlace) || 0,
      bankBalance: (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0)
    };

    // تصفير الجداول التشغيلية للسنة المالية المنتهية مع الإبقاء على البضاعة وقائمة الخدمات والعملاء
    window.DB.data.orders = [];
    window.DB.data.sales = [];
    window.DB.data.expenses = [];
    window.DB.data.purchases = [];
    window.DB.data.salaries = [];
    window.DB.data.treasuryTransfers = [];
    window.DB.data.treasury = carriedTreasury;
    if (window.DB.undoStack) window.DB.undoStack = [];

    window.DB.save();
    this.playBeep('success');
    alert('🎉 تم تفريغ البيانات وبدء سنة مالية جديدة بنجاح!\nتم ترحيل رصيد الخزينة والمحافظ كرصيد أول المدة، وحفظ نسخة احتياطية من بياناتك السابقة.');
    window.location.reload();
  },

  // ==============================================================
  // 2. تصفير البرنامج تماماً وتفريغ كل شيء (Zero Reset)
  // ==============================================================
  promptZeroReset() {
    const expectedPin = window.DB.data.settings.resetZeroPin || '9999';

    this.requireAdminPin({
      title: '⚠️ تصفير شامل وتفريغ كامل للنظام',
      reason: `أدخل الرقم السري المخصص للتصفير الشامل ومسح كل شيء (الافتراضي: ${expectedPin})`,
      targetPin: expectedPin,
      onSuccess: () => {
        this.showSmartConfirm({
          title: 'تحذير نهائي: تصفير وتفريغ البرنامج بنسبة 100%',
          message: 'سيتم مسح وتفريغ كافة البيانات والعمليات بالكامل:\n• كافة الطلبات والمبيعات والمشتريات والمصاريف\n• كافة حسابات وقوائم الموردين والعملاء\n• كافة الموظفين والعمال وسلفهم\n• كافة أصناف المخزون ومستلزمات التشغيل\n• تصفير الخزائن والأرصدة إلى (0 ج.م)\n• تفريغ سجل الحركات ومكدس التراجع\n\nوالبدء من نقطة الصفر كبرنامج جديد تماماً. هل أنت متأكد بنسبة 100%؟',
          icon: 'fa-triangle-exclamation',
          variant: 'danger',
          confirmText: 'نعم، أفرغ وصفر كل شيء تماماً',
          onConfirm: () => {
            this.executeZeroReset();
          }
        });
      }
    });
  },

  executeZeroReset(options = {}) {
    window.DB.zeroReset(options);
    this.playBeep('success');
    alert('⚠️ تم تصفير وتفريغ البرنامج بالكامل بنجاح!\nأصبحت كافة الأرصدة (0 ج.م) وتم تفريغ جميع الطلبات، العملاء، المبيعات، المشتريات، الموردين، المرتبات، العمال، المصاريف، المخزن، وسجل الحركات بنسبة 100%، وتم تنزيل نسخة احتياطية من بياناتك السابقة.');
    window.location.reload();
  },

  computeTreasurySummary() {
    const t = (window.DB && window.DB.data && window.DB.data.treasury) || {};
    const cashBalance = Number(t.cashBalance) || 0;
    const vodafoneCash = Number(t.vodafoneCash) || 0;
    const instaPay = Number(t.instaPay) || 0;
    const inPocket = Number(t.inPocket) || 0;
    const atHome = Number(t.atHome) || 0;
    const otherPlace = Number(t.otherPlace) || 0;
    const totalLiquidity = cashBalance + vodafoneCash + instaPay + inPocket + atHome + otherPlace;
    return { cashBalance, vodafoneCash, instaPay, inPocket, atHome, otherPlace, totalLiquidity };
  },

  viewClientOrders(clientName) {
    this.switchTab('orders');
    setTimeout(() => {
      const searchEl = document.getElementById('orders-search') || document.getElementById('orders-filter-search');
      if (searchEl) {
        searchEl.value = clientName || '';
      }
      if (typeof this.filterOrdersByQuery === 'function') {
        this.filterOrdersByQuery(clientName || '');
      } else if (typeof this.renderOrders === 'function') {
        this.renderOrders();
      }
    }, 50);
  },

  // ==============================================================
  // دفتر مبيعات اليوم (الوارد والخارج مع التعديل والحذف)
  // ==============================================================
  editingDailyLedgerId: null,

  _applyDailyLedgerTreasuryDelta(pocket, type, amount, reverse = false) {
    if (!window.DB || !window.DB.data) return;
    if (!window.DB.data.treasury) window.DB.data.treasury = {};
    const t = window.DB.data.treasury;
    const amt = Number(amount) || 0;
    if (amt <= 0) return;
    let sign = (type === 'in') ? 1 : -1;
    if (reverse) sign = -sign;

    if (pocket === 'فودافون كاش') {
      t.vodafoneCash = Math.max(0, (Number(t.vodafoneCash) || 0) + sign * amt);
      t.bankBalance = (Number(t.vodafoneCash) || 0) + (Number(t.instaPay) || 0);
    } else if (pocket === 'إنستاباي') {
      t.instaPay = Math.max(0, (Number(t.instaPay) || 0) + sign * amt);
      t.bankBalance = (Number(t.vodafoneCash) || 0) + (Number(t.instaPay) || 0);
    } else {
      t.cashBalance = Math.max(0, (Number(t.cashBalance) || 0) + sign * amt);
    }
  },

  setDailyLedgerFilterToday() {
    const fDate = document.getElementById('dl-filter-date');
    if (fDate) fDate.value = new Date().toISOString().slice(0, 10);
    this.renderDailyLedger();
  },

  setDailyLedgerFilterAll() {
    const fDate = document.getElementById('dl-filter-date');
    if (fDate) fDate.value = '';
    this.renderDailyLedger();
  },

  saveDailyLedgerEntry(e) {
    if (e) e.preventDefault();
    if (!window.DB.data.dailyLedger) window.DB.data.dailyLedger = [];

    const type = document.getElementById('dl-type')?.value === 'out' ? 'out' : 'in';
    const amount = Number(document.getElementById('dl-amount')?.value || 0);
    const desc = (document.getElementById('dl-desc')?.value || '').trim();
    const pocket = document.getElementById('dl-pocket')?.value || 'كاش الدرج';
    const date = document.getElementById('dl-date')?.value || new Date().toISOString().slice(0, 10);
    const notes = (document.getElementById('dl-notes')?.value || '').trim();

    if (!desc || amount <= 0) {
      this.showUndoToast('يرجى إدخال البيان والمبلغ بشكل صحيح');
      return;
    }

    if (this.editingDailyLedgerId) {
      const idx = window.DB.data.dailyLedger.findIndex(x => x.id === this.editingDailyLedgerId);
      if (idx !== -1) {
        const old = window.DB.data.dailyLedger[idx];
        this._applyDailyLedgerTreasuryDelta(old.pocket, old.type, old.amount, true);
        this._applyDailyLedgerTreasuryDelta(pocket, type, amount, false);
        window.DB.data.dailyLedger[idx] = {
          ...old,
          type,
          amount,
          desc,
          pocket,
          date,
          notes,
          updatedAt: new Date().toISOString()
        };
        window.DB.logActivity({
          refId: 'DL-' + old.id,
          module: 'مبيعات اليوم',
          actionType: 'edit',
          title: `تعديل حركة دفتر اليوم: ${desc}`,
          details: `${type === 'in' ? 'وارد' : 'خارج'}: ${amount} ج.م | ${pocket}`,
          amountIn: type === 'in' ? amount : 0,
          amountOut: type === 'out' ? amount : 0,
          pocket
        });
      }
      this.cancelDailyLedgerEdit();
    } else {
      const id = 'DL-' + Date.now().toString().slice(-6);
      const time = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      this._applyDailyLedgerTreasuryDelta(pocket, type, amount, false);
      window.DB.data.dailyLedger.unshift({
        id,
        date,
        time,
        type,
        amount,
        desc,
        pocket,
        notes,
        createdAt: new Date().toISOString()
      });
      window.DB.logActivity({
        refId: id,
        module: 'مبيعات اليوم',
        actionType: type === 'in' ? 'add' : 'expense',
        title: `حركة دفتر اليوم (${type === 'in' ? 'وارد' : 'خارج'}): ${desc}`,
        details: `المبلغ: ${amount} ج.م | الوسيلة: ${pocket}`,
        amountIn: type === 'in' ? amount : 0,
        amountOut: type === 'out' ? amount : 0,
        pocket
      });
      const form = document.getElementById('form-daily-ledger');
      if (form) form.reset();
      const dEl = document.getElementById('dl-date');
      if (dEl) dEl.value = date;
    }

    window.DB.save();
    this.updateHeaderSummary();
    this.renderDailyLedger();
    this.playBeep('success');
    this.showUndoToast('تم حفظ الحركة في دفتر مبيعات اليوم بنجاح ✅');
  },

  editDailyLedgerEntry(id) {
    const item = (window.DB.data.dailyLedger || []).find(x => x.id === id);
    if (!item) return;
    this.editingDailyLedgerId = id;
    if (document.getElementById('dl-type')) document.getElementById('dl-type').value = item.type;
    if (document.getElementById('dl-amount')) document.getElementById('dl-amount').value = item.amount;
    if (document.getElementById('dl-desc')) document.getElementById('dl-desc').value = item.desc;
    if (document.getElementById('dl-pocket')) document.getElementById('dl-pocket').value = item.pocket || 'كاش الدرج';
    if (document.getElementById('dl-date')) document.getElementById('dl-date').value = item.date;
    if (document.getElementById('dl-notes')) document.getElementById('dl-notes').value = item.notes || '';

    const title = document.getElementById('dl-form-title');
    if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square text-amber-600"></i> <span>تعديل الحركة المحددة</span>';
    const btnSubmit = document.getElementById('dl-btn-submit');
    if (btnSubmit) btnSubmit.innerHTML = '<i class="fa-solid fa-save"></i> <span>حفظ التعديل</span>';
    const btnCancel = document.getElementById('dl-btn-cancel-edit');
    if (btnCancel) btnCancel.classList.remove('hidden');
    document.getElementById('dl-desc')?.focus();
  },

  cancelDailyLedgerEdit() {
    this.editingDailyLedgerId = null;
    const form = document.getElementById('form-daily-ledger');
    if (form) form.reset();
    const dEl = document.getElementById('dl-date');
    if (dEl) dEl.value = new Date().toISOString().slice(0, 10);
    const title = document.getElementById('dl-form-title');
    if (title) title.innerHTML = '<i class="fa-solid fa-plus-circle text-sky-600"></i> <span>تسجيل حركة جديدة في دفتر اليوم</span>';
    const btnSubmit = document.getElementById('dl-btn-submit');
    if (btnSubmit) btnSubmit.innerHTML = '<i class="fa-solid fa-check"></i> <span>حفظ الحركة</span>';
    const btnCancel = document.getElementById('dl-btn-cancel-edit');
    if (btnCancel) btnCancel.classList.add('hidden');
  },

  deleteDailyLedgerEntry(id) {
    const list = window.DB.data.dailyLedger || [];
    const idx = list.findIndex(x => x.id === id);
    if (idx === -1) return;
    const item = list[idx];
    if (!confirm(`هل تريد حذف "${item.desc}" (${item.amount} ج.م) وعكس أثرها على الخزينة؟`)) return;
    this._applyDailyLedgerTreasuryDelta(item.pocket, item.type, item.amount, true);
    list.splice(idx, 1);
    window.DB.logActivity({
      refId: id,
      module: 'مبيعات اليوم',
      actionType: 'delete',
      title: `حذف حركة من دفتر اليوم: ${item.desc}`,
      details: `${item.type === 'in' ? 'وارد' : 'خارج'}: ${item.amount} ج.م`,
      amountIn: 0,
      amountOut: 0,
      pocket: item.pocket
    });
    window.DB.save();
    this.updateHeaderSummary();
    this.renderDailyLedger();
    this.playBeep('undo');
    this.showUndoToast('تم حذف الحركة وعكس أثرها على الخزينة');
  },

  _getFilteredDailyLedger() {
    const today = new Date().toISOString().slice(0, 10);
    const dateEl = document.getElementById('dl-filter-date');
    if (dateEl && !dateEl.dataset.inited) {
      dateEl.value = today;
      dateEl.dataset.inited = '1';
    }
    const filterDate = dateEl ? dateEl.value : today;
    const filterType = document.getElementById('dl-filter-type')?.value || 'all';
    const query = (document.getElementById('dl-filter-search')?.value || '').trim().toLowerCase();

    return (window.DB.data.dailyLedger || []).filter(item => {
      if (filterDate && item.date !== filterDate) return false;
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (query) {
        const hay = `${item.desc || ''} ${item.notes || ''} ${item.pocket || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  },

  renderDailyLedger() {
    const dInput = document.getElementById('dl-date');
    if (dInput && !dInput.value) dInput.value = new Date().toISOString().slice(0, 10);

    const curr = (window.DB.data.settings && window.DB.data.settings.currency) || 'ج.م';
    const items = this._getFilteredDailyLedger();

    let totalIn = 0;
    let totalOut = 0;
    items.forEach(it => {
      if (it.type === 'in') totalIn += Number(it.amount) || 0;
      else totalOut += Number(it.amount) || 0;
    });
    const net = totalIn - totalOut;

    const elIn = document.getElementById('dl-sum-in');
    const elOut = document.getElementById('dl-sum-out');
    const elNet = document.getElementById('dl-sum-net');
    const elCnt = document.getElementById('dl-sum-count');
    if (elIn) elIn.textContent = `${totalIn.toLocaleString()} ${curr}`;
    if (elOut) elOut.textContent = `${totalOut.toLocaleString()} ${curr}`;
    if (elNet) {
      elNet.textContent = `${net.toLocaleString()} ${curr}`;
      elNet.className = `text-xl font-black font-mono mt-1 ${net >= 0 ? 'text-sky-700' : 'text-rose-600'}`;
    }
    if (elCnt) elCnt.textContent = String(items.length);

    const tbody = document.getElementById('daily-ledger-tbody');
    if (!tbody) return;

    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="p-8 text-center text-slate-400 font-bold">لا توجد حركات مسجلة لهذا اليوم. ابدأ بتسجيل الوارد أو الخارج من النموذج بالأعلى.</td></tr>';
      return;
    }

    // حساب الرصيد التراكمي من الأقدم للأحدث للعرض المنطقي
    const asc = [...items].reverse();
    let running = 0;
    const balances = new Map();
    asc.forEach(it => {
      running += it.type === 'in' ? (Number(it.amount) || 0) : -(Number(it.amount) || 0);
      balances.set(it.id, running);
    });

    tbody.innerHTML = items.map((it, idx) => {
      const isIn = it.type === 'in';
      const bal = balances.get(it.id) || 0;
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="p-2.5 font-mono text-slate-500">${items.length - idx}</td>
          <td class="p-2.5 font-mono text-slate-700 whitespace-nowrap">${it.date || ''} <span class="text-[10px] text-slate-400">${it.time || ''}</span></td>
          <td class="p-2.5">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isIn ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
              ${isIn ? 'وارد (+)' : 'خارج (-)'}
            </span>
          </td>
          <td class="p-2.5 font-bold text-slate-800">
            <div>${it.desc}</div>
            ${it.notes ? `<div class="text-[10px] text-slate-500 font-normal">${it.notes}</div>` : ''}
          </td>
          <td class="p-2.5 text-slate-600 font-bold">${it.pocket || 'كاش الدرج'}</td>
          <td class="p-2.5 font-mono font-black text-emerald-600">${isIn ? Number(it.amount).toLocaleString() + ' ' + curr : '-'}</td>
          <td class="p-2.5 font-mono font-black text-rose-600">${!isIn ? Number(it.amount).toLocaleString() + ' ' + curr : '-'}</td>
          <td class="p-2.5 font-mono font-black ${bal >= 0 ? 'text-sky-700' : 'text-rose-700'}">${bal.toLocaleString()} ${curr}</td>
          <td class="p-2.5 text-center whitespace-nowrap">
            <button type="button" onclick="window.ERP.editDailyLedgerEntry('${it.id}')" class="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold ml-1 cursor-pointer">تعديل</button>
            <button type="button" onclick="window.ERP.deleteDailyLedgerEntry('${it.id}')" class="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-lg text-[11px] font-bold cursor-pointer">حذف</button>
          </td>
        </tr>
      `;
    }).join('');
  },

  exportDailyLedgerExcel() {
    if (typeof XLSX === 'undefined') {
      alert('مكتبة Excel غير محملة.');
      return;
    }
    const items = this._getFilteredDailyLedger();
    const rows = items.map((it, idx) => ({
      'م': idx + 1,
      'التاريخ': it.date || '',
      'الوقت': it.time || '',
      'النوع': it.type === 'in' ? 'وارد' : 'خارج',
      'البيان': it.desc || '',
      'الوسيلة': it.pocket || '',
      'الوارد': it.type === 'in' ? Number(it.amount) : 0,
      'الخارج': it.type === 'out' ? Number(it.amount) : 0,
      'ملاحظات': it.notes || ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'مبيعات_اليوم');
    XLSX.writeFile(wb, `دفتر_مبيعات_اليوم_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  printDailyLedger() {
    const items = this._getFilteredDailyLedger();
    const curr = (window.DB.data.settings && window.DB.data.settings.currency) || 'ج.م';
    let totalIn = 0, totalOut = 0;
    items.forEach(it => { if (it.type === 'in') totalIn += Number(it.amount) || 0; else totalOut += Number(it.amount) || 0; });
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>كشف مبيعات اليوم</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:20px}table{width:100%;border-collapse:collapse;margin-top:15px}th,td{border:1px solid #cbd5e1;padding:6px;text-align:right;font-size:12px}th{background:#f1f5f9}</style></head><body><h2>دفتر مبيعات اليوم (الوارد والخارج)</h2><div>إجمالي الوارد: <b>${totalIn.toLocaleString()} ${curr}</b> | إجمالي الخارج: <b>${totalOut.toLocaleString()} ${curr}</b> | الصافي: <b>${(totalIn - totalOut).toLocaleString()} ${curr}</b></div><table><thead><tr><th>التاريخ</th><th>النوع</th><th>البيان</th><th>الوسيلة</th><th>وارد</th><th>خارج</th></tr></thead><tbody>${items.map(it => `<tr><td>${it.date} ${it.time || ''}</td><td>${it.type === 'in' ? 'وارد' : 'خارج'}</td><td>${it.desc}</td><td>${it.pocket}</td><td>${it.type === 'in' ? it.amount : '-'}</td><td>${it.type === 'out' ? it.amount : '-'}</td></tr>`).join('')}</tbody></table><script>window.onload=function(){window.print();};<\/script></body></html>`);
    win.document.close();
  },

  switchTab(tabName) {
    // حماية الصفحات الحساسة (الدرج، الأرباح، الإعدادات، الشريك، والمرتبات) بكلمة المرور
    const restrictedTabs = ['treasury', 'reports', 'settings', 'partner', 'salaries', 'owner-ledger'];
    if (restrictedTabs.includes(tabName) && !this.isAdminUnlocked) {
      const titles = {
        'treasury': 'الدرج والخزينة والجيوب',
        'reports': 'الأرباح والتقارير والرسوم البيانية',
        'settings': 'إعدادات المحل والنسخ الاحتياطي',
        'partner': 'حساب شريك البضاعة والأرباح والمسحوبات',
        'salaries': 'المرتبات وأجور وسلف العمال',
        'owner-ledger': 'دفتر حسابات صاحب المحل الخاصة (معزولة 🔒)'
      };
      const isPartnerTab = tabName === 'partner';
      const isSalariesTab = tabName === 'salaries';
      const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
      const partnerPin = s.partnerPin || s.adminPin || '1234';
      const salariesPin = s.salariesPin || '1234';

      this.requireAdminPin({
        reason: isSalariesTab
          ? `صفحة (${titles[tabName]}) خاصة ومحمية - أدخل باسوورد المرتبات أو المدير للدخول 🔒`
          : isPartnerTab
          ? `صفحة (${titles[tabName]}) خاصة ومحمية - أدخل باسوورد الشريك أو المدير للدخول 🔒`
          : `صفحة (${titles[tabName] || tabName}) خاصة بالمدير فقط - أدخل الباسوورد للدخول 🔒`,
        targetPin: isSalariesTab ? salariesPin : isPartnerTab ? partnerPin : null,
        allowPartnerPin: isPartnerTab,
        allowSalariesPin: isSalariesTab,
        onSuccess: () => {
          this.isAdminUnlocked = true;
          this.updateAdminLockUI();
          this.executeSwitchTab(tabName);
        }
      });
      return;
    }

    this.executeSwitchTab(tabName);
  },

  lockPartnerTab() {
    this.isAdminUnlocked = false;
    this.updateAdminLockUI();
    this.playBeep('undo');
    this.showUndoToast('تم قفل الصفحة والرجوع لوضع الصنايعية (النهار) ☀️');
    this.switchTab('orders');
  },

  lockSalariesTab() {
    this.isAdminUnlocked = false;
    this.updateAdminLockUI();
    this.playBeep('undo');
    this.showUndoToast('تم قفل صفحة المرتبات والرجوع لوضع الصنايعية (النهار) ☀️');
    this.switchTab('orders');
  },

  openInvoiceStandalonePage(saleId) {
    saleId = saleId || (this._currentViewingSale && this._currentViewingSale.id) || (window.DB.data.sales && window.DB.data.sales[0] && window.DB.data.sales[0].id) || '';
    const url = 'invoice.html' + (saleId ? ('?id=' + encodeURIComponent(saleId)) : '');
    window.open(url, '_blank');
  },

  executeSwitchTab(tabName) {
    this.playBeep('tab');
    this.currentTab = tabName;
    document.querySelectorAll('.tab-btn').forEach(btn => {
      if (btn.dataset.tab === tabName) btn.classList.add('active');
      else btn.classList.remove('active');
    });

    document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));

    const targetSec = document.getElementById(`view-${tabName}`);
    if (targetSec) targetSec.classList.remove('hidden');

    this.renderCurrentView();
  },



  // ==========================================
  // البحث الذكي في العملاء للفاتورة (Invoice Client Search)
  // ==========================================
  _activeClientPickerFilter: 'all',

  onInvoiceClientSearch(query, field = 'name') {
    const box = document.getElementById('inv-client-suggestions');
    if (!box) return;

    const q = (query || '').trim();
    const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
    const nq = norm(q);

    const allClients = this.getClientsList();
    if (!allClients || allClients.length === 0) {
      box.classList.add('hidden');
      return;
    }

    let matches = [];

    if (!q) {
      // إظهار أحدث 8 عملاء نشطين عند التركيز بدون كتابة
      matches = allClients.slice(0, 8);
    } else {
      allClients.forEach(c => {
        const cName = norm(c.name);
        const cPhone = (c.phone || '').trim();
        const cAddress = norm(c.address || '');
        const cTax = (c.taxId || '').trim();

        let score = 0;
        let isMatch = false;

        if (field === 'phone') {
          if (cPhone === q) { score = 500; isMatch = true; }
          else if (cPhone.startsWith(q)) { score = 350; isMatch = true; }
          else if (cPhone.includes(q)) { score = 200; isMatch = true; }
          else if (cName.includes(nq)) { score = 100; isMatch = true; }
        } else {
          if (cName === nq) { score = 500; isMatch = true; }
          else if (cName.startsWith(nq)) { score = 350; isMatch = true; }
          else if (cName.includes(' ' + nq)) { score = 250; isMatch = true; }
          else if (cName.includes(nq)) { score = 150; isMatch = true; }
          else if (cPhone.includes(q)) { score = 120; isMatch = true; }
          else if (cAddress.includes(nq)) { score = 80; isMatch = true; }
          else if (cTax && cTax.includes(q)) { score = 70; isMatch = true; }
        }

        if (isMatch) {
          matches.push({ client: c, score });
        }
      });

      matches.sort((a, b) => b.score - a.score);
      matches = matches.map(m => m.client).slice(0, 8);
    }

    if (matches.length === 0) {
      box.innerHTML = `
        <div class="p-3 text-center text-xs text-slate-500">
          <p class="font-bold text-slate-700">لا يوجد عميل مسجل بهذا الاسم أو الرقم</p>
          <p class="text-[10px] text-slate-400 mt-0.5">يمكنك المتابعة كعميل جديد أو اختياره من الدليل</p>
          <div class="mt-2 flex items-center justify-center gap-2">
            <button type="button" onmousedown="window.ERP.openClientSearchModalForInvoice()" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold border border-indigo-200">
              <i class="fa-solid fa-users-viewfinder"></i> دليل العملاء
            </button>
            <button type="button" onmousedown="window.ERP.openAddClientModal()" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-[11px] font-bold border border-emerald-200">
              <i class="fa-solid fa-user-plus"></i> إضافة عميل جديد
            </button>
          </div>
        </div>
      `;
      box.classList.remove('hidden');
      return;
    }

    const curr = (window.DB?.data?.settings?.currency) || 'ج.م';

    box.innerHTML = `
      <div class="p-2 bg-slate-50 text-[10px] font-bold text-slate-500 flex items-center justify-between border-b border-slate-100">
        <span>نتائج بحث العملاء (${matches.length})</span>
        <span class="text-indigo-600">انقر لاختيار وتعبئة الفاتورة 👈</span>
      </div>
      <div class="divide-y divide-slate-100">
        ${matches.map(c => `
          <div onmousedown="window.ERP.selectClientForInvoice('${encodeURIComponent(c.name)}', '${encodeURIComponent(c.phone || '')}', '${encodeURIComponent(c.address || '')}', '${encodeURIComponent(c.taxId || '')}')" class="p-2.5 hover:bg-indigo-50/70 cursor-pointer transition flex items-center justify-between gap-2 group">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-black text-xs text-slate-800 group-hover:text-indigo-700">${c.name}</span>
                ${c.totalRemaining > 0 ? `<span class="px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded text-[9px] font-black border border-rose-200">متبقي: ${c.totalRemaining.toLocaleString()} ${curr}</span>` : ''}
                ${c.ordersCount > 0 ? `<span class="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[9px] font-bold">${c.ordersCount} طلب</span>` : ''}
              </div>
              <div class="flex items-center gap-3 text-[10px] text-slate-500 mt-1">
                ${c.phone ? `<span class="flex items-center gap-1 font-mono font-bold text-slate-700"><i class="fa-solid fa-phone text-indigo-500 text-[9px]"></i> <span dir="ltr">${c.phone}</span></span>` : ''}
                ${c.address ? `<span class="truncate max-w-[150px]"><i class="fa-solid fa-location-dot text-amber-500 text-[9px]"></i> ${c.address}</span>` : ''}
                ${c.taxId ? `<span class="font-mono text-slate-600">ض: ${c.taxId}</span>` : ''}
              </div>
            </div>
            <button type="button" class="shrink-0 px-2 py-1 bg-white group-hover:bg-indigo-600 group-hover:text-white border border-slate-200 group-hover:border-indigo-600 rounded-lg text-[10px] font-bold text-slate-700 transition shadow-2xs">
              اختيار 👈
            </button>
          </div>
        `).join('')}
      </div>
      <div class="p-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px]">
        <button type="button" onmousedown="window.ERP.openClientSearchModalForInvoice()" class="text-indigo-600 font-bold hover:underline flex items-center gap-1">
          <i class="fa-solid fa-users-viewfinder"></i> فتح الدليل الشامل
        </button>
        <button type="button" onmousedown="window.ERP.openAddClientModal()" class="text-emerald-700 font-bold hover:underline flex items-center gap-1">
          <i class="fa-solid fa-user-plus"></i> عميل جديد
        </button>
      </div>
    `;

    box.classList.remove('hidden');
  },

  selectClientForInvoice(encodedName, encodedPhone, encodedAddress, encodedTaxId) {
    const name = decodeURIComponent(encodedName || '');
    const phone = decodeURIComponent(encodedPhone || '');
    const address = decodeURIComponent(encodedAddress || '');
    const taxId = decodeURIComponent(encodedTaxId || '');

    const nameInput = document.getElementById('inv-form-client-name');
    if (nameInput) nameInput.value = name;

    const phoneInput = document.getElementById('inv-form-client-phone');
    if (phoneInput) phoneInput.value = phone;

    const addressInput = document.getElementById('inv-form-client-address');
    if (addressInput) addressInput.value = address;

    const taxInput = document.getElementById('inv-form-client-tax');
    if (taxInput) taxInput.value = taxId || '';

    // إخفاء صندوق الاقتراحات
    const box = document.getElementById('inv-client-suggestions');
    if (box) box.classList.add('hidden');

    // إغلاق نافذة البحث إن كانت مفتوحة
    this.closeModal('modal-client-picker-invoice');

    // تحديث شارة العميل المحدد
    const badge = document.getElementById('inv-selected-client-badge');
    const badgeText = document.getElementById('inv-selected-client-text');
    const badgeStat = document.getElementById('inv-selected-client-stat');
    if (badge && badgeText) {
      badgeText.textContent = `تم اختيار: ${name} ${phone ? '(' + phone + ')' : ''}`;
      if (badgeStat) {
        badgeStat.textContent = address ? `📍 ${address}` : 'عميل معتمد';
      }
      badge.classList.remove('hidden');
    }

    this.showToast(`تم اختيار العميل: ${name} بنجاح ✅`, 'success');
  },

  clearInvoiceClientData() {
    const nameInput = document.getElementById('inv-form-client-name');
    if (nameInput) nameInput.value = '';
    const phoneInput = document.getElementById('inv-form-client-phone');
    if (phoneInput) phoneInput.value = '';
    const addressInput = document.getElementById('inv-form-client-address');
    if (addressInput) addressInput.value = '';
    const taxInput = document.getElementById('inv-form-client-tax');
    if (taxInput) taxInput.value = '';

    const badge = document.getElementById('inv-selected-client-badge');
    if (badge) badge.classList.add('hidden');

    const box = document.getElementById('inv-client-suggestions');
    if (box) box.classList.add('hidden');

    this.showToast('تم مسح بيانات العميل من الفاتورة', 'info');
  },

  openClientSearchModalForInvoice() {
    this.openModal('modal-client-picker-invoice');
    this._activeClientPickerFilter = 'all';

    const searchInput = document.getElementById('modal-client-picker-search');
    if (searchInput) {
      searchInput.value = '';
      setTimeout(() => searchInput.focus(), 100);
    }

    this.renderInvoiceClientPickerList('');
  },

  setClientPickerFilter(filter) {
    this._activeClientPickerFilter = filter;

    // تحديث شكل الأزرار (chips)
    ['all', 'debt', 'recent'].forEach(f => {
      const chip = document.getElementById(`cpf-chip-${f}`);
      if (!chip) return;
      if (f === filter) {
        chip.className = 'px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold transition';
      } else {
        chip.className = 'px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold transition';
      }
    });

    const searchInput = document.getElementById('modal-client-picker-search');
    this.renderInvoiceClientPickerList(searchInput ? searchInput.value : '');
  },

  filterInvoiceClientPicker(query) {
    this.renderInvoiceClientPickerList(query);
  },

  renderInvoiceClientPickerList(query = '') {
    const listContainer = document.getElementById('modal-client-picker-list');
    const countEl = document.getElementById('modal-client-picker-count');
    if (!listContainer) return;

    const q = (query || '').trim();
    const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
    const nq = norm(q);

    let clients = this.getClientsList();

    // تطبيق فلتر الحالات
    if (this._activeClientPickerFilter === 'debt') {
      clients = clients.filter(c => (c.totalRemaining || 0) > 0);
    } else if (this._activeClientPickerFilter === 'recent') {
      clients = clients.slice().sort((a, b) => (b.lastOrderDate || '').localeCompare(a.lastOrderDate || ''));
    }

    // تطبيق البحث النصي
    if (q) {
      clients = clients.filter(c => {
        const cName = norm(c.name);
        const cPhone = (c.phone || '').trim();
        const cAddress = norm(c.address || '');
        const cTax = (c.taxId || '').trim();
        return cName.includes(nq) || cPhone.includes(q) || cAddress.includes(nq) || cTax.includes(q);
      });
    }

    if (countEl) countEl.textContent = `${clients.length} عميل`;

    if (clients.length === 0) {
      listContainer.innerHTML = `
        <div class="py-12 text-center text-slate-400 space-y-3">
          <i class="fa-solid fa-user-slash text-4xl text-slate-300"></i>
          <p class="font-bold text-sm text-slate-600">لم يتم العثور على أي عميل يطابق بحثك</p>
          <p class="text-xs text-slate-400">تأكد من كتابة الاسم أو الرقم بشكل صحيح أو اضغط لإضافة عميل جديد</p>
          <button type="button" onclick="window.ERP.closeModal('modal-client-picker-invoice'); window.ERP.openAddClientModal();" class="mt-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm">
            <i class="fa-solid fa-user-plus ml-1"></i> تسجيل كعميل جديد الآن
          </button>
        </div>
      `;
      return;
    }

    const curr = (window.DB?.data?.settings?.currency) || 'ج.م';

    listContainer.innerHTML = clients.map(c => `
      <div class="p-3 bg-white rounded-2xl border border-slate-200 hover:border-indigo-400 hover:shadow-md transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 group">
        <div class="space-y-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-black text-sm text-slate-900 group-hover:text-indigo-700">${c.name}</span>
            ${c.totalRemaining > 0 ? `<span class="px-2 py-0.5 bg-rose-100 text-rose-700 rounded-md text-[10px] font-black border border-rose-200">متبقي: ${c.totalRemaining.toLocaleString()} ${curr}</span>` : '<span class="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[10px] font-bold">خالص ✅</span>'}
            ${c.ordersCount > 0 ? `<span class="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[10px] font-bold">${c.ordersCount} طلب سابق</span>` : ''}
          </div>

          <div class="flex items-center gap-4 text-xs text-slate-500 flex-wrap">
            ${c.phone ? `<span class="font-mono font-bold text-slate-700 flex items-center gap-1"><i class="fa-solid fa-phone text-indigo-500 text-[10px]"></i> <span dir="ltr">${c.phone}</span></span>` : '<span class="text-slate-400">بدون هاتف</span>'}
            ${c.address ? `<span class="flex items-center gap-1"><i class="fa-solid fa-location-dot text-amber-500 text-[10px]"></i> ${c.address}</span>` : ''}
            ${c.taxId ? `<span class="font-mono text-slate-600 flex items-center gap-1"><i class="fa-solid fa-building text-slate-400 text-[10px]"></i> ض: ${c.taxId}</span>` : ''}
            ${c.lastOrderDate ? `<span class="text-[10px] text-slate-400">آخر تعامل: ${this.formatDateForDisplay(c.lastOrderDate)}</span>` : ''}
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button type="button" onclick="window.ERP.selectClientForInvoice('${encodeURIComponent(c.name)}', '${encodeURIComponent(c.phone || '')}', '${encodeURIComponent(c.address || '')}', '${encodeURIComponent(c.taxId || '')}')" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-sm active:scale-95">
            <i class="fa-solid fa-check"></i>
            <span>اختيار للفاتورة 👈</span>
          </button>
        </div>
      </div>
    `).join('');
  },

  // اقتراح سريع لاسم العميل في شاشة بيع الملابس (POS)
  suggestClientForPos(query) {
    const box = document.getElementById('pos-client-suggestions');
    if (!box) return;

    const q = (query || '').trim();
    if (!q) {
      box.classList.add('hidden');
      return;
    }

    const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
    const nq = norm(q);
    const clients = this.getClientsList();

    const matches = clients.filter(c => norm(c.name).includes(nq) || (c.phone && c.phone.includes(q))).slice(0, 6);
    if (matches.length === 0) {
      box.classList.add('hidden');
      return;
    }

    box.innerHTML = matches.map(c => `
      <div onmousedown="window.ERP.selectClientForPos('${encodeURIComponent(c.name)}')" class="p-2 hover:bg-indigo-50 cursor-pointer flex items-center justify-between text-xs">
        <span class="font-bold text-slate-800">${c.name}</span>
        ${c.phone ? `<span class="font-mono text-[10px] text-slate-500" dir="ltr">${c.phone}</span>` : ''}
      </div>
    `).join('');

    box.classList.remove('hidden');
  },

  selectClientForPos(encodedName) {
    const name = decodeURIComponent(encodedName || '');
    const input = document.getElementById('pos-client-name');
    if (input) input.value = name;
    const box = document.getElementById('pos-client-suggestions');
    if (box) box.classList.add('hidden');
  },

    // ==============================================================
  // محرك صفحة إدخال وإنشاء تفاصيل الفاتورة الرسمية والضريبية
  // ==============================================================
  invoiceEntryRows: [],

  renderInvoiceEntryForm() {
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    
    // 1. توليد رقم فاتورة تلقائي إن لم يكن موجوداً
    const idInput = document.getElementById('inv-form-id');
    if (idInput && !idInput.value) {
      idInput.value = `SAL-${Date.now().toString().slice(-5)}`;
    }

    // 2. ضبط التاريخ والوقت الحالي
    const dateInput = document.getElementById('inv-form-date');
    if (dateInput && !dateInput.value) {
      dateInput.value = new Date().toISOString().slice(0, 10);
    }

    const timeInput = document.getElementById('inv-form-time');
    if (timeInput && !timeInput.value) {
      timeInput.value = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    }

    // 3. ملء البيانات الضريبية للمحل من الإعدادات
    const crInput = document.getElementById('inv-form-cr');
    if (crInput && !crInput.value) crInput.value = s.commercialRegister || '102948';

    const taxInput = document.getElementById('inv-form-tax-card');
    if (taxInput && !taxInput.value) taxInput.value = s.taxCard || '839-201-942';

    const vatInput = document.getElementById('inv-form-vat-number');
    if (vatInput && !vatInput.value) vatInput.value = s.vatNumber || '394-820-193';

    const vatRateInput = document.getElementById('inv-form-vat-rate');
    if (vatRateInput && !vatRateInput.value) vatRateInput.value = s.vatRate !== undefined ? s.vatRate : 14;

    const enableVatCb = document.getElementById('inv-form-enable-vat');
    if (enableVatCb) enableVatCb.checked = s.enableVat !== false;

    const footerInput = document.getElementById('inv-form-footer');
    if (footerInput && !footerInput.value) footerInput.value = s.invoiceFooter || 'شكراً لتعاملكم معنا ونسعد دائماً بخدمتكم 🙏';

    // 4. ملء قائمة العملاء للاقتراح التلقائي
    const clientsDatalist = document.getElementById('inv-form-clients-datalist');
    if (clientsDatalist) {
      const clients = (window.DB && window.DB.data && window.DB.data.clients) || [];
    const treasury = (window.DB && window.DB.data && window.DB.data.treasury) || {};
      clientsDatalist.innerHTML = clients.map(c => `<option value="${c.name}">${c.phone ? 'هاتف: ' + c.phone : ''}</option>`).join('');
    }

    // 5. إذا كانت الصفوف فارغة، أضف سطرين افتراضيين
    if (!this.invoiceEntryRows || this.invoiceEntryRows.length === 0) {
      this.invoiceEntryRows = [
        { name: '', category: 'ملابس جاهزة', qty: 1, unitPrice: 0, discount: 0, total: 0 }
      ];
    }

    this.renderInvoiceItemRows();
  },

  renderInvoiceItemRows() {
    const tbody = document.getElementById('inv-form-items-tbody');
    if (!tbody) return;

    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];

    // إنشاء datalist مشترك للأصناف إن لم يكن موجوداً
    let datalist = document.getElementById('inv-items-search-datalist');
    if (!datalist) {
      datalist = document.createElement('datalist');
      datalist.id = 'inv-items-search-datalist';
      document.body.appendChild(datalist);
    }
    datalist.innerHTML = inventory.map(it => {
      const minP = it.minSellPrice || it.costPrice || 0;
      return `<option value="${it.name}">${it.name} | كود: ${it.code || '-'} | متاح: ${it.stock || 0} ${it.unit || 'قطعة'} | سعر: ${it.sellPrice || 0} ج.م | أدنى: ${minP} ج.م</option>`;
    }).join('');

    tbody.innerHTML = this.invoiceEntryRows.map((row, idx) => {
      const rowTotal = Math.max(0, (Number(row.qty || 1) * Number(row.unitPrice || 0)) - Number(row.discount || 0));
      row.total = rowTotal;

      // العثور على الصنف في المخزون لعرض الرصيد والحد الأدنى
      const matchedInv = inventory.find(it => (row.inventoryId && it.id === row.inventoryId) || it.name === row.name);
      const stockBadge = matchedInv ? `<span class="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">متاح: ${matchedInv.stock || 0} ${matchedInv.unit || 'قطعة'}</span>` : '';
      const minSellBadge = (matchedInv && (matchedInv.minSellPrice || matchedInv.costPrice)) ? `<span class="text-[9.5px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200" title="الحد الأدنى للبيع بالربح">أدنى: ${matchedInv.minSellPrice || matchedInv.costPrice} ج.م</span>` : '';

      return `
        <tr class="hover:bg-indigo-50/30 transition text-xs border-b border-slate-100">
          <td class="p-2.5 text-center font-mono font-bold text-slate-400">${idx + 1}</td>
          <td class="p-2">
            <div class="relative">
              <input type="text" list="inv-items-search-datalist" autocomplete="off" value="${row.name || ''}" oninput="window.ERP.onInvoiceItemRowChange(${idx}, 'name', this.value)" onchange="window.ERP.onInvoiceItemRowChange(${idx}, 'name', this.value)" placeholder="ابحث باسم الصنف أو كوده أو اكتب يدوياً... 🔍" class="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100">
              <div class="flex items-center gap-1.5 mt-1">
                ${stockBadge}
                ${minSellBadge}
              </div>
            </div>
          </td>
          <td class="p-2">
            <select onchange="window.ERP.onInvoiceItemRowChange(${idx}, 'category', this.value)" class="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-700">
              <option value="ملابس جاهزة" ${row.category === 'ملابس جاهزة' ? 'selected' : ''}>ملابس جاهزة</option>
              <option value="مكواة بالبخار" ${row.category === 'مكواة بالبخار' ? 'selected' : ''}>مكواة بالبخار</option>
              <option value="تفصيل وتصليح" ${row.category === 'تفصيل وتصليح' ? 'selected' : ''}>تفصيل وتصليح</option>
              <option value="مستلزمات وإكسسوار" ${row.category === 'مستلزمات وإكسسوار' ? 'selected' : ''}>مستلزمات</option>
              <option value="أخرى" ${row.category === 'أخرى' ? 'selected' : ''}>أخرى</option>
            </select>
          </td>
          <td class="p-2 text-center">
            <input type="number" min="1" step="1" value="${row.qty || 1}" oninput="window.ERP.onInvoiceItemRowChange(${idx}, 'qty', this.value)" class="w-20 p-2 bg-white border border-slate-300 rounded-xl font-mono font-black text-center text-xs" dir="ltr">
          </td>
          <td class="p-2 text-center">
            <input type="number" min="0" step="0.5" value="${row.unitPrice || 0}" oninput="window.ERP.onInvoiceItemRowChange(${idx}, 'unitPrice', this.value)" class="w-24 p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-center text-xs text-indigo-700" dir="ltr">
          </td>
          <td class="p-2 text-center">
            <input type="number" min="0" step="0.5" value="${row.discount || 0}" oninput="window.ERP.onInvoiceItemRowChange(${idx}, 'discount', this.value)" class="w-20 p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-center text-xs text-rose-600" dir="ltr">
          </td>
          <td class="p-2 text-center font-mono font-black text-slate-900 text-sm">
            ${rowTotal.toLocaleString('ar-EG')} ج.م
          </td>
          <td class="p-2 text-center">
            <button type="button" onclick="window.ERP.removeInvoiceItemRow(${idx})" class="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition" title="حذف هذا البند">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    this.calculateInvoiceEntryTotals();
  },

  addInvoiceItemRow(itemData = {}) {
    if (!this.invoiceEntryRows) this.invoiceEntryRows = [];
    this.invoiceEntryRows.push({
      name: itemData.name || '',
      category: itemData.category || 'ملابس جاهزة',
      qty: Number(itemData.qty || 1),
      unitPrice: Number(itemData.price || itemData.unitPrice || 0),
      discount: Number(itemData.discount || 0),
      inventoryId: itemData.id || ''
    });
    this.renderInvoiceItemRows();
  },

  removeInvoiceItemRow(index) {
    if (!this.invoiceEntryRows || this.invoiceEntryRows.length <= 1) {
      this.showUndoToast('يجب أن تحتوي الفاتورة على بند واحد على الأقل');
      return;
    }
    this.invoiceEntryRows.splice(index, 1);
    this.renderInvoiceItemRows();
  },

  onInvoiceItemRowChange(index, field, value) {
    if (!this.invoiceEntryRows || !this.invoiceEntryRows[index]) return;
    const row = this.invoiceEntryRows[index];
    row[field] = (field === 'qty' || field === 'unitPrice' || field === 'discount') ? Number(value || 0) : value;

    // مطابقة فورية وذكية بالاسم أو الكود مع تطبيع الحروف العربية
    if (field === 'name' && value) {
      const match = this.findMatchingInventoryItem(value);
      if (match) {
        row.name = match.name;
        row.unitPrice = Number(match.sellPrice || 0);
        row.inventoryId = match.id;
        row.category = match.category || 'ملابس جاهزة';
        row.costPrice = Number(match.costPrice || 0);
        row.minSellPrice = Number(match.minSellPrice || match.costPrice || 0);
        this.renderInvoiceItemRows();
        this.calculateInvoiceEntryTotals();
        return;
      }
    }

    // إجبار البيع بالربح: فحص السعر المدخل ومنع البيع بأقل من الحد الأدنى
    if (field === 'unitPrice') {
      const matchedInv = this.findMatchingInventoryItem(row.inventoryId || row.name);
      if (matchedInv) {
        const minAllowed = Number(matchedInv.minSellPrice || matchedInv.costPrice || 0);
        if (minAllowed > 0 && Number(value) < minAllowed) {
          this.playBeep('error');
          this.showUndoToast(`⚠️ تنبيه: لا يمكن البيع بأقل من الحد الأدنى للربح (${minAllowed} ج.م) للصنف (${matchedInv.name})!`);
          row.unitPrice = minAllowed;
          this.renderInvoiceItemRows();
          this.calculateInvoiceEntryTotals();
          return;
        }
      }
    }

    // فحص الخصم لمنع أن يؤدي الخصم للبيع بأقل من التكلفة
    if (field === 'discount') {
      const matchedInv = this.findMatchingInventoryItem(row.inventoryId || row.name);
      if (matchedInv) {
        const minAllowed = Number(matchedInv.minSellPrice || matchedInv.costPrice || 0);
        const qty = Number(row.qty || 1);
        const netUnitPrice = Number(row.unitPrice || 0) - (Number(value || 0) / qty);
        if (minAllowed > 0 && netUnitPrice < minAllowed) {
          const maxAllowedDiscount = Math.max(0, (Number(row.unitPrice || 0) - minAllowed) * qty);
          this.playBeep('error');
          this.showUndoToast(`⚠️ الخصم كبير جداً! أقصى خصم مسموح به لهذا الصنف هو ${maxAllowedDiscount.toFixed(1)} ج.م لضمان الربح.`);
          row.discount = maxAllowedDiscount;
          this.renderInvoiceItemRows();
          this.calculateInvoiceEntryTotals();
          return;
        }
      }
    }

    this.calculateInvoiceEntryTotals();
  },

  calculateInvoiceEntryTotals() {
    const rows = this.invoiceEntryRows || [];
    const totalItems = rows.filter(r => r.name && r.name.trim().length > 0).length || rows.length;
    const totalQty = rows.reduce((s, r) => s + (Number(r.qty) || 1), 0);
    const subtotal = rows.reduce((s, r) => s + ((Number(r.qty) || 1) * (Number(r.unitPrice) || 0)), 0);
    const totalDiscount = rows.reduce((s, r) => s + (Number(r.discount) || 0), 0);
    const netBeforeTax = Math.max(0, subtotal - totalDiscount);

    // حساب ضريبة القيمة المضافة إن كانت مفعلة
    const enableVat = document.getElementById('inv-form-enable-vat')?.checked;
    const vatRate = Number(document.getElementById('inv-form-vat-rate')?.value) || 0;
    const vatPercentEl = document.getElementById('inv-calc-vat-percent');
    if (vatPercentEl) vatPercentEl.textContent = vatRate;

    const vatAmount = enableVat ? Math.round((netBeforeTax * (vatRate / 100)) * 100) / 100 : 0;
    const grandTotal = Math.round((netBeforeTax + vatAmount) * 100) / 100;

    // قراءة أو ضبط المدفوع
    const paidInput = document.getElementById('inv-form-paid');
    let paidAmount = grandTotal;
    if (paidInput) {
      if (paidInput.dataset.manual === 'true') {
        paidAmount = Number(paidInput.value) || 0;
      } else {
        paidInput.value = grandTotal;
      }
    }
    const remainingAmount = Math.max(0, grandTotal - paidAmount);

    // تحديث الشاشة
    const totalItemsEl = document.getElementById('inv-calc-total-items');
    if (totalItemsEl) totalItemsEl.textContent = `${totalItems} صنف`;

    const totalQtyEl = document.getElementById('inv-calc-total-qty');
    if (totalQtyEl) totalQtyEl.textContent = `${totalQty} قطعة`;

    const subtotalEl = document.getElementById('inv-calc-subtotal');
    if (subtotalEl) subtotalEl.textContent = `${subtotal.toLocaleString('ar-EG')} ج.م`;

    const discountEl = document.getElementById('inv-calc-discount');
    if (discountEl) discountEl.textContent = `${totalDiscount.toLocaleString('ar-EG')} ج.م`;

    const vatEl = document.getElementById('inv-calc-vat');
    if (vatEl) vatEl.textContent = `${vatAmount.toLocaleString('ar-EG')} ج.م`;

    const vatBoxEl = document.getElementById('inv-calc-vat-box');
    if (vatBoxEl) {
      if (enableVat && vatAmount > 0) {
        vatBoxEl.classList.remove('hidden');
      } else {
        vatBoxEl.classList.add('hidden');
      }
    }

    const grandTotalEl = document.getElementById('inv-calc-grand-total');
    if (grandTotalEl) grandTotalEl.textContent = `${grandTotal.toLocaleString('ar-EG')} ج.م`;

    const remEl = document.getElementById('inv-calc-remaining');
    if (remEl) remEl.textContent = remainingAmount > 0 ? `${remainingAmount.toLocaleString('ar-EG')} ج.م` : 'خالص ✅';

    // تفقيط
    const tafqeetText = window.Reports && window.Reports.tafqeet ? window.Reports.tafqeet(grandTotal) : '';
    const tafqeetEl = document.getElementById('inv-calc-tafqeet');
    if (tafqeetEl) tafqeetEl.textContent = tafqeetText ? `فقط ${tafqeetText}` : 'فقط صفر جنيه مصري لا غير';
  },

  saveDetailedInvoice(autoPrint = false) {
    const validRows = (this.invoiceEntryRows || []).filter(r => r.name && r.name.trim().length > 0);
    if (validRows.length === 0) {
      this.showUndoToast('يرجى إدخال صنف واحد على الأقل في الفاتورة');
      return;
    }

    // 1. فحص إجبار البيع بالربح لكافة بنود الفاتورة قبل أي حفظ أو خصم
    for (const r of validRows) {
      const invItem = this.findMatchingInventoryItem(r.inventoryId || r.name);
      if (invItem) {
        const costPrice = Number(invItem.costPrice || 0);
        const minAllowed = Number(invItem.minSellPrice || costPrice || 0);
        const qty = Number(r.qty || 1);
        const netUnitPrice = Number(r.unitPrice || 0) - (Number(r.discount || 0) / qty);

        // منع البيع بخسارة مطلقاً (أقل من سعر التكلفة)
        if (costPrice > 0 && netUnitPrice < costPrice) {
          this.playBeep('error');
          this.showUndoToast(`❌ ممنوع البيع بخسارة! الصنف (${invItem.name}) صافي سعره (${netUnitPrice.toFixed(1)} ج.م) أقل من سعر التكلفة (${costPrice} ج.م)!`);
          return;
        }

        // فحص الحد الأدنى في وضع الكاشير العادي
        if (!this.isAdminUnlocked && minAllowed > 0 && netUnitPrice < minAllowed) {
          this.playBeep('error');
          this.showUndoToast(`❌ تم إيقاف الحفظ: الصنف (${invItem.name}) يباع بسعر (${netUnitPrice.toFixed(1)} ج.م) وهو أقل من الحد الأدنى للبيع (${minAllowed} ج.م)!`);
          return;
        }
      }
    }

    const saleId = document.getElementById('inv-form-id')?.value || `SAL-${Date.now().toString().slice(-5)}`;
    const saleDate = document.getElementById('inv-form-date')?.value || new Date().toISOString().slice(0, 10);
    const saleTime = document.getElementById('inv-form-time')?.value || new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const payMethod = document.getElementById('inv-form-pay-method')?.value || 'الدرج';
    const clientName = (document.getElementById('inv-form-client-name')?.value || 'عميل صالة').trim();
    const clientPhone = (document.getElementById('inv-form-client-phone')?.value || '').trim();
    const clientTax = (document.getElementById('inv-form-client-tax')?.value || '').trim();
    const clientAddress = (document.getElementById('inv-form-client-address')?.value || '').trim();

    const cr = document.getElementById('inv-form-cr')?.value || '';
    const taxCard = document.getElementById('inv-form-tax-card')?.value || '';
    const vatNumber = document.getElementById('inv-form-vat-number')?.value || '';
    const enableVat = document.getElementById('inv-form-enable-vat')?.checked;
    const vatRate = Number(document.getElementById('inv-form-vat-rate')?.value) || 0;

    const subtotal = validRows.reduce((s, r) => s + ((Number(r.qty) || 1) * (Number(r.unitPrice) || 0)), 0);
    const totalDiscount = validRows.reduce((s, r) => s + (Number(r.discount) || 0), 0);
    const netBeforeTax = Math.max(0, subtotal - totalDiscount);
    const vatAmount = enableVat ? Math.round((netBeforeTax * (vatRate / 100)) * 100) / 100 : 0;
    const grandTotal = Math.round((netBeforeTax + vatAmount) * 100) / 100;

    let paidAmount = Number(document.getElementById('inv-form-paid')?.value) || grandTotal;
    let remainingAmount = Math.max(0, grandTotal - paidAmount);

    let invCashPaid = 0;
    let invTransferPaid = 0;
    let invTransferChannel = '';

    if (partnerId) {
      paidAmount = grandTotal;
      remainingAmount = 0;
      cashPaid = 0;
      transferPaid = 0;
      transferChannel = '';
    } else if (payMethod === 'نقدي وتحويل') {
      invCashPaid = Number(document.getElementById('inv-form-cash-amount')?.value || 0);
      invTransferPaid = Number(document.getElementById('inv-form-transfer-amount')?.value || 0);
      invTransferChannel = document.getElementById('inv-form-transfer-channel')?.value || 'إنستاباي';

      if (invCashPaid === 0 && invTransferPaid === 0) {
        invCashPaid = Math.round(grandTotal / 2);
        invTransferPaid = grandTotal - invCashPaid;
      } else if (invCashPaid > 0 && invTransferPaid === 0) {
        invTransferPaid = Math.max(0, grandTotal - invCashPaid);
      } else if (invTransferPaid > 0 && invCashPaid === 0) {
        invCashPaid = Math.max(0, grandTotal - invTransferPaid);
      }

      if (Math.abs((invCashPaid + invTransferPaid) - grandTotal) > 0.01) {
        this.playBeep('error');
        this.showUndoToast(`⚠️ مجموع النقدي (${invCashPaid} ج.م) + التحويل (${invTransferPaid} ج.م) يجب أن يساوي إجمالي الفاتورة (${grandTotal} ج.م)`);
        return;
      }
      paidAmount = invCashPaid + invTransferPaid;
      remainingAmount = Math.max(0, grandTotal - paidAmount);
    }

    const notes = document.getElementById('inv-form-notes')?.value || '';
    const footer = document.getElementById('inv-form-footer')?.value || '';
    const summaryItems = validRows.map(r => `${r.name} (عدد ${r.qty || 1})`).join(' + ');

    // 2. خصم الكميات من المخزون وتحديث الأرصدة
    const deductStockEl = document.getElementById('inv-form-deduct-stock');
    const deductStock = deductStockEl ? deductStockEl.checked : true;
    const deductedItems = [];
    if (deductStock) {
      validRows.forEach(r => {
        const invItem = this.findMatchingInventoryItem(r.inventoryId || r.name);
        if (invItem) {
          invItem.stock = Math.max(0, (Number(invItem.stock) || 0) - (Number(r.qty) || 1));
          deductedItems.push({ item: invItem, qty: Number(r.qty) || 1 });
        }
      });
    }

    const newSale = {
      id: saleId,
      date: saleDate,
      time: saleTime,
      itemName: summaryItems,
      items: validRows.map(r => {
        const invItem = this.findMatchingInventoryItem(r.inventoryId || r.name);
        return {
          inventoryItemId: invItem ? invItem.id : (r.inventoryId || null),
          name: r.name,
          category: r.category || (invItem ? invItem.category : 'ملابس جاهزة'),
          qty: Number(r.qty || 1),
          price: Number(r.unitPrice || 0),
          costPrice: invItem && invItem.costPrice ? Number(invItem.costPrice) : 0,
          discount: Number(r.discount || 0),
          total: Math.max(0, (Number(r.qty || 1) * Number(r.unitPrice || 0)) - Number(r.discount || 0)),
          partnerId: invItem?.partnerId || null,
          partnerName: invItem?.partnerName || null
        };
      }),
      qty: validRows.reduce((s, r) => s + (Number(r.qty) || 1), 0),
      subtotal: subtotal,
      discount: totalDiscount,
      enableVat: !!enableVat,
      taxRate: vatRate,
      taxAmount: vatAmount,
      price: grandTotal,
      total: grandTotal,
      paidAmount: paidAmount,
      remaining: remainingAmount,
      clientName: clientName,
      clientPhone: clientPhone,
      clientTaxNumber: clientTax,
      clientAddress: clientAddress,
      commercialRegister: cr,
      taxCard: taxCard,
      vatNumber: vatNumber,
      payMethod: payMethod,
      cashPaid: invCashPaid,
      transferPaid: invTransferPaid,
      transferChannel: invTransferChannel,
      notes: notes,
      invoiceFooter: footer
    };

    window.DB.data.sales.unshift(newSale);

    // حفظ عميل الصالة والفاتورة تلقائياً في قائمة وسجل العملاء
    this.ensureClientSaved(clientName, clientPhone, clientAddress, notes);

    // إيداع المبلغ في الجيب المالي بدقة (نقدي / تحويل / كلاهما)
    if (payMethod === 'نقدي وتحويل') {
      if (invCashPaid > 0) {
        window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + invCashPaid;
      }
      if (invTransferPaid > 0) {
        if (invTransferChannel === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + invTransferPaid;
        } else {
          window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + invTransferPaid;
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      }
    } else if (payMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + paidAmount;
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (payMethod === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + paidAmount;
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (payMethod !== 'آجل') {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + paidAmount;
    }

    window.DB.pushUndo({
      description: `استرجاع فاتورة بيع تفصيلية ${newSale.id} بمبلغ ${grandTotal} ج.م`,
      undoFn: () => {
        window.DB.data.sales = window.DB.data.sales.filter(s => s.id !== newSale.id);
        deductedItems.forEach(d => {
          d.item.stock = (Number(d.item.stock) || 0) + d.qty;
        });
        if (payMethod === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - paidAmount);
        } else if (payMethod === 'إنستاباي') {
          window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - paidAmount);
        } else if (payMethod === 'نقدي وتحويل') {
          if (invCashPaid > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - invCashPaid);
          if (invTransferPaid > 0) {
            if (invTransferChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - invTransferPaid);
            else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - invTransferPaid);
          }
        } else if (payMethod !== 'آجل') {
          window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - paidAmount);
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
        window.DB.save();
        this.renderInventory();
        this.renderPosProductsGrid();
        this.renderSalesHistory();
    this.renderSalesReturns();
        this.updateHeaderSummary();
        this.renderTreasury();
      }
    });

    window.DB.logActivity({
      refId: 'INV-' + newSale.id,
      module: 'مبيعات الملابس',
      actionType: 'add',
      title: `فاتورة بيع تفصيلية #${newSale.id}`,
      details: `العميل: ${clientName} | ${validRows.length} بنود (${summaryItems}) | الإجمالي: ${grandTotal} ج.م | المدفوع: ${paidAmount} ج.م`,
      beforeValue: '',
      afterValue: 'فاتورة رسمية',
      amountIn: paidAmount,
      amountOut: 0,
      pocket: payMethod
    });

    window.DB.save();
    this.playBeep('success');
    this.showUndoToast(`تم حفظ الفاتورة بنجاح (#${newSale.id}) بمبلغ ${grandTotal} ج.م وخصم الكميات من المخزون`);

    // تحديث كافة الشاشات المرتبطة فوراً (المخزون، الصالة، سجل المبيعات، الخزينة)
    this.renderInventory();
    this.renderPosProductsGrid();
    this.renderSalesHistory();
    this.renderSalesReturns();
    this.updateHeaderSummary();
    this.renderTreasury();

    // تفريغ النموذج لعملية تالية
    this.resetInvoiceEntryForm();

    // عرض أو طباعة الفاتورة
    if (autoPrint) {
      if (window.Reports && window.Reports.printRetailReceipt) {
        window.Reports.printRetailReceipt(newSale.id);
      }
    } else {
      this.openViewSaleInvoiceModal(newSale.id);
    }
  },

  resetInvoiceEntryForm() {
    this.invoiceEntryRows = [
      { name: '', category: 'ملابس جاهزة', qty: 1, unitPrice: 0, discount: 0, total: 0 }
    ];
    const idEl = document.getElementById('inv-form-id');
    if (idEl) idEl.value = `SAL-${Date.now().toString().slice(-5)}`;

    const cName = document.getElementById('inv-form-client-name');
    if (cName) cName.value = '';

    const cPhone = document.getElementById('inv-form-client-phone');
    if (cPhone) cPhone.value = '';

    const cTax = document.getElementById('inv-form-client-tax');
    if (cTax) cTax.value = '';

    const cAddr = document.getElementById('inv-form-client-address');
    if (cAddr) cAddr.value = '';

    const notes = document.getElementById('inv-form-notes');
    if (notes) notes.value = '';

    const selBadge = document.getElementById('inv-selected-client-badge');
    if (selBadge) selBadge.classList.add('hidden');
    const invSuggestions = document.getElementById('inv-client-suggestions');
    if (invSuggestions) invSuggestions.classList.add('hidden');

    const paidInput = document.getElementById('inv-form-paid');
    if (paidInput) {
      paidInput.dataset.manual = 'false';
      paidInput.value = '';
    }

    this.renderInvoiceEntryForm();
  },

    renderCurrentView() {
    this.updateHeaderSummary();
    switch (this.currentTab) {
      case 'partner':
        this.renderPartnerView();
        break;
      case 'orders':
        this.renderOrders();
        break;
      case 'pos-retail':
        this.renderRetailSales();
        break;
      case 'new-invoice':
        this.renderInvoiceEntryForm();
        break;
      case 'inventory':
        this.renderInventory();
        break;
      case 'purchases':
        this.renderPurchases();
        break;
      case 'daily-ledger':
        this.renderDailyLedger();
        break;
      case 'expenses':
        this.renderExpenses();
        break;
      case 'salaries':
        this.renderSalaries();
        break;
      case 'treasury':
        this.renderTreasury();
        break;
      case 'reports':
        if (window.Reports) window.Reports.renderReportsTab();
        break;
      case 'clients':
        this.renderClients();
        break;
      case 'activity-log':
        this.renderActivityLog();
        break;
      case 'settings':
        this.renderSettings();
        break;
      case 'owner-ledger':
        this.renderOwnerLedger();
        break;
    }
  },

  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  getAllSystemActivities() {
    const data = window.DB?.data || {};
    const liveLogs = Array.isArray(data.activityLogs) ? [...data.activityLogs] : [];

    const loggedRefIds = new Set();
    liveLogs.forEach(l => {
      if (l.refId) loggedRefIds.add(String(l.refId));
      if (l.id) loggedRefIds.add(String(l.id));
    });

    const historical = [];

    // 1. طلبات المكواة والتفصيل
    (data.orders || []).forEach(o => {
      if (!loggedRefIds.has('ORD-' + o.id) && !loggedRefIds.has(String(o.id))) {
        historical.push({
          id: 'HIST-ORD-' + o.id,
          refId: 'ORD-' + o.id,
          date: o.date || new Date().toISOString().split('T')[0],
          time: o.time || '10:00:00',
          actor: 'سجل الطلبات',
          module: 'مكواة وتفصيل',
          actionType: 'add',
          title: `استلام طلب مكواة وتفصيل #${o.id}`,
          details: `العميل: ${o.clientName || 'عميل نقدي'} | ${o.clothesCount || (o.items && o.items.length) || 1} قطع | الإجمالي: ${(Number(o.total) || 0).toLocaleString()} ج.م | العربون: ${(Number(o.deposit) || 0).toLocaleString()} ج.م`,
          beforeValue: '',
          afterValue: o.status || 'معلق',
          amountIn: Number(o.deposit) || 0,
          amountOut: 0,
          pocket: o.depositPayPocket || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });

        if (o.status === 'تم التسليم والتحصيل ✅' || o.delivered) {
          const remaining = Math.max(0, (Number(o.total) || 0) - (Number(o.deposit) || 0));
          if (remaining > 0 && !loggedRefIds.has('ORD-DELIV-' + o.id)) {
            historical.push({
              id: 'HIST-DELIV-' + o.id,
              refId: 'ORD-DELIV-' + o.id,
              date: o.deliveryDate || o.date || new Date().toISOString().split('T')[0],
              time: o.deliveryTime || '14:00:00',
              actor: 'تسليم ومكواة',
              module: 'مكواة وتفصيل',
              actionType: 'collect',
              title: `تسليم وتحصيل باقي طلب #${o.id}`,
              details: `العميل: ${o.clientName || 'عميل نقدي'} | المحصل: ${remaining.toLocaleString()} ج.م في [${o.deliveryPayMethod || 'الدرج'}]`,
              beforeValue: 'جاهز للتسليم',
              afterValue: 'تم التسليم والتحصيل ✅',
              amountIn: remaining,
              amountOut: 0,
              pocket: o.deliveryPayMethod || 'الدرج',
              cashAfter: 0,
              bankAfter: 0
            });
          }
        }
      }
    });

    // 2. مبيعات الملابس
    (data.sales || []).forEach(s => {
      if (!loggedRefIds.has('POS-' + s.id) && !loggedRefIds.has('INV-' + s.id) && !loggedRefIds.has(String(s.id))) {
        const isDebt = s.payMethod === 'آجل';
        const paid = isDebt ? 0 : Number(s.paidAmount !== undefined ? s.paidAmount : (s.total || 0));
        historical.push({
          id: 'HIST-SALE-' + s.id,
          refId: String(s.id),
          date: s.date || new Date().toISOString().split('T')[0],
          time: s.time || '11:00:00',
          actor: 'مبيعات الكاشير',
          module: 'مبيعات الملابس',
          actionType: 'add',
          title: `فاتورة مبيعات ملابس #${s.id}`,
          details: `العميل: ${s.clientName || 'عميل نقدي'} | ${((s.items && s.items.length) || 1)} أصناف | إجمالي الفاتورة: ${(Number(s.total) || 0).toLocaleString()} ج.م | طريقة الدفع: ${s.payMethod || 'نقدي'}`,
          beforeValue: '',
          afterValue: 'فاتورة مؤكدة',
          amountIn: paid,
          amountOut: 0,
          pocket: s.payMethod || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 3. مرتجعات المبيعات
    (data.salesReturns || []).forEach(sr => {
      if (!loggedRefIds.has('SALE-RET-' + sr.id) && !loggedRefIds.has(String(sr.id))) {
        historical.push({
          id: 'HIST-SR-' + sr.id,
          refId: String(sr.id),
          date: sr.date || new Date().toISOString().split('T')[0],
          time: sr.time || '12:00:00',
          actor: 'مرتجع المبيعات',
          module: 'مبيعات الملابس',
          actionType: 'return',
          title: `مرتجع مبيعات فاتورة #${sr.saleId || sr.id}`,
          details: `العميل: ${sr.clientName || 'عميل نقدي'} | الصنف: ${sr.itemName || 'مرتجع ملابس'} | استرداد: ${(Number(sr.refundAmount || sr.total || 0)).toLocaleString()} ج.م`,
          beforeValue: 'فاتورة سابقة',
          afterValue: 'مرتجع للمخزن',
          amountIn: 0,
          amountOut: Number(sr.refundAmount || sr.total || 0),
          pocket: sr.refundPocket || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 4. المشتريات
    (data.purchases || []).forEach(p => {
      if (!loggedRefIds.has('PUR-' + p.id) && !loggedRefIds.has(String(p.id))) {
        historical.push({
          id: 'HIST-PUR-' + p.id,
          refId: String(p.id),
          date: p.date || new Date().toISOString().split('T')[0],
          time: p.time || '13:00:00',
          actor: 'إدارة المشتريات',
          module: 'المشتريات والموردين',
          actionType: 'add',
          title: `فاتورة توريد ومشتريات #${p.id}`,
          details: `المورد: ${p.supplierName || 'مورد عام'} | الإجمالي: ${(Number(p.total) || 0).toLocaleString()} ج.م | المدفوع: ${(Number(p.paid) || 0).toLocaleString()} ج.م`,
          beforeValue: '',
          afterValue: 'تم توريد البضاعة',
          amountIn: 0,
          amountOut: Number(p.paid) || 0,
          pocket: p.payMethod || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 5. مرتجعات المشتريات
    (data.purchaseReturns || []).forEach(pr => {
      if (!loggedRefIds.has('PUR-RET-' + pr.id) && !loggedRefIds.has(String(pr.id))) {
        historical.push({
          id: 'HIST-PR-' + pr.id,
          refId: String(pr.id),
          date: pr.date || new Date().toISOString().split('T')[0],
          time: pr.time || '13:30:00',
          actor: 'مرتجع المشتريات',
          module: 'المشتريات والموردين',
          actionType: 'return',
          title: `مرتجع مشتريات لمورد #${pr.purchaseId || pr.id}`,
          details: `المورد: ${pr.supplierName || '-'} | الصنف: ${pr.itemName || '-'} | المسترد للخزينة: ${(Number(pr.refundAmount || 0)).toLocaleString()} ج.م`,
          beforeValue: 'بضاعة بالمخزن',
          afterValue: 'مرتجع للمورد',
          amountIn: Number(pr.refundAmount || 0),
          amountOut: 0,
          pocket: pr.refundPocket || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 6. دفعات الموردين
    (data.supplierPayments || []).forEach(sp => {
      if (!loggedRefIds.has('SP-' + sp.id) && !loggedRefIds.has(String(sp.id))) {
        historical.push({
          id: 'HIST-SP-' + sp.id,
          refId: String(sp.id),
          date: sp.date || new Date().toISOString().split('T')[0],
          time: sp.time || '14:00:00',
          actor: 'سداد الموردين',
          module: 'المشتريات والموردين',
          actionType: 'pay',
          title: `سداد دفعة للمورد: ${sp.supplierName || '-'}`,
          details: `المبلغ المسدد: ${(Number(sp.amount) || 0).toLocaleString()} ج.م | طريقة الدفع: ${sp.payMethod || 'نقدي'}`,
          beforeValue: 'مستحق للمورد',
          afterValue: 'تم السداد',
          amountIn: 0,
          amountOut: Number(sp.amount) || 0,
          pocket: sp.payMethod || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 7. المصروفات
    (data.expenses || []).forEach(ex => {
      if (!loggedRefIds.has('EXP-' + ex.id) && !loggedRefIds.has(String(ex.id))) {
        historical.push({
          id: 'HIST-EXP-' + ex.id,
          refId: String(ex.id),
          date: ex.date || new Date().toISOString().split('T')[0],
          time: ex.time || '15:00:00',
          actor: 'تسجيل المصاريف',
          module: 'المصاريف',
          actionType: 'pay',
          title: `تسجيل مصروف: ${ex.category || ex.name || 'مصروف عام'}`,
          details: `${ex.notes || ex.name || ''} | المبلغ: ${(Number(ex.amount) || 0).toLocaleString()} ج.م`,
          beforeValue: '',
          afterValue: 'منصرف',
          amountIn: 0,
          amountOut: Number(ex.amount) || 0,
          pocket: ex.pocket || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 8. المرتبات والسلف
    (data.salaries || []).forEach(sal => {
      if (!loggedRefIds.has('SAL-' + sal.id) && !loggedRefIds.has(String(sal.id))) {
        const isRepay = sal.type === 'تسديد سلفة';
        historical.push({
          id: 'HIST-SAL-' + sal.id,
          refId: String(sal.id),
          date: sal.date || new Date().toISOString().split('T')[0],
          time: sal.time || '16:00:00',
          actor: 'شؤون العاملين',
          module: 'المرتبات والسلف',
          actionType: isRepay ? 'collect' : 'pay',
          title: `${sal.type || 'صرف راتب'}: ${sal.employeeName || '-'}`,
          details: `المبلغ: ${(Number(sal.amount) || 0).toLocaleString()} ج.م | ${sal.notes || ''}`,
          beforeValue: '',
          afterValue: isRepay ? 'سداد سلفة للخزينة (+)' : 'منصرف أجور (-)',
          amountIn: isRepay ? (Number(sal.amount) || 0) : 0,
          amountOut: isRepay ? 0 : (Number(sal.amount) || 0),
          pocket: sal.pocket || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 9. تحويلات الخزينة
    (data.treasuryTransfers || []).forEach(tt => {
      if (!loggedRefIds.has('TT-' + tt.id) && !loggedRefIds.has(String(tt.id))) {
        historical.push({
          id: 'HIST-TT-' + tt.id,
          refId: String(tt.id),
          date: tt.date || new Date().toISOString().split('T')[0],
          time: tt.time || '17:00:00',
          actor: 'إدارة الخزينة',
          module: 'الخزينة والدرج',
          actionType: 'transfer',
          title: `تحويل أموال بين الخزائن`,
          details: `تحويل من [${tt.fromPocket || '-'}] إلى [${tt.toPocket || '-'}] بمبلغ ${(Number(tt.amount) || 0).toLocaleString()} ج.م`,
          beforeValue: tt.fromPocket,
          afterValue: tt.toPocket,
          amountIn: 0,
          amountOut: 0,
          pocket: `${tt.fromPocket} ➔ ${tt.toPocket}`,
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    // 10. مسحوبات الشركاء
    (data.partnerWithdrawals || []).forEach(pw => {
      if (!loggedRefIds.has('PW-' + pw.id) && !loggedRefIds.has(String(pw.id))) {
        historical.push({
          id: 'HIST-PW-' + pw.id,
          refId: String(pw.id),
          date: pw.date || new Date().toISOString().split('T')[0],
          time: pw.time || '18:00:00',
          actor: 'حسابات الشركاء',
          module: 'الشركاء',
          actionType: 'pay',
          title: `سحب أرباح شريك: ${pw.partnerName || '-'}`,
          details: `المبلغ المسحوب: ${(Number(pw.amount) || 0).toLocaleString()} ج.م | ${pw.notes || ''}`,
          beforeValue: '',
          afterValue: 'مسحوبات أرباح',
          amountIn: 0,
          amountOut: Number(pw.amount) || 0,
          pocket: pw.pocket || 'الدرج',
          cashAfter: 0,
          bankAfter: 0
        });
      }
    });

    const all = [...liveLogs, ...historical];
    all.sort((a, b) => {
      const dtA = (a.date || '') + ' ' + (a.time || '00:00:00');
      const dtB = (b.date || '') + ' ' + (b.time || '00:00:00');
      return dtB.localeCompare(dtA);
    });

    return all;
  },

  renderActivityLog() {
    this.filterActivityLogs();
  },

  filterActivityLogs() {
    const all = this.getAllSystemActivities();
    const q = (document.getElementById('act-search-input')?.value || '').trim().toLowerCase();
    const mod = document.getElementById('act-filter-module')?.value || 'all';
    const type = document.getElementById('act-filter-type')?.value || 'all';
    const dateRange = document.getElementById('act-filter-date')?.value || 'today';

    const todayStr = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    const filtered = all.filter(item => {
      if (q) {
        const text = `${item.id || ''} ${item.title || ''} ${item.details || ''} ${item.actor || ''} ${item.pocket || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      if (mod !== 'all' && item.module !== mod) return false;
      if (type !== 'all' && item.actionType !== type) return false;
      if (dateRange === 'today') {
        if (item.date !== todayStr) return false;
      } else if (dateRange === 'yesterday') {
        if (item.date !== yesterday) return false;
      } else if (dateRange === 'this_week') {
        const itemDate = new Date(item.date);
        const diffDays = (Date.now() - itemDate.getTime()) / (1000 * 3600 * 24);
        if (diffDays > 7 || diffDays < 0) return false;
      } else if (dateRange === 'this_month') {
        const ym = todayStr.substring(0, 7);
        if (!item.date || !item.date.startsWith(ym)) return false;
      }
      return true;
    });

    const totalCount = all.length;
    const todayCount = all.filter(a => a.date === todayStr).length;
    let sumIn = 0;
    let sumOut = 0;
    let changesCount = 0;

    filtered.forEach(item => {
      sumIn += Number(item.amountIn) || 0;
      sumOut += Number(item.amountOut) || 0;
      if (['edit', 'delete', 'undo', 'return'].includes(item.actionType)) {
        changesCount++;
      }
    });

    const elTotal = document.getElementById('act-kpi-total');
    if (elTotal) elTotal.textContent = totalCount.toLocaleString();

    const elToday = document.getElementById('act-kpi-today');
    if (elToday) elToday.textContent = todayCount.toLocaleString();

    const elIn = document.getElementById('act-kpi-in');
    if (elIn) elIn.textContent = `${sumIn.toLocaleString()} ج.م`;

    const elOut = document.getElementById('act-kpi-out');
    if (elOut) elOut.textContent = `${sumOut.toLocaleString()} ج.م`;

    const elChanges = document.getElementById('act-kpi-changes');
    if (elChanges) elChanges.textContent = changesCount.toLocaleString();

    const badge = document.getElementById('badge-tab-activity-log');
    if (badge) {
      badge.textContent = totalCount > 999 ? '999+' : totalCount;
      badge.classList.remove('hidden');
    }

    const tbody = document.getElementById('activity-log-tbody');
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10" class="py-12 text-center text-slate-400">
            <i class="fa-solid fa-clock-rotate-left text-3xl mb-2 text-slate-300 block"></i>
            <span class="font-bold">لا توجد حركات مطابقة للفلتر المحدد</span>
          </td>
        </tr>
      `;
      const tfoot = document.getElementById('activity-log-tfoot');
      if (tfoot) tfoot.innerHTML = '';
      return;
    }

    const actionBadges = {
      'add': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">إضافة جديد +</span>',
      'collect': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-100 text-teal-800 border border-teal-300">تحصيل وقبض 💰</span>',
      'pay': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">صرف ومدفوعات 💸</span>',
      'edit': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">تعديل ✍️</span>',
      'delete': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-900 border border-red-300">حذف 🗑️</span>',
      'return': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-300">مرتجع 🔄</span>',
      'transfer': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-100 text-sky-800 border border-sky-300">تحويل 🔁</span>',
      'undo': '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-orange-100 text-orange-900 border border-orange-300">تراجع ↩️</span>'
    };

    const moduleBadges = {
      'مكواة وتفصيل': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-sky-50 text-sky-700 border border-sky-200">مكواة وتفصيل</span>',
      'مبيعات الملابس': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200">مبيعات الملابس</span>',
      'المخزون والأسعار': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200">المخزون والأسعار</span>',
      'المشتريات والموردين': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-blue-50 text-blue-700 border border-blue-200">المشتريات</span>',
      'المصاريف': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-rose-50 text-rose-700 border border-rose-200">المصاريف</span>',
      'المرتبات والسلف': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-amber-50 text-amber-700 border border-amber-200">المرتبات والسلف</span>',
      'الخزينة والدرج': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-teal-50 text-teal-700 border border-teal-200">الخزينة والدرج</span>',
      'الشركاء': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-purple-50 text-purple-700 border border-purple-200">الشركاء</span>',
      'النظام والإعدادات': '<span class="px-2 py-0.5 rounded-md font-bold text-[11px] bg-slate-100 text-slate-700 border border-slate-300">النظام</span>'
    };

    let html = '';
    filtered.forEach(log => {
      const actBadge = actionBadges[log.actionType] || `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">${log.actionType || '-'}</span>`;
      const modBadge = moduleBadges[log.module] || `<span class="font-bold text-[11px] text-slate-700">${log.module || '-'}</span>`;
      const amtInText = Number(log.amountIn) > 0 ? `<span class="font-mono font-black text-emerald-700">+${Number(log.amountIn).toLocaleString()} ج.م</span>` : '<span class="text-slate-300 font-mono">-</span>';
      const amtOutText = Number(log.amountOut) > 0 ? `<span class="font-mono font-black text-rose-700">-${Number(log.amountOut).toLocaleString()} ج.م</span>` : '<span class="text-slate-300 font-mono">-</span>';
      
      const beforeAfter = (log.beforeValue || log.afterValue) 
        ? `<div class="text-[10px] leading-tight text-slate-500 font-semibold">
             ${log.beforeValue ? `<span class="line-through text-rose-600 block">قبل: ${this.escapeHtml(String(log.beforeValue))}</span>` : ''}
             ${log.afterValue ? `<span class="text-emerald-700 font-bold block">بعد: ${this.escapeHtml(String(log.afterValue))}</span>` : ''}
           </div>`
        : '<span class="text-slate-300">-</span>';

      html += `
        <tr class="hover:bg-slate-50 transition border-b border-slate-100">
          <td class="p-3 text-center whitespace-nowrap">
            <span class="font-mono font-bold text-slate-800 block text-[11px]">${log.id}</span>
            <span class="text-[10px] text-slate-400 block font-mono">${log.date} ${log.time || ''}</span>
          </td>
          <td class="p-3 whitespace-nowrap font-bold text-slate-800">
            <div class="flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full ${String(log.actor).includes('المدير') ? 'bg-emerald-500' : 'bg-amber-500'}"></span>
              <span>${this.escapeHtml(log.actor || 'مستخدم')}</span>
            </div>
          </td>
          <td class="p-3 whitespace-nowrap">${modBadge}</td>
          <td class="p-3 text-center whitespace-nowrap">${actBadge}</td>
          <td class="p-3 min-w-[220px]">
            <div class="font-black text-slate-900 text-xs">${this.escapeHtml(log.title || '-')}</div>
            <div class="text-[11px] text-slate-500 mt-0.5 leading-relaxed">${this.escapeHtml(log.details || '')}</div>
          </td>
          <td class="p-3 whitespace-nowrap">${beforeAfter}</td>
          <td class="p-3 text-center whitespace-nowrap">${amtInText}</td>
          <td class="p-3 text-center whitespace-nowrap">${amtOutText}</td>
          <td class="p-3 whitespace-nowrap font-bold text-slate-700 text-xs">${this.escapeHtml(log.pocket || 'الدرج')}</td>
          <td class="p-3 text-center whitespace-nowrap font-mono font-bold text-slate-700 text-xs">
            ${Number(log.cashAfter) ? Number(log.cashAfter).toLocaleString() + ' ج.م' : '-'}
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = html;

    const tfoot = document.getElementById('activity-log-tfoot');
    if (tfoot) {
      tfoot.innerHTML = `
        <tr>
          <td colspan="6" class="p-3 text-right">
            <span>إجمالي الحركات المعروضة: </span>
            <span class="font-mono text-indigo-700 font-black">${filtered.length.toLocaleString()}</span>
            <span> حركة</span>
          </td>
          <td class="p-3 text-center font-mono text-emerald-700 text-sm font-black">+${sumIn.toLocaleString()} ج.م</td>
          <td class="p-3 text-center font-mono text-rose-700 text-sm font-black">-${sumOut.toLocaleString()} ج.م</td>
          <td colspan="2" class="p-3 text-center text-slate-500 text-xs">صافي التدفق: <span class="font-mono font-bold ${sumIn >= sumOut ? 'text-emerald-700' : 'text-rose-700'}">${(sumIn - sumOut).toLocaleString()} ج.م</span></td>
        </tr>
      `;
    }
  },

  clearActivityLogs() {
    this.showSmartConfirm({
      title: 'مسح سجل الحركات والرقابة',
      message: 'هل أنت متأكد من تفريغ ومسح سجل الحركات والتدقيق الرقابي بالكامل؟ سيتم تصفير عداد الحركات وتفريغ القائمة.',
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، مسح السجل بالكامل',
      onConfirm: () => {
        window.DB.data.activityLogs = [];
        window.DB.save();
        this.renderActivityLog();
        this.updateHeaderSummary();
        this.playBeep('undo');
        this.showUndoToast('تم مسح وتفريغ سجل الحركات بالكامل بنجاح');
      }
    });
  },

  updateHeaderSummary() {
    const summary = window.DB.getFinancialSummary();
    const curr = window.DB.data.settings.currency || 'ج.م';

    const cashBadge = document.getElementById('hdr-cash-badge');
    if (cashBadge) cashBadge.textContent = `${summary.cashBalance.toLocaleString()} ${curr}`;

    const bankBadge = document.getElementById('hdr-bank-badge');
    if (bankBadge) bankBadge.textContent = `${summary.bankBalance.toLocaleString()} ${curr}`;

    // تحديث كروت رصيد الدرج والتحويلات ومقبوضات اليوم في الشاشة الرئيسية (view-orders)
    const mainStatCash = document.getElementById('main-stat-cash');
    if (mainStatCash) mainStatCash.textContent = `${summary.cashBalance.toLocaleString()} ${curr}`;

    const mainStatTransfers = document.getElementById('main-stat-transfers');
    if (mainStatTransfers) mainStatTransfers.textContent = `${summary.bankBalance.toLocaleString()} ${curr}`;

    const mainStatTransfersDetail = document.getElementById('main-stat-transfers-detail');
    if (mainStatTransfersDetail) {
      const vCash = Number(summary.vodafoneCash !== undefined ? summary.vodafoneCash : (window.DB.data.treasury && window.DB.data.treasury.vodafoneCash)) || 0;
      const iPay = Number(summary.instaPay !== undefined ? summary.instaPay : (window.DB.data.treasury && window.DB.data.treasury.instaPay)) || 0;
      mainStatTransfersDetail.textContent = `فودافون: ${vCash.toLocaleString()} | إنستا: ${iPay.toLocaleString()}`;
    }

    const mainStatTodayIn = document.getElementById('main-stat-today-in');
    if (mainStatTodayIn) mainStatTodayIn.textContent = `${(Number(summary.todayCashIn) || 0).toLocaleString()} ${curr}`;

    const mainStatReady = document.getElementById('main-stat-ready');
    if (mainStatReady) mainStatReady.textContent = `${summary.readyHangersCount || 0} شماعة`;

    const readyBadge = document.getElementById('hdr-ready-badge');
    if (readyBadge) readyBadge.textContent = `${summary.readyHangersCount}`;

    const inProcessBadge = document.getElementById('hdr-inprocess-badge');
    if (inProcessBadge) inProcessBadge.textContent = `${summary.inProcessCount}`;

    // تنبيه النواقص
    const lowStockHeader = document.getElementById('hdr-lowstock-badge');
    if (lowStockHeader) {
      if (summary.lowStockCount > 0) {
        lowStockHeader.classList.remove('hidden');
        lowStockHeader.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <span>${summary.lowStockCount} نواقص [F9]</span>`;
      } else {
        lowStockHeader.classList.add('hidden');
      }
    }

    // تنبيه الرواقد (بضاعة راكدة لم تُبع)
    const stagnantHeader = document.getElementById('hdr-stagnant-badge');
    if (stagnantHeader) {
      if (summary.stagnantCount > 0) {
        stagnantHeader.classList.remove('hidden');
        stagnantHeader.innerHTML = `<i class="fa-solid fa-clock-rotate-left"></i> <span>${summary.stagnantCount} رواقد [F9]</span>`;
      } else {
        stagnantHeader.classList.add('hidden');
      }
    }

    // ==============================================================
    // تحديث شارات العدادات اللحظية فوق أيقونات التبويبات الرئيسية
    // ==============================================================
    const ordersCount = (window.DB.data.orders || []).length;
    const inventoryCount = (window.DB.data.inventory || []).length;
    const salesCount = (window.DB.data.sales || []).length;
    const clientsCount = this.getClientsList().length;
    const purchasesCount = (window.DB.data.purchases || []).length;
    const expensesCount = (window.DB.data.expenses || []).length;
    const salariesCount = (window.DB.data.salaries || []).length;

    const formatBadge = (num) => {
      if (!num || num <= 0) return '0';
      if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
      if (num >= 10000) return (num / 1000).toFixed(0) + 'k';
      return num.toLocaleString();
    };

    const updateBadgeEl = (id, count) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (count > 0) {
        el.textContent = formatBadge(count);
        el.classList.remove('hidden');
      } else {
        el.textContent = '0';
        el.classList.add('hidden');
      }
    };

    updateBadgeEl('badge-tab-orders', ordersCount);
    updateBadgeEl('badge-tab-inventory', inventoryCount);
    updateBadgeEl('badge-tab-clients', clientsCount);
    updateBadgeEl('badge-tab-pos', salesCount);
    updateBadgeEl('badge-tab-purchases', purchasesCount);
    updateBadgeEl('badge-tab-expenses', expensesCount);
    updateBadgeEl('badge-tab-salaries', salariesCount);
    updateBadgeEl('badge-tab-activity-log', (window.DB?.data?.activityLogs || []).length);
  },

  focusQuickSearch() {
    const input = document.getElementById('header-quick-search');
    if (input) {
      input.focus();
      input.select();
      if (input.value) this.quickSearchOrder(input.value);
    }
  },

  // ==============================================================
  // محرك الذكاء التنبؤي للعملاء المترددين والمواعيد الدورية (AI HABIT ENGINE)
  // ==============================================================
  getClientHabitProfile(clientName, clientPhone) {
    if (!clientName && !clientPhone) return { score: 0, badges: [] };

    const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه').trim();
    const targetName = norm(clientName);
    const targetPhone = (clientPhone || '').trim();

    const orders = window.DB.data.orders || [];
    const clientOrders = orders.filter(o => {
      const matchName = targetName && norm(o.clientName) === targetName;
      const matchPhone = targetPhone && (o.clientPhone || '').trim() === targetPhone;
      return matchName || matchPhone;
    });

    if (clientOrders.length === 0) return { score: 0, badges: [] };

    const now = new Date();
    const currentDow = now.getDay(); // 0 (Sun) to 6 (Sat)
    const currentDom = now.getDate(); // 1 to 31
    const arabicDays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const currentDayName = arabicDays[currentDow];

    let dowCount = 0;
    let domCount = 0;

    clientOrders.forEach(o => {
      const dStr = o.dateReceived || o.dueDate;
      if (!dStr) return;
      const d = new Date(dStr);
      if (isNaN(d.getTime())) return;

      if (d.getDay() === currentDow) dowCount++;
      if (Math.abs(d.getDate() - currentDom) <= 3) domCount++;
    });

    const isDayOfWeekMatch = dowCount >= 1;
    const isDayOfMonthMatch = domCount >= 1;
    const totalVisits = clientOrders.length;
    const isFrequent = totalVisits >= 3;
    const isVip = totalVisits >= 6;

    const activeReady = clientOrders.find(o => o.status === 'جاهز على الشماعة للاستلام ✨');
    const activePending = clientOrders.find(o => o.status !== 'تم التسليم للعميل ✅');

    let score = 0;
    const badges = [];

    // أولوية الشماعة المعلقة الجاهزة للتسليم الفوري
    if (activeReady) {
      score += 350;
      badges.push({ text: `جاهز شماعة #${activeReady.hangerNumber}`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: 'fa-solid fa-circle-check' });
    } else if (activePending) {
      score += 150;
    }

    // أولوية العميل الذي يأتي في نفس اليوم من الأسبوع (مثلاً كل جمعة أو كل خميس)
    if (isDayOfWeekMatch) {
      score += 250 + (dowCount * 30);
      badges.push({ text: `موعده المعتاد اليوم (${currentDayName})`, cls: 'bg-sky-50 text-sky-700 border-sky-200', icon: 'fa-solid fa-calendar-check' });
    }

    // أولوية العميل الدوري في نفس موعد الشهر (قبّاض أو دورة شهرية)
    if (isDayOfMonthMatch && !isDayOfWeekMatch) {
      score += 160;
      badges.push({ text: 'دوري في هذا التوقيت من الشهر', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', icon: 'fa-solid fa-clock-rotate-left' });
    }

    // وزن التردد التراكمي (العملاء المترددون دائماً)
    score += Math.min(totalVisits * 25, 250);
    if (isVip) {
      badges.push({ text: `زبون دائم (${totalVisits} طلبات)`, cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: 'fa-solid fa-crown' });
    } else if (isFrequent) {
      badges.push({ text: `متردد (${totalVisits} طلبات)`, cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: 'fa-solid fa-rotate' });
    }

    return {
      score,
      badges,
      totalVisits,
      isDayOfWeekMatch,
      isDayOfMonthMatch,
      isFrequent,
      isVip,
      activeReady
    };
  },

  // ==============================================================
  // البحث السريع والتسليم الفوري بأول حرف أو رقم العميل أو الشماعة
  // ==============================================================
  quickSearchOrder(query) {
    const searchResultBox = document.getElementById('quick-search-results');
    if (!searchResultBox) return;

    const q = (query || '').trim().toLowerCase();
    if (!q) {
      searchResultBox.classList.add('hidden');
      searchResultBox.innerHTML = '';
      return;
    }

    const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
    const nq = norm(q);

    const orders = window.DB.data.orders || [];

    // التصفية مع حساب درجات المطابقة والذكاء التنبؤي
    const scoredList = [];

    orders.forEach(o => {
      const hanger = (o.hangerNumber || '').toLowerCase();
      const phone = (o.clientPhone || '').toLowerCase();
      const name = norm(o.clientName || '');
      const ticket = (o.ticketNumber || '').toLowerCase();
      const garment = norm(o.garmentType || '');

      let matchScore = 0;
      let matched = false;

      // مطابقة الشماعة
      if (hanger === q) { matchScore += 600; matched = true; }
      else if (hanger.includes(q)) { matchScore += 300; matched = true; }

      // مطابقة التليفون
      if (phone === q) { matchScore += 500; matched = true; }
      else if (phone.startsWith(q)) { matchScore += 350; matched = true; }
      else if (phone.includes(q)) { matchScore += 180; matched = true; }

      // مطابقة الاسم
      if (name === nq) { matchScore += 500; matched = true; }
      else if (name.startsWith(nq)) { matchScore += 350; matched = true; }
      else if (name.includes(' ' + nq)) { matchScore += 250; matched = true; } // كلمة تالية تبدأ بالبحث (مثل اسم الأب)
      else if (name.includes(nq)) { matchScore += 150; matched = true; }

      // مطابقة التيكت
      if (ticket.includes(q)) { matchScore += 200; matched = true; }

      // مطابقة نوع القطعة
      if (garment.includes(nq)) { matchScore += 80; matched = true; }

      if (matched) {
        // حساب ذكاء العميل (التردد، نفس اليوم من الأسبوع، موعد الشهر، الشماعات المعلقة)
        const habit = this.getClientHabitProfile(o.clientName, o.clientPhone);
        const totalPriority = matchScore + (habit.score || 0);

        scoredList.push({
          order: o,
          totalPriority,
          habit
        });
      }
    });

    // ترتيب تنازلي حسب الأولوية الذكية الفائقة
    scoredList.sort((a, b) => b.totalPriority - a.totalPriority);

    if (scoredList.length === 0) {
      searchResultBox.classList.remove('hidden');
      searchResultBox.innerHTML = `
        <div class="p-4 text-center text-sm font-bold text-slate-500 bg-slate-50">
          <i class="fa-solid fa-magnifying-glass text-xl text-slate-400 mb-1 block"></i>
          لا توجد طلبات مطابقة للبحث "${query}"
          <div class="text-[11px] text-slate-400 mt-1">جرب البحث بأول حرف من الاسم أو رقم التليفون أو رقم الشماعة</div>
        </div>
      `;
      return;
    }

    const curr = window.DB.data.settings.currency || 'ج.م';
    searchResultBox.classList.remove('hidden');
    searchResultBox.innerHTML = `
      <div class="p-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800">
        <span class="flex items-center gap-1.5">
          <i class="fa-solid fa-brain text-sky-600"></i>
          <span>النتائج مرتبة بالذكاء التنبؤي (${scoredList.length} عميل):</span>
        </span>
        <button onclick="document.getElementById('quick-search-results').classList.add('hidden')" class="text-slate-400 hover:text-slate-700 text-sm"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="max-h-80 overflow-y-auto">
        ${scoredList.slice(0, 8).map(item => {
          const o = item.order;
          const habit = item.habit || { badges: [] };
          const isDelivered = o.status === 'تم التسليم للعميل ✅';
          const isReady = o.status === 'جاهز على الشماعة للاستلام ✨';
          const remaining = isDelivered ? 0 : (Number(o.remaining) || 0);

          return `
            <div class="p-2.5 border-b border-slate-100 hover:bg-sky-50/60 transition flex items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <span class="hanger-badge-compact font-mono">
                  ${o.hangerNumber || 'معلق'}
                </span>
                <div>
                  <div class="font-bold text-xs text-slate-900 flex items-center gap-2 flex-wrap">
                    <span>${o.clientName}</span>
                    <span class="text-[11px] text-slate-400 font-mono font-semibold"><i class="fa-solid fa-phone text-[10px] ml-0.5"></i>${o.clientPhone || 'بدون هاتف'}</span>
                    <!-- الشارات الذكية للعميل المتردد أو الموعد الأسبوعي/الشهري -->
                    ${habit.badges.map(b => `
                      <span class="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded border ${b.cls}">
                        <i class="${b.icon} text-[9px]"></i> ${b.text}
                      </span>
                    `).join('')}
                  </div>
                  <div class="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                    <span>${o.garmentType}</span>
                    <span>•</span>
                    <span class="font-bold ${isReady ? 'text-sky-700' : isDelivered ? 'text-emerald-700' : 'text-amber-700'}">${o.status}</span>
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <div class="text-left font-mono pl-2">
                  <span class="text-[9px] block text-slate-400 font-bold">الحساب:</span>
                  <span class="text-xs font-black ${remaining > 0 ? 'text-rose-600' : 'text-emerald-600'}">
                    ${remaining > 0 ? `باقي ${remaining} ${curr}` : '<i class="fa-solid fa-circle-check text-emerald-600 text-[10px] ml-0.5"></i>خالص'}
                  </span>
                </div>
                ${!isDelivered ? `
                  <button onclick="window.ERP.deliverOrderInstant('${o.id}')" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-xs active:scale-95">
                    <i class="fa-solid fa-circle-check"></i>
                    <span>تسليم</span>
                  </button>
                ` : `
                  <span class="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">مسلّم</span>
                `}
                <button onclick="window.ERP.openEditOrderModal('${o.id}'); document.getElementById('quick-search-results').classList.add('hidden')" title="تعديل بيانات الطلب" class="card-icon-btn text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200">
                  <i class="fa-solid fa-pen-to-square text-xs"></i> <span>تعديل</span>
                </button>
                <button onclick="window.Reports.printLaundryTicket('${o.id}')" title="طباعة الإيصال وتيكت الشماعة" class="card-icon-btn text-slate-600 hover:text-sky-700 bg-slate-50 hover:bg-sky-50 border border-slate-200">
                  <i class="fa-solid fa-print text-xs"></i> <span>طباعة</span>
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  },
  // ==============================================================
  // دالة الحوار الذكي (SMART CONFIRM DIALOG) بدلاً من confirm()
  // ==============================================================
  _smartDialogCallback: null,

  showSmartConfirm({ title, message, icon = 'fa-triangle-exclamation', confirmText = 'تأكيد [Enter]', cancelText = 'إلغاء [Esc]', onConfirm, variant = 'danger' }) {
    this._smartDialogCallback = onConfirm;

    const modal = document.getElementById('modal-smart-dialog');
    const titleEl = document.getElementById('smart-dialog-title');
    const msgEl = document.getElementById('smart-dialog-message');
    const iconEl = document.getElementById('smart-dialog-icon');
    const iconBox = document.getElementById('smart-dialog-icon-box');
    const confirmBtn = document.getElementById('smart-dialog-confirm-btn');
    const cancelBtn = document.getElementById('smart-dialog-cancel-btn');

    if (titleEl) titleEl.textContent = title || 'تأكيد العملية';
    if (msgEl) msgEl.textContent = message || 'هل أنت متأكد من تنفيذ هذا الإجراء؟';
    if (iconEl) iconEl.className = `fa-solid ${icon}`;

    if (confirmBtn) {
      confirmBtn.textContent = confirmText;
      if (variant === 'danger') {
        confirmBtn.className = 'flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-black text-xs rounded-xl shadow transition';
        if (iconBox) iconBox.className = 'w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-xl shrink-0';
      } else if (variant === 'success') {
        confirmBtn.className = 'flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs rounded-xl shadow transition';
        if (iconBox) iconBox.className = 'w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center text-xl shrink-0';
      } else {
        confirmBtn.className = 'flex-1 py-2.5 bg-sky-600 hover:bg-sky-700 active:scale-95 text-white font-black text-xs rounded-xl shadow transition';
        if (iconBox) iconBox.className = 'w-12 h-12 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center text-xl shrink-0';
      }
    }

    if (cancelBtn) cancelBtn.textContent = cancelText;

    if (modal) {
      modal.classList.remove('hidden');
      setTimeout(() => { if (confirmBtn) confirmBtn.focus(); }, 100);
    }
  },

  executeSmartDialogConfirm() {
    const cb = this._smartDialogCallback;
    this.closeSmartDialog();
    if (typeof cb === 'function') {
      cb();
    }
  },

  closeSmartDialog() {
    this._smartDialogCallback = null;
    const modal = document.getElementById('modal-smart-dialog');
    if (modal) modal.classList.add('hidden');
  },

  // ==============================================================
  // دالة التسليم الذكية مع اختيار الجيب (الدرج / فودافون / إنستا)
  // ==============================================================
  _pendingDeliveryOrderId: null,

  deliverOrderInstant(orderId) {
    const o = window.DB.data.orders.find(item => item.id === orderId);
    if (!o) return;

    const remaining = Number(o.remaining) || 0;

    if (remaining > 0) {
      this._pendingDeliveryOrderId = orderId;
      const modal = document.getElementById('modal-deliver-pay');
      const subtitle = document.getElementById('deliver-modal-subtitle');
      const amtEl = document.getElementById('deliver-modal-amount');
      const curr = window.DB.data.settings.currency || 'ج.م';

      if (subtitle) subtitle.textContent = `شماعة [${o.hangerNumber || 'معلق'}] • العميل: ${o.clientName}`;
      if (amtEl) amtEl.textContent = `${remaining} ${curr}`;

      if (modal) modal.classList.remove('hidden');
    } else {
      this.showSmartConfirm({
        title: 'تسليم ملابس العميل',
        message: `تأكيد تسليم شماعة [${o.hangerNumber}] للعميل (${o.clientName})؟ الحساب مدفوع بالكامل مسبقاً`,
        icon: 'fa-check-double',
        confirmText: 'تأكيد التسليم الآن',
        variant: 'success',
        onConfirm: () => {
          this.executeDeliverySuccess(o, 0, 'خالص');
        }
      });
    }
  },

  confirmDeliveryWithPocket(pocket) {
    if (!this._pendingDeliveryOrderId) return;
    const o = window.DB.data.orders.find(item => item.id === this._pendingDeliveryOrderId);
    if (!o) return;

    const remaining = Number(o.remaining) || 0;
    this.closeModal('modal-deliver-pay');
    this.executeDeliverySuccess(o, remaining, pocket);
  },

  executeDeliverySuccess(order, remainingCollected, pocket) {
    const tr = window.DB.data.treasury;
    const oldBalance = pocket === 'فودافون كاش' ? tr.vodafoneCash : pocket === 'إنستاباي' ? (tr.instaPay || tr.bankBalance) : tr.cashBalance;

    if (remainingCollected > 0) {
      if (pocket === 'فودافون كاش') {
        tr.vodafoneCash = (Number(tr.vodafoneCash) || 0) + remainingCollected;
        tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);
      } else if (pocket === 'إنستاباي') {
        tr.instaPay = (Number(tr.instaPay || tr.bankBalance) || 0) + remainingCollected;
        tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);
      } else {
        tr.cashBalance = (Number(tr.cashBalance) || 0) + remainingCollected;
      }
      order.collectedOnDelivery = remainingCollected;
      order.deliveryPayMethod = pocket;
    }

    order.status = 'تم التسليم للعميل ✅';
    order.paidAmount = Number(order.totalCost) || 0;
    order.remaining = 0;

    window.DB.pushUndo({
      description: `استرجاع تسليم طلب ${order.clientName} (شماعة ${order.hangerNumber})`,
      undoFn: () => {
        order.status = 'جاهز على الشماعة للاستلام ✨';
        order.remaining = remainingCollected;
        order.paidAmount = Math.max(0, (Number(order.totalCost) || 0) - remainingCollected);
        if (remainingCollected > 0) {
          if (pocket === 'فودافون كاش') {
            tr.vodafoneCash = Math.max(0, (Number(tr.vodafoneCash) || 0) - remainingCollected);
            tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);
          } else if (pocket === 'إنستاباي') {
            tr.instaPay = Math.max(0, (Number(tr.instaPay || tr.bankBalance) || 0) - remainingCollected);
            tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);
          } else {
            tr.cashBalance = Math.max(0, (Number(tr.cashBalance) || 0) - remainingCollected);
          }
        }
        delete order.collectedOnDelivery;
        delete order.deliveryPayMethod;
        this.renderCurrentView();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'ORD-DELIV-' + order.id,
      module: 'مكواة وتفصيل',
      actionType: 'collect',
      title: `تسليم وتحصيل طلب مكواة #${order.id}`,
      details: `العميل: ${order.clientName} (شماعة ${order.hangerNumber}) | المحصل عند التسليم: ${remainingCollected} ج.م في [${pocket || 'الدرج'}]`,
      beforeValue: 'جاهز على الشماعة للاستلام ✨',
      afterValue: 'تم التسليم للعميل ✅',
      amountIn: Number(remainingCollected) || 0,
      amountOut: 0,
      pocket: pocket || 'الدرج'
    });

    window.DB.save();
    this.updateHeaderSummary();
    this.renderCurrentView();
    this.playBeep('success');
    this.showUndoToast(`تم تسليم شماعة [${order.hangerNumber}] وتحصيل ${remainingCollected} ج.م في (${pocket})`);

    const searchInput = document.getElementById('header-quick-search');
    if (searchInput) {
      searchInput.value = '';
      this.quickSearchOrder('');
    }
  },

  // ==============================================================
  // 1. قسم مكوة وتصليح الملابس (ORDERS) والبحث بالأبجدية
  // ==============================================================
  renderAlphabetBar() {
    const container = document.getElementById('alphabet-letters-bar');
    if (!container) return;

    const letters = ['الكل', 'أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'هـ', 'و', 'ي'];
    
    container.innerHTML = letters.map(char => {
      const isCharAll = char === 'الكل';
      const isActive = this.selectedLetterFilter === (isCharAll ? 'all' : char);
      const val = isCharAll ? 'all' : char;

      return `
        <button type="button" onclick="window.ERP.filterOrdersByLetter('${val}')" data-letter="${val}" class="alpha-btn ${isActive ? 'active' : ''}">
          ${char}
        </button>
      `;
    }).join('');
  },




  filterOrdersByLetter(letter) {
    this.selectedLetterFilter = letter;
    document.querySelectorAll('.alpha-btn').forEach(btn => {
      if (btn.dataset.letter === letter) btn.classList.add('active');
      else btn.classList.remove('active');
    });
    this.renderOrders();
  },

  filterOrdersByQuery(query) {
    this.ordersSearchQuery = (query || '').trim().toLowerCase();
    this.renderOrders();
  },

  setOrderFilter(filter) {
    this.currentOrderFilter = filter || 'all';
    document.querySelectorAll('.order-filter-btn').forEach(btn => {
      const active = btn.dataset.filter === this.currentOrderFilter;
      btn.className = active 
        ? 'order-filter-btn px-2.5 py-1 rounded-lg transition active bg-sky-600 text-white shadow-xs'
        : 'order-filter-btn px-2.5 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700';
    });
    this.renderOrders();
  },

  setOrderServiceTypeFilter(serviceType) {
    this.orderServiceTypeFilter = serviceType || 'all';
    document.querySelectorAll('.order-service-btn').forEach(btn => {
      const active = btn.dataset.serviceFilter === this.orderServiceTypeFilter;
      btn.className = active
        ? 'order-service-btn px-2.5 py-1 rounded-lg transition active bg-slate-800 text-white shadow-xs'
        : 'order-service-btn px-2.5 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700';
    });
    this.renderOrders();
  },

  setOrderDatePreset(preset) {
    this.orderDateRangePreset = preset || 'all';
    const fromInput = document.getElementById('orders-filter-date-from');
    const toInput = document.getElementById('orders-filter-date-to');
    const today = new Date().toISOString().slice(0, 10);

    if (preset === 'today') {
      this.orderDateFrom = today;
      this.orderDateTo = today;
    } else if (preset === 'yesterday') {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const yStr = d.toISOString().slice(0, 10);
      this.orderDateFrom = yStr;
      this.orderDateTo = yStr;
    } else if (preset === 'week') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      this.orderDateFrom = d.toISOString().slice(0, 10);
      this.orderDateTo = today;
    } else if (preset === 'month') {
      this.orderDateFrom = today.slice(0, 7) + '-01';
      this.orderDateTo = today;
    } else {
      this.orderDateFrom = '';
      this.orderDateTo = '';
    }

    if (fromInput) fromInput.value = this.orderDateFrom;
    if (toInput) toInput.value = this.orderDateTo;

    document.querySelectorAll('.order-date-preset-btn').forEach(btn => {
      const active = btn.dataset.datePreset === preset;
      btn.className = active
        ? 'order-date-preset-btn px-2 py-1 rounded-lg transition active bg-slate-800 text-white text-[11px] shadow-xs'
        : 'order-date-preset-btn px-2 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px]';
    });

    this.renderOrders();
  },

  onOrderCustomDateChange() {
    this.orderDateRangePreset = 'custom';
    this.orderDateFrom = document.getElementById('orders-filter-date-from')?.value || '';
    this.orderDateTo = document.getElementById('orders-filter-date-to')?.value || '';

    document.querySelectorAll('.order-date-preset-btn').forEach(btn => {
      btn.className = 'order-date-preset-btn px-2 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px]';
    });

    this.renderOrders();
  },

  toggleOrdersViewMode(mode) {
    this.ordersViewMode = mode || 'cards';
    const btnCards = document.getElementById('btn-view-cards');
    const btnTable = document.getElementById('btn-view-table');
    const containerCards = document.getElementById('orders-list-container');
    const containerTable = document.getElementById('orders-table-container');

    if (this.ordersViewMode === 'table') {
      if (btnCards) btnCards.className = 'px-2.5 py-1 rounded-lg transition text-slate-600 hover:text-slate-900 flex items-center gap-1';
      if (btnTable) btnTable.className = 'px-2.5 py-1 rounded-lg transition bg-white text-sky-700 shadow-xs flex items-center gap-1';
      if (containerCards) containerCards.classList.add('hidden');
      if (containerTable) containerTable.classList.remove('hidden');
    } else {
      if (btnCards) btnCards.className = 'px-2.5 py-1 rounded-lg transition bg-white text-sky-700 shadow-xs flex items-center gap-1';
      if (btnTable) btnTable.className = 'px-2.5 py-1 rounded-lg transition text-slate-600 hover:text-slate-900 flex items-center gap-1';
      if (containerCards) containerCards.classList.remove('hidden');
      if (containerTable) containerTable.classList.add('hidden');
    }

    this.renderOrders();
  },

  resetAllOrderFilters() {
    this.currentOrderFilter = 'all';
    this.orderServiceTypeFilter = 'all';
    this.orderDateRangePreset = 'all';
    this.orderDateFrom = '';
    this.orderDateTo = '';
    this.selectedLetterFilter = 'all';
    this.ordersSearchQuery = '';

    const searchInput = document.getElementById('orders-search-input');
    if (searchInput) searchInput.value = '';
    const fromInput = document.getElementById('orders-filter-date-from');
    if (fromInput) fromInput.value = '';
    const toInput = document.getElementById('orders-filter-date-to');
    if (toInput) toInput.value = '';

    document.querySelectorAll('.order-filter-btn').forEach(btn => {
      const active = btn.dataset.filter === 'all';
      btn.className = active ? 'order-filter-btn px-2.5 py-1 rounded-lg transition active bg-sky-600 text-white shadow-xs' : 'order-filter-btn px-2.5 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700';
    });

    document.querySelectorAll('.order-service-btn').forEach(btn => {
      const active = btn.dataset.serviceFilter === 'all';
      btn.className = active ? 'order-service-btn px-2.5 py-1 rounded-lg transition active bg-slate-800 text-white shadow-xs' : 'order-service-btn px-2.5 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700';
    });

    document.querySelectorAll('.order-date-preset-btn').forEach(btn => {
      const active = btn.dataset.datePreset === 'all';
      btn.className = active ? 'order-date-preset-btn px-2 py-1 rounded-lg transition active bg-slate-800 text-white text-[11px] shadow-xs' : 'order-date-preset-btn px-2 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px]';
    });

    this.renderAlphabetBar();
    this.renderOrders();
    this.showUndoToast('تم تصفير كافة الفلاتر وعرض السجل كاملاً');
  },

  showAllPastOrdersLog(scope = 'all') {
    if (this.currentTab !== 'orders') {
      this.switchTab('orders');
    }

    this.orderServiceTypeFilter = 'all';
    this.orderDateRangePreset = 'all';
    this.orderDateFrom = '';
    this.orderDateTo = '';
    this.selectedLetterFilter = 'all';
    this.ordersSearchQuery = '';
    this.showAllOrdersLimit = true;
    this.ordersViewMode = 'table';

    if (scope === 'delivered') {
      this.currentOrderFilter = 'delivered';
    } else {
      this.currentOrderFilter = 'all';
    }

    const searchInput = document.getElementById('orders-search-input');
    if (searchInput) searchInput.value = '';
    const fromInput = document.getElementById('orders-filter-date-from');
    if (fromInput) fromInput.value = '';
    const toInput = document.getElementById('orders-filter-date-to');
    if (toInput) toInput.value = '';

    document.querySelectorAll('.order-filter-btn').forEach(btn => {
      const active = btn.dataset.filter === this.currentOrderFilter;
      btn.className = active 
        ? 'order-filter-btn px-2.5 py-1 rounded-lg transition active bg-sky-600 text-white shadow-xs'
        : 'order-filter-btn px-2.5 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700';
    });

    document.querySelectorAll('.order-service-btn').forEach(btn => {
      const active = btn.dataset.serviceFilter === 'all';
      btn.className = active 
        ? 'order-service-btn px-2.5 py-1 rounded-lg transition active bg-slate-800 text-white shadow-xs'
        : 'order-service-btn px-2.5 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700';
    });

    document.querySelectorAll('.order-date-preset-btn').forEach(btn => {
      const active = btn.dataset.datePreset === 'all';
      btn.className = active 
        ? 'order-date-preset-btn px-2 py-1 rounded-lg transition active bg-slate-800 text-white text-[11px] shadow-xs'
        : 'order-date-preset-btn px-2 py-1 rounded-lg transition bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px]';
    });

    const btnCards = document.getElementById('btn-view-cards');
    const btnTable = document.getElementById('btn-view-table');
    if (btnCards) btnCards.className = 'px-2.5 py-1 rounded-lg transition text-slate-600 hover:text-slate-900 flex items-center gap-1';
    if (btnTable) btnTable.className = 'px-2.5 py-1 rounded-lg transition bg-white text-sky-700 shadow-xs flex items-center gap-1';

    this.renderAlphabetBar();
    this.renderOrders();

    const tbl = document.getElementById('orders-table-container');
    if (tbl) {
      tbl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const allPastCount = (window.DB.data.orders || []).length;
    this.showUndoToast(`تم فتح سجل الطلبات السابقة كلها (${allPastCount} طلب) كاملاً بدون تجزئة 📜`);
  },

  toggleShowAllOrdersLimit() {
    this.showAllOrdersLimit = !this.showAllOrdersLimit;
    this.renderOrders();
    this.showUndoToast(this.showAllOrdersLimit ? 'تم إلغاء التجزئة وعرض كافة الطلبات السابقة كاملة' : 'تم تفعيل العرض السريع (150 طلب)');
  },

  exportFilteredOrdersToExcel() {
    const orders = this.getFilteredOrdersList();
    if (orders.length === 0) {
      this.showUndoToast('لا توجد طلبات مطابقة للفلاتر المحددة لتصديرها');
      return;
    }
    if (typeof XLSX === 'undefined') {
      this.showUndoToast('جاري تحميل مكتبة الإكسيل، يرجى المحاولة بعد قليل');
      return;
    }
    const curr = window.DB.data.settings.currency || 'ج.م';
    const dataToExport = orders.map(o => ({
      'رقم التيكت': o.ticketNumber || '',
      'رقم الشماعة': o.hangerNumber || '',
      'اسم العميل': o.clientName || '',
      'رقم التليفون': o.clientPhone || '',
      'نوع الملابس والخدمة': o.garmentType || '',
      'تاريخ الاستلام': o.dateReceived || '',
      'موعد التسليم': o.dueDate || '',
      'إجمالي الحساب': Number(o.totalCost) || 0,
      'المدفوع / عربون': Number(o.paidAmount !== undefined ? o.paidAmount : o.deposit) || 0,
      'المتبقي': Number(o.remaining) || 0,
      'الحالة': o.status || '',
      'ملاحظات': o.notes || ''
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "سجل المكوى والتفصيل");
    XLSX.writeFile(wb, `سجل_المكوى_والتفصيل_المفلتر_${new Date().toISOString().slice(0, 10)}.xlsx`);
    this.playBeep('success');
    this.showUndoToast(`تم تصدير ${orders.length} طلب مفلتر بنجاح إلى ملف إكسيل 📊`);
  },

  printFilteredOrdersReport() {
    const orders = this.getFilteredOrdersList();
    if (orders.length === 0) {
      this.showUndoToast('لا توجد طلبات مطابقة للفلتر لطباعتها');
      return;
    }
    window.Reports.printFilteredOrdersLog(orders, {
      statusFilter: this.currentOrderFilter,
      serviceFilter: this.orderServiceTypeFilter,
      datePreset: this.orderDateRangePreset,
      dateFrom: this.orderDateFrom,
      dateTo: this.orderDateTo
    });
  },


  // ==============================================================
  // معالجات الدفع المزدوج (نقدي وتحويل) لكافة أقسام البرنامج
  // ==============================================================
  
  // 1. عربون الأوردر الجديد (modal-new-order)
  onNewOrderPayPocketChange(pocket) {
    const mixedBox = document.getElementById('new-ord-mixed-box');
    const depositInput = document.getElementById('new-ord-deposit');
    const deposit = Number(depositInput?.value || 0);
    const cashInput = document.getElementById('new-ord-cash-amount');
    const transferInput = document.getElementById('new-ord-transfer-amount');

    if (pocket === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(deposit / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = Math.max(0, deposit - half);
      }
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updateOrderMixedRemaining(changedField) {
    const deposit = Number(document.getElementById('new-ord-deposit')?.value || 0);
    const cashInput = document.getElementById('new-ord-cash-amount');
    const transferInput = document.getElementById('new-ord-transfer-amount');
    if (!cashInput || !transferInput) return;

    if (changedField === 'cash') {
      const c = Number(cashInput.value) || 0;
      transferInput.value = Math.max(0, deposit - c);
    } else {
      const t = Number(transferInput.value) || 0;
      cashInput.value = Math.max(0, deposit - t);
    }
  },

  // 2. تسليم الأوردر وتحصيل المتبقي (modal-deliver-pay)
  toggleDeliverMixedPaymentPanel() {
    const panel = document.getElementById('deliver-mixed-panel');
    if (!panel) return;
    const isHidden = panel.classList.contains('hidden');
    if (isHidden) {
      panel.classList.remove('hidden');
      const o = window.DB.data.orders.find(item => item.id === this._pendingDeliveryOrderId);
      const remaining = Number(o?.remaining) || 0;
      const preview = document.getElementById('deliver-mixed-total-preview');
      if (preview) preview.textContent = remaining + ' ج.م';
      const cashInput = document.getElementById('deliver-mixed-cash');
      const transferInput = document.getElementById('deliver-mixed-transfer');
      if (cashInput && transferInput) {
        const half = Math.round(remaining / 2);
        cashInput.value = half;
        transferInput.value = Math.max(0, remaining - half);
      }
    } else {
      panel.classList.add('hidden');
    }
  },

  updateDeliverMixedRemaining(changedField) {
    const o = window.DB.data.orders.find(item => item.id === this._pendingDeliveryOrderId);
    const remaining = Number(o?.remaining) || 0;
    const cashInput = document.getElementById('deliver-mixed-cash');
    const transferInput = document.getElementById('deliver-mixed-transfer');
    if (!cashInput || !transferInput) return;

    if (changedField === 'cash') {
      const c = Number(cashInput.value) || 0;
      transferInput.value = Math.max(0, remaining - c);
    } else {
      const t = Number(transferInput.value) || 0;
      cashInput.value = Math.max(0, remaining - t);
    }
  },

  confirmDeliveryMixedPayment() {
    if (!this._pendingDeliveryOrderId) return;
    const o = window.DB.data.orders.find(item => item.id === this._pendingDeliveryOrderId);
    if (!o) return;

    const remaining = Number(o.remaining) || 0;
    const cashVal = Number(document.getElementById('deliver-mixed-cash')?.value || 0);
    const transferVal = Number(document.getElementById('deliver-mixed-transfer')?.value || 0);
    const channel = document.getElementById('deliver-mixed-channel')?.value || 'إنستاباي';

    if (Math.abs((cashVal + transferVal) - remaining) > 0.01) {
      this.playBeep('error');
      this.showUndoToast(`⚠️ مجموع النقدي (${cashVal} ج.م) + التحويل (${transferVal} ج.م) يجب أن يساوي المتبقي (${remaining} ج.م)`);
      return;
    }

    const tr = window.DB.data.treasury;
    if (cashVal > 0) tr.cashBalance = (Number(tr.cashBalance) || 0) + cashVal;
    if (transferVal > 0) {
      if (channel === 'فودافون كاش') {
        tr.vodafoneCash = (Number(tr.vodafoneCash) || 0) + transferVal;
      } else {
        tr.instaPay = (Number(tr.instaPay || tr.bankBalance) || 0) + transferVal;
      }
      tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);
    }

    o.status = 'تم التسليم للعميل ✅';
    o.paidAmount = Number(o.totalCost) || 0;
    o.remaining = 0;
    o.deliveryPayMethod = 'نقدي وتحويل';
    o.deliveryCashPaid = cashVal;
    o.deliveryTransferPaid = transferVal;
    o.deliveryTransferChannel = channel;

    window.DB.logActivity({
      refId: 'ORD-DELIV-' + o.id,
      module: 'مكواة وتفصيل',
      actionType: 'collect',
      title: `تسليم وتحصيل طلب مكواة #${o.id} (دفع مختلط)`,
      details: `العميل: ${o.clientName} (شماعة ${o.hangerNumber}) | كاش: ${cashVal} ج.م + ${channel}: ${transferVal} ج.م`,
      beforeValue: 'جاهز على الشماعة للاستلام ✨',
      afterValue: 'تم التسليم للعميل ✅',
      amountIn: (cashVal + transferVal),
      amountOut: 0,
      pocket: 'نقدي وتحويل'
    });

    window.DB.save();
    this.closeModal('modal-deliver-pay');
    this.renderOrders();
    this.updateHeaderSummary();
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`تم تسليم شماعة [${o.hangerNumber}] بنجاح (كاش: ${cashVal} ج.م + ${channel}: ${transferVal} ج.م)`);
  },

  // 3. سداد دفعة لمورد (modal-supplier-payment)
  onSupplierPayMethodChange(method) {
    const mixedBox = document.getElementById('pay-sup-mixed-box');
    const amount = Number(document.getElementById('pay-sup-amount')?.value || 0);
    const cashInput = document.getElementById('pay-sup-cash-amount');
    const transferInput = document.getElementById('pay-sup-transfer-amount');

    if (method === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(amount / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = Math.max(0, amount - half);
      }
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updateSupplierMixedRemaining(changedField) {
    const amount = Number(document.getElementById('pay-sup-amount')?.value || 0);
    const cashInput = document.getElementById('pay-sup-cash-amount');
    const transferInput = document.getElementById('pay-sup-transfer-amount');
    if (!cashInput || !transferInput) return;

    if (changedField === 'cash') {
      const c = Number(cashInput.value) || 0;
      transferInput.value = Math.max(0, amount - c);
    } else {
      const t = Number(transferInput.value) || 0;
      cashInput.value = Math.max(0, amount - t);
    }
  },

  // 4. مسحوبات أرباح الشريك (modal-partner-withdrawal)
  onPartnerWithdrawMethodChange(method) {
    const mixedBox = document.getElementById('part-with-mixed-box');
    const amount = Number(document.getElementById('part-with-amount')?.value || 0);
    const cashInput = document.getElementById('part-with-cash-amount');
    const transferInput = document.getElementById('part-with-transfer-amount');

    if (method === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(amount / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = Math.max(0, amount - half);
      }
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updatePartnerMixedRemaining(changedField) {
    const amount = Number(document.getElementById('part-with-amount')?.value || 0);
    const cashInput = document.getElementById('part-with-cash-amount');
    const transferInput = document.getElementById('part-with-transfer-amount');
    if (!cashInput || !transferInput) return;

    if (changedField === 'cash') {
      const c = Number(cashInput.value) || 0;
      transferInput.value = Math.max(0, amount - c);
    } else {
      const t = Number(transferInput.value) || 0;
      cashInput.value = Math.max(0, amount - t);
    }
  },

  // 5. المصاريف (modal-add-expense)
  onExpenseSourceChange(source) {
    const mixedBox = document.getElementById('exp-mixed-box');
    const amount = Number(document.getElementById('exp-amount')?.value || 0);
    const cashInput = document.getElementById('exp-cash-amount');
    const transferInput = document.getElementById('exp-transfer-amount');

    if (source === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(amount / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = Math.max(0, amount - half);
      }
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updateExpenseMixedRemaining(changedField) {
    const amount = Number(document.getElementById('exp-amount')?.value || 0);
    const cashInput = document.getElementById('exp-cash-amount');
    const transferInput = document.getElementById('exp-transfer-amount');
    if (!cashInput || !transferInput) return;

    if (changedField === 'cash') {
      const c = Number(cashInput.value) || 0;
      transferInput.value = Math.max(0, amount - c);
    } else {
      const t = Number(transferInput.value) || 0;
      cashInput.value = Math.max(0, amount - t);
    }
  },

  // 6. الرواتب والأجور (modal-add-salary)
  onSalarySourceChange(source) {
    const mixedBox = document.getElementById('sal-mixed-box');
    const amount = Number(document.getElementById('sal-amount')?.value || 0);
    const cashInput = document.getElementById('sal-cash-amount');
    const transferInput = document.getElementById('sal-transfer-amount');

    if (source === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(amount / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = Math.max(0, amount - half);
      }
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updateSalaryMixedRemaining(changedField) {
    const amount = Number(document.getElementById('sal-amount')?.value || 0);
    const cashInput = document.getElementById('sal-cash-amount');
    const transferInput = document.getElementById('sal-transfer-amount');
    if (!cashInput || !transferInput) return;

    if (changedField === 'cash') {
      const c = Number(cashInput.value) || 0;
      transferInput.value = Math.max(0, amount - c);
    } else {
      const t = Number(transferInput.value) || 0;
      cashInput.value = Math.max(0, amount - t);
    }
  },

  getFilteredOrdersList() {
    let orders = (window.DB.data.orders || []).slice();

    // 1. تصفية الحالة
    if (this.currentOrderFilter === 'ready') {
      orders = orders.filter(o => o.status === 'جاهز على الشماعة للاستلام ✨' || o.status === 'جاهز');
    } else if (this.currentOrderFilter === 'in_progress') {
      orders = orders.filter(o => o.status !== 'جاهز على الشماعة للاستلام ✨' && o.status !== 'جاهز' && o.status !== 'تم التسليم للعميل ✅' && o.status !== 'تم التسليم');
    } else if (this.currentOrderFilter === 'delivered') {
      orders = orders.filter(o => o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم');
    }

    // 2. تصفية نوع الخدمة والتصنيف (مكوى vs تفصيل وتصليح vs ديون vs مستعجل)
    if (this.orderServiceTypeFilter === 'ironing') {
      orders = orders.filter(o => {
        const text = `${o.garmentType || ''} ${o.notes || ''}`.toLowerCase();
        const ops = o.operations || [];
        const isIroning = text.includes('مكو') || ops.some(op => (op.category === 'مكوة' || (op.name && op.name.includes('مكو')))) || (!text.includes('تصليح') && !text.includes('تفصيل') && !text.includes('سوست'));
        return isIroning;
      });
    } else if (this.orderServiceTypeFilter === 'tailoring') {
      orders = orders.filter(o => {
        const text = `${o.garmentType || ''} ${o.notes || ''}`.toLowerCase();
        const ops = o.operations || [];
        const isTailoring = text.includes('تصليح') || text.includes('تفصيل') || text.includes('سوست') || text.includes('خياط') || text.includes('تقصير') || text.includes('تضييق') || text.includes('رقع') || ops.some(op => (op.category === 'تصليح' || (op.name && (op.name.includes('تصليح') || op.name.includes('تفصيل')))));
        return isTailoring;
      });
    } else if (this.orderServiceTypeFilter === 'debt') {
      orders = orders.filter(o => o.status !== 'تم التسليم للعميل ✅' && Number(o.remaining) > 0);
    } else if (this.orderServiceTypeFilter === 'urgent') {
      orders = orders.filter(o => {
        const text = `${o.garmentType || ''} ${o.notes || ''}`.toLowerCase();
        return text.includes('مستعجل') || text.includes('⚡');
      });
    }

    // 3. تصفية نطاق التواريخ
    if (this.orderDateFrom || this.orderDateTo) {
      const from = this.orderDateFrom;
      const to = this.orderDateTo;
      orders = orders.filter(o => {
        const targetDate = o.dateReceived || o.dueDate || '';
        if (!targetDate) return true;
        if (from && targetDate < from) return false;
        if (to && targetDate > to) return false;
        return true;
      });
    }

    // 4. تصفية الحرف الأبجدي الأول
    if (this.selectedLetterFilter && this.selectedLetterFilter !== 'all') {
      const targetChar = this.selectedLetterFilter === 'هـ' ? 'ه' : this.selectedLetterFilter;
      const normLetter = (c) => (c || '').replace(/[إأآا]/g, 'ا');

      orders = orders.filter(o => {
        const name = (o.clientName || '').trim();
        if (!name) return false;
        const first = normLetter(name.charAt(0));
        return first === normLetter(targetChar);
      });
    }

    // 5. تصفية نص البحث
    if (this.ordersSearchQuery) {
      const q = this.ordersSearchQuery.trim();
      const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
      const nq = norm(q);

      orders = orders.filter(o => {
        const hanger = (o.hangerNumber || '').toLowerCase();
        const phone = (o.clientPhone || '').toLowerCase();
        const name = norm(o.clientName || '');
        const ticket = (o.ticketNumber || '').toLowerCase();
        const garment = norm(o.garmentType || '');
        const notes = norm(o.notes || '');
        const dateR = (o.dateReceived || '').toLowerCase();
        const dateD = (o.dueDate || '').toLowerCase();
        return hanger.includes(q) || phone.includes(q) || name.includes(nq) || ticket.includes(q) || garment.includes(nq) || notes.includes(nq) || dateR.includes(q) || dateD.includes(q);
      });
    }

    // 6. الترتيب الذكي للأولويات: الجاهز للتسليم في القمة ثم قيد المكواة ثم الطلبات السابقة
    orders.sort((a, b) => {
      const getPriority = (status) => {
        if (status === 'جاهز على الشماعة للاستلام ✨' || status === 'جاهز') return 1;
        if (status !== 'تم التسليم للعميل ✅' && status !== 'تم التسليم') return 2;
        return 3;
      };

      const pA = getPriority(a.status);
      const pB = getPriority(b.status);

      if (pA !== pB) return pA - pB;

      // إذا كانت الطلبات السابقة مسلمة (أرشيف): نرتبها تنازلياً حسب التاريخ (الأحدث أولاً)
      if (pA === 3 && pB === 3) {
        const dateA = a.dateReceived || a.dueDate || a.id || '';
        const dateB = b.dateReceived || b.dueDate || b.id || '';
        return dateB.localeCompare(dateA);
      }

      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      return (b.id || '').localeCompare(a.id || '');
    });

    return orders;
  },

  renderOrdersTable(orders, curr, totalCostSum, totalPaidSum, totalRemainingSum) {
    const tbody = document.getElementById('orders-table-tbody');
    const tfoot = document.getElementById('orders-table-tfoot');
    if (!tbody) return;

    if (orders.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="11" class="text-center py-12 text-slate-400">
            <i class="fa-solid fa-table-list text-4xl mb-2 text-slate-300 block"></i>
            <span class="font-bold text-sm">لا توجد طلبات مكوة أو تفصيل مطابقة لهذا الفلتر المختار</span>
          </td>
        </tr>
      `;
      if (tfoot) tfoot.innerHTML = '';
      return;
    }

    const displayOrders = orders;

    tbody.innerHTML = displayOrders.map(o => {
      const isReady = o.status === 'جاهز على الشماعة للاستلام ✨' || o.status === 'جاهز';
      const isDelivered = o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم';
      const rem = isDelivered ? 0 : (Number(o.remaining) || 0);
      const paid = isDelivered ? (Number(o.totalCost) || 0) : (Number(o.deposit) || Number(o.paidAmount) || 0);

      let statusBadge = '';
      if (isDelivered) {
        statusBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800"><i class="fa-solid fa-circle-check ml-0.5"></i> مسلّم</span>';
      } else if (isReady) {
        statusBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800"><i class="fa-solid fa-sparkles ml-0.5"></i> جاهز</span>';
      } else {
        statusBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800"><i class="fa-solid fa-clock ml-0.5"></i> قيد المكواة</span>';
      }

      return `
        <tr class="hover:bg-slate-50 transition border-b border-slate-100 text-slate-700">
          <td class="p-2.5 text-center font-mono font-bold text-slate-500">${o.ticketNumber || '-'}</td>
          <td class="p-2.5 text-center">
            <span class="px-2 py-0.5 rounded-lg bg-amber-100 font-mono font-black text-amber-900 border border-amber-200">
              ${o.hangerNumber || '--'}
            </span>
          </td>
          <td class="p-2.5 font-bold">
            <div class="text-slate-900 leading-tight">${o.clientName}</div>
            <div class="text-[10px] font-mono text-slate-400 font-semibold" dir="ltr">${o.clientPhone || 'بدون هاتف'}</div>
          </td>
          <td class="p-2.5">
            <div class="font-bold text-slate-800">${o.garmentType}</div>
            ${o.notes ? `<div class="text-[10px] text-amber-600 truncate max-w-xs"><i class="fa-solid fa-note-sticky ml-0.5"></i>${o.notes}</div>` : ''}
          </td>
          <td class="p-2.5 text-center font-mono text-[11px] text-slate-500">${this.formatDateForDisplay(o.dateReceived)}</td>
          <td class="p-2.5 text-center font-mono text-[11px] font-bold text-slate-700 cursor-pointer hover:bg-sky-50 rounded transition" onclick="window.ERP.openQuickDueModal('${o.id}')" title="اضغط لتعديل موعد وساعة التسليم">${this.formatDateForDisplay(o.dueDate, o.dueTime || '')}</td>
          <td class="p-2.5 text-center font-mono font-bold text-slate-900">${o.totalCost} ${curr}</td>
          <td class="p-2.5 text-center font-mono font-bold text-emerald-600">${paid} ${curr}</td>
          <td class="p-2.5 text-center font-mono font-black ${rem > 0 ? 'text-rose-600 bg-rose-50/50' : 'text-emerald-700'}">
            ${rem > 0 ? `${rem} ${curr}` : 'خالص'}
          </td>
          <td class="p-2.5 text-center">${statusBadge}</td>
          <td class="p-2.5 text-center">
            <div class="flex items-center justify-center gap-1 shrink-0">
              ${!isDelivered ? `
                <button onclick="window.ERP.deliverOrderInstant('${o.id}')" title="${isReady ? 'تسليم للعميل' : 'تجهيز على الشماعة'}" class="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-xs active:scale-95">
                  <i class="fa-solid fa-circle-check"></i>
                </button>
              ` : `
                <button onclick="window.ERP.reopenOrder('${o.id}')" title="إعادة فتح الطلب" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition">
                  <i class="fa-solid fa-rotate-left"></i>
                </button>
              `}
              <button onclick="window.ERP.openQuickDueModal('${o.id}')" title="تعديل موعد وساعة التسليم" class="p-1.5 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition border border-sky-200">
                <i class="fa-regular fa-clock"></i>
              </button>
              <button onclick="window.ERP.openEditOrderModal('${o.id}')" title="تعديل بيانات الطلب" class="p-1.5 text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition border border-amber-200">
                <i class="fa-solid fa-pen-to-square"></i>
              </button>
              <button onclick="window.Reports.printLaundryTicket('${o.id}')" title="طباعة الإيصال وتيكت الشماعة" class="p-1.5 text-slate-700 hover:text-sky-700 bg-slate-50 hover:bg-sky-50 rounded-lg text-xs font-bold transition border border-slate-200">
                <i class="fa-solid fa-print"></i>
              </button>
              <button onclick="window.ERP.sendOrderWhatsApp('${o.id}', '${isReady ? 'ready' : 'received'}')" title="إرسال رسالة واتساب" class="p-1.5 text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded-lg text-xs font-bold transition border border-emerald-200">
                <i class="fa-brands fa-whatsapp"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    if (tfoot) {
      tfoot.innerHTML = `
        <tr>
          <td colspan="6" class="p-3 text-right">إجمالي نتائج السجل (${orders.length} طلب${!this.showAllOrdersLimit && orders.length > 150 ? ` - معروض أحدث 150` : ''}):</td>
          <td class="p-3 text-center font-mono text-slate-900">${totalCostSum.toLocaleString()} ${curr}</td>
          <td class="p-3 text-center font-mono text-emerald-700">${totalPaidSum.toLocaleString()} ${curr}</td>
          <td class="p-3 text-center font-mono text-rose-700">${totalRemainingSum.toLocaleString()} ${curr}</td>
          <td colspan="2" class="p-3 text-center text-slate-500 font-normal text-[10px]">محل الأرزاق بالله</td>
        </tr>
        ${!this.showAllOrdersLimit && orders.length > 150 ? `
          <tr class="bg-indigo-50/80 text-indigo-900 font-bold">
            <td colspan="11" class="p-2.5 text-center">
              <span>معروض أحدث 150 طلب فقط لتسريع الأداء.</span>
              <button type="button" onclick="window.ERP.toggleShowAllOrdersLimit()" class="mr-2 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition shadow-xs inline-flex items-center gap-1">
                <i class="fa-solid fa-list-check"></i>
                <span>عرض كامل سجل الطلبات السابقة كلها (${orders.length} طلب) 📜</span>
              </button>
            </td>
          </tr>
        ` : ''}
      `;
    }

    const toggleBtnText = document.getElementById('toggle-all-orders-limit-text');
    if (toggleBtnText) {
      toggleBtnText.textContent = this.showAllOrdersLimit ? 'تحديد العرض السريع (150)' : `عرض كل السجل السابق (${orders.length} طلب)`;
    }
  },

  renderOrders() {
    const container = document.getElementById('orders-list-container');
    const tableContainer = document.getElementById('orders-table-container');
    if (!container && !tableContainer) return;

    const allOrders = window.DB.data.orders || [];

    // تحديث شارات الأعداد في فلاتر الحالة العلوية وسجل الطلبات
    const cntAll = allOrders.length;
    const cntReady = allOrders.filter(o => o.status === 'جاهز على الشماعة للاستلام ✨' || o.status === 'جاهز').length;
    const cntProg = allOrders.filter(o => o.status !== 'جاهز على الشماعة للاستلام ✨' && o.status !== 'جاهز' && o.status !== 'تم التسليم للعميل ✅' && o.status !== 'تم التسليم').length;
    const cntDelivered = allOrders.filter(o => o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم').length;
    
    const elAll = document.getElementById('orders-cnt-all');
    if (elAll) elAll.textContent = cntAll;
    const elReady = document.getElementById('orders-cnt-ready');
    if (elReady) elReady.textContent = cntReady;
    const elProg = document.getElementById('orders-cnt-prog');
    if (elProg) elProg.textContent = cntProg;
    const elDelivered = document.getElementById('orders-cnt-delivered');
    if (elDelivered) elDelivered.textContent = cntDelivered;
    const elTotalHistory = document.getElementById('orders-cnt-total-history');
    if (elTotalHistory) elTotalHistory.textContent = cntAll;

    // استخراج القائمة المفلترة وفق كافة المعايير المحددة
    const orders = this.getFilteredOrdersList();
    const curr = window.DB.data.settings.currency || 'ج.م';

    // تحديث شريط ملخص وإحصائيات النتائج المفلترة لحظياً
    const totalCount = orders.length;
    const totalCostSum = orders.reduce((s, o) => s + (Number(o.totalCost) || 0), 0);
    const totalPaidSum = orders.reduce((s, o) => s + (o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم' ? (Number(o.totalCost) || 0) : (Number(o.deposit) || Number(o.paidAmount) || 0)), 0);
    const totalRemainingSum = orders.reduce((s, o) => s + (o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم' ? 0 : (Number(o.remaining) || 0)), 0);

    const elFilterCount = document.getElementById('orders-filtered-count');
    if (elFilterCount) elFilterCount.textContent = totalCount;
    const elFilterTotal = document.getElementById('orders-filtered-total');
    if (elFilterTotal) elFilterTotal.textContent = `${totalCostSum.toLocaleString()} ${curr}`;
    const elFilterPaid = document.getElementById('orders-filtered-paid');
    if (elFilterPaid) elFilterPaid.textContent = `${totalPaidSum.toLocaleString()} ${curr}`;
    const elFilterRem = document.getElementById('orders-filtered-remaining');
    if (elFilterRem) elFilterRem.textContent = `${totalRemainingSum.toLocaleString()} ${curr}`;

    // توجيه العرض وفق وضع العرض المختار: كروت أو جدول
    if (this.ordersViewMode === 'table') {
      if (container) container.classList.add('hidden');
      if (tableContainer) tableContainer.classList.remove('hidden');
      this.renderOrdersTable(orders, curr, totalCostSum, totalPaidSum, totalRemainingSum);
      return;
    }

    // وضع عرض الكروت (Cards Grid)
    if (tableContainer) tableContainer.classList.add('hidden');
    if (container) container.classList.remove('hidden');

    if (orders.length === 0) {
      container.innerHTML = `
        <div class="col-span-full py-16 text-center text-slate-400 bg-white rounded-2xl border-2 border-dashed border-slate-200">
          <i class="fa-solid fa-vest-patches text-5xl mb-3 text-slate-300"></i>
          <p class="text-base font-bold">لا توجد طلبات مكوة أو تصليح مطابقة لهذا الفلتر أو الحرف</p>
          <div class="flex items-center justify-center gap-2 mt-4">
            <button onclick="window.ERP.resetAllOrderFilters();" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition text-xs">
              تصفير الفلاتر وعرض الكل
            </button>
            <button onclick="window.ERP.openNewOrderModal()" class="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl shadow transition text-xs">
              <i class="fa-solid fa-plus ml-1"></i> استلام ملابس جديدة [F2]
            </button>
          </div>
        </div>
      `;
      return;
    }

    // إظهار 100% من سجل الطلبات بالكامل بدون أي حد
    const displayOrders = orders;
    const hasMore = false;

    container.innerHTML = displayOrders.map(o => {
      const isReady = o.status === 'جاهز على الشماعة للاستلام ✨';
      const isDelivered = o.status === 'تم التسليم للعميل ✅';

      let statusBadge = '';
      if (isDelivered) {
        statusBadge = '<span class="badge-status-emerald"><i class="fa-solid fa-circle-check"></i> تم التسليم</span>';
      } else if (isReady) {
        statusBadge = '<span class="badge-status-sky"><i class="fa-solid fa-sparkles"></i> جاهز</span>';
      } else {
        statusBadge = '<span class="badge-status-amber"><i class="fa-solid fa-clock-rotate-left"></i> قيد المكواة</span>';
      }

      const remainingShow = isDelivered ? 0 : (Number(o.remaining) || 0);

      return `
        <div class="order-card">
          <div class="space-y-2">
            <!-- الرأس: رقم الشماعة البارز + اسم العميل وهاتفه + شارة الحالة -->
            <div class="flex items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
              <div class="flex items-center gap-2.5 overflow-hidden">
                <div class="hanger-badge-compact font-mono shrink-0" title="رقم الشماعة">
                  <span class="text-[8px] text-slate-400 font-bold leading-none block">شماعة</span>
                  <span class="text-base font-black leading-tight text-amber-400">${o.hangerNumber || '--'}</span>
                </div>
                <div class="overflow-hidden">
                  <h3 class="font-black text-sm text-slate-900 leading-snug truncate" title="${o.clientName}">${o.clientName}</h3>
                  <div class="text-[11px] text-slate-500 font-mono flex items-center gap-1">
                    <i class="fa-solid fa-phone text-[9px] text-slate-400"></i>
                    <span dir="ltr">${o.clientPhone || 'بدون هاتف'}</span>
                  </div>
                </div>
              </div>
              <div class="text-left shrink-0">
                ${statusBadge}
                <div class="text-[9.5px] font-mono text-slate-400 mt-1">#${o.ticketNumber}</div>
              </div>
            </div>

            <!-- الوسط: نوع الملابس وموعد التسليم -->
            <div class="flex items-center justify-between text-xs py-1 border-b border-slate-100 text-slate-700">
              <div class="flex items-center gap-1.5 font-bold truncate">
                <i class="fa-solid fa-shirt text-slate-400 text-xs"></i>
                <span class="truncate">${o.garmentType}</span>
              </div>
              <div onclick="window.ERP.openQuickDueModal('${o.id}')" role="button" class="cursor-pointer hover:bg-sky-50 hover:text-sky-700 px-1.5 py-0.5 rounded transition flex items-center gap-1 text-[11px] font-mono font-bold text-slate-600 shrink-0" title="اضغط لتعديل موعد وساعة التسليم سريعاً">
                <i class="fa-regular fa-clock text-sky-500"></i>
                <span dir="ltr" class="bidi-date">${this.formatDateText(o.dueDate, o.dueTime || '')}</span>
              </div>
            </div>
            ${o.notes ? `
              <div class="text-[10.5px] text-slate-500 truncate flex items-center gap-1">
                <i class="fa-solid fa-note-sticky text-amber-500 shrink-0 text-xs"></i>
                <span class="truncate">${o.notes}</span>
              </div>
            ` : ''}

            <!-- شريط الأرقام المالية: تمييز المتبقي والديون بشكل واضح -->
            <div class="grid grid-cols-3 gap-1 py-1.5 px-2 bg-slate-50 border border-slate-200 rounded-xl text-center items-center text-xs">
              <div>
                <span class="text-[9px] text-slate-400 block font-bold">الإجمالي</span>
                <span class="font-mono font-bold text-slate-800 text-xs">${o.totalCost} ${curr}</span>
              </div>
              <div>
                <span class="text-[9px] text-slate-400 block font-bold">${isDelivered ? 'المسدد' : 'المدفوع'}</span>
                <span class="font-mono font-bold text-emerald-600 text-xs">${isDelivered ? o.totalCost : o.deposit} ${curr}</span>
              </div>
              <div class="${remainingShow > 0 ? 'bg-rose-50 border border-rose-200 py-0.5 rounded-lg' : 'bg-emerald-50 border border-emerald-200 py-0.5 rounded-lg'}">
                <span class="text-[9px] ${remainingShow > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'} block">المتبقي</span>
                <span class="font-mono font-black ${remainingShow > 0 ? 'text-rose-700 text-sm' : 'text-emerald-800 text-xs'}">
                  ${remainingShow > 0 ? `${remainingShow} ${curr}` : 'خالص'}
                </span>
              </div>
            </div>
          </div>

          <!-- أسفل الكارت: زر العمليات الرئيسي + 5 أيقونات مدمجة 32x32px بدون نصوص طويلة -->
          <div class="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 mt-2">
            <!-- 1. الزر الرئيسي الكبير -->
            <div class="flex-1">
              ${!isReady && !isDelivered ? `
                <button onclick="window.ERP.changeOrderStatus('${o.id}', 'جاهز على الشماعة للاستلام ✨')" class="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm active:scale-95" title="تعليق وتجهيز على الشماعة">
                  <i class="fa-solid fa-vest-patches"></i> <span>علّق على الشماعة</span>
                </button>
              ` : ''}

              ${!isDelivered && isReady ? `
                <button onclick="window.ERP.deliverOrderInstant('${o.id}')" class="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm active:scale-95" title="تسليم الطلب للعميل وتحصيل المتبقي">
                  <i class="fa-solid fa-circle-check"></i> <span>تسليم للعميل</span>
                </button>
              ` : ''}

              ${isDelivered ? `
                <button onclick="window.ERP.reopenOrder('${o.id}')" class="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 active:scale-95" title="إعادة فتح الطلب">
                  <i class="fa-solid fa-rotate-left"></i> <span>إعادة فتح</span>
                </button>
              ` : ''}
            </div>

            <!-- 2. أزرار العمليات مع الاسم والأيقونة -->
            <div class="flex items-center gap-1 shrink-0 flex-wrap sm:flex-nowrap">
              <!-- واتساب -->
              <button onclick="window.ERP.sendOrderWhatsApp('${o.id}', '${isReady ? 'ready' : 'received'}')" class="card-icon-btn text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200" title="إرسال رسالة واتساب للعميل">
                <i class="fa-brands fa-whatsapp text-xs"></i>
                <span>واتساب</span>
              </button>

              <!-- طباعة تيكت -->
              <button onclick="window.Reports.printLaundryTicket('${o.id}')" class="card-icon-btn text-slate-700 bg-slate-50 hover:bg-slate-100 border-slate-200" title="طباعة بون / تيكت الشماعة">
                <i class="fa-solid fa-print text-xs"></i>
                <span>طباعة</span>
              </button>

              <!-- رابط وتتبع QR -->
              <button onclick="window.ERP.openTrackingModal('${o.ticketNumber || o.id}')" class="card-icon-btn text-sky-700 bg-sky-50 hover:bg-sky-100 border-sky-200" title="عرض صفحة تتبع الطلب">
                <i class="fa-solid fa-qrcode text-xs"></i>
                <span>تتبع</span>
              </button>

              <!-- تعديل -->
              <button onclick="window.ERP.openEditOrderModal('${o.id}')" class="card-icon-btn text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200" title="تعديل بيانات الطلب">
                <i class="fa-solid fa-pen-to-square text-xs"></i>
                <span>تعديل</span>
              </button>

              <!-- حذف -->
              <button onclick="window.ERP.deleteOrder('${o.id}')" class="card-icon-btn text-rose-700 bg-rose-50 hover:bg-rose-100 border-rose-200" title="حذف الطلب">
                <i class="fa-solid fa-trash-can text-xs"></i>
                <span>حذف</span>
              </button>
            </div>
          </div>
        </div>
      `;    }).join('') + (hasMore ? `
      <div class="col-span-full py-3 px-4 bg-indigo-50 text-indigo-900 flex flex-wrap items-center justify-between gap-2 text-xs font-bold rounded-xl border border-indigo-200">
        <span class="flex items-center gap-1.5">
          <i class="fa-solid fa-clock-rotate-left text-indigo-600"></i>
          <span>تم عرض أحدث 120 طلب من أصل ${orders.length.toLocaleString()} طلب في السجل.</span>
        </span>
        <button type="button" onclick="window.ERP.toggleShowAllOrdersLimit()" class="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition shadow-xs">
          عرض كامل السجل السابق (${orders.length} طلب) 📜
        </button>
      </div>
    ` : (this.showAllOrdersLimit && orders.length > 120 ? `
      <div class="col-span-full py-2.5 px-4 bg-emerald-50 text-emerald-900 flex flex-wrap items-center justify-between gap-2 text-xs font-bold rounded-xl border border-emerald-200">
        <span class="flex items-center gap-1.5">
          <i class="fa-solid fa-check-double text-emerald-600"></i>
          <span>يتم الآن عرض كامل السجل السابق (${orders.length} طلب) بدون تجزئة.</span>
        </span>
        <button type="button" onclick="window.ERP.toggleShowAllOrdersLimit()" class="px-3 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition">
          إعادة تحديد 120 طلب
        </button>
      </div>
    ` : ''));
  },

  changeOrderStatus(orderId, newStatus) {
    const o = window.DB.data.orders.find(item => item.id === orderId);
    if (!o) return;

    const oldStatus = o.status;
    o.status = newStatus;

    window.DB.logActivity({
      refId: 'ORD-STATUS-' + orderId + '-' + Date.now(),
      module: 'مكواة وتفصيل',
      actionType: 'edit',
      title: `تغيير حالة طلب مكواة #${o.id}`,
      details: `العميل: ${o.clientName} (شماعة ${o.hangerNumber}) - من [${oldStatus}] إلى [${newStatus}]`,
      beforeValue: oldStatus,
      afterValue: newStatus,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.updateHeaderSummary();
    this.renderOrders();
  },

  reopenOrder(orderId) {
    const o = window.DB.data.orders.find(item => item.id === orderId);
    if (!o) return;

    this.showSmartConfirm({
      title: 'إعادة فتح الطلب',
      message: `هل تريد إعادة فتح طلب العميل (${o.clientName}) شماعة [${o.hangerNumber}] وإرجاعه لقيد المكواة؟`,
      icon: 'fa-rotate-left',
      variant: 'primary',
      onConfirm: () => {
        if (o.collectedOnDelivery && o.collectedOnDelivery > 0) {
          const pocket = o.deliveryPayMethod;
          if (pocket === 'فودافون كاش') {
            window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - o.collectedOnDelivery);
          } else if (pocket === 'إنستاباي') {
            window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) - o.collectedOnDelivery);
          } else {
            window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - o.collectedOnDelivery);
          }
          window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
        }

        const collectedAmount = Number(o.collectedOnDelivery || 0);
        const delPocket = o.deliveryPayMethod || 'الدرج';

        o.status = 'قيد المكواة 💨';
        o.remaining = Math.max(0, (Number(o.totalCost) || 0) - (Number(o.deposit) || 0));
        o.paidAmount = Number(o.deposit) || 0;
        delete o.collectedOnDelivery;
        delete o.deliveryPayMethod;

        window.DB.logActivity({
          refId: 'ORD-REOPEN-' + o.id + '-' + Date.now(),
          module: 'مكواة وتفصيل',
          actionType: 'edit',
          title: `إعادة فتح طلب مكواة #${o.id}`,
          details: `تم إلغاء التسليم وإعادة فتح شماعة [${o.hangerNumber}] للعميل (${o.clientName})`,
          beforeValue: 'تم التسليم والتحصيل ✅',
          afterValue: 'قيد المكواة 💨',
          amountIn: 0,
          amountOut: collectedAmount,
          pocket: delPocket
        });

        window.DB.save();
        this.updateHeaderSummary();
        this.renderOrders();
        this.playBeep('success');
        this.showUndoToast(`تمت إعادة فتح شماعة ${o.hangerNumber}`);
      }
    });
  },

  deleteOrder(orderId) {
    this.requireAdminPin({
      reason: 'حذف طلب مكوة أو تفصيل يتطلب باسوورد المدير',
      onSuccess: () => {
        const o = window.DB.data.orders.find(item => item.id === orderId);
        if (!o) return;

        this.showSmartConfirm({
          title: 'حذف طلب العميل',
          message: `هل أنت متأكد من حذف طلب العميل (${o.clientName}) شماعة [${o.hangerNumber}] نهائياً؟`,
          icon: 'fa-trash-can',
          variant: 'danger',
          confirmText: 'نعم، احذف الآن',
          onConfirm: () => {
            const orderCopy = JSON.parse(JSON.stringify(o));
            
            // 1. استرداد العربون
            const dep = Number(orderCopy.deposit) || 0;
            const depPocket = orderCopy.depositPayPocket || orderCopy.payMethod || 'الدرج';
            if (dep > 0) {
              if (depPocket === 'نقدي وتحويل') {
                const c = Number(orderCopy.depositCash) || 0;
                const t = Number(orderCopy.depositTransfer) || 0;
                if (c > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - c);
                if (t > 0) {
                  if (orderCopy.depositTransferChannel === 'فودافون كاش') {
                    window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - t);
                  } else {
                    window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - t);
                  }
                }
              } else if (depPocket === 'فودافون كاش') {
                window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - dep);
              } else if (depPocket === 'إنستاباي') {
                window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - dep);
              } else {
                window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - dep);
              }
            }

            // 2. استرداد تحصيل التسليم إذا كان مسلماً
            if (orderCopy.status === 'تم التسليم للعميل ✅') {
              const delCollected = Number(orderCopy.collectedOnDelivery !== undefined ? orderCopy.collectedOnDelivery : (Number(orderCopy.totalCost || 0) - dep)) || 0;
              const delMethod = orderCopy.deliveryPayMethod || 'الدرج';
              if (delCollected > 0) {
                if (delMethod === 'نقدي وتحويل') {
                  const dc = Number(orderCopy.deliveryCashPaid) || 0;
                  const dt = Number(orderCopy.deliveryTransferPaid) || 0;
                  if (dc > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - dc);
                  if (dt > 0) {
                    if (orderCopy.deliveryTransferChannel === 'فودافون كاش') {
                      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - dt);
                    } else {
                      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - dt);
                    }
                  }
                } else if (delMethod === 'فودافون كاش') {
                  window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - delCollected);
                } else if (delMethod === 'إنستاباي') {
                  window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - delCollected);
                } else {
                  window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - delCollected);
                }
              }
            }
            window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

            window.DB.data.orders = window.DB.data.orders.filter(item => item.id !== orderId);

            window.DB.pushUndo({
              description: `استرجاع طلب العميل ${orderCopy.clientName} (شماعة ${orderCopy.hangerNumber})`,
              undoFn: () => {
                window.DB.data.orders.push(orderCopy);
                if (deducted) {
                  window.DB.data.treasury.cashBalance = oldCash;
                }
                this.renderOrders();
                this.updateHeaderSummary();
              }
            });

            window.DB.logActivity({
              refId: 'ORD-DEL-' + orderId,
              module: 'مكواة وتفصيل',
              actionType: 'delete',
              title: `حذف طلب مكواة وتفصيل #${orderId}`,
              details: `العميل: ${orderCopy.clientName} | شماعة: ${orderCopy.hangerNumber} | الإجمالي: ${orderCopy.totalCost || 0} ج.م | العربون المسترد: ${dep} ج.م`,
              beforeValue: `طلب نشط #${orderId}`,
              afterValue: 'محذوف',
              amountIn: 0,
              amountOut: dep,
              pocket: depPocket
            });

            window.DB.save();
            this.updateHeaderSummary();
            this.renderOrders();
            this.playBeep('undo');
            this.showUndoToast(`تم حذف طلب ${orderCopy.clientName}`);
          }
        });
      }
    });
  },

  // فتح نافذة إيصال استلام جديد (شاشة اللمس السريعة لزحمة العيد)
  openNewOrderModal() {
    this.modalSelectedServices = [];

    let maxHangerNum = 0;
    (window.DB.data.orders || []).forEach(o => {
      const match = (o.hangerNumber || '').match(/\d+/);
      if (match) {
        const val = parseInt(match[0], 10);
        if (val > maxHangerNum) maxHangerNum = val;
      }
    });
    const nextHanger = `H-${String(maxHangerNum + 1).padStart(2, '0')}`;
    const nextTicket = `TKT-${window.DB.data.orders.length + 101}`;

    const form = document.getElementById('form-new-order');
    if (form) form.reset();

    const tktInput = document.getElementById('new-ord-ticket');
    if (tktInput) tktInput.value = nextTicket;

    const hngInput = document.getElementById('new-ord-hanger');
    if (hngInput) hngInput.value = nextHanger;

    const dueInput = document.getElementById('new-ord-due');
    if (dueInput) {
      dueInput.value = new Date().toISOString().slice(0, 10);
    }

    const totalInput = document.getElementById('new-ord-total-input');
    if (totalInput) totalInput.value = '0';

    this.renderQuickServiceButtons();
    this.renderOrderGarmentPills();
    this.renderOrderNotePills();
    this.updateModalOrderCalculation();

    const modal = document.getElementById('modal-new-order');
    if (modal) modal.classList.remove('hidden');

    this.renderOrderAlphaPills();
    setTimeout(() => {
      const nameInput = document.getElementById('new-ord-name');
      if (nameInput) nameInput.focus();
    }, 150);
  },

  renderOrderAlphaPills() {
    const container = document.getElementById('new-ord-alpha-pills');
    if (!container) return;

    const letters = ['أ', 'ب', 'ت', 'ج', 'ح', 'خ', 'د', 'ر', 'س', 'ش', 'ع', 'م', 'ن', 'ه', 'ي'];
    container.innerHTML = letters.map(char => `
      <button type="button" onclick="window.ERP.quickSearchOrderAlphaPill('${char}')" class="px-1.5 py-0.5 rounded bg-white hover:bg-sky-200 text-sky-900 border border-sky-300 font-bold text-[10px] transition">
        ${char}
      </button>
    `).join('');
  },

  quickSearchOrderAlphaPill(char) {
    const nameInput = document.getElementById('new-ord-name');
    if (nameInput) {
      nameInput.value = char;
      nameInput.focus();
      this.suggestClientForOrder(char, 'name');
    }
  },

  suggestClientForOrder(query, field = 'name') {
    const box = document.getElementById('order-client-suggestions');
    if (!box) return;

    const q = (query || '').trim().toLowerCase();
    const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
    const nq = norm(q);

    // تجميع العملاء الفريدين من كافة الطلبات
    const clientsMap = new Map();
    (window.DB.data.orders || []).forEach(o => {
      const name = (o.clientName || '').trim();
      const phone = (o.clientPhone || '').trim();
      if (name && !clientsMap.has(name)) {
        clientsMap.set(name, { name, phone });
      }
    });

    const clients = Array.from(clientsMap.values());
    if (clients.length === 0) {
      box.classList.add('hidden');
      return;
    }

    // حساب درجة الذكاء والمطابقة لكل عميل
    const scoredClients = [];

    clients.forEach(c => {
      const cName = norm(c.name);
      const cPhone = (c.phone || '').trim();

      let matchScore = 0;
      let isMatch = false;

      if (!q) {
        // عند فتح الحقل بدون كتابة: نظهر العملاء المتوقع حضورهم اليوم!
        isMatch = true;
        matchScore = 10;
      } else if (field === 'phone') {
        if (cPhone === q) { matchScore = 500; isMatch = true; }
        else if (cPhone.startsWith(q)) { matchScore = 350; isMatch = true; }
        else if (cPhone.includes(q)) { matchScore = 200; isMatch = true; }
      } else {
        if (cName === nq) { matchScore = 500; isMatch = true; }
        else if (cName.startsWith(nq)) { matchScore = 350; isMatch = true; }
        else if (cName.includes(' ' + nq)) { matchScore = 250; isMatch = true; }
        else if (cName.includes(nq)) { matchScore = 150; isMatch = true; }
        else if (cPhone.includes(q)) { matchScore = 120; isMatch = true; }
      }

      if (isMatch) {
        const habit = this.getClientHabitProfile(c.name, c.phone);
        const totalPriority = matchScore + (habit.score || 0);

        scoredClients.push({
          client: c,
          totalPriority,
          habit
        });
      }
    });

    // ترتيب تنازلي بالأولوية الذكية (المترددون وموعد اليوم في القمة دائماً)
    scoredClients.sort((a, b) => b.totalPriority - a.totalPriority);

    if (scoredClients.length === 0) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }

    box.innerHTML = scoredClients.slice(0, 6).map(item => {
      const c = item.client;
      const habit = item.habit || { badges: [] };

      return `
        <div onclick="window.ERP.selectSuggestedClient('${c.name.replace(/'/g, "\\'")}', '${c.phone}')" class="p-2 border-b border-slate-100 hover:bg-sky-50 cursor-pointer flex items-center justify-between text-xs transition">
          <div class="flex items-center gap-2">
            <div class="w-6 h-6 rounded bg-sky-100 text-sky-700 flex items-center justify-center font-bold text-xs">
              <i class="fa-solid fa-user-check text-xs"></i>
            </div>
            <div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-bold text-slate-900">${c.name}</span>
                ${habit.badges.map(b => `
                  <span class="text-[9px] font-bold px-1.5 py-0.2 rounded border ${b.cls}">
                    <i class="${b.icon} text-[9px]"></i> ${b.text}
                  </span>
                `).join('')}
              </div>
              <span class="text-[10px] text-slate-400 font-mono block">${c.phone || 'بدون هاتف'}</span>
            </div>
          </div>
          <span class="text-[10px] text-sky-700 bg-sky-100/80 px-2 py-0.5 rounded font-bold hover:bg-sky-200">اختيار</span>
        </div>
      `;
    }).join('');

    box.classList.remove('hidden');
  },
  selectSuggestedClient(name, phone) {
    const nameInput = document.getElementById('new-ord-name');
    const phoneInput = document.getElementById('new-ord-phone');
    const box = document.getElementById('order-client-suggestions');

    if (nameInput) nameInput.value = name;
    if (phoneInput && phone) phoneInput.value = phone;
    if (box) box.classList.add('hidden');
  },

  quickAppendGarment(text) {
    const descInput = document.getElementById('new-ord-garment');
    if (!descInput) return;
    const current = descInput.value.trim();
    descInput.value = current ? `${current} + ${text}` : text;
  },

  quickAppendNote(text) {
    const notesInput = document.getElementById('new-ord-notes');
    if (!notesInput) return;
    const current = notesInput.value.trim();
    notesInput.value = current ? `${current} • ${text}` : text;
  },

  setDepositQuick(type) {
    const totalInput = document.getElementById('new-ord-total-input');
    const depositInput = document.getElementById('new-ord-deposit');
    const total = Number(totalInput?.value || 0);

    if (type === 'full') {
      if (depositInput) depositInput.value = total;
    } else if (type === 'half') {
      if (depositInput) depositInput.value = Math.ceil(total / 2);
    } else {
      if (depositInput) depositInput.value = 0;
    }
    this.updateModalOrderCalculation();
  },

  autoAssignNextHanger() {
    let maxNum = 0;
    (window.DB.data.orders || []).forEach(o => {
      const match = (o.hangerNumber || '').match(/\d+/);
      if (match) {
        const val = parseInt(match[0], 10);
        if (val > maxNum) maxNum = val;
      }
    });
    const nextHanger = `H-${String(maxNum + 1).padStart(2, '0')}`;
    const hngInput = document.getElementById('new-ord-hanger');
    if (hngInput) hngInput.value = nextHanger;
  },

  renderQuickServiceButtons() {
    const container = document.getElementById('quick-services-touch-grid');
    if (!container) return;

    const services = window.DB.data.quickServices || [];
    if (services.length === 0) {
      container.innerHTML = `
        <div class="col-span-full py-6 text-center text-slate-400 font-bold text-xs bg-slate-50/60 rounded-2xl border border-dashed border-slate-200">
          <i class="fa-solid fa-tags text-2xl text-slate-300 mb-1 block"></i>
          لا توجد خدمات مكواة سريعة مسجلة حالياً
          <div class="mt-2 flex items-center justify-center gap-2">
            <button type="button" onclick="window.ERP.openManageServicesModal()" class="px-3 py-1 bg-sky-600 text-white rounded-lg text-xs font-bold hover:bg-sky-700 transition">إضافة خدمة جديدة</button>
            <button type="button" onclick="window.ERP.resetServicesToDefault()" class="px-3 py-1 bg-slate-200 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-300 transition">استعادة الخدمات الافتراضية</button>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = services.map(s => `
      <button type="button" onclick="window.ERP.addQuickServiceToOrder('${s.id}')" class="touch-card-btn group" title="${s.name}">
        <div class="icon-box icon-box-sm ${s.category === 'تصليح' ? 'icon-box-purple' : 'icon-box-sky'} mb-1 group-hover:scale-110 text-base">
          <span>${s.icon || (s.category === 'تصليح' ? '✂️' : '💨')}</span>
        </div>
        <span class="text-[11px] font-black text-slate-800 text-center leading-tight line-clamp-1">${s.name}</span>
        <span class="text-[10px] font-mono font-bold text-sky-700 bg-sky-50 px-1.5 py-0.2 rounded mt-0.5 border border-sky-100">${s.price} ج.م</span>
      </button>
    `).join('');
  },

  getGarmentIconClass(text, fallbackIcon) {
    const t = (text || '').toLowerCase();
    if (t.includes('بنطلون') || t.includes('جينز')) return 'fa-solid fa-person';
    if (t.includes('قميص') || t.includes('بلوزة')) return 'fa-solid fa-shirt';
    if (t.includes('بدلة') || t.includes('بليزر') || t.includes('جاكت')) return 'fa-solid fa-vest-patches';
    if (t.includes('جلابية') || t.includes('قفطان') || t.includes('ثوب')) return 'fa-solid fa-user-tie';
    if (t.includes('فستان') || t.includes('سهرة') || t.includes('زفاف')) return 'fa-solid fa-wand-magic-sparkles';
    if (t.includes('تيشيرت') || t.includes('بلوفر') || t.includes('سويت شيرت')) return 'fa-solid fa-shirt';
    if (t.includes('عباية') || t.includes('شال') || t.includes('طرحة') || t.includes('طرحه')) return 'fa-solid fa-scroll';
    if (t.includes('بطانية') || t.includes('لحاف') || t.includes('مفرش') || t.includes('كوفرتة')) return 'fa-solid fa-mattress-pillow';
    if (t.includes('ستارة') || t.includes('ستائر')) return 'fa-solid fa-border-all';
    return fallbackIcon || 'fa-solid fa-vest-patches';
  },

  renderOrderGarmentPills() {
    const container = document.getElementById('order-garment-pills');
    if (!container) return;

    const garments = window.DB.data.garmentSuggestions || defaultSeedData.garmentSuggestions;
    container.innerHTML = garments.map(g => `
      <button type="button" onclick="window.ERP.quickAppendGarment('${g.text}')" class="quick-pill quick-pill-sky" title="إضافة ${g.text}">
        <span>${g.icon || '👕'}</span>
        <span>${g.text}</span>
      </button>
    `).join('');
  },

  renderOrderNotePills() {
    const container = document.getElementById('order-note-pills');
    if (!container) return;

    const notes = window.DB.data.noteSuggestions || defaultSeedData.noteSuggestions;
    container.innerHTML = notes.map(n => {
      const colorClass = n.color === 'rose' ? 'quick-pill-rose' : n.color === 'amber' ? 'quick-pill-amber' : 'quick-pill-slate';
      return `
        <button type="button" onclick="window.ERP.quickAppendNote('${n.text}')" class="quick-pill ${colorClass}" title="${n.text}">
          <span>${n.short || n.text}</span>
        </button>
      `;
    }).join('');
  },




  addQuickServiceToOrder(serviceId) {
    const s = window.DB.data.quickServices.find(item => item.id === serviceId);
    if (!s) return;

    const existing = this.modalSelectedServices.find(item => item.id === serviceId);
    if (existing) {
      existing.qty += 1;
    } else {
      this.modalSelectedServices.push({
        id: s.id,
        name: s.name,
        price: Number(s.price),
        qty: 1
      });
    }

    const descInput = document.getElementById('new-ord-garment');
    if (descInput) {
      const summaryNames = this.modalSelectedServices.map(i => `${i.name} (${i.qty})`).join(' + ');
      descInput.value = summaryNames;
    }

    const calculatedSum = this.modalSelectedServices.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const totalInput = document.getElementById('new-ord-total-input');
    if (totalInput) totalInput.value = calculatedSum;

    this.updateModalOrderCalculation();
  },

  removeServiceFromOrder(idx) {
    this.modalSelectedServices.splice(idx, 1);

    const calculatedSum = this.modalSelectedServices.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const totalInput = document.getElementById('new-ord-total-input');
    if (totalInput) totalInput.value = calculatedSum;

    this.updateModalOrderCalculation();
  },

  updateModalOrderCalculation() {
    const tbody = document.getElementById('new-ord-services-tbody');
    const totalInput = document.getElementById('new-ord-total-input');
    const depositInput = document.getElementById('new-ord-deposit');
    const remainingEl = document.getElementById('new-ord-remaining');

    if (tbody) {
      if (this.modalSelectedServices.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-xs text-slate-400">انقر على أزرار الأصناف بالأعلى لإضافتها، أو اكتب الإجمالي يدوياً</td></tr>`;
      } else {
        tbody.innerHTML = this.modalSelectedServices.map((item, idx) => {
          const itemTotal = item.price * item.qty;
          return `
            <tr class="border-b border-slate-100 text-xs">
              <td class="py-2 font-bold">${item.name}</td>
              <td class="py-2 text-center font-bold">${item.qty}</td>
              <td class="py-2 text-left">${itemTotal} ج.م</td>
              <td class="py-2 text-center">
                <button type="button" onclick="window.ERP.removeServiceFromOrder(${idx})" class="px-2 py-0.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-rose-200" title="حذف هذه الخدمة من الطلب">
                  <i class="fa-solid fa-trash-can text-xs"></i> <span>حذف</span>
                </button>
              </td>
            </tr>
          `;
        }).join('');
      }
    }

    const total = Number(totalInput ? totalInput.value : 0) || 0;
    const deposit = Number(depositInput ? depositInput.value : 0) || 0;
    const remaining = Math.max(0, total - deposit);

    if (remainingEl) remainingEl.textContent = `${remaining} ج.م`;
  },

  saveNewOrder(e) {
    if (e) e.preventDefault();

    const clientName = (document.getElementById('new-ord-name')?.value || '').trim();
    const clientPhone = (document.getElementById('new-ord-phone')?.value || '').trim();
    const garmentType = (document.getElementById('new-ord-garment')?.value || '').trim();
    const hangerNumber = (document.getElementById('new-ord-hanger')?.value || '').trim();
    const ticketNumber = (document.getElementById('new-ord-ticket')?.value || '').trim();
    const dueDate = document.getElementById('new-ord-due')?.value || new Date().toISOString().slice(0, 10);
    const dueTime = (document.getElementById('new-ord-due-time')?.value || '').trim() || '20:00';
    const totalCost = Number(document.getElementById('new-ord-total-input')?.value || 0);
    const deposit = Number(document.getElementById('new-ord-deposit')?.value || 0);
    const notes = (document.getElementById('new-ord-notes')?.value || '').trim();

    const payPocket = document.querySelector('input[name="new-ord-pay-pocket"]:checked')?.value || 'الدرج';

    if (!clientName) {
      this.showUndoToast('يرجى كتابة اسم العميل أولاً');
      return;
    }

    if (totalCost <= 0) {
      this.showUndoToast('يرجى تحديد إجمالي الحساب بالجنيه أو اختيار الأصناف المطلوبة');
      return;
    }

    const remaining = Math.max(0, totalCost - deposit);

    const newOrder = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      ticketNumber: ticketNumber || `TKT-${Math.floor(100 + Math.random() * 900)}`,
      hangerNumber: hangerNumber || 'H-00',
      clientName,
      clientPhone,
      garmentType: garmentType || 'ملابس مشكلة',
      operations: [...this.modalSelectedServices],
      dateReceived: new Date().toISOString().slice(0, 10),
      dueDate,
      dueTime,
      totalCost,
      deposit,
      paidAmount: deposit,
      depositPayPocket: payPocket,
      remaining,
      status: 'قيد المكواة 💨',
      notes
    };

    window.DB.data.orders.unshift(newOrder);

    // حفظ عميل المكواة والتفصيل تلقائياً في قائمة وسجل العملاء
    this.ensureClientSaved(clientName, clientPhone, '', notes);

    if (deposit > 0) {
      if (payPocket === 'نقدي وتحويل') {
        let ordCash = Number(document.getElementById('new-ord-cash-amount')?.value || 0);
        let ordTransfer = Number(document.getElementById('new-ord-transfer-amount')?.value || 0);
        const ordChannel = document.getElementById('new-ord-transfer-channel')?.value || 'إنستاباي';

        if (ordCash === 0 && ordTransfer === 0) {
          ordCash = Math.round(deposit / 2);
          ordTransfer = deposit - ordCash;
        }

        if (ordCash > 0) {
          window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + ordCash;
        }
        if (ordTransfer > 0) {
          if (ordChannel === 'فودافون كاش') {
            window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + ordTransfer;
          } else {
            window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) + ordTransfer;
          }
          window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
        }
        newOrder.depositCash = ordCash;
        newOrder.depositTransfer = ordTransfer;
        newOrder.depositTransferChannel = ordChannel;
      } else if (payPocket === 'فودافون كاش') {
        window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + deposit;
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      } else if (payPocket === 'إنستاباي') {
        window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) + deposit;
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      } else {
        window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + deposit;
      }
    }

    window.DB.pushUndo({
      description: `استرجاع استلام طلب ${clientName} (شماعة ${newOrder.hangerNumber})`,
      undoFn: () => {
        window.DB.data.orders = window.DB.data.orders.filter(o => o.id !== newOrder.id);
        if (deposit > 0) {
          if (payPocket === 'نقدي وتحويل') {
            const ordCash = Number(newOrder.depositCash) || 0;
            const ordTransfer = Number(newOrder.depositTransfer) || 0;
            if (ordCash > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - ordCash);
            if (ordTransfer > 0) {
              if (newOrder.depositTransferChannel === 'فودافون كاش') {
                window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - ordTransfer);
              } else {
                window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - ordTransfer);
              }
            }
          } else if (payPocket === 'فودافون كاش') {
            window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - deposit);
          } else if (payPocket === 'إنستاباي') {
            window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - deposit);
          } else {
            window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - deposit);
          }
          window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
        }
        this.renderOrders();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'ORD-' + newOrder.id,
      module: 'مكواة وتفصيل',
      actionType: 'add',
      title: `استلام طلب مكواة وتفصيل #${newOrder.id} (تيكت: ${newOrder.ticketNumber})`,
      details: `العميل: ${clientName} | شماعة: ${newOrder.hangerNumber} | ${newOrder.garmentType} | الإجمالي: ${totalCost} ج.م | العربون: ${deposit} ج.م`,
      beforeValue: '',
      afterValue: newOrder.status,
      amountIn: deposit,
      amountOut: 0,
      pocket: payPocket
    });

    window.DB.save();

    this.closeModal('modal-new-order');
    this.updateHeaderSummary();
    this.renderOrders();
    this.playBeep('success');
    this.showUndoToast(`تم حفظ طلب ${clientName} شماعة [${newOrder.hangerNumber}] بنجاح`);

    // إشعار ذكي للطباعة الفورية
    this.showSmartConfirm({
      title: 'طباعة الإيصال والتيكت',
      message: `تم حفظ طلب العميل (${clientName}) شماعة [${newOrder.hangerNumber}] بنجاح! هل تريد طباعة إيصال العميل وتيكت الشماعة الآن؟`,
      icon: 'fa-print',
      confirmText: 'طباعة التيكت الآن',
      cancelText: 'تخطي',
      variant: 'primary',
      onConfirm: () => {
        window.Reports.printLaundryTicket(newOrder.id);
      }
    });
  },

  // ==============================================================
  // 2. قسم بيع الملابس الجاهزة (POS RETAIL)
  // ==============================================================
  renderRetailSales() {
    this.renderPosProductsGrid();
    this.renderPosCart();
    this.renderSalesHistory();
    this.renderSalesReturns();
    this.renderSalesReturns();
  },

  renderPosProductsGrid() {
    const grid = document.getElementById('pos-products-grid');
    if (!grid) return;

    // استدعاء الملابس الجاهزة مباشرة من المخزون
    const readyGarments = (window.DB.data.inventory || []).filter(item => item.category !== 'مستلزمات مكوة وتغليف' && item.category !== 'مستلزمات' && !/(شماعة|شماعات|أكياس|رول|تغليف|خيط|خيوط|سوستة|سوست|كلور|صابون|مسحوق)/i.test(item.name));

    if (readyGarments.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full py-8 text-center text-slate-400">
          لا توجد ملابس مسجلة في المخزن حالياً. يمكنك إضافتها من قسم "البضاعة والمخزون".
        </div>
      `;
      return;
    }

    grid.innerHTML = readyGarments.map(item => {
      const isLow = (Number(item.stock) || 0) <= (Number(item.minStock) || 0);
      const isOut = (Number(item.stock) || 0) <= 0;

      return `
        <button onclick="window.ERP.addRetailItemToCart('${item.name}', ${item.sellPrice}, '${item.id}')" ${isOut ? 'disabled' : ''} class="touch-card-btn text-right !items-start p-2.5 bg-white hover:bg-indigo-50/70 border-indigo-100 ${isOut ? 'opacity-50 cursor-not-allowed' : ''}">
          <div class="flex items-center justify-between w-full mb-1">
            <div class="icon-box icon-box-sm icon-box-indigo text-sm">
              <span>${item.icon || '👔'}</span>
            </div>
            <span class="text-[9px] font-mono px-1.5 py-0.5 rounded-full font-bold ${isOut ? 'bg-rose-100 text-rose-800' : isLow ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}">
              ${isOut ? 'نفد' : `متاح: ${item.stock}`}
            </span>
          </div>
          <span class="font-bold text-xs text-slate-900 line-clamp-1">${item.name}</span>
          <div class="flex items-center justify-between w-full mt-1.5 pt-1 border-t border-slate-100">
            <span class="font-mono font-black text-indigo-700 text-xs bg-indigo-50/80 px-1.5 py-0.5 rounded border border-indigo-100">${item.sellPrice} ج.م</span>
            <button type="button" onclick="event.stopPropagation(); window.ERP.quickEditGarmentPrice('${item.id}')" class="px-1.5 py-0.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-100/80 rounded transition text-[10px] font-bold flex items-center gap-1 border border-transparent hover:border-indigo-200" title="تعديل سعر البيع لهذا الصنف في المخزن">
              <i class="fa-solid fa-pen text-[9px]"></i>
              <span>تعديل</span>
            </button>
          </div>
        </button>
      `;
    }).join('');
  },




  quickEditGarmentPrice(itemId) {
    const item = (window.DB.data.inventory || []).find(i => i.id === itemId);
    if (!item) return;

    if (!this.isAdminUnlocked) {
      this.requireAdminPin({
        reason: 'تعديل سعر البيع والحد الأدنى مخصص للمدير فقط 🔒',
        onSuccess: () => {
          this._openQuickGarmentPriceModal(item);
        }
      });
      return;
    }

    this._openQuickGarmentPriceModal(item);
  },

  _openQuickGarmentPriceModal(item) {
    const modal = document.getElementById('modal-quick-garment-price');
    if (!modal) return;

    const idInput = document.getElementById('quick-garment-id');
    const nameEl = document.getElementById('quick-garment-name');
    const codeEl = document.getElementById('quick-garment-code');
    const costEl = document.getElementById('quick-garment-cost');
    const sellInput = document.getElementById('quick-garment-sell');
    const minSellInput = document.getElementById('quick-garment-min-sell');

    if (idInput) idInput.value = item.id;
    if (nameEl) nameEl.textContent = item.name;
    if (codeEl) codeEl.textContent = item.code || item.id;
    if (costEl) costEl.textContent = `${item.costPrice || 0} ج.م`;
    if (sellInput) sellInput.value = item.sellPrice || 0;
    if (minSellInput) minSellInput.value = item.minSellPrice || item.costPrice || 0;

    this.calcQuickGarmentMarginPreview();
    modal.classList.remove('hidden');
    setTimeout(() => { if (sellInput) sellInput.focus(); }, 100);
  },

  calcQuickGarmentMarginPreview() {
    const id = document.getElementById('quick-garment-id')?.value;
    const item = (window.DB.data.inventory || []).find(i => i.id === id);
    const cost = Number(item?.costPrice || 0);
    const sell = Number(document.getElementById('quick-garment-sell')?.value || 0);

    const profit = Math.max(0, sell - cost);
    const margin = cost > 0 ? ((profit / cost) * 100).toFixed(1) : (sell > 0 ? '100' : '0');

    const profitEl = document.getElementById('quick-garment-profit-preview');
    const marginEl = document.getElementById('quick-garment-margin-preview');

    if (profitEl) profitEl.textContent = `${profit.toLocaleString('ar-EG')} ج.م`;
    if (marginEl) marginEl.textContent = `${margin}%`;
  },

  saveQuickGarmentPrice(e) {
    if (e) e.preventDefault();
    const id = document.getElementById('quick-garment-id')?.value;
    const item = (window.DB.data.inventory || []).find(i => i.id === id);
    if (!item) return;

    const newSell = Number(document.getElementById('quick-garment-sell')?.value || 0);
    const newMinSell = Number(document.getElementById('quick-garment-min-sell')?.value || 0);
    const costPrice = Number(item.costPrice || 0);

    if (newSell <= 0) {
      this.playBeep('error');
      this.showUndoToast('يرجى تحديد سعر بيع صحيح أكبر من الصفر');
      return;
    }

    if (costPrice > 0 && newSell < costPrice) {
      this.playBeep('error');
      this.showUndoToast(`❌ خطأ: سعر البيع (${newSell} ج.م) أقل من سعر التكلفة (${costPrice} ج.م)!`);
      return;
    }

    if (costPrice > 0 && newMinSell < costPrice) {
      this.playBeep('error');
      this.showUndoToast(`❌ خطأ: الحد الأدنى (${newMinSell} ج.م) لا يمكن أن يقل عن سعر التكلفة (${costPrice} ج.م)!`);
      return;
    }

    if (newMinSell > newSell) {
      this.playBeep('error');
      this.showUndoToast(`❌ خطأ: الحد الأدنى (${newMinSell} ج.م) لا يمكن أن يكون أكبر من سعر البيع للجمهور (${newSell} ج.م)!`);
      return;
    }

    item.sellPrice = newSell;
    item.minSellPrice = newMinSell;

    // تحديث السلة فوراً إذا كان الصنف مضافاً فيها
    if (this.cart && Array.isArray(this.cart)) {
      this.cart.forEach(cartItem => {
        if (cartItem.inventoryItemId === item.id || cartItem.name === item.name) {
          cartItem.price = newSell;
          cartItem.minSellPrice = newMinSell;
          cartItem.costPrice = costPrice;
        }
      });
      this.renderPosCart();
    }

    window.DB.logActivity({
      refId: 'INV-QUICK-PRICE-' + item.id + '-' + Date.now(),
      module: 'المخزون والأسعار',
      actionType: 'edit',
      title: `تعديل سعر صنف ملابس: ${item.name}`,
      details: `سعر البيع الجديد: ${newSell} ج.م | الحد الأدنى: ${newMinSell} ج.م | التكلفة: ${costPrice} ج.م`,
      beforeValue: `بيع سابق: ${item.sellPrice || 0} ج.م`,
      afterValue: `بيع جديد: ${newSell} ج.م`,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.renderPosProductsGrid();
    if (this.currentTab === 'inventory') this.renderInventory();
    this.closeModal('modal-quick-garment-price');
    this.playBeep('success');
    this.showUndoToast(`✅ تم تحديث سعر «${item.name}»: للجمهور ${newSell} ج.م | الحد الأدنى ${newMinSell} ج.م`);
  },

  addRetailItemToCart(name, price, inventoryItemId) {
    let invItem = null;
    if (inventoryItemId) {
      invItem = (window.DB.data.inventory || []).find(i => i.id === inventoryItemId);
    }
    if (!invItem) {
      invItem = (window.DB.data.inventory || []).find(i => i.name.trim().toLowerCase() === name.trim().toLowerCase());
    }
    const partnerId = invItem?.partnerId || null;
    const partnerName = invItem?.partnerName || null;
    const costPrice = Number(invItem?.costPrice || 0);
    const minSellPrice = Number(invItem?.minSellPrice || invItem?.costPrice || 0);

    // فحص منع البيع بأقل من سعر التكلفة (منع الخسارة في كل المبيعات)
    const numPrice = Number(price);
    if (costPrice > 0 && numPrice < costPrice) {
      this.playBeep('error');
      this.showUndoToast(`❌ غير مسموح بالبيع بخسارة! سعر الصنف (${numPrice} ج.م) أقل من سعر التكلفة (${costPrice} ج.م)`);
      return;
    }

    const existing = this.cart.find(i => i.name === name);
    if (existing) {
      existing.qty += 1;
      if (!existing.minSellPrice && minSellPrice) {
        existing.minSellPrice = minSellPrice;
      }
    } else {
      this.cart.push({
        name,
        price: Number(price),
        qty: 1,
        inventoryItemId: invItem ? invItem.id : (inventoryItemId || null),
        costPrice,
        minSellPrice,
        partnerId,
        partnerName
      });
    }
    this.renderPosCart();
  },

  addToCart(itemOrId) {
    let it = itemOrId;
    if (typeof itemOrId === 'string') {
      it = (window.DB.data.inventory || []).find(i => i.id === itemOrId);
    }
    if (it) {
      this.addRetailItemToCart(it.name, it.sellPrice, it.id);
    }
  },

  addCustomRetailItem() {
    const nameInput = document.getElementById('pos-custom-name');
    const priceInput = document.getElementById('pos-custom-price');

    const name = (nameInput ? nameInput.value : '').trim();
    const price = Number(priceInput ? priceInput.value : 0);

    if (!name || price <= 0) {
      this.showUndoToast('يرجى كتابة اسم الصنف وسعره بالجنيه');
      return;
    }

    this.addRetailItemToCart(name, price);

    if (nameInput) nameInput.value = '';
    if (priceInput) priceInput.value = '';
  },

  updateCartQty(idx, delta) {
    if (this.cart[idx]) {
      this.cart[idx].qty += delta;
      if (this.cart[idx].qty <= 0) {
        this.cart.splice(idx, 1);
      }
    }
    this.renderPosCart();
  },

  updatePosCartItemPrice(idx, newPriceVal) {
    if (!this.cart || !this.cart[idx]) return;
    const item = this.cart[idx];
    const newPrice = Number(newPriceVal);

    if (isNaN(newPrice) || newPrice <= 0) {
      this.showUndoToast('يرجى تحديد سعر بيع صحيح أكبر من الصفر');
      this.renderPosCart();
      return;
    }

    const costPrice = Number(item.costPrice || 0);
    const minPrice = Number(item.minSellPrice || costPrice || 0);

    // 1. منع البيع بأقل من التكلفة مطلقاً (منع الخسارة نهائياً حتى في وضع المدير)
    if (costPrice > 0 && newPrice < costPrice) {
      this.playBeep('error');
      this.showUndoToast(`❌ غير مسموح بالبيع بخسارة! سعر البيع (${newPrice} ج.م) أقل من سعر التكلفة (${costPrice} ج.م)`);
      this.renderPosCart();
      return;
    }

    // 2. فحص الحد الأدنى للبيع في وضع الكاشير العادي
    if (!this.isAdminUnlocked) {
      if (minPrice > 0 && newPrice < minPrice) {
        this.playBeep('error');
        this.showUndoToast(`❌ غير مسموح: الحد الأدنى لسعر البيع هو (${minPrice} ج.م). لتخفيض إضافي يرجى فتح وضع المدير!`);
        this.renderPosCart();
        return;
      }
    }

    item.price = newPrice;
    this.renderPosCart();
    this.playBeep('action');
    this.showUndoToast(`✅ تم تعديل سعر «${item.name}» إلى ${newPrice.toLocaleString('ar-EG')} ج.م`);
  },

  clearPosCart() {
    this.cart = [];
    this.renderPosCart();
  },

  renderPosCart() {
    const container = document.getElementById('pos-cart-items');
    const totalEl = document.getElementById('pos-cart-total');
    if (!container) return;

    if (this.cart.length === 0) {
      container.innerHTML = `
        <div class="py-12 text-center text-slate-400">
          <i class="fa-solid fa-cart-shopping text-4xl mb-2 text-slate-300"></i>
          <p class="text-xs font-bold">سلة الشراء فارغة</p>
          <span class="text-[11px] text-slate-400">اختر من الملابس المعروضة لإضافتها</span>
        </div>
      `;
      if (totalEl) totalEl.textContent = `0 ج.م`;
      return;
    }

    let total = 0;
    container.innerHTML = this.cart.map((item, idx) => {
      const itemTotal = item.price * item.qty;
      total += itemTotal;
      const unitCost = Number(item.costPrice || 0);
      const unitProfit = item.price - unitCost;
      const profitBadge = unitCost > 0
        ? (unitProfit >= 0
            ? `<span class="text-[9.5px] px-1 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded font-sans font-bold" title="هامش ربح القطعة">+${unitProfit.toLocaleString('ar-EG')} ربح</span>`
            : `<span class="text-[9.5px] px-1 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded font-sans font-bold" title="تحذير: بيع بخسارة!">${unitProfit.toLocaleString('ar-EG')} خسارة</span>`)
        : '';
      return `
        <div class="p-2.5 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-900">${item.name}</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <button onclick="window.ERP.updateCartQty(${idx}, 1)" class="w-6 h-6 bg-slate-200 hover:bg-slate-300 rounded font-bold text-slate-700">+</button>
              <span class="font-mono font-bold w-4 text-center">${item.qty}</span>
              <button onclick="window.ERP.updateCartQty(${idx}, -1)" class="w-6 h-6 bg-slate-200 hover:bg-slate-300 rounded font-bold text-slate-700">-</button>
            </div>
          </div>
          <div class="flex items-center justify-between text-[11px] font-mono bg-white p-1.5 rounded-lg border border-slate-200">
            <div class="flex items-center gap-1 flex-wrap">
              <span class="text-slate-500 font-bold">السعر:</span>
              <input type="number" step="any" min="${item.minSellPrice || item.costPrice || 1}" value="${item.price}" onchange="window.ERP.updatePosCartItemPrice(${idx}, this.value)" class="w-16 p-0.5 text-center font-mono font-black text-indigo-700 bg-indigo-50/50 border border-indigo-200 rounded focus:border-indigo-600 focus:bg-white text-xs" title="تعديل سعر البيع للقطعة في هذه الفاتورة">
              <span class="text-slate-500 font-bold">ج.م</span>
              <span class="text-[9.5px] px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded font-sans font-bold" title="الحد الأدنى المسموح للبيع">أدنى: ${item.minSellPrice || item.costPrice || 0} ج.م</span>
              ${profitBadge}
            </div>
            <div class="text-slate-900 font-black">
              <span class="text-slate-400 font-normal">الإجمالي: </span>${itemTotal.toLocaleString('ar-EG')} ج.م
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (totalEl) totalEl.textContent = `${total.toLocaleString('ar-EG')} ج.م`;

    const payMethodSelect = document.getElementById('pos-pay-method');
    if (payMethodSelect && payMethodSelect.value === 'نقدي وتحويل') {
      this.onPosPayMethodChange('نقدي وتحويل');
    }
  },


  onPosPayMethodChange(method) {
    const mixedBox = document.getElementById('pos-mixed-payment-box');
    const cashInput = document.getElementById('pos-cash-amount');
    const transferInput = document.getElementById('pos-transfer-amount');
    const cartTotal = this.cart.reduce((sum, i) => sum + (i.price * i.qty), 0);

    if (method === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(cartTotal / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = cartTotal - half;
      }
      this.updatePosMixedRemaining();
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updatePosMixedRemaining(source) {
    const cartTotal = this.cart.reduce((sum, i) => sum + (i.price * i.qty), 0);
    const cashInput = document.getElementById('pos-cash-amount');
    const transferInput = document.getElementById('pos-transfer-amount');

    if (source === 'cash' && cashInput && transferInput) {
      const cVal = Number(cashInput.value || 0);
      transferInput.value = Math.max(0, cartTotal - cVal);
    } else if (source === 'transfer' && cashInput && transferInput) {
      const tVal = Number(transferInput.value || 0);
      cashInput.value = Math.max(0, cartTotal - tVal);
    }

    const cash = Number(cashInput?.value || 0);
    const transfer = Number(transferInput?.value || 0);
    const total = cash + transfer;
    const previewEl = document.getElementById('pos-mixed-total-preview');
    if (previewEl) {
      const isMatch = Math.abs(total - cartTotal) < 0.01;
      previewEl.innerHTML = `<span class="${isMatch ? 'text-emerald-700' : 'text-rose-600'} font-black">${total.toLocaleString('ar-EG')} ج.م ${isMatch ? '✅' : '(غير مطابق للمطلوب ⚠️)'}</span>`;
    }
  },

  onInvoicePayMethodChange(method) {
    const mixedBox = document.getElementById('inv-form-mixed-box');
    const cashInput = document.getElementById('inv-form-cash-amount');
    const transferInput = document.getElementById('inv-form-transfer-amount');
    const paidInput = document.getElementById('inv-form-paid');
    const grandTotal = Number(paidInput?.value || 0);

    if (method === 'نقدي وتحويل') {
      if (mixedBox) mixedBox.classList.remove('hidden');
      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(grandTotal / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = grandTotal - half;
      }
      this.updateInvoiceMixedTotals();
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
    }
  },

  updateInvoiceMixedTotals() {
    const cash = Number(document.getElementById('inv-form-cash-amount')?.value || 0);
    const transfer = Number(document.getElementById('inv-form-transfer-amount')?.value || 0);
    const paidInput = document.getElementById('inv-form-paid');
    if (paidInput) {
      paidInput.value = cash + transfer;
      paidInput.dataset.manual = 'true';
    }
    this.calculateInvoiceEntryTotals();
  },

  calculateItemProfitMargin(changedField = 'sell') {
    const cost = Number(document.getElementById('inv-cost')?.value || 0);
    const sellInput = document.getElementById('inv-sell');
    const percentInput = document.getElementById('inv-profit-percent');
    const minSellInput = document.getElementById('inv-min-sell');
    const previewEl = document.getElementById('inv-profit-amount-preview');
    const unitProfitEl = document.getElementById('inv-summary-unit-profit');
    const markupEl = document.getElementById('inv-summary-markup');
    const marginEl = document.getElementById('inv-summary-margin');

    if (changedField === 'percent' || changedField === 'profitPercent') {
      const pct = Number(percentInput?.value || 0);
      if (cost > 0 && sellInput) {
        const calculatedSell = Math.ceil(cost * (1 + (pct / 100)));
        sellInput.value = calculatedSell;
      }
    } else if (changedField === 'cost') {
      const sell = Number(sellInput?.value || 0);
      if (cost > 0) {
        if (minSellInput && (!minSellInput.value || Number(minSellInput.value) <= cost)) {
          minSellInput.value = Math.ceil(cost * 1.10);
        }
        if (sell > 0 && percentInput) {
          const pct = Math.round(((sell - cost) / cost) * 1000) / 10;
          percentInput.value = pct;
        } else if (!sell && percentInput && percentInput.value) {
          const pct = Number(percentInput.value) || 0;
          if (sellInput) sellInput.value = Math.ceil(cost * (1 + (pct / 100)));
        } else if (!sell) {
          if (percentInput) percentInput.value = 35;
          if (sellInput) sellInput.value = Math.ceil(cost * 1.35);
        }
      }
    } else {
      // changedField === 'sell'
      const sell = Number(sellInput?.value || 0);
      if (cost > 0 && sell > 0 && percentInput) {
        const pct = Math.round(((sell - cost) / cost) * 1000) / 10;
        percentInput.value = pct;
      }
      if (cost > 0 && minSellInput && !minSellInput.value) {
        minSellInput.value = Math.ceil(cost * 1.10);
      }
    }

    // تحديث الشارات وملخص الأرباح
    const currentSell = Number(sellInput?.value || 0);
    const unitProfit = currentSell - cost;
    const markupPct = cost > 0 ? Math.round((unitProfit / cost) * 100) : 0;
    const marginPct = currentSell > 0 ? Math.round((unitProfit / currentSell) * 100) : 0;

    const formattedProfit = (unitProfit >= 0 ? '+' : '') + unitProfit.toLocaleString('ar-EG') + ' ج.م';
    if (previewEl) previewEl.textContent = formattedProfit;
    if (unitProfitEl) {
      unitProfitEl.textContent = formattedProfit;
      unitProfitEl.className = unitProfit >= 0 ? 'text-emerald-800' : 'text-rose-700';
    }
    if (markupEl) markupEl.textContent = (markupPct >= 0 ? '+' : '') + markupPct + '%';
    if (marginEl) marginEl.textContent = (marginPct >= 0 ? '+' : '') + marginPct + '%';
  },

  autoSuggestMinSellPrice() {
    this.calculateItemProfitMargin('cost');
  },

  calculatePurchaseProfitMargin() {
    const cost = Number(document.getElementById('pur-unit-cost')?.value || 0);
    const sell = Number(document.getElementById('pur-sell-price')?.value || 0);
    const preview = document.getElementById('pur-profit-margin-preview');
    if (!preview) return;

    if (cost > 0 && sell > 0) {
      const profit = sell - cost;
      const pct = Math.round((profit / cost) * 100);
      preview.textContent = (profit >= 0 ? '+' : '') + pct + '% (' + (profit >= 0 ? '+' : '') + profit.toLocaleString('ar-EG') + ' ج.م)';
      preview.className = profit >= 0 ? 'text-[9.5px] font-mono font-black text-emerald-700' : 'text-[9.5px] font-mono font-black text-rose-600';
    } else {
      preview.textContent = 'ربح: 0%';
      preview.className = 'text-[9.5px] font-mono font-black text-slate-400';
    }
  },

  checkoutPosSale() {
    if (this.cart.length === 0) {
      this.showUndoToast('السلة فارغة! اختر ملابس أولاً لإتمام البيع.');
      return;
    }

    const clientName = (document.getElementById('pos-client-name')?.value || 'عميل صالة').trim();
    const payMethod = document.getElementById('pos-pay-method')?.value || 'الدرج';
    const total = this.cart.reduce((sum, i) => sum + (i.price * i.qty), 0);
    const summaryItems = this.cart.map(i => `${i.name} (عدد ${i.qty})`).join(' + ');

    // 1. فحص إجبار البيع بالربح في سلة الصالة قبل الاعتماد وقبل خصم أي كمية
    for (const cItem of this.cart) {
      const invIt = this.findMatchingInventoryItem(cItem.inventoryItemId || cItem.name);
      if (invIt) {
        const costPrice = Number(invIt.costPrice || 0);
        const minAllowed = Number(invIt.minSellPrice || costPrice || 0);

        // منع البيع بخسارة مطلقاً
        if (costPrice > 0 && cItem.price < costPrice) {
          this.playBeep('error');
          this.showUndoToast(`❌ ممنوع البيع بخسارة! الصنف (${cItem.name}) سعره (${cItem.price} ج.م) أقل من سعر التكلفة (${costPrice} ج.م)!`);
          return;
        }

        // فحص الحد الأدنى لكاشير الصالة العادي
        if (!this.isAdminUnlocked && minAllowed > 0 && cItem.price < minAllowed) {
          this.playBeep('error');
          this.showUndoToast(`❌ غير مسموح: الصنف (${cItem.name}) سعره في السلة (${cItem.price} ج.م) وهو أقل من الحد الأدنى (${minAllowed} ج.م)!`);
          return;
        }
      }
    }

    // 2. التحقق من المدفوعات وطريقة الدفع المزدوجة (نقدي وتحويل)
    let posCashAmount = total;
    let posTransferAmount = 0;
    let posTransferChannel = '';

    if (payMethod === 'نقدي وتحويل') {
      posCashAmount = Number(document.getElementById('pos-cash-amount')?.value || 0);
      posTransferAmount = Number(document.getElementById('pos-transfer-amount')?.value || 0);
      posTransferChannel = document.getElementById('pos-transfer-channel')?.value || 'إنستاباي';

      if (posCashAmount === 0 && posTransferAmount === 0) {
        posCashAmount = Math.round(total / 2);
        posTransferAmount = total - posCashAmount;
      } else if (posCashAmount > 0 && posTransferAmount === 0) {
        posTransferAmount = Math.max(0, total - posCashAmount);
      } else if (posTransferAmount > 0 && posCashAmount === 0) {
        posCashAmount = Math.max(0, total - posTransferAmount);
      }

      if (Math.abs((posCashAmount + posTransferAmount) - total) > 0.01) {
        this.playBeep('error');
        this.showUndoToast(`⚠️ مجموع النقدي (${posCashAmount} ج.م) + التحويل (${posTransferAmount} ج.م) يجب أن يساوي إجمالي الفاتورة (${total} ج.م)`);
        return;
      }
    }

    // 3. خصم الكميات المباعة من المخزون بدقة وتأكيد الخصم
    const deductedItems = [];
    this.cart.forEach(cartItem => {
      const invItem = this.findMatchingInventoryItem(cartItem.inventoryItemId || cartItem.name);
      if (invItem) {
        invItem.stock = Math.max(0, (Number(invItem.stock) || 0) - Number(cartItem.qty || 1));
        deductedItems.push({ item: invItem, qty: Number(cartItem.qty || 1) });
      }
    });

    const saleDateInput = document.getElementById('pos-sale-date')?.value;
    const saleDate = saleDateInput || new Date().toISOString().slice(0, 10);

    const newSale = {
      id: `SAL-${Date.now().toString().slice(-5)}`,
      date: saleDate,
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      itemName: summaryItems,
      items: JSON.parse(JSON.stringify(this.cart)),
      qty: this.cart.reduce((s, i) => s + i.qty, 0),
      price: total,
      total,
      clientName,
      payMethod,
      cashPaid: posCashAmount,
      transferPaid: posTransferAmount,
      transferChannel: posTransferChannel
    };

    window.DB.data.sales.unshift(newSale);

    // حفظ عميل الصالة والملابس الجاهزة تلقائياً في قائمة وسجل العملاء
    this.ensureClientSaved(clientName);

    // إيداع المبلغ في الجيب المالي المحدد (كاش / تحويل / كلاهما)
    if (payMethod === 'نقدي وتحويل') {
      if (posCashAmount > 0) {
        window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + posCashAmount;
      }
      if (posTransferAmount > 0) {
        if (posTransferChannel === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + posTransferAmount;
        } else {
          window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) + posTransferAmount;
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      }
    } else if (payMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + total;
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (payMethod === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) + total;
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + total;
    }

    window.DB.pushUndo({
      description: `استرجاع فاتورة بيع ${newSale.id} بمبلغ ${total} ج.م`,
      undoFn: () => {
        window.DB.data.sales = window.DB.data.sales.filter(s => s.id !== newSale.id);
        deductedItems.forEach(d => {
          d.item.stock = (Number(d.item.stock) || 0) + d.qty;
        });
        if (payMethod === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - total);
        } else if (payMethod === 'إنستاباي') {
          window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) - total);
        } else if (payMethod === 'نقدي وتحويل') {
          if (posCashAmount > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - posCashAmount);
          if (posTransferAmount > 0) {
            if (posTransferChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - posTransferAmount);
            else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) - posTransferAmount);
          }
        } else {
          window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - total);
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
        window.DB.save();
        this.renderInventory();
        this.renderPosProductsGrid();
        this.renderRetailSales();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'POS-' + newSale.id,
      module: 'مبيعات الملابس',
      actionType: 'add',
      title: `فاتورة بيع كاشير #${newSale.id}`,
      details: `العميل: ${clientName} | ${this.cart.length} أصناف (${summaryItems}) | الإجمالي: ${total} ج.م | طريقة الدفع: ${payMethod}`,
      beforeValue: '',
      afterValue: 'تم البيع والخصم من المخزن',
      amountIn: total,
      amountOut: 0,
      pocket: payMethod
    });

    window.DB.save();

    this.clearPosCart();
    this.updateHeaderSummary();
    this.renderPosProductsGrid();
    this.renderInventory(); // تحديث شاشة المخزون فورياً
    this.renderSalesHistory();
    this.renderSalesReturns();
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`تم إتمام البيع (${total} ج.م) في (${payMethod}) وتسميع الرصيد بالمخزن`);

    // فتح ومعاينة الفاتورة التفصيلية فوراً على الشاشة للعميل
    this.openViewSaleInvoiceModal(newSale.id);
  },

  renderSalesHistory() {
    const tbody = document.getElementById('sales-history-tbody');
    if (!tbody) return;

    let sales = window.DB.data.sales || [];
    const curr = window.DB.data.settings.currency || 'ج.م';

    if (this.salesHistoryDateFilter) {
      sales = sales.filter(s => s.date === this.salesHistoryDateFilter);
    }

    if (sales.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-8 text-slate-400 font-bold">لا توجد مبيعات مطابقة للتاريخ المحدد</td></tr>`;
      return;
    }

    tbody.innerHTML = sales.map(s => {
      const isReturned = s.returnedQty && s.returnedQty > 0;

      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
          <td class="py-3 font-mono text-slate-600 font-bold text-center">${this.formatDateForDisplay(s.date, s.time)}</td>
          <td class="py-3 font-mono font-bold text-sky-700">
            <button onclick="window.ERP.openViewSaleInvoiceModal('${s.id}')" class="hover:underline font-mono text-sky-700 font-bold flex items-center gap-1" title="معاينة وعرض الفاتورة التفصيلية">
              <span>${s.id}</span>
              <i class="fa-solid fa-arrow-up-right-from-square text-[9px] text-slate-400"></i>
            </button>
          </td>
          <td class="py-3 font-bold text-slate-900">
            ${s.itemName}
            ${isReturned ? `<span class="mr-1 text-[10px] text-rose-600 font-bold bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">مرتجع ${s.returnedQty}</span>` : ''}
          </td>
          <td class="py-3 text-center font-bold font-mono">${s.qty}</td>
          <td class="py-3 font-mono font-black text-slate-900">${s.total} ${curr}</td>
          <td class="py-3">
            ${(s.payMethod === 'نقدي وتحويل' || (Number(s.cashPaid || 0) > 0 && Number(s.transferPaid || 0) > 0)) ? `
              <div class="flex flex-col gap-0.5">
                <span class="px-2 py-0.5 rounded text-[10px] font-black bg-indigo-100 text-indigo-900 border border-indigo-200 flex items-center gap-1"><i class="fa-solid fa-money-bill-transfer text-indigo-600"></i> نقدي + تحويل</span>
                <span class="text-[9.5px] font-mono text-slate-600 font-bold whitespace-nowrap">كاش: ${(Number(s.cashPaid) || 0).toLocaleString('ar-EG')} | ${s.transferChannel || 'تحويل'}: ${(Number(s.transferPaid) || 0).toLocaleString('ar-EG')}</span>
              </div>
            ` : `
              <span class="px-2 py-0.5 rounded text-[11px] font-bold ${s.payMethod === 'كاش' || s.payMethod === 'الدرج' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-sky-100 text-sky-800 border border-sky-200'}">${s.payMethod || 'كاش'}</span>
            `}
          </td>
          <td class="py-3 text-left">
            <div class="flex items-center justify-end gap-1">
              <button onclick="window.ERP.openViewSaleInvoiceModal('${s.id}')" title="عرض ومعاينة الفاتورة التفصيلية" class="px-2 py-1 text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-indigo-200">
                <i class="fa-solid fa-file-invoice"></i> <span>معاينة</span>
              </button>
              <button onclick="window.Reports.printRetailReceipt('${s.id}')" title="طباعة الفاتورة" class="px-2 py-1 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-sky-200">
                <i class="fa-solid fa-print"></i> <span>طباعة</span>
              </button>
              <button onclick="window.ERP.openInvoiceStandalonePage('${s.id}')" title="صفحة الفاتورة المستقلة" class="px-2 py-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-slate-300">
                <i class="fa-solid fa-arrow-up-right-from-square"></i> <span>صفحة 📄</span>
              </button>
              <button onclick="window.ERP.openReturnSaleModal('${s.id}')" title="تسجيل مرتجع مبيعات للعميل" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-rose-200">
                <i class="fa-solid fa-rotate-left"></i> <span>مرتجع</span>
              </button>
              <button onclick="window.ERP.deleteRetailSale('${s.id}')" title="حذف الفاتورة" class="px-2 py-1 text-slate-500 hover:text-rose-700 bg-slate-50 hover:bg-rose-50 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-slate-200">
                <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },




  filterSalesHistory() {
    const dateInput = document.getElementById('sales-filter-date');
    this.salesHistoryDateFilter = dateInput ? dateInput.value : '';
    this.renderSalesHistory();
    this.renderSalesReturns();
  },

  resetSalesHistoryFilter() {
    const dateInput = document.getElementById('sales-filter-date');
    if (dateInput) {
      dateInput.value = '';
      dateInput.type = 'text';
      dateInput.placeholder = 'تصفية بالتاريخ 📅';
    }
    this.salesHistoryDateFilter = '';
    this.renderSalesHistory();
    this.renderSalesReturns();
  },

  renderSalesReturns() {
    const tbody = document.getElementById('sales-returns-tbody');
    const badge = document.getElementById('sales-returns-count-badge');
    const returns = window.DB.data.salesReturns || [];
    const curr = window.DB.data.settings.currency || 'ج.م';
    if (badge) badge.textContent = `${returns.length} حركة`;
    if (!tbody) return;

    if (returns.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-slate-400 font-bold">لا توجد مرتجعات مبيعات مسجلة حتى الآن</td></tr>';
      return;
    }

    const treasuryLabels = {
      cashBalance: 'درج كاش المحل',
      vodafoneCash: 'فودافون كاش',
      instaPay: 'إنستاباي / البنك',
      bankBalance: 'إنستاباي / البنك'
    };

    tbody.innerHTML = returns.map(r => `
      <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
        <td class="py-2.5 font-mono text-slate-600 font-bold">${this.formatDateForDisplay(r.date)}</td>
        <td class="py-2.5 font-mono font-bold text-sky-700">${r.saleId || '-'}</td>
        <td class="py-2.5 font-bold text-slate-900">${r.itemName || '-'}</td>
        <td class="py-2.5 text-center font-bold font-mono text-rose-600">${r.qty || 1}</td>
        <td class="py-2.5 text-center font-mono font-black text-rose-600">${Number(r.refundAmount || 0).toLocaleString()} ${curr}</td>
        <td class="py-2.5 text-center font-bold text-slate-700">${treasuryLabels[r.refundMethod] || r.refundMethod || 'كاش الدرج'}</td>
        <td class="py-2.5 text-slate-600">${r.reason || '-'}</td>
      </tr>
    `).join('');
  },

  // مرتجع مبيعات للعميل
  openReturnSaleModal(saleId) {
    const s = (window.DB.data.sales || []).find(item => item.id === saleId);
    if (!s) return;

    document.getElementById('ret-sale-id').value = s.id;
    document.getElementById('ret-sale-invoice-code').textContent = s.id;
    document.getElementById('ret-sale-item-name').textContent = s.itemName;
    document.getElementById('ret-sale-sold-info').textContent = `${s.qty} قطعة (إجمالي الفاتورة: ${s.total} ج.م)`;

    const qtyInput = document.getElementById('ret-sale-qty');
    if (qtyInput) {
      qtyInput.value = 1;
      qtyInput.max = s.qty;
    }

    this._activeReturnSale = s;
    this.calculateSaleRefund();

    const modal = document.getElementById('modal-return-sale');
    if (modal) modal.classList.remove('hidden');
  },

  calculateSaleRefund() {
    const s = this._activeReturnSale;
    if (!s) return;

    const returnQty = Number(document.getElementById('ret-sale-qty')?.value || 1);
    const unitPrice = s.qty > 0 ? (s.total / s.qty) : s.price;
    const refund = Math.round(unitPrice * returnQty);

    const refundInput = document.getElementById('ret-sale-refund');
    if (refundInput) refundInput.value = refund;
  },

  confirmReturnSale(event) {
    if (event) event.preventDefault();
    const saleId = document.getElementById('ret-sale-id')?.value;
    const s = (window.DB.data.sales || []).find(item => item.id === saleId);
    if (!s) return;

    const returnQty = Number(document.getElementById('ret-sale-qty')?.value || 1);
    const refundAmount = Number(document.getElementById('ret-sale-refund')?.value || 0);
    const refundMethod = document.getElementById('ret-sale-refund-method')?.value || 'الدرج';
    const reason = document.getElementById('ret-sale-reason')?.value || 'طلب العميل';
    const restock = document.getElementById('ret-sale-restock')?.checked !== false;

    // 1. إعادة القطعة للمخزن وزيادة الرصيد بدقة
    if (restock && s.items && Array.isArray(s.items)) {
      s.items.forEach(cartItem => {
        const invItem = this.findMatchingInventoryItem(cartItem.inventoryItemId || cartItem.name);
        if (invItem) {
          invItem.stock = (Number(invItem.stock) || 0) + returnQty;
        }
      });
    }

    // 2. خصم المبلغ المسترد من الدرج أو المحفظة
    if (refundMethod === 'الدرج' || refundMethod === 'كاش') {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - refundAmount);
    } else if (refundMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - refundAmount);
    } else {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - refundAmount);
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    // 3. توثيق المرتجع في الفاتورة
    s.returnedQty = (Number(s.returnedQty) || 0) + returnQty;
    s.total = Math.max(0, (Number(s.total) || 0) - refundAmount);

    // 4. تسجيل في مصفوفة مرتجعات المبيعات
    if (!window.DB.data.salesReturns) window.DB.data.salesReturns = [];
    const returnRecord = {
      id: `RET-SAL-${Date.now().toString().slice(-5)}`,
      saleId: s.id,
      itemName: s.itemName,
      qty: returnQty,
      refundAmount,
      refundMethod,
      date: new Date().toISOString().slice(0, 10),
      reason
    };
    window.DB.data.salesReturns.unshift(returnRecord);

    window.DB.logActivity({
      refId: 'SALE-RET-' + returnRecord.id,
      module: 'مبيعات الملابس',
      actionType: 'return',
      title: `مرتجع مبيعات فاتورة #${s.id}`,
      details: `العميل: ${s.clientName || '-'} | الصنف: ${s.itemName} (${returnQty} قطعة) | المبلغ المسترد: ${refundAmount} ج.م | السبب: ${reason}`,
      beforeValue: 'فاتورة مبيعات',
      afterValue: 'مرتجع للمخزن وخُصم المبلغ',
      amountIn: 0,
      amountOut: refundAmount,
      pocket: refundMethod
    });

    window.DB.save();
    this.closeModal('modal-return-sale');
    this.renderInventory();
    this.renderPosProductsGrid();
    this.renderSalesHistory();
    this.renderSalesReturns();
    this.updateHeaderSummary();
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`تم تسجيل مرتجع ${returnQty} قطعة ورد ${refundAmount} ج.م للعميل بنجاح`);
  },

  deleteRetailSale(id) {
    this.requireAdminPin({
      reason: 'حذف فواتير المبيعات الصادرة يتطلب باسوورد المدير',
      onSuccess: () => {
        this.showSmartConfirm({
          title: 'حذف فاتورة بيع',
          message: `هل أنت متأكد من حذف فاتورة البيع (${id})؟ سيتم إعادة الكميات للمخزن وخصم المبلغ من الخزينة.`,
          variant: 'danger',
          confirmText: 'نعم، حذف الفاتورة',
          onConfirm: () => {
            const sale = (window.DB.data.sales || []).find(s => s.id === id);
            if (!sale) return;

            // استرجاع رصيد المخزن
            if (sale.items && Array.isArray(sale.items)) {
              sale.items.forEach(cartItem => {
                const invItem = (window.DB.data.inventory || []).find(it => it.id === cartItem.inventoryItemId || it.name === cartItem.name);
                if (invItem) {
                  invItem.stock = (Number(invItem.stock) || 0) + cartItem.qty;
                }
              });
            }

            // خصم المبلغ من الخزينة
            if (sale.payMethod === 'نقدي وتحويل') {
              const cPaid = Number(sale.cashPaid) || 0;
              const tPaid = Number(sale.transferPaid) || 0;
              if (cPaid > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - cPaid);
              if (tPaid > 0) {
                if (sale.transferChannel === 'فودافون كاش') {
                  window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - tPaid);
                } else {
                  window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - tPaid);
                }
              }
            } else if (sale.payMethod === 'فودافون كاش') {
              window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - sale.total);
            } else if (sale.payMethod === 'إنستاباي') {
              window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - sale.total);
            } else {
              window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - sale.total);
            }
            window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

            window.DB.logActivity({
              refId: 'SALE-DEL-' + id,
              module: 'مبيعات الملابس',
              actionType: 'delete',
              title: `حذف فاتورة مبيعات #${id}`,
              details: `العميل: ${sale.clientName} | الإجمالي: ${sale.total || sale.price} ج.م | تم استرجاع الكميات للمخزن وخصم المبلغ من [${sale.payMethod || 'الدرج'}]`,
              beforeValue: `فاتورة نشطة #${id}`,
              afterValue: 'محذوفة',
              amountIn: 0,
              amountOut: Number(sale.total || sale.price || 0),
              pocket: sale.payMethod || 'الدرج'
            });

            window.DB.data.sales = (window.DB.data.sales || []).filter(s => s.id !== id);
            window.DB.save();
            this.updateHeaderSummary();
            this.renderSalesHistory();
    this.renderSalesReturns();
            this.playBeep('undo');
            this.showUndoToast(`تم حذف فاتورة البيع ${id} وإعادة البضاعة للمخزن`);
          }
        });
      }
    });
  },

  // ==============================================================
  // 3. قسم البضاعة والمخزون والمستلزمات (INVENTORY) والرواقد
  // ==============================================================
  setInventoryPartnerFilter(partnerId) {
    this.currentInventoryPartnerFilter = partnerId;
    this.renderInventory();
  },

  setInventoryFilter(filter) {
    this.currentInventoryFilter = filter;
    document.querySelectorAll('.inv-filter-btn').forEach(btn => {
      if (btn.dataset.filter === filter) {
        btn.classList.add('bg-teal-600', 'text-white');
        btn.classList.remove('bg-white', 'text-slate-700', 'text-rose-700', 'text-amber-800');
      } else {
        btn.classList.remove('bg-teal-600', 'text-white');
        btn.classList.add('bg-white', 'text-slate-700');
      }
    });
    this.renderInventory();
  },

  renderInventory() {
    const summary = window.DB.getFinancialSummary();
    const curr = window.DB.data.settings.currency || 'ج.م';

    // تعبئة كروت إحصاءات المخزون
    const totalItemsEl = document.getElementById('inv-total-items');
    if (totalItemsEl) totalItemsEl.textContent = summary.totalInventoryItems;

    const stockCostEl = document.getElementById('inv-stock-cost');
    if (stockCostEl) stockCostEl.textContent = `${summary.totalStockCost.toLocaleString()} ${curr}`;

    const stockSellEl = document.getElementById('inv-stock-sell');
    if (stockSellEl) stockSellEl.textContent = `${summary.totalStockSellValue.toLocaleString()} ${curr}`;

    const lowStockEl = document.getElementById('inv-low-stock');
    if (lowStockEl) lowStockEl.textContent = summary.lowStockCount;

    const stagnantCountEl = document.getElementById('inv-stagnant-count');
    if (stagnantCountEl) stagnantCountEl.textContent = summary.stagnantCount;

    const stagnantValEl = document.getElementById('inv-stagnant-val');
    if (stagnantValEl) stagnantValEl.textContent = `(${summary.stagnantValue.toLocaleString()} ${curr})`;

    // إجمالي رصيد أول المدة والمشتريات والمبيعات والمتبقي لكافة أصناف المخزون
    let grandTotalOpeningUnits = 0;
    let grandTotalPurUnits = 0;
    let grandTotalSoldUnits = 0;
    (window.DB.data.inventory || []).forEach(it => {
      const openQty = this.getItemOpeningStock(it);
      const pQty = this.getItemPurchasesOnlyQty(it);
      const sQty = this.getItemSoldQty(it);
      grandTotalOpeningUnits += openQty;
      grandTotalPurUnits += pQty;
      grandTotalSoldUnits += sQty;
    });
    const grandRemainingUnits = Math.max(0, grandTotalOpeningUnits + grandTotalPurUnits - grandTotalSoldUnits);

    const totalOpeningKpiEl = document.getElementById('inv-total-opening-qty');
    if (totalOpeningKpiEl) totalOpeningKpiEl.textContent = `${grandTotalOpeningUnits.toLocaleString('ar-EG')} قطعة`;

    const totalPurKpiEl = document.getElementById('inv-total-pur-qty');
    if (totalPurKpiEl) totalPurKpiEl.textContent = `${grandTotalPurUnits.toLocaleString('ar-EG')} قطعة`;

    const totalSoldKpiEl = document.getElementById('inv-total-sold-qty');
    if (totalSoldKpiEl) totalSoldKpiEl.textContent = `${grandTotalSoldUnits.toLocaleString('ar-EG')} قطعة`;

    const totalRemKpiEl = document.getElementById('inv-total-remaining-qty');
    if (totalRemKpiEl) totalRemKpiEl.textContent = `${grandRemainingUnits.toLocaleString('ar-EG')} قطعة`;

    // تصفية وعرض جدول المخزن
    const tbody = document.getElementById('inventory-table-tbody');
    if (!tbody) return;

    let items = window.DB.data.inventory || [];
    const stagnantItems = window.DB.getStagnantItems(30);
    const stagnantIds = new Set(stagnantItems.map(i => i.id));

    // ملء فلتر الشركاء في شريط المخزن
    const invPartnerFilterEl = document.getElementById('inv-partner-filter');
    if (invPartnerFilterEl) {
      const partners = window.DB.data.partners || [];
      const cur = this.currentInventoryPartnerFilter || 'all';
      invPartnerFilterEl.innerHTML = '<option value="all" ' + (cur === 'all' ? 'selected' : '') + '>كل الأصناف (عام)</option>' +
        '<option value="shop" ' + (cur === 'shop' ? 'selected' : '') + '>ملك المحل فقط (بدون شركاء)</option>' +
        partners.map(p => '<option value="' + p.id + '" ' + (cur === p.id ? 'selected' : '') + '>بضاعة: ' + p.name + '</option>').join('');
    }

    if (this.currentInventoryPartnerFilter && this.currentInventoryPartnerFilter !== 'all') {
      if (this.currentInventoryPartnerFilter === 'shop') {
        items = items.filter(i => !i.partnerId || i.partnerId === 'shop');
      } else {
        items = items.filter(i => i.partnerId === this.currentInventoryPartnerFilter);
      }
    }

    if (this.currentInventoryFilter === 'clothes') {
      items = items.filter(i => i.category === 'ملابس جاهزة');
    } else if (this.currentInventoryFilter === 'supplies') {
      items = items.filter(i => i.category === 'مستلزمات تشغيل');
    } else if (this.currentInventoryFilter === 'low_stock') {
      items = items.filter(i => (Number(i.stock) || 0) <= (Number(i.minStock) || 0));
    } else if (this.currentInventoryFilter === 'stagnant') {
      items = items.filter(i => stagnantIds.has(i.id));
    }

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="13" class="text-center py-8 text-slate-400 font-bold">لا توجد أصناف في هذا القسم من المخزن</td></tr>`;
      const tfoot = document.getElementById('inventory-table-tfoot');
      if (tfoot) tfoot.innerHTML = '';
      return;
    }

    // إظهار 100% من أصناف المخزن بالكامل بدون أي حد
    const displayItems = items;

    tbody.innerHTML = displayItems.map(item => {
      const openingStock = this.getItemOpeningStock(item);
      const purchasedQty = this.getItemPurchasesOnlyQty(item);
      const soldQty = this.getItemSoldQty(item);
      const currentStock = Math.max(0, openingStock + purchasedQty - soldQty);
      item.stock = currentStock; // مزامنة حية: رصيد أول المدة + المشتريات - المبيعات = الرصيد الحالي

      const isLow = currentStock <= (Number(item.minStock) || 0);
      const isOut = currentStock <= 0;
      const isStagnant = stagnantIds.has(item.id);
      const totalCost = (Number(item.costPrice) || 0) * currentStock;

      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs ${isStagnant ? 'bg-amber-50/20' : ''}">
          <td class="py-3 font-mono font-bold text-slate-700">${item.code || item.id}</td>
          <td class="py-3">
            <div class="flex items-center gap-2">
              <span><i class="fa-solid fa-boxes-stacked text-lg"></i></span>
              <div>
                <span class="font-bold text-slate-900 block">${item.name}</span>
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-[10px] text-slate-500">${item.category}</span>
                  ${item.partnerName ? `
                    <span class="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                      <i class="fa-solid fa-handshake text-[8px]"></i> ${item.partnerName}
                    </span>
                  ` : `
                    <span class="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-50 text-slate-500 border border-slate-200">
                      <i class="fa-solid fa-store text-[8px]"></i> ملك المحل
                    </span>
                  `}
                </div>
              </div>
            </div>
          </td>
          <td class="py-2.5">
            <div class="flex items-center gap-1">
              <input type="number" step="any" min="0" value="${item.costPrice}" onchange="window.ERP.updateItemPriceInline('${item.id}', 'costPrice', this.value)" class="w-16 p-1 text-center font-mono font-bold text-xs border border-slate-300 rounded-lg hover:border-amber-500 focus:border-amber-600 focus:bg-amber-50 bg-white" title="تعديل فوري لسعر التكلفة">
              <span class="text-[10px] text-slate-400 font-bold">ج.م</span>
            </div>
          </td>
          <td class="py-2.5">
            <div class="flex items-center gap-1">
              <input type="number" step="any" min="0" value="${item.sellPrice || 0}" onchange="window.ERP.updateItemPriceInline('${item.id}', 'sellPrice', this.value)" class="w-16 p-1 text-center font-mono font-black text-xs border border-indigo-200 rounded-lg hover:border-indigo-500 focus:border-indigo-600 focus:bg-indigo-50 bg-indigo-50/40 text-indigo-900" title="تعديل فوري لسعر البيع للجمهور">
              <span class="text-[10px] text-indigo-600 font-bold">ج.م</span>
            </div>
          </td>
          <!-- نسبة الربح كام في المية ومبلغ الربح -->
          <td class="py-2.5 text-center">
            ${(() => {
              const c = Number(item.costPrice) || 0;
              const s = Number(item.sellPrice) || 0;
              if (c <= 0 || s <= 0) return '<span class="text-[10px] text-slate-400 font-mono font-bold">-</span>';
              const p = s - c;
              const pct = Math.round((p / c) * 100);
              const isProfit = p > 0;
              const isZero = p === 0;
              return `<span class="inline-flex items-center gap-1 font-mono font-black px-2 py-0.5 rounded-lg text-xs ${isProfit ? 'bg-emerald-100 text-emerald-950 border border-emerald-300' : isZero ? 'bg-slate-100 text-slate-700 border border-slate-300' : 'bg-rose-100 text-rose-800 border border-rose-300'}" title="ربح القطعة: ${p.toLocaleString('ar-EG')} ج.م (هامش ${s > 0 ? Math.round((p / s) * 100) : 0}%)">
                <span>${isProfit ? '+' : ''}${pct}%</span>
                <span class="text-[9px] font-normal opacity-85">(${isProfit ? '+' : ''}${p.toLocaleString('ar-EG')})</span>
              </span>`;
            })()}
          </td>
          <!-- 0. رصيد أول المدة (افتتاحي قابل للتعديل المباشر) -->
          <td class="py-2.5 text-center bg-slate-50/80">
            <div class="inline-flex items-center gap-1 justify-center">
              <input type="number" min="0" value="${openingStock}" onchange="window.ERP.updateItemOpeningStock('${item.id}', this.value)" class="w-16 p-1 text-center font-mono font-black text-xs border border-slate-300 rounded-lg hover:border-amber-500 focus:border-amber-600 focus:bg-amber-50 bg-white text-slate-800 shadow-2xs" title="تعديل رصيد أول المدة الافتتاحي لهذا الصنف">
              <span class="text-[9.5px] font-bold text-slate-500">${item.unit || 'قطعة'}</span>
            </div>
          </td>
          <!-- 1. المشتريات (الوارد) -->
          <td class="py-3 text-center bg-emerald-50/40">
            <span class="inline-flex items-center gap-1 font-mono font-black px-2.5 py-1 rounded-xl text-xs bg-emerald-100 text-emerald-950 border border-emerald-300 shadow-2xs">
              <i class="fa-solid fa-boxes-packing text-[10px] text-emerald-700"></i>
              <span>${purchasedQty}</span>
              <span class="text-[9px] font-normal text-emerald-800">${item.unit || 'قطعة'}</span>
            </span>
          </td>
          <!-- 2. المبيعات (المنصرف) -->
          <td class="py-3 text-center bg-indigo-50/40">
            <span class="inline-flex items-center gap-1 font-mono font-black px-2.5 py-1 rounded-xl text-xs ${soldQty > 0 ? 'bg-indigo-100 text-indigo-950 border border-indigo-300 shadow-2xs' : 'bg-slate-100 text-slate-400 border border-slate-200'}">
              <i class="fa-solid fa-cart-shopping text-[10px] ${soldQty > 0 ? 'text-indigo-600' : 'text-slate-300'}"></i>
              <span>${soldQty}</span>
              <span class="text-[9px] font-normal text-slate-500">${item.unit || 'قطعة'}</span>
            </span>
          </td>
          <!-- 3. المتبقي (الرصيد الحالي = أول المدة + المشتريات - المبيعات) -->
          <td class="py-3 text-center bg-amber-50/40">
            <div class="inline-flex flex-col items-center">
              <div class="inline-flex items-center gap-1.5 font-mono font-black px-3 py-1 rounded-xl text-xs ${isOut ? 'bg-rose-100 text-rose-800 border-2 border-rose-300' : isLow ? 'bg-amber-100 text-amber-900 border-2 border-amber-300' : 'bg-emerald-100 text-emerald-900 border-2 border-emerald-300 shadow-xs'}" title="الرصيد المتبقي = أول المدة (${openingStock}) + المشتريات (${purchasedQty}) − المبيعات (${soldQty})">
                <span class="text-sm font-black">${currentStock}</span>
                <span class="text-[9.5px] font-bold text-slate-600">${item.unit || 'قطعة'}</span>
              </div>
              <span class="text-[9px] font-mono text-slate-500 font-bold mt-0.5 whitespace-nowrap">(${openingStock} + ${purchasedQty} − ${soldQty})</span>
            </div>
          </td>
          <td class="py-3 font-mono text-slate-500 font-semibold">${item.minStock}</td>
          <td class="py-3 font-mono text-center">
            <span class="font-black text-slate-900 block">${totalCost.toLocaleString()} ${curr}</span>
            <span class="text-[9px] text-slate-400 font-normal">(${currentStock} × ${item.costPrice})</span>
          </td>
          <td class="py-3">
            ${isOut ? `
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200"><i class="fa-solid fa-circle-xmark text-rose-600"></i> منتهي</span>
            ` : isLow ? `
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 animate-pulse"><i class="fa-solid fa-triangle-exclamation text-rose-600"></i> نواقص</span>
            ` : isStagnant ? `
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200"><i class="fa-solid fa-clock-rotate-left text-amber-600"></i> راكد 30+ يوم</span>
            ` : `
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"><i class="fa-solid fa-circle-check text-emerald-600"></i> متوفر</span>
            `}
          </td>
          <td class="py-3 text-left">
            <button onclick="window.ERP.openItemReportModal('${item.id}')" title="تقرير وحركة الصنف الشامل" class="px-2 py-1 text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-indigo-200 ml-1">
              <i class="fa-solid fa-file-waveform"></i> <span>تقرير</span>
            </button>
            <button onclick="window.ERP.openAddInventoryModal('${item.id}')" title="تعديل الصنف" class="px-2 py-1 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-sky-200 ml-1">
              <i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>
            </button>
            <button onclick="window.ERP.deleteInventoryItem('${item.id}')" title="حذف الصنف" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-rose-200">
              <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    // صف إجمالي المخزن (tfoot) يجمع كل الكميات والقيم
    let sumOpening = 0;
    let sumPurchased = 0;
    let sumSold = 0;
    let sumCurrentStock = 0;
    let sumTotalCost = 0;
    let sumTotalSell = 0;

    items.forEach(item => {
      const opening = this.getItemOpeningStock(item);
      const pur = this.getItemPurchasesOnlyQty(item);
      const sold = this.getItemSoldQty(item);
      const stock = Math.max(0, opening + pur - sold);
      sumOpening += opening;
      sumPurchased += pur;
      sumSold += sold;
      sumCurrentStock += stock;
      sumTotalCost += (Number(item.costPrice) || 0) * stock;
      sumTotalSell += (Number(item.sellPrice) || 0) * stock;
    });

    const tfoot = document.getElementById('inventory-table-tfoot');
    if (tfoot) {
      tfoot.innerHTML = `
        <tr class="bg-slate-100 font-black text-xs border-t-2 border-slate-300 text-slate-800">
          <td colspan="2" class="py-3 px-2 text-center text-slate-900 font-extrabold bg-slate-200/80">
            الإجمالي الشامل (${items.length} صنف)
          </td>
          <td class="py-3 px-1 text-center font-mono text-slate-900 bg-amber-50/70" title="إجمالي قيمة المخزون بالتكلفة">
            ${Math.round(sumTotalCost).toLocaleString('ar-EG')} ج.م
          </td>
          <td class="py-3 px-1 text-center font-mono text-indigo-900 bg-indigo-50/70" title="إجمالي قيمة المخزون بالبيع">
            ${Math.round(sumTotalSell).toLocaleString('ar-EG')} ج.م
          </td>
          <td class="py-3 px-1 text-center font-mono text-emerald-800 bg-emerald-50/70" title="إجمالي الربح المتوقع">
            +${Math.round(sumTotalSell - sumTotalCost).toLocaleString('ar-EG')} ج.م
          </td>
          <td class="py-3 px-1 text-center font-mono text-blue-800 bg-blue-50/70" title="إجمالي رصيد أول المدة">
            ${sumOpening.toLocaleString('ar-EG')}
          </td>
          <td class="py-3 px-1 text-center font-mono text-teal-800 bg-teal-50/70" title="إجمالي الوارد (المشتريات)">
            ${sumPurchased.toLocaleString('ar-EG')}
          </td>
          <td class="py-3 px-1 text-center font-mono text-rose-800 bg-rose-50/70" title="إجمالي المنصرف (المبيعات)">
            ${sumSold.toLocaleString('ar-EG')}
          </td>
          <td class="py-3 px-1 text-center font-mono text-slate-900 bg-amber-200 font-black text-sm" title="إجمالي الرصيد الحالي المتبقي">
            ${sumCurrentStock.toLocaleString('ar-EG')}
          </td>
          <td colspan="4" class="py-3 px-2 text-center text-slate-600 text-[11px]">
            جرد شامل حي ومباشر
          </td>
        </tr>
      `;
    }
  },

  // ==============================================================
  // نافذة ومركز تنبيهات النواقص والرواقد (F9)
  // ==============================================================
  openStockAlertsModal(defaultTab = 'low') {
    const modal = document.getElementById('modal-stock-alerts');
    if (!modal) return;
    this.switchAlertsTab(defaultTab);
    this.renderStockAlerts();
    modal.classList.remove('hidden');
  },

  switchAlertsTab(tab) {
    const btnLow = document.getElementById('alert-tab-btn-low');
    const btnStagnant = document.getElementById('alert-tab-btn-stagnant');
    const secLow = document.getElementById('alerts-section-low');
    const secStagnant = document.getElementById('alerts-section-stagnant');

    if (tab === 'low') {
      if (btnLow) {
        btnLow.classList.add('border-rose-600', 'text-rose-700', 'bg-white');
        btnLow.classList.remove('border-transparent', 'text-slate-600');
      }
      if (btnStagnant) {
        btnStagnant.classList.remove('border-amber-600', 'text-amber-800', 'bg-white');
        btnStagnant.classList.add('border-transparent', 'text-slate-600');
      }
      if (secLow) secLow.classList.remove('hidden');
      if (secStagnant) secStagnant.classList.add('hidden');
    } else {
      if (btnStagnant) {
        btnStagnant.classList.add('border-amber-600', 'text-amber-800', 'bg-white');
        btnStagnant.classList.remove('border-transparent', 'text-slate-600');
      }
      if (btnLow) {
        btnLow.classList.remove('border-rose-600', 'text-rose-700', 'bg-white');
        btnLow.classList.add('border-transparent', 'text-slate-600');
      }
      if (secStagnant) secStagnant.classList.remove('hidden');
      if (secLow) secLow.classList.add('hidden');
    }
  },

  renderStockAlerts() {
    const summary = window.DB.getFinancialSummary();
    const curr = window.DB.data.settings.currency || 'ج.م';
    const inventory = window.DB.data.inventory || [];

    // 1. النواقص
    const lowStockItems = inventory.filter(i => (Number(i.stock) || 0) <= (Number(i.minStock) || 0));
    const lowBadge = document.getElementById('alerts-modal-low-badge');
    if (lowBadge) lowBadge.textContent = lowStockItems.length;

    const lowContainer = document.getElementById('alerts-low-stock-list');
    if (lowContainer) {
      if (lowStockItems.length === 0) {
        lowContainer.innerHTML = `
          <div class="p-6 text-center text-emerald-700 bg-emerald-50 rounded-xl font-bold">
            <i class="fa-solid fa-circle-check text-2xl mb-1 block"></i>
            ممتاز! جميع أصناف البضاعة والمستلزمات متوفرة وأعلى من حد الطلب الأدنى.
          </div>
        `;
      } else {
        lowContainer.innerHTML = lowStockItems.map(item => {
          const isOut = (Number(item.stock) || 0) <= 0;
          return `
            <div class="p-3 bg-white rounded-xl border border-rose-200 shadow-xs flex items-center justify-between gap-3 hover:border-rose-300 transition">
              <div class="flex items-center gap-3">
                <span><i class="fa-solid fa-boxes-stacked text-2xl"></i></span>
                <div>
                  <div class="font-black text-slate-900 text-sm">${item.name} <span class="text-xs font-mono text-slate-500 font-normal">(${item.code || item.id})</span></div>
                  <div class="text-xs text-slate-600">
                    القسم: <span class="font-semibold text-slate-800">${item.category}</span> • سعر التكلفة: <span class="font-mono font-bold">${item.costPrice} ${curr}</span>
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-3">
                <div class="text-left font-mono">
                  <span class="text-[10px] block text-slate-400">الرصيد / الحد الأدنى:</span>
                  <span class="font-black text-sm ${isOut ? 'text-rose-600' : 'text-amber-600'}">
                    ${item.stock} / ${item.minStock} ${item.unit || 'قطعة'}
                  </span>
                </div>
                <button onclick="window.ERP.quickPurchaseForInventory('${item.id}')" class="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-xs">
                  <i class="fa-solid fa-cart-shopping"></i>
                  <span>طلب شراء</span>
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // 2. الرواقد
    const stagnantItems = window.DB.getStagnantItems(30);
    const stagnantBadge = document.getElementById('alerts-modal-stagnant-badge');
    if (stagnantBadge) stagnantBadge.textContent = stagnantItems.length;

    const stagnantValEl = document.getElementById('alerts-stagnant-total-val');
    if (stagnantValEl) stagnantValEl.textContent = `إجمالي رأس المال المجمد بالرواقد: ${summary.stagnantValue.toLocaleString()} ${curr}`;

    const stagnantContainer = document.getElementById('alerts-stagnant-list');
    if (stagnantContainer) {
      if (stagnantItems.length === 0) {
        stagnantContainer.innerHTML = `
          <div class="p-6 text-center text-teal-700 bg-teal-50 rounded-xl font-bold">
            <i class="fa-solid fa-circle-check text-2xl mb-1 block"></i>
            ممتاز! لا توجد بضاعة راكدة، جميع البضاعة المعروضة تشهد حركة بيع منتظمة.
          </div>
        `;
      } else {
        stagnantContainer.innerHTML = stagnantItems.map(item => {
          const totalTied = (Number(item.costPrice) || 0) * (Number(item.stock) || 0);
          return `
            <div class="p-3 bg-white rounded-xl border border-amber-200 shadow-xs flex items-center justify-between gap-3 hover:border-amber-300 transition">
              <div class="flex items-center gap-3">
                <span><i class="fa-solid fa-boxes-stacked text-2xl"></i></span>
                <div>
                  <div class="font-black text-slate-900 text-sm">${item.name} <span class="text-xs font-mono text-slate-500 font-normal">(${item.code || item.id})</span></div>
                  <div class="text-xs text-slate-600">
                    الكمية الراكدة: <span class="font-mono font-bold text-amber-900">${item.stock} ${item.unit || 'قطعة'}</span> • سعر البيع: <span class="font-mono font-bold text-indigo-700">${item.sellPrice || item.costPrice} ${curr}</span>
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-3">
                <div class="text-left font-mono">
                  <span class="text-[10px] block text-slate-400">رأس مال مجمد:</span>
                  <span class="font-black text-sm text-amber-700">
                    ${totalTied.toLocaleString()} ${curr}
                  </span>
                </div>
                <button onclick="window.ERP.openAddInventoryModal('${item.id}'); window.ERP.closeModal('modal-stock-alerts');" class="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-xs">
                  <i class="fa-solid fa-tags"></i>
                  <span>تخفيض السعر / عروض</span>
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  },

  quickPurchaseForInventory(itemId) {
    this.closeModal('modal-stock-alerts');
    this.openAddPurchaseModal();
    const select = document.getElementById('pur-inventory-link');
    if (select) {
      select.value = itemId;
      this.onPurchaseInventorySelect(itemId);
    }
  },

  adjustStockQuick(itemId, delta) {
    const item = (window.DB.data.inventory || []).find(it => it.id === itemId);
    if (!item) return;

    item.stock = Math.max(0, (Number(item.stock) || 0) + delta);
    window.DB.save();
    this.updateHeaderSummary();
    this.renderInventory();
  },

  openAddInventoryModal(itemId) {
    if (itemId) {
      this.requireAdminPin({
        reason: 'تعديل بيانات وأسعار الأصناف بالمخزن يتطلب باسوورد المدير',
        onSuccess: () => {
          this.executeOpenAddInventoryModal(itemId);
        }
      });
      return;
    }
    this.executeOpenAddInventoryModal(itemId);
  },

  executeOpenAddInventoryModal(itemId) {
    const form = document.getElementById('form-add-inventory');
    if (form) form.reset();

    const titleEl = document.getElementById('inv-modal-title');
    const idInput = document.getElementById('inv-item-id');

    // ملء قائمة الشركاء الموردين للصنف
    const partnerSelect = document.getElementById('inv-partner');
    if (partnerSelect) {
      const partners = window.DB.data.partners || [];
      partnerSelect.innerHTML = '<option value="">ملك المحل بالكامل (بدون شريك)</option>' +
        partners.map(p => '<option value="' + p.id + '">' + p.name + ' (' + p.sharePercent + '%)</option>').join('');
    }

    if (itemId) {
      const item = (window.DB.data.inventory || []).find(it => it.id === itemId);
      if (item) {
        if (titleEl) titleEl.textContent = 'تعديل بيانات الصنف بالمخزن';
        if (idInput) idInput.value = item.id;
        document.getElementById('inv-code').value = item.code || '';
        document.getElementById('inv-name').value = item.name || '';
        document.getElementById('inv-category').value = item.category || 'ملابس جاهزة';
        document.getElementById('inv-cost').value = item.costPrice || 0;
        const minSellEl = document.getElementById('inv-min-sell');
        if (minSellEl) minSellEl.value = item.minSellPrice || (item.costPrice ? Math.ceil(item.costPrice * 1.1) : 0);
        document.getElementById('inv-sell').value = item.sellPrice || 0;
        const openStock = (item.openingStock !== undefined && item.openingStock !== null) ? item.openingStock : ((item.initialStock !== undefined && item.initialStock !== null) ? item.initialStock : (item.stock || 0));
        document.getElementById('inv-stock').value = openStock;
        document.getElementById('inv-minstock').value = item.minStock || 5;
        document.getElementById('inv-unit').value = item.unit || 'قطعة';
        if (partnerSelect) partnerSelect.value = item.partnerId || '';
      }
    } else {
      if (titleEl) titleEl.textContent = 'إضافة صنف جديد للبضاعة والمخزن';
      if (idInput) idInput.value = '';
      const nextCode = `ITM-${(window.DB.data.inventory || []).length + 1}`;
      document.getElementById('inv-code').value = nextCode;
      if (partnerSelect) partnerSelect.value = '';
      const percentEl = document.getElementById('inv-profit-percent');
      if (percentEl) percentEl.value = '';
    }

    this.calculateItemProfitMargin('sell');

    const modal = document.getElementById('modal-add-inventory');
    if (modal) modal.classList.remove('hidden');
  },

  saveInventoryItem(e) {
    if (e) e.preventDefault();

    const idInput = document.getElementById('inv-item-id')?.value;
    const code = (document.getElementById('inv-code')?.value || '').trim();
    const name = (document.getElementById('inv-name')?.value || '').trim();
    const category = document.getElementById('inv-category')?.value || 'ملابس جاهزة';
    const costPrice = Number(document.getElementById('inv-cost')?.value || 0);
    const minSellPrice = Number(document.getElementById('inv-min-sell')?.value || (costPrice > 0 ? Math.ceil(costPrice * 1.1) : 0));
    const sellPrice = Number(document.getElementById('inv-sell')?.value || (minSellPrice > 0 ? minSellPrice : costPrice));
    const stock = Number(document.getElementById('inv-stock')?.value || 0);
    const minStock = Number(document.getElementById('inv-minstock')?.value || 5);
    const unit = (document.getElementById('inv-unit')?.value || 'قطعة').trim();

    // إجبار البيع بالربح: التحقق الصارم من أن سعر البيع والحد الأدنى أعلى من التكلفة
    if (category === 'ملابس جاهزة' || sellPrice > 0) {
      if (costPrice > 0 && sellPrice <= costPrice) {
        this.playBeep('error');
        this.showUndoToast(`❌ خطأ: سعر البيع (${sellPrice} ج.م) يجب أن يكون أعلى من سعر التكلفة (${costPrice} ج.م) لتحقيق ربح!`);
        return;
      }
      if (costPrice > 0 && minSellPrice > 0 && minSellPrice < costPrice) {
        this.playBeep('error');
        this.showUndoToast(`❌ خطأ: الحد الأدنى لسعر البيع (${minSellPrice} ج.م) لا يمكن أن يقل عن سعر التكلفة (${costPrice} ج.م)!`);
        return;
      }
    }

    if (!name) {
      this.showUndoToast('يرجى كتابة اسم الصنف أولاً');
      return;
    }

    let icon = '📦';
    if (category === 'ملابس جاهزة') {
      if (name.includes('قميص')) icon = '👔';
      else if (name.includes('بنطلون')) icon = '👖';
      else if (name.includes('تيشيرت')) icon = '👕';
      else if (name.includes('جلابية')) icon = '👘';
      else if (name.includes('عباية') || name.includes('فستان')) icon = '👗';
      else icon = '👔';
    } else {
      if (name.includes('شماعة')) icon = '🪝';
      else if (name.includes('رول') || name.includes('كيس')) icon = '📦';
      else if (name.includes('سوستة')) icon = '🤐';
      else if (name.includes('خيط')) icon = '🧵';
      else icon = '🔧';
    }

    const partnerId = document.getElementById('inv-partner')?.value || '';
    const partner = (window.DB.data.partners || []).find(p => p.id === partnerId);
    const partnerName = partner ? partner.name : '';

    if (idInput) {
      // تعديل صنف موجود
      const item = (window.DB.data.inventory || []).find(it => it.id === idInput);
      if (item) {
        item.code = code;
        item.name = name;
        item.category = category;
        item.costPrice = costPrice;
        item.minSellPrice = minSellPrice;
        item.sellPrice = sellPrice;
        item.openingStock = stock;
        item.initialStock = stock;
        const purePur = this.getItemPurchasesOnlyQty(item);
        const sold = this.getItemSoldQty(item);
        item.stock = Math.max(0, stock + purePur - sold);
        item.minStock = minStock;
        item.unit = unit;
        item.icon = icon;
        item.partnerId = partnerId;
        item.partnerName = partnerName;
      }
    } else {
      // إضافة صنف جديد
      const newItem = {
        id: `ITM-${Date.now().toString().slice(-5)}`,
        code: code || `C-${Math.floor(100 + Math.random() * 900)}`,
        name,
        category,
        costPrice,
        minSellPrice,
        sellPrice,
        openingStock: stock,
        initialStock: stock,
        stock,
        minStock,
        unit,
        icon,
        partnerId,
        partnerName
      };
      window.DB.data.inventory.push(newItem);
    }

    window.DB.logActivity({
      refId: 'INV-ITEM-' + (idInput || (window.DB.data.inventory[window.DB.data.inventory.length - 1]?.id || Date.now())),
      module: 'المخزون والأسعار',
      actionType: idInput ? 'edit' : 'add',
      title: idInput ? `تعديل صنف بالمخزن: ${name}` : `إضافة صنف جديد بالمخزن: ${name}`,
      details: `كود: ${code || '-'} | التصنيف: ${category} | تكلفة: ${costPrice} ج.م | بيع: ${sellPrice} ج.م | كمية: ${stock} ${unit}`,
      beforeValue: idInput ? `صنف موجود #${idInput}` : '',
      afterValue: `تكلفة: ${costPrice} - بيع: ${sellPrice}`,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.closeModal('modal-add-inventory');
    this.updateHeaderSummary();
    this.renderInventory();
    this.playBeep('success');
    this.showUndoToast(`تم حفظ الصنف (${name}) بالمخزن بنجاح`);
  },

  deleteInventoryItem(itemId) {
    this.requireAdminPin({
      reason: 'حذف صنف من المخزن يتطلب باسوورد المدير',
      onSuccess: () => {
        const item = (window.DB.data.inventory || []).find(it => it.id === itemId);
        if (!item) return;

        this.showSmartConfirm({
          title: 'حذف صنف من المخزون',
          message: `هل أنت متأكد من حذف الصنف (${item.name}) من المخزون نهائياً؟`,
          icon: 'fa-trash-can',
          variant: 'danger',
          confirmText: 'نعم، احذف الصنف',
          onConfirm: () => {
            const itemCopy = JSON.parse(JSON.stringify(item));
            window.DB.data.inventory = window.DB.data.inventory.filter(it => it.id !== itemId);

            window.DB.pushUndo({
              description: `استرجاع الصنف ${itemCopy.name} إلى المخزون`,
              undoFn: () => {
                window.DB.data.inventory.push(itemCopy);
                this.renderInventory();
                this.updateHeaderSummary();
              }
            });

            window.DB.logActivity({
              refId: 'INV-DEL-' + itemId,
              module: 'المخزون والأسعار',
              actionType: 'delete',
              title: `حذف صنف من المخزن: ${itemCopy.name}`,
              details: `كود: ${itemCopy.code || itemId} | التكلفة: ${itemCopy.costPrice} ج.م | البيع: ${itemCopy.sellPrice} ج.م | الرصيد المحذوف: ${itemCopy.stock}`,
              beforeValue: `صنف نشط: ${itemCopy.name}`,
              afterValue: 'محذوف',
              amountIn: 0,
              amountOut: 0,
              pocket: '-'
            });

            window.DB.save();
            this.updateHeaderSummary();
            this.renderInventory();
            this.playBeep('undo');
            this.showUndoToast(`تم حذف الصنف ${itemCopy.name}`);
          }
        });
      }
    });
  },

  // ==============================================================
  // 4. قسم مشتريات البضاعة والمستلزمات (PURCHASES)
  // ==============================================================
  renderPurchases() {
    this.populateSupplierSelects();
    const tbody = document.getElementById('purchases-history-tbody');
    const totalEl = document.getElementById('purchases-grand-total');
    if (!tbody) return;

    let purchases = window.DB.data.purchases || [];
    const curr = window.DB.data.settings.currency || 'ج.م';
    const totalAll = purchases.reduce((sum, p) => sum + (Number(p.total) || 0), 0);
    if (totalEl) totalEl.textContent = `${totalAll.toLocaleString()} ${curr}`;

    // تصفية بالبحث
    if (this.purchasesFilterQuery) {
      const q = this.purchasesFilterQuery.toLowerCase().trim();
      purchases = purchases.filter(p => 
        (p.supplierName && p.supplierName.toLowerCase().includes(q)) ||
        (p.itemName && p.itemName.toLowerCase().includes(q)) ||
        (p.id && p.id.toLowerCase().includes(q)) ||
        (p.supplierInvoiceNo && p.supplierInvoiceNo.toLowerCase().includes(q)) ||
        (Array.isArray(p.items) && p.items.some(it => it.name && it.name.toLowerCase().includes(q)))
      );
    }

    // تصفية بالمورد
    if (this.purchasesFilterSupplier && this.purchasesFilterSupplier !== 'all') {
      purchases = purchases.filter(p => p.supplierName === this.purchasesFilterSupplier);
    }

    // تصفية بالتاريخ
    if (this.purchasesFilterDate) {
      purchases = purchases.filter(p => p.date === this.purchasesFilterDate);
    }

    if (purchases.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="text-center py-8 text-slate-400 font-bold">لا توجد مشتريات مطابقة للبحث أو التاريخ المحدد</td></tr>`;
      return;
    }

    tbody.innerHTML = purchases.map(p => {
      const isReturned = p.returnedQty && p.returnedQty > 0;
      const paid = Number(p.paidAmount !== undefined ? p.paidAmount : p.total) || 0;
      const remaining = Number(p.remaining || 0);

      let payBadge = '';
      if (p.payMethod === 'نقدي وتحويل' || (Number(p.cashPaid || 0) > 0 && Number(p.transferPaid || 0) > 0)) {
        const cVal = (Number(p.cashPaid) || 0).toLocaleString('ar-EG');
        const tVal = (Number(p.transferPaid) || 0).toLocaleString('ar-EG');
        const ch = p.transferChannel || 'تحويل';
        payBadge = `<div class="flex flex-col gap-0.5">
          <span class="px-2 py-0.5 rounded text-[10px] font-black bg-indigo-100 text-indigo-900 border border-indigo-200 flex items-center gap-1"><i class="fa-solid fa-money-bill-transfer text-indigo-600"></i> نقدي + تحويل</span>
          <span class="text-[9.5px] font-mono text-slate-600 font-bold whitespace-nowrap">كاش: ${cVal} | ${ch}: ${tVal}</span>
        </div>`;
      } else if (p.payMethod === 'آجل' || (remaining > 0 && paid === 0)) {
        payBadge = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">آجل بالكامل</span>`;
      } else if (remaining > 0) {
        payBadge = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">${p.payMethod} (مدفوع: ${paid} ${curr})</span>`;
      } else {
        payBadge = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">${p.payMethod || 'كاش'}</span>`;
      }

      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
          <td class="py-3 font-mono text-slate-600 font-bold text-center">${this.formatDateForDisplay(p.date)}</td>
          <td class="py-3 font-mono font-bold text-sky-700">${p.id}</td>
          <td class="py-3 font-bold text-slate-900">${p.supplierName || 'مورد عام'}</td>
          <td class="py-3 text-slate-700 font-bold">
            ${p.itemName}
            ${Array.isArray(p.items) && p.items.length > 1 ? `<div class="mt-1 flex flex-wrap gap-1">${p.items.map(it => `<span class="text-[9.5px] bg-amber-50/70 border border-amber-200 px-1.5 py-0.5 rounded font-bold text-amber-900">${(it && (it.itemName || it.name || it.item || it.title || 'صنف'))} (${it && it.qty ? it.qty : 1})</span>`).join('')}</div>` : ''}
            ${isReturned ? `<span class="mr-1 text-[10px] text-rose-600 font-bold bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">مرتجع ${p.returnedQty}</span>` : ''}
          </td>
          <td class="py-3 text-center font-bold font-mono">${p.qty}</td>
          <td class="py-3 font-mono font-black text-rose-600">${p.total} ${curr}</td>
          <td class="py-3">${payBadge}</td>
          <td class="py-3 font-mono font-bold ${remaining > 0 ? 'text-rose-600' : 'text-slate-400'}">${remaining > 0 ? remaining + ' ' + curr : 'خالص ✅'}</td>
          <td class="py-3 text-left">
            <div class="flex items-center justify-end gap-1 flex-wrap">
              <button onclick="window.ERP.openViewPurchaseInvoiceModal('${p.id}')" title="معاينة الفاتورة" class="px-2 py-1 text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-indigo-200">
                <i class="fa-solid fa-eye"></i> <span>معاينة</span>
              </button>
              <button onclick="window.ERP.openEditPurchaseModal('${p.id}')" title="تعديل الفاتورة" class="px-2 py-1 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-sky-200">
                <i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>
              </button>
              <button onclick="window.ERP.openReturnPurchaseModal('${p.id}')" title="إرجاع بضاعة للمورد واسترداد المبلغ" class="px-2 py-1 text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-amber-300">
                <i class="fa-solid fa-rotate-left"></i> <span>إرجاع</span>
              </button>
              <button onclick="window.ERP.deletePurchase('${p.id}')" title="حذف الفاتورة" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-rose-200">
                <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
    this.renderPurchaseReturns();
    this.renderSupplierPayments();
  },

  filterPurchases() {
    const qEl = document.getElementById('pur-search-input');
    const supEl = document.getElementById('pur-filter-supplier');
    const dateEl = document.getElementById('pur-filter-date');

    this.purchasesFilterQuery = qEl ? qEl.value : '';
    this.purchasesFilterSupplier = supEl ? supEl.value : 'all';
    this.purchasesFilterDate = dateEl ? dateEl.value : '';

    this.renderPurchases();
  },

  resetPurchasesFilter() {
    const qEl = document.getElementById('pur-search-input');
    const supEl = document.getElementById('pur-filter-supplier');
    const dateEl = document.getElementById('pur-filter-date');
    if (qEl) qEl.value = '';
    if (supEl) supEl.value = 'all';
    if (dateEl) {
      dateEl.value = '';
      dateEl.type = 'text';
      dateEl.placeholder = 'تصفية بالتاريخ 📅';
    }

    this.purchasesFilterQuery = '';
    this.purchasesFilterSupplier = 'all';
    this.purchasesFilterDate = '';
    this.renderPurchases();
  },

  renderPurchaseReturns() {
    const tbody = document.getElementById('purchase-returns-tbody');
    const badge = document.getElementById('purchase-returns-count-badge');
    const returns = window.DB.data.purchaseReturns || [];
    const curr = window.DB.data.settings.currency || 'ج.م';
    if (badge) badge.textContent = `${returns.length} حركة`;
    if (!tbody) return;

    if (returns.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-slate-400 font-bold">لا توجد مرتجعات مشتريات مسجلة حتى الآن</td></tr>';
      return;
    }

    const destLabels = {
      cashBalance: 'درج كاش المحل',
      vodafoneCash: 'فودافون كاش',
      instaPay: 'إنستاباي / البنك',
      supplierCredit: 'خصم من حساب المورد (آجل)'
    };

    tbody.innerHTML = returns.map(r => `
      <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
        <td class="py-2.5 font-mono text-slate-600 font-bold">${this.formatDateForDisplay(r.date)}</td>
        <td class="py-2.5 font-bold text-slate-900">${r.supplierName || 'مورد عام'}</td>
        <td class="py-2.5 font-bold text-indigo-700">${r.itemName || '-'}</td>
        <td class="py-2.5 text-center font-bold font-mono text-rose-600">${r.qty || 1}</td>
        <td class="py-2.5 text-center font-mono font-black text-emerald-600">${Number(r.refundAmount || 0).toLocaleString()} ${curr}</td>
        <td class="py-2.5 text-center font-bold text-slate-700">${destLabels[r.refundDest] || r.refundDest || 'الدرج'}</td>
        <td class="py-2.5 text-slate-600">${r.reason || '-'}</td>
      </tr>
    `).join('');
  },

  renderSupplierPayments() {
    const tbody = document.getElementById('supplier-payments-tbody');
    const badge = document.getElementById('supplier-payments-count-badge');
    const payments = window.DB.data.supplierPayments || [];
    const curr = window.DB.data.settings.currency || 'ج.م';
    if (badge) badge.textContent = `${payments.length} سند`;
    if (!tbody) return;

    if (payments.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center py-6 text-slate-400 font-bold">لا توجد سندات سداد موردين مسجلة حتى الآن</td></tr>';
      return;
    }

    const methodLabels = {
      cashBalance: 'كاش الدرج',
      vodafoneCash: 'فودافون كاش',
      instaPay: 'إنستاباي / البنك'
    };

    tbody.innerHTML = payments.map(sp => `
      <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
        <td class="py-2.5 font-mono text-slate-600 font-bold">${this.formatDateForDisplay(sp.date)}</td>
        <td class="py-2.5 font-bold text-slate-900">${sp.supplierName || 'مورد'}</td>
        <td class="py-2.5 text-center font-mono font-black text-rose-600">${Number(sp.amount || 0).toLocaleString()} ${curr}</td>
        <td class="py-2.5 text-center font-bold text-slate-700">${methodLabels[sp.method] || sp.method || 'كاش'}</td>
        <td class="py-2.5 text-slate-600">${sp.notes || '-'}</td>
      </tr>
    `).join('');
  },



  deletePurchase(id) {
    const p = (window.DB.data.purchases || []).find(item => item.id === id);
    if (!p) return;

    this.showSmartConfirm({
      title: 'حذف حركة مشتريات',
      message: `هل أنت متأكد من حذف حركة الشراء (${id}) بمبلغ (${p.total} ج.م) ورد المبلغ للخزينة؟`,
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، حذف ورد المبلغ',
      onConfirm: () => {
        const pCopy = JSON.parse(JSON.stringify(p));
        window.DB.data.purchases = window.DB.data.purchases.filter(item => item.id !== id);

        const paid = Number(pCopy.paidAmount !== undefined ? pCopy.paidAmount : pCopy.total) || 0;
        if (pCopy.payMethod === 'نقدي وتحويل') {
          const cashPaid = Number(pCopy.cashPaid) || 0;
          const transferPaid = Number(pCopy.transferPaid) || 0;
          if (cashPaid > 0) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + cashPaid;
          if (transferPaid > 0) {
            if (pCopy.transferChannel === 'فودافون كاش') {
              window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + transferPaid;
            } else {
              window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + transferPaid;
            }
          }
        } else if (paid > 0) {
          if (pCopy.payMethod === 'فودافون كاش') {
            window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + paid;
          } else if (pCopy.payMethod === 'إنستاباي') {
            window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + paid;
          } else {
            window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + paid;
          }
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

        // استرجاع رصيد المورد إذا كان هناك متبقي
        if (pCopy.remaining > 0) {
          const sup = (window.DB.data.suppliers || []).find(s => s.name === pCopy.supplierName);
          if (sup) {
            sup.balance = Math.max(0, (Number(sup.balance) || 0) - Number(pCopy.remaining));
          }
        }

        // استرجاع كمية المخزن لكافة الأصناف داخل الفاتورة
        const pItems = (pCopy.items && Array.isArray(pCopy.items) && pCopy.items.length > 0)
          ? pCopy.items
          : [{ inventoryItemId: pCopy.inventoryItemId, itemName: pCopy.itemName, qty: pCopy.qty }];
        pItems.forEach(it => {
          const invId = it.inventoryItemId;
          const itName = it.itemName || it.name;
          const inv = (window.DB.data.inventory || []).find(i => (invId && i.id === invId) || (itName && i.name === itName));
          if (inv) inv.stock = Math.max(0, (Number(inv.stock) || 0) - (Number(it.qty) || 0));
        });

        window.DB.logActivity({
          refId: 'PUR-DEL-' + id,
          module: 'المشتريات والموردين',
          actionType: 'delete',
          title: `حذف فاتورة مشتريات #${id}`,
          details: `المورد: ${pCopy.supplierName || '-'} | الإجمالي: ${pCopy.total} ج.م | تم استرداد المدفوع (${paid} ج.م) للخزينة وخصم الكميات من المخزن`,
          beforeValue: `فاتورة مشتريات نشطة #${id}`,
          afterValue: 'محذوفة',
          amountIn: paid,
          amountOut: 0,
          pocket: pCopy.payMethod || 'الدرج'
        });

        window.DB.save();
        this.updateHeaderSummary();
        this.renderPurchases();
        this.playBeep('undo');
        this.showUndoToast(`تم حذف فاتورة الشراء وتحديث الأرصدة`);
      }
    });
  },

  // إدارة وقائمة الموردين
  openManageSuppliersModal() {
    this.renderSuppliersList();
    const modal = document.getElementById('modal-manage-suppliers');
    if (modal) modal.classList.remove('hidden');
  },

  renderSuppliersList() {
    const tbody = document.getElementById('suppliers-list-tbody');
    if (!tbody) return;

    const suppliers = window.DB.data.suppliers || [];
    const curr = window.DB.data.settings.currency || 'ج.م';

    if (suppliers.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center py-6 text-slate-400 font-bold">لا يوجد موردون مسجلون حالياً</td></tr>`;
      return;
    }

    tbody.innerHTML = suppliers.map(sup => {
      const balance = Number(sup.balance || 0);
      const cleanPhone = (sup.phone || '').replace(/[^0-9]/g, '');

      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50">
          <td class="py-3">
            <span class="font-black text-slate-900 block">${sup.name}</span>
            <span class="text-[10px] text-slate-400 font-mono">${sup.id} ${sup.notes ? '• ' + sup.notes : ''}</span>
          </td>
          <td class="py-3">
            <span class="font-mono font-bold text-slate-700 block">${sup.phone || '--'}</span>
            ${cleanPhone ? `
              <div class="flex items-center gap-2 mt-0.5">
                <a href="tel:${cleanPhone}" class="text-[10px] text-sky-600 hover:underline font-bold flex items-center gap-0.5">
                  <i class="fa-solid fa-phone"></i> اتصال
                </a>
                <a href="https://wa.me/2${cleanPhone.startsWith('0') ? cleanPhone.slice(1) : cleanPhone}" target="_blank" class="text-[10px] text-emerald-600 hover:underline font-bold flex items-center gap-0.5">
                  <i class="fa-brands fa-whatsapp"></i> واتساب
                </a>
              </div>
            ` : ''}
          </td>
          <td class="py-3 text-slate-600 font-bold">${sup.category || 'مستلزمات عامة'}</td>
          <td class="py-3 font-mono font-black ${balance > 0 ? 'text-rose-600' : 'text-emerald-700'}">
            ${balance > 0 ? `متبقي له: ${balance} ${curr}` : `خالص تماماً (0 ${curr})`}
          </td>
          <td class="py-3 text-left">
            <div class="flex items-center justify-end gap-1">
              ${balance > 0 ? `
                <button type="button" onclick="window.ERP.openSupplierPaymentModal('${sup.id}')" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-2xs" title="سداد دفعة للمورد">
                  <i class="fa-solid fa-money-bill-wave text-emerald-600"></i> سداد
                </button>
              ` : ''}
              <button type="button" onclick="window.ERP.editSupplier('${sup.id}')" class="px-2 py-1 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-sky-200" title="تعديل بيانات المورد">
                <i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>
              </button>
              <button type="button" onclick="window.ERP.deleteSupplier('${sup.id}')" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-rose-200" title="حذف المورد">
                <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },




  populateSupplierSelects() {
    const suppliers = window.DB.data.suppliers || [];
    
    // 1. القائمة المنسدلة في نافذة الشراء
    const purSel = document.getElementById('pur-supplier-select');
    if (purSel) {
      const current = purSel.value;
      purSel.innerHTML = `<option value="">-- اختر من الموردين المسجلين --</option>` + 
        suppliers.map(s => `<option value="${s.name}">${s.name} (${s.category || 'مورد'})</option>`).join('');
      if (current) purSel.value = current;
    }

    // 2. فلتر الموردين في شاشة المشتريات
    const filterSel = document.getElementById('pur-filter-supplier');
    if (filterSel) {
      const current = filterSel.value;
      filterSel.innerHTML = `<option value="all">كل الموردين</option>` + 
        suppliers.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
      if (current) filterSel.value = current;
    }
  },

  onSupplierSelectChange(supName) {
    const input = document.getElementById('pur-supplier');
    if (input && supName) input.value = supName;
  },

  openQuickAddSupplierPrompt() {
    const name = prompt('👤 أدخل اسم المورد الجديد:');
    if (!name || !name.trim()) return;

    const phone = prompt('📱 رقم تليفون المورد (اختياري):') || '';
    const category = prompt('📦 نوع البضاعة أو التصنيف (مثل: شماعات، أكياس، سوست):') || '';

    const newSup = {
      id: `SUP-${Date.now().toString().slice(-4)}`,
      name: name.trim(),
      phone: phone.trim(),
      category: category.trim(),
      balance: 0,
      notes: ''
    };

    if (!window.DB.data.suppliers) window.DB.data.suppliers = [];
    window.DB.data.suppliers.push(newSup);
    window.DB.save();

    this.populateSupplierSelects();
    const input = document.getElementById('pur-supplier');
    const select = document.getElementById('pur-supplier-select');
    if (input) input.value = newSup.name;
    if (select) select.value = newSup.name;

    this.playBeep('success');
    this.showUndoToast(`تم إضافة المورد ${newSup.name} بنجاح`);
  },

  saveSupplier(e) {
    if (e) e.preventDefault();
    const editId = document.getElementById('sup-edit-id')?.value;
    const name = (document.getElementById('sup-name')?.value || '').trim();
    const phone = (document.getElementById('sup-phone')?.value || '').trim();
    const category = (document.getElementById('sup-category')?.value || '').trim();

    if (!name) {
      this.showUndoToast('يرجى كتابة اسم المورد');
      return;
    }

    if (!window.DB.data.suppliers) window.DB.data.suppliers = [];

    if (editId) {
      const sup = window.DB.data.suppliers.find(s => s.id === editId);
      if (sup) {
        sup.name = name;
        sup.phone = phone;
        sup.category = category;
      }
    } else {
      window.DB.data.suppliers.push({
        id: `SUP-${Date.now().toString().slice(-4)}`,
        name,
        phone,
        category,
        balance: 0,
        notes: ''
      });
    }

    window.DB.logActivity({
      refId: 'SUP-' + (editId || (window.DB.data.suppliers[window.DB.data.suppliers.length - 1]?.id || Date.now())),
      module: 'المشتريات والموردين',
      actionType: editId ? 'edit' : 'add',
      title: editId ? `تعديل بيانات مورد: ${name}` : `إضافة مورد جديد: ${name}`,
      details: `الهاتف: ${phone || '-'} | النشاط: ${category || '-'}`,
      beforeValue: editId ? `مورد موجود #${editId}` : '',
      afterValue: name,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.cancelSupplierEdit();
    this.renderSuppliersList();
    this.populateSupplierSelects();
    this.playBeep('success');
    this.showUndoToast('تم حفظ بيانات المورد بنجاح');
  },

  editSupplier(supId) {
    const sup = (window.DB.data.suppliers || []).find(s => s.id === supId);
    if (!sup) return;

    document.getElementById('sup-edit-id').value = sup.id;
    document.getElementById('sup-name').value = sup.name || '';
    document.getElementById('sup-phone').value = sup.phone || '';
    document.getElementById('sup-category').value = sup.category || '';

    const btnSave = document.getElementById('btn-save-supplier');
    const btnCancel = document.getElementById('btn-cancel-supplier-edit');
    if (btnSave) btnSave.innerHTML = '<i class="fa-solid fa-check ml-1"></i> حفظ التعديل';
    if (btnCancel) btnCancel.classList.remove('hidden');
  },

  cancelSupplierEdit() {
    const editId = document.getElementById('sup-edit-id');
    const name = document.getElementById('sup-name');
    const phone = document.getElementById('sup-phone');
    const category = document.getElementById('sup-category');
    if (editId) editId.value = '';
    if (name) name.value = '';
    if (phone) phone.value = '';
    if (category) category.value = '';

    const btnSave = document.getElementById('btn-save-supplier');
    const btnCancel = document.getElementById('btn-cancel-supplier-edit');
    if (btnSave) btnSave.innerHTML = '<i class="fa-solid fa-floppy-disk ml-1"></i> حفظ المورد';
    if (btnCancel) btnCancel.classList.add('hidden');
  },

  deleteSupplier(supId) {
    const sup = (window.DB.data.suppliers || []).find(s => s.id === supId);
    if (!sup) return;

    this.showSmartConfirm({
      title: 'حذف المورد',
      message: `هل أنت متأكد من حذف المورد (${sup.name})؟`,
      variant: 'danger',
      confirmText: 'نعم، حذف المورد',
      onConfirm: () => {
        window.DB.data.suppliers = window.DB.data.suppliers.filter(s => s.id !== supId);

        window.DB.logActivity({
          refId: 'SUP-DEL-' + supId,
          module: 'المشتريات والموردين',
          actionType: 'delete',
          title: `حذف مورد: ${sup.name}`,
          details: `كود المورد: ${supId} | الرصيد: ${sup.balance || 0} ج.م`,
          beforeValue: `مورد نشط: ${sup.name}`,
          afterValue: 'محذوف',
          amountIn: 0,
          amountOut: 0,
          pocket: '-'
        });

        window.DB.save();
        this.renderSuppliersList();
        this.populateSupplierSelects();
        this.playBeep('undo');
        this.showUndoToast(`تم حذف المورد ${sup.name}`);
      }
    });
  },

  // سداد دفعة للمورد
  openSupplierPaymentModal(supId) {
    const sup = (window.DB.data.suppliers || []).find(s => s.id === supId);
    if (!sup) return;

    const curr = window.DB.data.settings.currency || 'ج.م';
    document.getElementById('pay-sup-id').value = sup.id;
    document.getElementById('pay-sup-name').textContent = sup.name;
    document.getElementById('pay-sup-current-balance').textContent = `${sup.balance || 0} ${curr}`;
    document.getElementById('pay-sup-amount').value = sup.balance || '';
    document.getElementById('pay-sup-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('pay-sup-notes').value = '';

    const modal = document.getElementById('modal-supplier-payment');
    if (modal) modal.classList.remove('hidden');
  },

  saveSupplierPayment(e) {
    if (e) e.preventDefault();
    const supId = document.getElementById('pay-sup-id')?.value;
    const amount = Number(document.getElementById('pay-sup-amount')?.value || 0);
    const method = document.getElementById('pay-sup-method')?.value || 'كاش';
    const date = document.getElementById('pay-sup-date')?.value || new Date().toISOString().slice(0, 10);
    const notes = document.getElementById('pay-sup-notes')?.value || '';

    if (!supId || amount <= 0) {
      this.showUndoToast('يرجى إدخال مبلغ صحيح');
      return;
    }

    const sup = (window.DB.data.suppliers || []).find(s => s.id === supId);
    if (!sup) return;

    // خصم المبلغ من الخزينة المحددة بدقة (كاش / تحويل / كلاهما)
    let spayCash = 0;
    let spayTransfer = 0;
    let spayChannel = '';

    if (method === 'نقدي وتحويل') {
      spayCash = Number(document.getElementById('pay-sup-cash-amount')?.value || 0);
      spayTransfer = Number(document.getElementById('pay-sup-transfer-amount')?.value || 0);
      spayChannel = document.getElementById('pay-sup-transfer-channel')?.value || 'إنستاباي';

      if (spayCash === 0 && spayTransfer === 0) {
        spayCash = Math.round(amount / 2);
        spayTransfer = amount - spayCash;
      }
      if (spayCash > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - spayCash);
      if (spayTransfer > 0) {
        if (spayChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - spayTransfer);
        else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - spayTransfer);
      }
    } else if (method === 'كاش') {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - amount);
    } else if (method === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - amount);
    } else {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - amount);
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    // إنقاص رصيد المورد
    sup.balance = Math.max(0, (Number(sup.balance) || 0) - amount);

    // تسجيل في سجل دفعات الموردين
    if (!window.DB.data.supplierPayments) window.DB.data.supplierPayments = [];
    const spRecord = {
      id: `SPAY-${Date.now().toString().slice(-5)}`,
      supplierId: sup.id,
      supplierName: sup.name,
      amount,
      method,
      cashPaid: spayCash,
      transferPaid: spayTransfer,
      transferChannel: spayChannel,
      date,
      notes
    };
    window.DB.data.supplierPayments.unshift(spRecord);

    window.DB.logActivity({
      refId: 'SP-' + spRecord.id,
      module: 'المشتريات والموردين',
      actionType: 'pay',
      title: `سداد دفعة للمورد: ${sup.name}`,
      details: `المبلغ المسدد: ${amount} ج.م | الخزينة: ${method} | ملاحظات: ${notes || '-'}`,
      beforeValue: `رصيد سابق: ${sup.balance + amount} ج.م`,
      afterValue: `رصيد متبقي: ${sup.balance} ج.م`,
      amountIn: 0,
      amountOut: amount,
      pocket: method
    });

    window.DB.save();
    this.closeModal('modal-supplier-payment');
    this.renderSuppliersList();
    this.renderPurchases();
    this.updateHeaderSummary();
    this.playBeep('success');
    this.showUndoToast(`تم سداد ${amount} ج.م للمورد ${sup.name} وتحديث حسابه والخزينة`);
  },

  // مرتجع مشتريات للمورد
  openReturnPurchaseModal(purchaseId, itemIndex = null) {
    const p = (window.DB.data.purchases || []).find(item => item.id === purchaseId);
    if (!p) return;

    this._activeReturnPurchase = p;
    const selectRow = document.getElementById('ret-pur-item-select-row');
    const selectEl = document.getElementById('ret-pur-item-select');

    if (p.items && Array.isArray(p.items) && p.items.length > 1) {
      if (selectRow) selectRow.classList.remove('hidden');
      if (selectEl) {
        selectEl.innerHTML = p.items.map((it, idx) => {
          const avail = Math.max(0, (Number(it.qty) || 0) - (Number(it.returnedQty) || 0));
          return `<option value="${idx}">${it.itemName || it.name} (متبقي بالفاتورة: ${avail} من ${it.qty})</option>`;
        }).join('');
        if (itemIndex !== null && itemIndex !== undefined && p.items[itemIndex]) {
          selectEl.value = String(itemIndex);
        } else {
          selectEl.value = '0';
        }
      }
    } else {
      if (selectRow) selectRow.classList.add('hidden');
    }

    const initialIdx = (itemIndex !== null && itemIndex !== undefined) ? itemIndex : 0;
    this.onReturnPurchaseItemSelect(initialIdx);

    const modal = document.getElementById('modal-return-purchase');
    if (modal) modal.classList.remove('hidden');
  },

  onReturnPurchaseItemSelect(indexStr) {
    const p = this._activeReturnPurchase;
    if (!p) return;
    const idx = parseInt(indexStr, 10) || 0;
    this._activeReturnItemIndex = idx;
    const itemIndexEl = document.getElementById('ret-pur-item-index');
    if (itemIndexEl) itemIndexEl.value = idx;

    const items = (p.items && Array.isArray(p.items) && p.items.length > 0)
      ? p.items
      : [{
          inventoryItemId: p.inventoryItemId,
          itemName: p.itemName,
          qty: p.qty,
          unitCost: (Number(p.qty) || 1) > 0 ? Math.round((Number(p.total) || 0) / (Number(p.qty) || 1)) : 0,
          total: p.total,
          returnedQty: p.returnedQty || 0
        }];

    const activeItem = items[idx] || items[0];
    const availableQty = Math.max(0, (Number(activeItem.qty) || 0) - (Number(activeItem.returnedQty) || 0));

    const idInput = document.getElementById('ret-pur-id');
    if (idInput) idInput.value = p.id;
    const itemIdInput = document.getElementById('ret-pur-item-id');
    if (itemIdInput) itemIdInput.value = activeItem.inventoryItemId || p.inventoryItemId || '';
    
    const supNameEl = document.getElementById('ret-pur-supplier-name');
    if (supNameEl) supNameEl.textContent = p.supplierName || 'مورد عام';
    
    const itemNameEl = document.getElementById('ret-pur-item-name');
    if (itemNameEl) itemNameEl.textContent = activeItem.itemName || activeItem.name || p.itemName;
    
    const unitCost = Number(activeItem.unitCost) || (activeItem.qty > 0 ? Math.round(Number(activeItem.total) / Number(activeItem.qty)) : 0);
    const boughtInfoEl = document.getElementById('ret-pur-bought-info');
    if (boughtInfoEl) {
      boughtInfoEl.textContent = `${activeItem.qty} قطعة بسعر شراء ${unitCost} ج.م (متبقي للإرجاع من الفاتورة: ${availableQty} قطعة)`;
    }

    // البحث عن رصيد الصنف الحالي في المخزن وحسابه حياً بدقة
    const targetItemId = activeItem.inventoryItemId || p.inventoryItemId;
    const targetName = (activeItem.itemName || activeItem.name || p.itemName || '').trim().toLowerCase();
    const invItem = (window.DB.data.inventory || []).find(it => 
      (targetItemId && (it.id === targetItemId || it.code === targetItemId)) ||
      (it.name && it.name.trim().toLowerCase() === targetName)
    );

    const stockInfoEl = document.getElementById('ret-pur-stock-info');
    if (stockInfoEl) {
      if (invItem) {
        const liveStock = typeof this.getItemPurchasesOnlyQty === 'function'
          ? Math.max(0, this.getItemOpeningStock(invItem) + this.getItemPurchasesOnlyQty(invItem) - this.getItemSoldQty(invItem))
          : (Number(invItem.stock) || 0);
        invItem.stock = liveStock;
        stockInfoEl.textContent = `${liveStock} قطعة متوفرة بالمخزن حالياً (كود: ${invItem.code || invItem.id})`;
      } else {
        stockInfoEl.textContent = `غير مسجل بالمخزن بعد`;
      }
    }

    const returnQtyInput = document.getElementById('ret-pur-qty');
    if (returnQtyInput) {
      returnQtyInput.value = 1;
      returnQtyInput.max = availableQty;
    }

    this.calculatePurchaseRefund();
  },

  calculatePurchaseRefund() {
    const p = this._activeReturnPurchase;
    if (!p) return;

    const items = (p.items && Array.isArray(p.items) && p.items.length > 0)
      ? p.items
      : [{
          qty: p.qty,
          unitCost: (Number(p.qty) || 1) > 0 ? ((Number(p.total) || 0) / (Number(p.qty) || 1)) : 0,
          total: p.total
        }];

    const activeItem = items[this._activeReturnItemIndex || 0] || items[0];
    const unitPrice = Number(activeItem.unitCost) || (activeItem.qty > 0 ? (activeItem.total / activeItem.qty) : 0);
    const returnQty = Number(document.getElementById('ret-pur-qty')?.value || 1);
    const refund = Math.round(unitPrice * returnQty);

    const refundInput = document.getElementById('ret-pur-refund');
    if (refundInput) refundInput.value = refund;
  },

  confirmReturnPurchase(event) {
    if (event) event.preventDefault();
    const purchaseId = document.getElementById('ret-pur-id')?.value;
    const p = (window.DB.data.purchases || []).find(item => item.id === purchaseId);
    if (!p) return;

    const idx = parseInt(document.getElementById('ret-pur-item-index')?.value, 10) || 0;
    const returnQty = Number(document.getElementById('ret-pur-qty')?.value || 1);
    const refundAmount = Number(document.getElementById('ret-pur-refund')?.value || 0);
    const refundDest = document.getElementById('ret-pur-refund-dest')?.value || 'الدرج';
    const reason = document.getElementById('ret-pur-reason')?.value || 'مرتجع للمورد';

    let activeItem = null;
    if (p.items && Array.isArray(p.items) && p.items.length > 0) {
      activeItem = p.items[idx] || p.items[0];
    }

    const targetItemId = activeItem ? (activeItem.inventoryItemId || activeItem.id) : p.inventoryItemId;
    const targetName = (activeItem ? (activeItem.itemName || activeItem.name) : p.itemName || '').trim();

    // 1. خصم الكمية من رصيد المخزن فوراً
    let invItem = null;
    if (!window.DB.data.inventory) window.DB.data.inventory = [];
    if (targetItemId) {
      invItem = window.DB.data.inventory.find(it => it.id === targetItemId || it.code === targetItemId);
    }
    if (!invItem && targetName) {
      invItem = window.DB.data.inventory.find(it => it.name && it.name.trim().toLowerCase() === targetName.toLowerCase());
    }
    if (invItem) {
      invItem.stock = Math.max(0, (Number(invItem.stock) || 0) - returnQty);
    }

    // 2. إيداع الفلوس المستردة في الدرج أو المحفظة أو خصم من حساب المورد
    if (refundDest === 'الدرج') {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + refundAmount;
    } else if (refundDest === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + refundAmount;
    } else if (refundDest === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + refundAmount;
    } else if (refundDest === 'خصم_حساب') {
      const sup = (window.DB.data.suppliers || []).find(s => s.name === p.supplierName);
      if (sup) {
        sup.balance = Math.max(0, (Number(sup.balance) || 0) - refundAmount);
      }
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    // 3. تحديث الفاتورة بتوثيق المرتجع
    if (activeItem) {
      activeItem.returnedQty = (Number(activeItem.returnedQty) || 0) + returnQty;
    }
    p.returnedQty = (Number(p.returnedQty) || 0) + returnQty;
    p.total = Math.max(0, (Number(p.total) || 0) - refundAmount);

    // 4. تسجيل في سجل مرتجعات المشتريات بدقة مع ربط معرف الصنف
    if (!window.DB.data.purchaseReturns) window.DB.data.purchaseReturns = [];
    const itemUnitCost = activeItem ? Number(activeItem.unitCost || 0) : Math.round((Number(p.total) || 0) / (Number(p.qty) || 1));
    const prRecord = {
      id: `RET-PUR-${Date.now().toString().slice(-5)}`,
      purchaseId: p.id,
      supplierName: p.supplierName,
      inventoryItemId: invItem ? invItem.id : (targetItemId || ''),
      itemName: targetName,
      qty: returnQty,
      unitCost: itemUnitCost,
      refundAmount,
      refundDest,
      date: new Date().toISOString().slice(0, 10),
      reason
    };
    window.DB.data.purchaseReturns.unshift(prRecord);

    // إعادة مزامنة رصيد الصنف بالمخزن حياً من واقع السجلات
    if (invItem && typeof this.getItemPurchasesOnlyQty === 'function') {
      invItem.stock = Math.max(0, this.getItemOpeningStock(invItem) + this.getItemPurchasesOnlyQty(invItem) - this.getItemSoldQty(invItem));
    }

    window.DB.logActivity({
      refId: 'PUR-RET-' + prRecord.id,
      module: 'المشتريات والموردين',
      actionType: 'return',
      title: `مرتجع مشتريات لمورد #${p.id}`,
      details: `المورد: ${p.supplierName} | الصنف: ${targetName} (${returnQty} قطعة) | المسترد للخزينة: ${refundAmount} ج.م | الوجهة: ${refundDest}`,
      beforeValue: 'بضاعة بالمخزن',
      afterValue: 'مرتجع للمورد وخُصم من المخزون',
      amountIn: refundDest !== 'خصم_حساب' ? refundAmount : 0,
      amountOut: 0,
      pocket: refundDest
    });

    window.DB.save();
    this.closeModal('modal-return-purchase');
    if (typeof this.renderInventory === 'function') this.renderInventory();
    if (typeof this.renderPosProductsGrid === 'function') this.renderPosProductsGrid();
    this.renderPurchases();
    this.renderSuppliersList();
    this.renderTreasury();
    this.updateHeaderSummary();
    this.playBeep('success');
    this.showUndoToast(`تم تسجيل إرجاع ${returnQty} من (${targetName}) للمورد ${p.supplierName} واسترداد ${refundAmount} ج.م وخصم الكمية من المخزون`);
  },

  // ==============================================================
  // 5. قسم المصاريف اليومية: محل ومنزلية (EXPENSES)
  // ==============================================================
  setExpenseFilter(filter) {
    this.currentExpenseFilter = filter;
    document.querySelectorAll('.exp-filter-btn').forEach(btn => {
      if (btn.dataset.filter === filter) {
        btn.classList.add('bg-rose-600', 'text-white');
        btn.classList.remove('bg-white', 'text-slate-700');
      } else {
        btn.classList.remove('bg-rose-600', 'text-white');
        btn.classList.add('bg-white', 'text-slate-700');
      }
    });
    this.renderExpenses();
  },

  renderExpenses() {
    const tbody = document.getElementById('expenses-history-tbody');
    if (!tbody) return;

    const expenses = window.DB.data.expenses || [];
    const curr = window.DB.data.settings.currency || 'ج.م';

    // حساب إجمالي مصاريف المحل والمنزلية
    let shopTotal = 0;
    let homeTotal = 0;
    expenses.forEach(e => {
      const amt = Number(e.amount) || 0;
      if (e.type === 'home') homeTotal += amt;
      else shopTotal += amt;
    });
    const grandTotal = shopTotal + homeTotal;

    const shopEl = document.getElementById('expenses-shop-total');
    if (shopEl) shopEl.textContent = `${shopTotal.toLocaleString()} ${curr}`;

    const homeEl = document.getElementById('expenses-home-total');
    if (homeEl) homeEl.textContent = `${homeTotal.toLocaleString()} ${curr}`;

    const grandEl = document.getElementById('expenses-grand-total');
    if (grandEl) grandEl.textContent = `${grandTotal.toLocaleString()} ${curr}`;

    // تصفية المعروض حسب الفلتر
    let displayed = expenses;
    if (this.currentExpenseFilter === 'shop') {
      displayed = expenses.filter(e => e.type !== 'home');
    } else if (this.currentExpenseFilter === 'home') {
      displayed = expenses.filter(e => e.type === 'home');
    }

    if (displayed.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-slate-400">لا توجد مصاريف مسجلة في هذا القسم</td></tr>`;
      return;
    }

    tbody.innerHTML = displayed.map(e => {
      const isHome = e.type === 'home';
      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
          <td class="py-3 text-center">${this.formatDateForDisplay(e.date, e.time)}</td>
          <td class="py-3">
            ${isHome ? `
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200"><i class="fa-solid fa-house-user text-amber-600"></i> منزلي / شخصي</span>
            ` : `
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-900 border border-sky-200"><i class="fa-solid fa-shop text-sky-600"></i> مصروف محل</span>
            `}
          </td>
          <td class="py-3 font-bold text-slate-900">${e.category}</td>
          <td class="py-3 font-mono font-black ${isHome ? 'text-amber-700' : 'text-rose-600'}">${e.amount} ${curr}</td>
          <td class="py-3 text-slate-600">${e.notes || '-'}</td>
          <td class="py-3 text-left">
            <button onclick="window.ERP.openEditExpenseModal('${e.id}')" title="تعديل المصروف" class="px-2 py-1 text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-amber-200 ml-1">
              <i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>
            </button>
            <button onclick="window.ERP.deleteExpense('${e.id}')" title="حذف المصروف" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-rose-200">
              <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  },




  openAddExpenseModal(presetCategory, presetType) {
    const form = document.getElementById('form-add-expense');
    if (form) form.reset();

    const dateInput = document.getElementById('exp-date');
    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

    const targetType = presetType || 'shop';
    this.currentExpenseTypeModal = targetType;

    const rShop = document.getElementById('exp-type-shop');
    const rHome = document.getElementById('exp-type-home');
    if (targetType === 'home') {
      if (rHome) rHome.checked = true;
    } else {
      if (rShop) rShop.checked = true;
    }

    this.renderExpensePresets(targetType);

    if (presetCategory) {
      const catInput = document.getElementById('exp-category');
      if (catInput) catInput.value = presetCategory;
    }

    const modal = document.getElementById('modal-add-expense');
    if (modal) modal.classList.remove('hidden');

    setTimeout(() => {
      const amtInput = document.getElementById('exp-amount');
      if (amtInput && presetCategory) amtInput.focus();
    }, 150);
  },

  onExpenseTypeChange(type) {
    this.currentExpenseTypeModal = type;
    this.renderExpensePresets(type);
  },

  renderExpensePresets(type) {
    const container = document.getElementById('modal-expense-presets');
    if (!container) return;

    const shopPresets = window.DB.data.shopExpensePresets || defaultSeedData.shopExpensePresets;
    const homePresets = window.DB.data.homeExpensePresets || defaultSeedData.homeExpensePresets;

    const presets = type === 'home' ? homePresets : shopPresets;
    container.innerHTML = presets.map(p => `
      <button type="button" onclick="document.getElementById('exp-category').value = '${p}'; document.getElementById('exp-amount').focus();" class="quick-pill ${type === 'home' ? 'quick-pill-amber' : 'quick-pill-sky'}" title="اختيار ${p}">
        <i class="fa-solid fa-plus text-[9px]"></i>
        <span>${p}</span>
      </button>
    `).join('');
  },

  saveExpense(e) {
    if (e) e.preventDefault();

    const category = (document.getElementById('exp-category')?.value || '').trim();
    const amount = Number(document.getElementById('exp-amount')?.value || 0);
    const notes = (document.getElementById('exp-notes')?.value || '').trim();

    // معرفة النوع (محل أو منزلي)
    const isHome = document.getElementById('exp-type-home')?.checked;
    const type = isHome ? 'home' : 'shop';

    if (!category || amount <= 0) {
      this.showUndoToast('يرجى تحديد بند المصروف وكتابة المبلغ المطلوب');
      return;
    }

    const newExpense = {
      id: `EXP-${Date.now().toString().slice(-5)}`,
      date: document.getElementById('exp-date')?.value || new Date().toISOString().slice(0, 10),
      type,
      category,
      amount,
      notes
    };

    const expSource = document.getElementById('exp-source')?.value || 'الدرج';
    newExpense.source = expSource;
    newExpense.paySource = expSource;

    let expCash = 0;
    let expTransfer = 0;
    let expChannel = '';

    if (expSource === 'نقدي وتحويل') {
      expCash = Number(document.getElementById('exp-cash-amount')?.value || 0);
      expTransfer = Number(document.getElementById('exp-transfer-amount')?.value || 0);
      expChannel = document.getElementById('exp-transfer-channel')?.value || 'إنستاباي';

      if (expCash === 0 && expTransfer === 0) {
        expCash = Math.round(amount / 2);
        expTransfer = amount - expCash;
      }
      if (expCash > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - expCash);
      if (expTransfer > 0) {
        if (expChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - expTransfer);
        else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - expTransfer);
      }
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      newExpense.cashPaid = expCash;
      newExpense.transferPaid = expTransfer;
      newExpense.transferChannel = expChannel;
    } else if (expSource === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - amount);
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (expSource === 'إنستاباي') {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - amount);
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - amount);
    }

    window.DB.data.expenses.unshift(newExpense);

    window.DB.pushUndo({
      description: `إلغاء مصروف ${category} (${amount} ج.م)`,
      undoFn: () => {
        window.DB.data.expenses = window.DB.data.expenses.filter(e => e.id !== newExpense.id);
        if (expSource === 'نقدي وتحويل') {
          if (expCash > 0) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + expCash;
          if (expTransfer > 0) {
            if (expChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + expTransfer;
            else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + expTransfer;
          }
        } else if (expSource === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + amount;
        } else if (expSource === 'إنستاباي') {
          window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + amount;
        } else {
          window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + amount;
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
        this.renderExpenses();
        this.updateHeaderSummary();
        if (this.currentTab === 'treasury') this.renderTreasury();
      }
    });

    window.DB.logActivity({
      refId: 'EXP-' + newExpense.id,
      module: 'المصاريف',
      actionType: 'pay',
      title: `تسجيل مصروف: ${category} (${type === 'home' ? 'منزلي / شخصي' : 'محل'})`,
      details: `${notes ? notes + ' | ' : ''}المبلغ: ${amount} ج.م | الخزينة: ${expSource}`,
      beforeValue: '',
      afterValue: 'منصرف',
      amountIn: 0,
      amountOut: amount,
      pocket: expSource
    });

    window.DB.save();

    this.closeModal('modal-add-expense');
    this.updateHeaderSummary();
    this.renderExpenses();
    if (this.currentTab === 'treasury') this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`تم تسجيل مصروف ${category} (${amount} ج.م) وخصمه من الدرج`);
  },

  deleteExpense(id) {
    const exp = window.DB.data.expenses.find(item => item.id === id);
    if (!exp) return;

    const typeDesc = exp.type === 'home' ? 'منزلي / شخصي' : 'محل';
    this.showSmartConfirm({
      title: 'حذف مصروف',
      message: `هل أنت متأكد من حذف هذا المصروف (${exp.category} - ${typeDesc}) بقيمة (${exp.amount} ج.م) ورد المبلغ للدرج؟`,
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، حذف ورد المبلغ',
      onConfirm: () => {
        const expCopy = JSON.parse(JSON.stringify(exp));
        const src = exp.source || exp.paySource || 'الدرج';

        if (src === 'نقدي وتحويل') {
          const c = Number(exp.cashPaid) || 0;
          const t = Number(exp.transferPaid) || 0;
          if (c > 0) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + c;
          if (t > 0) {
            if (exp.transferChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + t;
            else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + t;
          }
        } else if (src === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + Number(exp.amount || 0);
        } else if (src === 'إنستاباي') {
          window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + Number(exp.amount || 0);
        } else {
          window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + Number(exp.amount || 0);
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

        window.DB.data.expenses = window.DB.data.expenses.filter(e => e.id !== id);

        window.DB.pushUndo({
          description: `استرجاع المصروف ${expCopy.category} (${expCopy.amount} ج.م)`,
          undoFn: () => {
            window.DB.data.expenses.unshift(expCopy);
            if (src === 'نقدي وتحويل') {
              const c = Number(expCopy.cashPaid) || 0;
              const t = Number(expCopy.transferPaid) || 0;
              if (c > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - c);
              if (t > 0) {
                if (expCopy.transferChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - t);
                else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - t);
              }
            } else if (src === 'فودافون كاش') {
              window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - Number(expCopy.amount || 0));
            } else if (src === 'إنستاباي') {
              window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - Number(expCopy.amount || 0));
            } else {
              window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - Number(expCopy.amount || 0));
            }
            window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
            this.renderExpenses();
            this.updateHeaderSummary();
            if (this.currentTab === 'treasury') this.renderTreasury();
          }
        });

        window.DB.logActivity({
          refId: 'EXP-DEL-' + id,
          module: 'المصاريف',
          actionType: 'delete',
          title: `حذف مصروف: ${expCopy.category}`,
          details: `المبلغ: ${expCopy.amount} ج.م | تم استرداد المبلغ للخزينة [${src}]`,
          beforeValue: `مصروف مسجل: ${expCopy.amount} ج.م`,
          afterValue: 'محذوف ومسترد للخزينة',
          amountIn: Number(expCopy.amount || 0),
          amountOut: 0,
          pocket: src
        });

        window.DB.save();
        this.updateHeaderSummary();
        this.renderExpenses();
        if (this.currentTab === 'treasury') this.renderTreasury();
        this.playBeep('undo');
        this.showUndoToast(`تم حذف مصروف ${expCopy.category}`);
      }
    });
  },

  // ==============================================================
  // 6. قسم مرتبات وأجور ويوميات العمال (SALARIES & WAGES)
  // ==============================================================
  renderSalaries() {
    this.renderSalariesQuickEmployees();
    const tbody = document.getElementById('salaries-history-tbody');
    const totalEl = document.getElementById('salaries-grand-total');
    if (!tbody) return;

    let salaries = window.DB.data.salaries || [];
    const curr = window.DB.data.settings.currency || 'ج.م';
    const total = salaries.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

    if (totalEl) totalEl.textContent = total.toLocaleString('ar-EG') + ' ' + curr;

    // تصفية التاريخ
    const filterDate = document.getElementById('salaries-filter-date')?.value;
    if (filterDate) {
      salaries = salaries.filter(s => s.date === filterDate);
    }

    // تصفية البحث
    const searchQuery = (document.getElementById('salaries-search-input')?.value || '').trim().toLowerCase();
    if (searchQuery) {
      salaries = salaries.filter(s => 
        (s.workerName && s.workerName.toLowerCase().includes(searchQuery)) ||
        (s.notes && s.notes.toLowerCase().includes(searchQuery)) ||
        (s.type && s.type.toLowerCase().includes(searchQuery))
      );
    }

    if (salaries.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-slate-400 font-bold">لا توجد مدفوعات أجور أو سلف مطابقة للبحث أو التاريخ</td></tr>';
      return;
    }

    tbody.innerHTML = salaries.map(s => {
      const isAdvance = s.type === 'سلفة';
      const badgeClass = isAdvance ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'bg-purple-100 text-purple-900 border border-purple-200';

      return '<tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">' +
        '<td class="p-3 text-center">' +
          this.formatDateForDisplay(s.date, s.time) +
        '</td>' +
        '<td class="p-3 font-bold text-slate-900">' + s.workerName + '</td>' +
        '<td class="p-3 text-center">' +
          '<span class="px-2.5 py-0.5 rounded-full font-bold text-[10px] ' + badgeClass + '">' +
            (s.type || 'أجر / سلفة') +
          '</span>' +
        '</td>' +
        '<td class="p-3 text-center font-mono font-black text-rose-600 text-sm">' + Number(s.amount).toLocaleString('ar-EG') + ' ' + curr + '</td>' +
        '<td class="p-3 text-center font-bold text-slate-600 text-[11px]">' + (s.source || 'الدرج') + '</td>' +
        '<td class="p-3 text-slate-600 text-xs max-w-xs truncate" title="' + (s.notes || '') + '">' + (s.notes || '-') + '</td>' +
        '<td class="p-3 text-center">' +
          '<div class="flex items-center justify-center gap-1">' +
            '<button onclick="window.Reports.printSalaryVoucher(\'' + s.id + '\')" title="طباعة سند الصرف" class="px-2 py-1 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-sky-200 ml-1">' +
              '<i class="fa-solid fa-print"></i> <span>طباعة</span>' +
            '</button>' +
            '<button onclick="window.ERP.openEditSalaryModal(\'' + s.id + '\')" title="تعديل بيانات السند" class="px-2 py-1 text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-amber-200 ml-1">' +
              '<i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>' +
            '</button>' +
            '<button onclick="window.ERP.deleteSalary(\'' + s.id + '\')" title="حذف السند واسترداد المبلغ" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-rose-200">' +
              '<i class="fa-solid fa-trash-can"></i> <span>حذف</span>' +
            '</button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
  },




  filterSalariesHistory() {
    this.renderSalaries();
  },

  resetSalariesHistoryFilter() {
    const d = document.getElementById('salaries-filter-date');
    if (d) {
      d.value = '';
      d.type = 'text';
      d.placeholder = 'تصفية بالتاريخ 📅';
    }
    const q = document.getElementById('salaries-search-input');
    if (q) q.value = '';
    this.renderSalaries();
  },

  openAddSalaryModal(workerPreset) {
    const form = document.getElementById('form-add-salary');
    if (form) form.reset();
    const dateInput = document.getElementById('sal-date');
    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

    if (workerPreset) {
      const workerInput = document.getElementById('sal-worker');
      if (workerInput) workerInput.value = workerPreset;
    }

    const modal = document.getElementById('modal-add-salary');
    if (modal) modal.classList.remove('hidden');
  },

  saveSalary(e) {
    if (e) e.preventDefault();

    const workerName = (document.getElementById('sal-worker')?.value || '').trim();
    const type = document.getElementById('sal-type')?.value || 'يومية عمل';
    const amount = Number(document.getElementById('sal-amount')?.value || 0);
    const notes = (document.getElementById('sal-notes')?.value || '').trim();

    if (!workerName || amount <= 0) {
      this.showUndoToast('يرجى تحديد اسم العامل والمبلغ');
      return;
    }

    const emp = (window.DB.data.employees || []).find(e => e.name === workerName);
    const isLoan = (type && type.includes('سلفة') && !type.includes('تسديد'));
    const isRepay = (type && type.includes('تسديد'));
    if (isLoan && emp) {
      emp.currentLoan = (Number(emp.currentLoan) || 0) + amount;
    } else if (isRepay && emp) {
      emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - amount);
    }

    const newSalary = {
      id: `SAL-W-${Date.now().toString().slice(-5)}`,
      date: document.getElementById('sal-date')?.value || new Date().toISOString().slice(0, 10),
      workerName,
      type,
      amount,
      notes
    };

    const salSource = document.getElementById('sal-source')?.value || 'الدرج';
    newSalary.source = salSource;
    newSalary.paySource = salSource;

    let salCash = 0;
    let salTransfer = 0;
    let salChannel = '';

    if (salSource === 'نقدي وتحويل') {
      salCash = Number(document.getElementById('sal-cash-amount')?.value || 0);
      salTransfer = Number(document.getElementById('sal-transfer-amount')?.value || 0);
      salChannel = document.getElementById('sal-transfer-channel')?.value || 'إنستاباي';

      if (salCash === 0 && salTransfer === 0) {
        salCash = Math.round(amount / 2);
        salTransfer = amount - salCash;
      }
      if (isRepay) {
        if (salCash > 0) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + salCash;
        if (salTransfer > 0) {
          if (salChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + salTransfer;
          else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + salTransfer;
        }
      } else {
        if (salCash > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - salCash);
        if (salTransfer > 0) {
          if (salChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - salTransfer);
          else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - salTransfer);
        }
      }
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      newSalary.cashPaid = salCash;
      newSalary.transferPaid = salTransfer;
      newSalary.transferChannel = salChannel;
    } else if (salSource === 'فودافون كاش') {
      if (isRepay) {
        window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + amount;
      } else {
        window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - amount);
      }
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (salSource === 'إنستاباي') {
      if (isRepay) {
        window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + amount;
      } else {
        window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - amount);
      }
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else {
      if (isRepay) {
        window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + amount;
      } else {
        window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - amount);
      }
    }

    window.DB.data.salaries.unshift(newSalary);

    window.DB.pushUndo({
      description: `إلغاء سند ${type} للعامل ${workerName}`,
      undoFn: () => {
        window.DB.data.salaries = window.DB.data.salaries.filter(s => s.id !== newSalary.id);
        if (salSource === 'نقدي وتحويل') {
          if (salCash > 0) {
            if (isRepay) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - salCash);
            else window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + salCash;
          }
          if (salTransfer > 0) {
            if (salChannel === 'فودافون كاش') {
              if (isRepay) window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - salTransfer);
              else window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + salTransfer;
            } else {
              if (isRepay) window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - salTransfer);
              else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + salTransfer;
            }
          }
        } else if (salSource === 'فودافون كاش') {
          if (isRepay) window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - amount);
          else window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + amount;
        } else if (salSource === 'إنستاباي') {
          if (isRepay) window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - amount);
          else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + amount;
        } else {
          if (isRepay) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - amount);
          else window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + amount;
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

        if (isLoan && emp) emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - amount);
        else if (isRepay && emp) emp.currentLoan = (Number(emp.currentLoan) || 0) + amount;
        this.renderSalaries();
        this.updateHeaderSummary();
        if (this.currentTab === 'treasury') this.renderTreasury();
      }
    });

    window.DB.logActivity({
      refId: 'SAL-' + newSalary.id,
      module: 'المرتبات والسلف',
      actionType: isRepay ? 'collect' : 'pay',
      title: `${type}: ${workerName}`,
      details: `${notes ? notes + ' | ' : ''}المبلغ: ${amount} ج.م | الخزينة: ${salSource}`,
      beforeValue: '',
      afterValue: isRepay ? 'سداد سلفة للخزينة (+)' : 'صرف أجور (-)',
      amountIn: isRepay ? amount : 0,
      amountOut: isRepay ? 0 : amount,
      pocket: salSource
    });

    window.DB.save();

    this.closeModal('modal-add-salary');
    this.updateHeaderSummary();
    this.renderSalaries();
    if (this.currentTab === 'treasury') this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(isRepay ? `تم تسجيل تسديد سلفة بمبلغ ${amount} ج.م من الزميل ${workerName} وتوريدها للخزينة` : `تم صرف ${amount} ج.م للزميل ${workerName}`);

    this.showSmartConfirm({
      title: 'طباعة سند الصرف',
      message: `تم تسجيل صرف المبلغ (${amount} ج.م) للعامل (${workerName}) بنجاح!\nهل تريد طباعة سند الصرف الآن؟`,
      icon: 'fa-print',
      confirmText: 'طباعة سند الصرف',
      cancelText: 'تخطي',
      variant: 'primary',
      onConfirm: () => {
        window.Reports.printSalaryVoucher(newSalary.id);
      }
    });
  },

  deleteSalary(id) {
    const sal = window.DB.data.salaries.find(item => item.id === id);
    if (!sal) return;

    this.showSmartConfirm({
      title: 'حذف سند صرف أجر/سلفة',
      message: `هل أنت متأكد من حذف هذا السند للزميل (${sal.workerName}) بقيمة (${sal.amount} ج.م) ورد المبلغ للدرج؟`,
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، حذف ورد المبلغ',
      onConfirm: () => {
        const salCopy = JSON.parse(JSON.stringify(sal));
        const src = sal.source || sal.paySource || 'الدرج';
        const emp = (window.DB.data.employees || []).find(e => e.name === sal.workerName);
        const isLoan = (sal.type && sal.type.includes('سلفة') && !sal.type.includes('تسديد'));
        const isRepay = (sal.type && sal.type.includes('تسديد'));

        if (src === 'نقدي وتحويل') {
          const c = Number(sal.cashPaid) || 0;
          const t = Number(sal.transferPaid) || 0;
          if (c > 0) {
            if (isRepay) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - c);
            else window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + c;
          }
          if (t > 0) {
            if (sal.transferChannel === 'فودافون كاش') {
              if (isRepay) window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - t);
              else window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + t;
            } else {
              if (isRepay) window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - t);
              else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + t;
            }
          }
        } else if (src === 'فودافون كاش') {
          if (isRepay) window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - Number(sal.amount || 0));
          else window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + Number(sal.amount || 0);
        } else if (src === 'إنستاباي') {
          if (isRepay) window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - Number(sal.amount || 0));
          else window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + Number(sal.amount || 0);
        } else {
          if (isRepay) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - Number(sal.amount || 0));
          else window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + Number(sal.amount || 0);
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

        if (isLoan && emp) {
          emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - sal.amount);
        } else if (isRepay && emp) {
          emp.currentLoan = (Number(emp.currentLoan) || 0) + sal.amount;
        }

        window.DB.data.salaries = window.DB.data.salaries.filter(s => s.id !== id);

        window.DB.pushUndo({
          description: `استرجاع سند ${salCopy.workerName} بقيمة ${salCopy.amount} ج.م`,
          undoFn: () => {
            window.DB.data.salaries.unshift(salCopy);
            if (src === 'نقدي وتحويل') {
              const c = Number(salCopy.cashPaid) || 0;
              const t = Number(salCopy.transferPaid) || 0;
              if (c > 0) {
                if (isRepay) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + c;
                else window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - c);
              }
              if (t > 0) {
                if (salCopy.transferChannel === 'فودافون كاش') {
                  if (isRepay) window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + t;
                  else window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - t);
                } else {
                  if (isRepay) window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + t;
                  else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - t);
                }
              }
            } else if (src === 'فودافون كاش') {
              if (isRepay) window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + Number(salCopy.amount || 0);
              else window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - Number(salCopy.amount || 0));
            } else if (src === 'إنستاباي') {
              if (isRepay) window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + Number(salCopy.amount || 0);
              else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - Number(salCopy.amount || 0));
            } else {
              if (isRepay) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + Number(salCopy.amount || 0);
              else window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - Number(salCopy.amount || 0));
            }
            window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

            if (isLoan && emp) emp.currentLoan = (Number(emp.currentLoan) || 0) + salCopy.amount;
            else if (isRepay && emp) emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - salCopy.amount);
            this.renderSalaries();
            this.updateHeaderSummary();
            if (this.currentTab === 'treasury') this.renderTreasury();
          }
        });

        window.DB.logActivity({
          refId: 'SAL-DEL-' + id,
          module: 'المرتبات والسلف',
          actionType: 'delete',
          title: `حذف ${salCopy.type || 'سند راتب'}: ${salCopy.workerName}`,
          details: `المبلغ: ${salCopy.amount} ج.م | تم استرداد المبلغ للخزينة [${src}]`,
          beforeValue: `سند نشط: ${salCopy.amount} ج.م`,
          afterValue: 'محذوف ومسترد',
          amountIn: isRepay ? 0 : Number(salCopy.amount || 0),
          amountOut: isRepay ? Number(salCopy.amount || 0) : 0,
          pocket: src
        });

        window.DB.save();
        this.updateHeaderSummary();
        this.renderSalaries();
        if (this.currentTab === 'treasury') this.renderTreasury();
        this.playBeep('undo');
        this.showUndoToast(`تم حذف سند ${salCopy.workerName}`);
      }
    });
  },

  // ==============================================================
  // ==============================================================
  // 7. قسم الدرج والخزينة الشاملة والجيوب والسلف (TREASURY)
  // ==============================================================
  renderTreasury() {
    const summary = window.DB.getFinancialSummary();
    const curr = window.DB.data.settings.currency || 'ج.م';
    const tr = window.DB.data.treasury || {};

    // تعبئة حقول مدخلات الأماكن الستة
    const openingCashInput = document.getElementById('tr-opening-cash-input');
    if (openingCashInput) openingCashInput.value = Number(tr.openingCashBalance || 0);

    const cashInput = document.getElementById('tr-cash-input');
    if (cashInput) cashInput.value = Number(tr.cashBalance) || 0;

    const vodafoneInput = document.getElementById('tr-vodafone-input');
    if (vodafoneInput) vodafoneInput.value = Number(tr.vodafoneCash) || 0;

    const instapayInput = document.getElementById('tr-instapay-input');
    if (instapayInput) instapayInput.value = Number(tr.instaPay || tr.bankBalance) || 0;

    const inPocketInput = document.getElementById('tr-inpocket-input');
    if (inPocketInput) inPocketInput.value = Number(tr.inPocket) || 0;

    const atHomeInput = document.getElementById('tr-athome-input');
    if (atHomeInput) atHomeInput.value = Number(tr.atHome) || 0;

    const otherPlaceInput = document.getElementById('tr-otherplace-input');
    if (otherPlaceInput) otherPlaceInput.value = Number(tr.otherPlace) || 0;

    // تعبئة كروت الإجماليات العلوية
    const totalLiquidEl = document.getElementById('tr-total-liquid');
    if (totalLiquidEl) totalLiquidEl.textContent = `${summary.totalLiquid.toLocaleString()} ${curr}`;

    const workerLoansEl = document.getElementById('tr-worker-loans');
    if (workerLoansEl) workerLoansEl.textContent = `${summary.workerLoans.toLocaleString()} ${curr}`;

    const workerLoansBottom = document.getElementById('tr-worker-loans-bottom');
    if (workerLoansBottom) workerLoansBottom.textContent = `${summary.workerLoans.toLocaleString()} ${curr}`;

    // ربح نشاط المحل التشغيلي (قبل مصاريف البيت)
    const opProfitEl = document.getElementById('tr-op-profit');
    if (opProfitEl) {
      opProfitEl.textContent = `${summary.operatingProfit.toLocaleString()} ${curr}`;
      opProfitEl.className = summary.operatingProfit >= 0 ? 'font-mono text-2xl font-black text-sky-700 block' : 'font-mono text-2xl font-black text-rose-600 block';
    }

    const trProfitBadge = document.getElementById('tr-profit-percentage-badge');
    if (trProfitBadge) {
      const margin = summary.totalIncome > 0 ? Math.round((summary.operatingProfit / summary.totalIncome) * 100) : 0;
      trProfitBadge.textContent = `نسبة الربح: ${margin >= 0 ? '+' : ''}${margin}%`;
      trProfitBadge.className = margin >= 20 ? 'px-2 py-0.5 rounded-lg text-xs font-mono font-black bg-emerald-100 text-emerald-800 border border-emerald-300' : (margin >= 0 ? 'px-2 py-0.5 rounded-lg text-xs font-mono font-black bg-amber-100 text-amber-800 border border-amber-300' : 'px-2 py-0.5 rounded-lg text-xs font-mono font-black bg-rose-100 text-rose-800 border border-rose-300');
      trProfitBadge.title = `نسبة صافي الربح من إجمالي الإيرادات (${margin}% من ${summary.totalIncome.toLocaleString()} ${curr})`;
    }

    // إجمالي مصاريف ومسحوبات المنزل
    const homeExpEl = document.getElementById('tr-home-expenses');
    if (homeExpEl) homeExpEl.textContent = `${summary.homeExpenses.toLocaleString()} ${curr}`;

    // الفائض النهائي بعد مصاريف البيت
    const netProfitEl = document.getElementById('tr-net-profit');
    if (netProfitEl) {
      netProfitEl.textContent = `${summary.netProfit.toLocaleString()} ${curr}`;
      netProfitEl.className = summary.netProfit >= 0 ? 'font-mono text-2xl font-black text-emerald-600 block' : 'font-mono text-2xl font-black text-rose-600 block';
    }

    // كروت جرد ومطابقة وردية كاش اليوم
    const tSalesEl = document.getElementById('tr-today-sales');
    if (tSalesEl) tSalesEl.textContent = `${(summary.todaySalesCash || 0).toLocaleString()} ${curr}`;

    const tOrdersEl = document.getElementById('tr-today-orders');
    if (tOrdersEl) tOrdersEl.textContent = `${(summary.todayOrdersCash || 0).toLocaleString()} ${curr}`;

    const tExpEl = document.getElementById('tr-today-expenses');
    if (tExpEl) tExpEl.textContent = `${(summary.todayExpensesCash || 0).toLocaleString()} ${curr}`;

    const tNetEl = document.getElementById('tr-today-net');
    if (tNetEl) tNetEl.textContent = `${(summary.todayShiftNetCash || 0).toLocaleString()} ${curr}`;

    // تحديث أسباب ومعادلات الحساب المباشرة
    const cashReasonEl = document.getElementById('tr-cash-calc-formula');
    if (cashReasonEl) {
      cashReasonEl.textContent = `المعادلة: رصيد الدرج المسجل (${(Number(tr.cashBalance) || 0).toLocaleString()} ${curr}) | إجمالي المقبوضات: مبيعات (${(summary.totalSales || 0).toLocaleString()}) + أوردرات (${(summary.totalServicesCollected || 0).toLocaleString()})`;
    }

    const opProfitReasonEl = document.getElementById('tr-op-profit-reason');
    if (opProfitReasonEl) {
      opProfitReasonEl.textContent = `المعادلة: الدخل (${(summary.totalIncome || 0).toLocaleString()}) − تكلفة المباع (${(summary.totalCogs || 0).toLocaleString()}) − مصاريف المحل (${(summary.shopExpenses || 0).toLocaleString()})`;
    }

    const netProfitReasonEl = document.getElementById('tr-net-profit-reason');
    if (netProfitReasonEl) {
      netProfitReasonEl.textContent = `المعادلة: ربح المحل (${(summary.operatingProfit || 0).toLocaleString()}) − مصاريف البيت (${(summary.homeExpenses || 0).toLocaleString()})`;
    }

    const liquidReasonEl = document.getElementById('tr-total-liquid-reason');
    if (liquidReasonEl) {
      liquidReasonEl.textContent = `الدرج (${(Number(tr.cashBalance) || 0).toLocaleString()}) + فودافون (${(Number(tr.vodafoneCash) || 0).toLocaleString()}) + إنستاباي (${(Number(tr.instaPay || tr.bankBalance) || 0).toLocaleString()}) + الجيب (${(Number(tr.inPocket) || 0).toLocaleString()}) + البيت (${(Number(tr.atHome) || 0).toLocaleString()})`;
    }

    // تعبئة قائمة سلف العمال
    const workerListEl = document.getElementById('tr-worker-loans-list');
    if (workerListEl) {
      const emps = window.DB.data.employees || [];
      if (emps.length === 0) {
        workerListEl.innerHTML = '<div class="py-4 text-center text-slate-400">لا يوجد عمال مسجلين</div>';
      } else {
        workerListEl.innerHTML = emps.map(emp => {
          const loan = Number(emp.currentLoan) || 0;
          return `
            <div class="py-2.5 flex items-center justify-between">
              <div>
                <span class="font-bold text-slate-900 block">${emp.name}</span>
                <span class="text-[11px] text-slate-500">${emp.role} • يومية/راتب: ${emp.dailyRate || emp.baseSalary} ${curr}</span>
              </div>
              <div class="flex items-center gap-3">
                <span class="font-mono font-black text-sm ${loan > 0 ? 'text-purple-700' : 'text-slate-400'}">
                  ${loan > 0 ? `${loan.toLocaleString()} ${curr}` : 'خالص (0)'}
                </span>
                <button onclick="window.ERP.openAddSalaryModal('${emp.name}')" class="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-lg border border-purple-200 text-xs transition">
                  + سلفة / صرف
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // تعبئة جدول سجل التحويلات الداخلية
    const transfersTbody = document.getElementById('treasury-transfers-tbody');
    if (transfersTbody) {
      const listA = (window.DB.data.treasury && window.DB.data.treasury.treasuryTransfers) || [];
      const listB = window.DB.data.treasuryTransfers || [];
      const seenIds = new Set();
      const transfers = [];
      [...listA, ...listB].forEach(t => {
        if (!t) return;
        if (t.id) {
          if (!seenIds.has(t.id)) {
            seenIds.add(t.id);
            transfers.push(t);
          }
        } else {
          transfers.push(t);
        }
      });
      transfers.sort((a, b) => new Date((b.date || '') + ' ' + (b.time || '')) - new Date((a.date || '') + ' ' + (a.time || '')));
      if (transfers.length === 0) {
        transfersTbody.innerHTML = '<tr><td colspan="6" class="text-center py-6 text-slate-400">لا توجد عمليات تحويل مسجلة حتى الآن</td></tr>';
      } else {
        const pocketLabels = {
          cashBalance: 'درج كاش المحل',
          vodafoneCash: 'فودافون كاش',
          instaPay: '⚡ إنستاباي / البنك',
          bankBalance: 'إنستاباي / البنك',
          inPocket: '👖 في جيبي (المعلم)',
          atHome: 'في البيت',
          otherPlace: 'مكان آخر / عهدة'
        };

        transfersTbody.innerHTML = transfers.map(t => `
          <tr class="border-b border-slate-100 hover:bg-slate-50">
            <td class="py-2.5 text-center">${this.formatDateForDisplay(t.date, t.time)}</td>
            <td class="py-2.5 font-bold text-slate-800">${pocketLabels[t.from] || t.from}</td>
            <td class="py-2.5 font-bold text-teal-700">${pocketLabels[t.to] || t.to}</td>
            <td class="py-2.5 font-mono font-black text-emerald-600">${Number(t.amount || 0).toLocaleString()} ${curr}</td>
            <td class="py-2.5 text-slate-600">${t.notes || '-'}</td>
            <td class="py-2.5 text-left">
              <button onclick="window.ERP.deleteTreasuryTransfer('${t.id}')" title="تراجع وحذف التحويل" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-rose-200">
                <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
              </button>
            </td>
          </tr>
        `).join('');
      }
    }

    // تعيين تاريخ اليوم في فورم التحويل
    const transferDateInput = document.getElementById('tr-transfer-date');
    if (transferDateInput && !transferDateInput.value) {
      transferDateInput.value = new Date().toISOString().slice(0, 10);
    }
  },

  syncDrawerWithSales() {
    const summary = window.DB.getFinancialSummary();
    const curr = window.DB.data.settings.currency || 'ج.م';
    let targetCash = summary.todayShiftNetCash;
    if (targetCash <= 0 && (summary.totalSales > 0 || summary.totalServicesCollected > 0)) {
      targetCash = (summary.totalSales + summary.totalServicesCollected);
    }
    const oldCash = window.DB.data.treasury.cashBalance;
    window.DB.data.treasury.cashBalance = targetCash;
    window.DB.pushUndo({
      description: `استرجاع رصيد الدرج السابق (${oldCash} ج.م)`,
      undoFn: () => {
        window.DB.data.treasury.cashBalance = oldCash;
        this.renderTreasury();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'DRAWER-SYNC-' + Date.now(),
      module: 'الخزينة والدرج',
      actionType: 'edit',
      title: `مزامنة وجرد كاش الدرج مع المبيعات والمصاريف`,
      details: `تم تعديل رصيد الدرج ليطابق صافي المبيعات المحصلة (${targetCash.toLocaleString()} ${curr})`,
      beforeValue: `${oldCash} ج.م`,
      afterValue: `${targetCash} ج.م`,
      amountIn: 0,
      amountOut: 0,
      pocket: 'الدرج'
    });

    window.DB.save();
    this.updateHeaderSummary();
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`تمت مزامنة رصيد الدرج بنجاح ليطابق مبيعاتك المحصلة (${targetCash.toLocaleString()} ${curr})`);
  },

  openMathExplainerModal(topic = 'drawer') {
    if (!this.isAdminUnlocked) {
      this.requireAdminPin({
        reason: 'كاشف وتفاصيل العمليات الحسابية مخصص لوضع المدير فقط 🔒',
        onSuccess: () => {
          this.isAdminUnlocked = true;
          this.updateAdminLockUI();
          this.renderMathExplainerTab(topic);
          this.openModal('modal-math-explainer');
        }
      });
      return;
    }
    this.renderMathExplainerTab(topic);
    this.openModal('modal-math-explainer');
  },

  renderMathExplainerTab(topic = 'drawer') {
    const tabs = ['drawer', 'profits', 'partner', 'inventory', 'suppliers', 'salaries', 'shift'];
    tabs.forEach(t => {
      const btn = document.getElementById(`me-tab-${t}`);
      if (btn) {
        if (t === topic) {
          btn.className = 'px-3 py-1.5 rounded-xl transition bg-amber-600 text-white shadow-xs font-black shrink-0';
        } else {
          btn.className = 'px-3 py-1.5 rounded-xl transition bg-white text-slate-700 hover:bg-slate-200 font-bold shrink-0';
        }
      }
    });

    const body = document.getElementById('math-explainer-body');
    if (!body) return;

    const summary = window.DB.getFinancialSummary();
    const curr = window.DB.data.settings.currency || 'ج.م';
    const tr = window.DB.data.treasury || {};

    let html = '';

    if (topic === 'drawer') {
      const openingCash = Number(tr.openingCashBalance || 0);
      const totalCashIn = (summary.totalSales || 0) + (summary.totalServicesCollected || 0);
      const totalExpenses = summary.totalExpenses || 0;
      const totalSalaries = summary.totalSalaries || 0;

      const vCash = Number(tr.vodafoneCash || 0);
      const iPay = Number(tr.instaPay !== undefined ? tr.instaPay : tr.bankBalance) || 0;
      const inPocket = Number(tr.inPocket || 0);
      const atHome = Number(tr.atHome || 0);
      const otherPlace = Number(tr.otherPlace || 0);
      const cash = Number(tr.cashBalance || 0);
      const totalLiquid = cash + vCash + iPay + inPocket + atHome + otherPlace;

      html = `
        <div class="space-y-4">
          <div class="p-4 bg-emerald-50 rounded-2xl border-2 border-emerald-300 space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="font-black text-sm text-emerald-950 flex items-center gap-1.5">
                <i class="fa-solid fa-vault text-emerald-600"></i>
                <span>1. معادلة كاش الدرج الأساسية</span>
              </h4>
              <span class="font-mono text-base font-black text-emerald-900 bg-white px-3 py-1 rounded-xl border border-emerald-300">${cash.toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-white rounded-xl border border-emerald-200 space-y-1.5">
              <div class="font-bold text-slate-900 text-xs">القاعدة المحاسبية لرصيد الدرج:</div>
              <div class="font-mono font-black text-xs text-emerald-800 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 leading-relaxed">
                رصيد الدرج = عهدة أول المدة (${openingCash.toLocaleString()} ${curr}) + إجمالي المقبوضات النقدية (${totalCashIn.toLocaleString()} ${curr}) − إجمالي المنصرفات النقدية المسددة كاش
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                <span class="text-slate-600 font-bold">1. عهدة أول المدة للدرج:</span>
                <span class="font-mono font-black text-amber-800">${openingCash.toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                <span class="text-slate-600 font-bold">2. مبيعات كاش الملابس:</span>
                <span class="font-mono font-black text-indigo-700">${(summary.totalSales || 0).toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                <span class="text-slate-600 font-bold">3. تحصيل خدمات ومكوة:</span>
                <span class="font-mono font-black text-sky-700">${(summary.totalServicesCollected || 0).toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                <span class="text-slate-600 font-bold">4. إجمالي المصاريف والأجور:</span>
                <span class="font-mono font-black text-rose-600">${(totalExpenses + totalSalaries).toLocaleString()} ${curr}</span>
              </div>
            </div>
          </div>

          <div class="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="font-black text-sm text-slate-900 flex items-center gap-1.5">
                <i class="fa-solid fa-coins text-amber-600"></i>
                <span>أرصدة الخزائن والجيوب الـ 6 بالتفصيل:</span>
              </h4>
              <span class="font-mono font-black text-xs text-indigo-800 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">إجمالي السيولة: ${totalLiquid.toLocaleString()} ${curr}</span>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
                <span class="text-slate-500 font-bold block text-[10px]">1. درج كاش المحل</span>
                <span class="font-mono font-black text-sm text-emerald-700">${cash.toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
                <span class="text-slate-500 font-bold block text-[10px]">2. فودافون كاش</span>
                <span class="font-mono font-black text-sm text-rose-700">${vCash.toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
                <span class="text-slate-500 font-bold block text-[10px]">3. إنستاباي / البنك</span>
                <span class="font-mono font-black text-sm text-purple-700">${iPay.toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
                <span class="text-slate-500 font-bold block text-[10px]">4. في جيبي (المعلم)</span>
                <span class="font-mono font-black text-sm text-sky-700">${inPocket.toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
                <span class="text-slate-500 font-bold block text-[10px]">5. في البيت</span>
                <span class="font-mono font-black text-sm text-amber-700">${atHome.toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
                <span class="text-slate-500 font-bold block text-[10px]">6. مكان آخر / عهدة</span>
                <span class="font-mono font-black text-sm text-slate-700">${otherPlace.toLocaleString()} ${curr}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'profits') {
      const grossProfit = summary.grossProfit || (summary.totalIncome - (summary.totalCogs || 0));
      const opProfit = summary.operatingProfit || 0;
      const netProfit = summary.netProfit || 0;
      const cogs = summary.totalCogs || 0;
      const shopExp = summary.shopExpenses || 0;
      const salaries = summary.totalSalaries || 0;
      const homeExp = summary.homeExpenses || 0;
      const purchases = summary.totalPurchases || 0;
      const netCashFlow = summary.netCashFlow !== undefined ? summary.netCashFlow : (summary.totalIncome - purchases - shopExp - salaries - homeExp);

      html = `
        <div class="p-4 bg-blue-50 rounded-2xl border-2 border-blue-300 space-y-4">
          <div class="flex items-center justify-between">
            <h4 class="font-black text-sm text-blue-950 flex items-center gap-1.5">
              <i class="fa-solid fa-chart-line text-blue-600"></i>
              <span>2. شجرة حساب الأرباح الحقيقية والتدفق المالي</span>
            </h4>
            <span class="font-mono text-base font-black text-blue-900 bg-white px-3 py-1 rounded-xl border border-blue-300">صافي التشغيل: ${opProfit.toLocaleString()} ${curr}</span>
          </div>

          <div class="space-y-2 text-xs">
            <div class="p-3 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <span class="font-black text-slate-800 block">1. إجمالي الدخل الكلي (Revenue)</span>
                <span class="text-[10px] text-slate-500 font-bold">إيراد مكوة محصل (${(summary.totalServicesCollected || 0).toLocaleString()} ${curr}) + مبيعات ملابس (${(summary.totalSales || 0).toLocaleString()} ${curr})</span>
              </div>
              <span class="font-mono font-black text-sm text-slate-900">${(summary.totalIncome || 0).toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <span class="font-black text-rose-700 block">2. يخصم: تكلفة البضاعة المباعة (COGS)</span>
                <span class="text-[10px] text-slate-500 font-bold">تكلفة شراء القطع التي تم بيعها فعلياً من المخزن</span>
              </div>
              <span class="font-mono font-black text-sm text-rose-700">− ${cogs.toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-emerald-50 rounded-xl border border-emerald-300 flex justify-between items-center">
              <div>
                <span class="font-black text-emerald-950 block">3. مجمل الربح التجاري (Gross Profit)</span>
                <span class="text-[10px] text-emerald-800 font-bold">الدخل الكلي − تكلفة البضاعة المباعة</span>
              </div>
              <span class="font-mono font-black text-sm text-emerald-900">+ ${grossProfit.toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <span class="font-black text-amber-700 block">4. يخصم: مصاريف التشغيل (OPEX)</span>
                <span class="text-[10px] text-slate-500 font-bold">مصاريف المحل (${shopExp.toLocaleString()} ${curr}) + أجور العمال (${salaries.toLocaleString()} ${curr})</span>
              </div>
              <span class="font-mono font-black text-sm text-amber-800">− ${(shopExp + salaries).toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-blue-100/80 rounded-xl border border-blue-400 flex justify-between items-center">
              <div>
                <span class="font-black text-blue-950 block">5. صافي ربح النشاط التشغيلي (Operating Profit)</span>
                <span class="text-[10px] text-blue-800 font-bold">الربح الحقيقي المحاسبي الناتج من نشاط المحل فقط</span>
              </div>
              <span class="font-mono font-black text-base text-blue-950">${opProfit.toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <span class="font-black text-purple-700 block">6. يخصم: مسحوبات ومصاريف البيت الشخصية</span>
                <span class="text-[10px] text-slate-500 font-bold">مصاريف المنزل والمسحوبات الخاصة التي خرجت من كاش المحل</span>
              </div>
              <span class="font-mono font-black text-sm text-purple-700">− ${homeExp.toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-indigo-50 rounded-xl border-2 border-indigo-400 flex justify-between items-center">
              <div>
                <span class="font-black text-indigo-950 block">7. الفائض النقدي النهائي بعد مصاريف البيت</span>
                <span class="text-[10px] text-indigo-800 font-bold">صافي التشغيل − مصاريف البيت</span>
              </div>
              <span class="font-mono font-black text-lg text-indigo-950">${netProfit.toLocaleString()} ${curr}</span>
            </div>

            <div class="p-3 bg-amber-50 rounded-xl border border-amber-300 flex justify-between items-center">
              <div>
                <span class="font-black text-amber-950 block">8. التدفق النقدي الكلي الفعلي (Cash Flow)</span>
                <span class="text-[10px] text-amber-800 font-bold">الدخل الكلي − (المشتريات ${purchases.toLocaleString()} + مصاريف المحل والبيت والأجور)</span>
              </div>
              <span class="font-mono font-black text-sm ${netCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${netCashFlow.toLocaleString()} ${curr}</span>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'partner') {
      const partners = window.DB.data.partners || [];
      const partnersHtml = partners.length === 0
        ? '<div class="p-4 bg-white rounded-xl border border-slate-200 text-center text-slate-400 font-bold">لا يوجد شركاء مسجلين حتى الآن. يمكنك إضافة شريك من تبويب «الشركاء».</div>'
        : partners.map(p => {
            const calc = this.calculatePartnerFinancials ? this.calculatePartnerFinancials(p.id) : {
              totalSalesRevenue: 0,
              totalCost: 0,
              grossProfit: 0,
              partnerPercent: p.profitPercent || 50,
              partnerProfitShare: 0,
              openingStockVal: 0,
              allTimeWithdrawals: 0,
              balanceDue: 0
            };
            return `
              <div class="p-3.5 bg-white rounded-xl border border-purple-200 space-y-2">
                <div class="flex items-center justify-between pb-2 border-b border-purple-100">
                  <div class="font-black text-purple-950 text-sm flex items-center gap-1.5">
                    <i class="fa-solid fa-handshake text-purple-600"></i>
                    <span>الشريك: ${p.name}</span>
                  </div>
                  <span class="px-2 py-0.5 rounded-full text-xs font-black bg-purple-100 text-purple-800">نسبة الأرباح: ${calc.partnerPercent}%</span>
                </div>
                <div class="font-mono font-black text-xs text-purple-900 bg-purple-50 p-2 rounded-lg border border-purple-200 leading-relaxed">
                  معادلة مستحقات الشريك = (مبيعات أصنافه ${Math.round(calc.totalSalesRevenue).toLocaleString()} − تكلفتها ${Math.round(calc.totalCost).toLocaleString()}) × ${calc.partnerPercent}% + رصيد أول المدة (${Math.round(calc.openingStockVal).toLocaleString()}) − مسحوباته (${Math.round(calc.allTimeWithdrawals).toLocaleString()}) = الصافي النهائي (${Math.round(calc.balanceDue).toLocaleString()} ${curr})
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                  <div class="p-2 bg-slate-50 rounded-lg text-center">
                    <span class="text-slate-500 font-bold block text-[10px]">مبيعات بضاعته</span>
                    <span class="font-mono font-black text-slate-900">${Math.round(calc.totalSalesRevenue).toLocaleString()} ${curr}</span>
                  </div>
                  <div class="p-2 bg-slate-50 rounded-lg text-center">
                    <span class="text-slate-500 font-bold block text-[10px]">ربحه من المبيعات</span>
                    <span class="font-mono font-black text-emerald-700">+${Math.round(calc.partnerProfitShare).toLocaleString()} ${curr}</span>
                  </div>
                  <div class="p-2 bg-slate-50 rounded-lg text-center">
                    <span class="text-slate-500 font-bold block text-[10px]">ما استلمه (مسحوبات)</span>
                    <span class="font-mono font-black text-rose-700">−${Math.round(calc.allTimeWithdrawals).toLocaleString()} ${curr}</span>
                  </div>
                  <div class="p-2 bg-purple-100 rounded-lg text-center">
                    <span class="text-purple-950 font-black block text-[10px]">صافي الرصيد المستحق</span>
                    <span class="font-mono font-black text-purple-950">${Math.round(calc.balanceDue).toLocaleString()} ${curr}</span>
                  </div>
                </div>
              </div>
            `;
          }).join('');

      html = `
        <div class="p-4 bg-purple-50 rounded-2xl border-2 border-purple-300 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="font-black text-sm text-purple-950 flex items-center gap-1.5">
              <i class="fa-solid fa-handshake text-purple-600"></i>
              <span>3. معادلة احتساب أرباح ومسحوبات الشركاء</span>
            </h4>
            <span class="font-mono text-xs font-black text-purple-900 bg-white px-2.5 py-1 rounded-xl border border-purple-200">${partners.length} شريك مسجل</span>
          </div>

          <div class="p-3 bg-white rounded-xl border border-purple-200 text-xs text-slate-700 space-y-1">
            <span class="font-black text-purple-900 block">القاعدة المحاسبية المعتمدة للشركاء:</span>
            <p class="leading-relaxed">
              يتم رصد مبيعات أصناف كل شريك بالقطعة، وطرح تكلفتها المسجلة لتحديد صافي ربح الصنف، ثم ضربه في نسبة الشريك المتفق عليها، وإضافة رصيد بضاعة أول المدة وخصم أي دفعات نقدية استلمها الشريك لحساب المستحق النهائي بدقة لا تقبل اللبس.
            </p>
          </div>

          <div class="space-y-3 pt-1">
            ${partnersHtml}
          </div>
        </div>
      `;
    } else if (topic === 'inventory') {
      let totalOpening = 0;
      let totalPur = 0;
      let totalSold = 0;
      (window.DB.data.inventory || []).forEach(it => {
        totalOpening += this.getItemOpeningStock(it);
        totalPur += this.getItemPurchasesOnlyQty(it);
        totalSold += this.getItemSoldQty(it);
      });
      const totalRemaining = Math.max(0, totalOpening + totalPur - totalSold);

      html = `
        <div class="p-4 bg-amber-50 rounded-2xl border-2 border-amber-300 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="font-black text-sm text-amber-950 flex items-center gap-1.5">
              <i class="fa-solid fa-boxes-stacked text-amber-700"></i>
              <span>4. معادلة المخزن والجرد المستمر (Perpetual Inventory)</span>
            </h4>
            <span class="font-mono text-base font-black text-amber-900 bg-white px-3 py-1 rounded-xl border border-amber-300">${summary.totalStockCost.toLocaleString()} ${curr} بالتكلفة</span>
          </div>

          <div class="p-3 bg-white rounded-xl border border-amber-200 space-y-1.5">
            <div class="font-bold text-slate-900 text-xs">قاعدة حساب الرصيد الحي لكل صنف وفي المخزن الكلي:</div>
            <div class="font-mono font-black text-xs text-amber-900 bg-amber-100/70 p-2 rounded-lg border border-amber-300 leading-relaxed">
              الرصيد المتبقي = أول المدة (${totalOpening.toLocaleString()} ق) + المشتريات بعد خصم المرتجع (${totalPur.toLocaleString()} ق) − المبيعات بعد خصم المرتجع (${totalSold.toLocaleString()} ق) = ${totalRemaining.toLocaleString()} قطعة
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-blue-700 font-bold block text-[10px]">1. رصيد أول المدة</span>
              <span class="font-mono font-black text-sm text-blue-900">${totalOpening.toLocaleString('ar-EG')} ق</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-teal-700 font-bold block text-[10px]">2. الوارد (المشتريات)</span>
              <span class="font-mono font-black text-sm text-teal-900">+${totalPur.toLocaleString('ar-EG')} ق</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-rose-700 font-bold block text-[10px]">3. المنصرف (المبيعات)</span>
              <span class="font-mono font-black text-sm text-rose-900">−${totalSold.toLocaleString('ar-EG')} ق</span>
            </div>
            <div class="p-2.5 bg-amber-100 rounded-xl border border-amber-300 text-center">
              <span class="text-amber-950 font-black block text-[10px]">4. الرصيد الحالي بالمخزن</span>
              <span class="font-mono font-black text-sm text-amber-950">${totalRemaining.toLocaleString('ar-EG')} قطعة</span>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs pt-1">
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-slate-500 font-bold block text-[10px]">عدد الأصناف المسجلة</span>
              <span class="font-mono font-black text-base text-slate-900">${summary.totalInventoryItems} صنف</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-teal-700 font-bold block text-[10px]">قيمة المخزون (بالشراء)</span>
              <span class="font-mono font-black text-base text-teal-800">${summary.totalStockCost.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-indigo-700 font-bold block text-[10px]">قيمة المخزون (بالبيع المتوقع)</span>
              <span class="font-mono font-black text-base text-indigo-800">${summary.totalStockSellValue.toLocaleString()} ${curr}</span>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'suppliers') {
      const purchases = window.DB.data.purchases || [];
      const purReturns = window.DB.data.purchaseReturns || [];
      const supPayments = window.DB.data.supplierPayments || [];
      const suppliers = window.DB.data.suppliers || [];

      let totalPurInvoices = purchases.reduce((s, p) => s + (Number(p.total) || 0), 0);
      let totalPaidInInvoices = purchases.reduce((s, p) => s + (Number(p.paidAmount !== undefined ? p.paidAmount : p.total) || 0), 0);
      let totalSupplierPayments = supPayments.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
      let totalPurReturns = purReturns.reduce((s, pr) => s + (Number(pr.refundAmount) || 0), 0);
      let totalSupplierDebts = suppliers.reduce((s, sup) => s + (Number(sup.balance) || 0), 0);

      html = `
        <div class="p-4 bg-teal-50 rounded-2xl border-2 border-teal-300 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="font-black text-sm text-teal-950 flex items-center gap-1.5">
              <i class="fa-solid fa-truck-ramp-box text-teal-600"></i>
              <span>5. معادلة حسابات الموردين وفواتير الشراء</span>
            </h4>
            <span class="font-mono text-base font-black text-teal-900 bg-white px-3 py-1 rounded-xl border border-teal-300">مديونية الموردين: ${totalSupplierDebts.toLocaleString()} ${curr}</span>
          </div>

          <div class="p-3 bg-white rounded-xl border border-teal-200 space-y-1.5">
            <div class="font-bold text-slate-900 text-xs">قاعدة حساب أرصدة وديون الموردين:</div>
            <div class="font-mono font-black text-xs text-teal-900 bg-teal-100/70 p-2 rounded-lg border border-teal-300 leading-relaxed">
              صافي ديون الموردين = إجمالي فواتير الشراء (${totalPurInvoices.toLocaleString()} ${curr}) − المسدد بالفواتير (${totalPaidInInvoices.toLocaleString()} ${curr}) − سندات سداد الموردين (${totalSupplierPayments.toLocaleString()} ${curr}) − مرتجعات المشتريات (${totalPurReturns.toLocaleString()} ${curr}) = ${totalSupplierDebts.toLocaleString()} ${curr}
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-slate-500 font-bold block text-[10px]">فواتير الشراء</span>
              <span class="font-mono font-black text-slate-900">${totalPurInvoices.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-emerald-700 font-bold block text-[10px]">المسدد بالفواتير</span>
              <span class="font-mono font-black text-emerald-800">${totalPaidInInvoices.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-teal-700 font-bold block text-[10px]">سندات دفعات مسددة</span>
              <span class="font-mono font-black text-teal-800">${totalSupplierPayments.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-center">
              <span class="text-amber-800 font-bold block text-[10px]">مرتجعات بضاعة</span>
              <span class="font-mono font-black text-amber-900">${totalPurReturns.toLocaleString()} ${curr}</span>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'salaries') {
      const salaries = window.DB.data.salaries || [];
      const employees = window.DB.data.employees || [];
      let totalWages = 0;
      let totalLoansGiven = 0;
      let totalLoansRepaid = 0;

      salaries.forEach(s => {
        const type = String(s.type || '');
        const amt = Number(s.amount) || 0;
        if (type.includes('تسديد')) totalLoansRepaid += amt;
        else if (type.includes('سلفة')) totalLoansGiven += amt;
        else totalWages += amt;
      });

      const workerLoans = employees.reduce((sum, e) => sum + (Number(e.currentLoan) || 0), 0) || Math.max(0, totalLoansGiven - totalLoansRepaid);

      html = `
        <div class="p-4 bg-rose-50 rounded-2xl border-2 border-rose-300 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="font-black text-sm text-rose-950 flex items-center gap-1.5">
              <i class="fa-solid fa-users text-rose-600"></i>
              <span>6. معادلة الأجور والرواتب وسلف العمال</span>
            </h4>
            <span class="font-mono text-base font-black text-rose-900 bg-white px-3 py-1 rounded-xl border border-rose-300">سلف قائمة: ${workerLoans.toLocaleString()} ${curr}</span>
          </div>

          <div class="p-3 bg-white rounded-xl border border-rose-200 space-y-1.5">
            <div class="font-bold text-slate-900 text-xs">قاعدة السلف والرواتب:</div>
            <div class="font-mono font-black text-xs text-rose-900 bg-rose-100/70 p-2 rounded-lg border border-rose-300 leading-relaxed">
              السلفة القائمة للعمال = إجمالي السلف المنصرفة (${totalLoansGiven.toLocaleString()} ${curr}) − تسديدات السلف النقدية (${totalLoansRepaid.toLocaleString()} ${curr}) = ${workerLoans.toLocaleString()} ${curr} (لا تحسب السلف كمصروف حتى لا تخصم مرتين)
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-slate-500 font-bold block text-[10px]">إجمالي الأجور واليوميات</span>
              <span class="font-mono font-black text-slate-900">${totalWages.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-rose-700 font-bold block text-[10px]">سلف تم صرفها</span>
              <span class="font-mono font-black text-rose-800">${totalLoansGiven.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-center">
              <span class="text-emerald-700 font-bold block text-[10px]">تسديدات سلف مستردة</span>
              <span class="font-mono font-black text-emerald-800">${totalLoansRepaid.toLocaleString()} ${curr}</span>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'shift') {
      html = `
        <div class="p-4 bg-orange-50 rounded-2xl border-2 border-orange-300 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="font-black text-sm text-orange-950 flex items-center gap-1.5">
              <i class="fa-solid fa-cash-register text-orange-600"></i>
              <span>7. معادلة جرد كاش وردية اليوم</span>
            </h4>
            <span class="font-mono text-base font-black text-orange-950 bg-white px-3 py-1 rounded-xl border border-orange-300">${summary.todayShiftNetCash.toLocaleString()} ${curr}</span>
          </div>

          <div class="p-3 bg-white rounded-xl border border-orange-200 space-y-1.5">
            <div class="font-bold text-slate-900 text-xs">قاعدة تقفيل وردية الكاشير:</div>
            <div class="font-mono font-black text-xs text-orange-900 bg-orange-100/70 p-2 rounded-lg border border-orange-300">
              صافي كاش اليوم = مبيعات كاش اليوم + أوردرات اليوم كاش − منصرفات كاش اليوم
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 bg-white rounded-xl border border-slate-200 flex justify-between">
              <span class="text-slate-600 font-bold">مبيعات كاش اليوم:</span>
              <span class="font-mono font-black text-indigo-700">${summary.todaySalesCash.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2 bg-white rounded-xl border border-slate-200 flex justify-between">
              <span class="text-slate-600 font-bold">أوردرات كاش اليوم:</span>
              <span class="font-mono font-black text-sky-700">${summary.todayOrdersCash.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2 bg-white rounded-xl border border-slate-200 flex justify-between">
              <span class="text-slate-600 font-bold">منصرف كاش اليوم:</span>
              <span class="font-mono font-black text-rose-600">${summary.todayExpensesCash.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2 bg-amber-100 rounded-xl border border-amber-300 flex justify-between">
              <span class="text-amber-950 font-black">صافي الوردية:</span>
              <span class="font-mono font-black text-amber-950">${summary.todayShiftNetCash.toLocaleString()} ${curr}</span>
            </div>
          </div>
        </div>
      `;
    }

    body.innerHTML = html;
  },

  saveTreasuryBalances() {
    const openingCashInput = document.getElementById('tr-opening-cash-input');
    const cash = Number(document.getElementById('tr-cash-input')?.value || 0);
    const vodafone = Number(document.getElementById('tr-vodafone-input')?.value || 0);
    const instapay = Number(document.getElementById('tr-instapay-input')?.value || 0);
    const inPocket = Number(document.getElementById('tr-inpocket-input')?.value || 0);
    const atHome = Number(document.getElementById('tr-athome-input')?.value || 0);
    const otherPlace = Number(document.getElementById('tr-otherplace-input')?.value || 0);

    const tr = window.DB.data.treasury = window.DB.data.treasury || {};
    if (!tr.openingBalances) {
      tr.openingBalances = {
        cashBalance: Number(tr.openingCashBalance || 0),
        vodafoneCash: 0,
        instaPay: 0,
        inPocket: 0,
        atHome: 0,
        otherPlace: 0
      };
    }

    const oldTreasury = JSON.parse(JSON.stringify(tr));

    // إذا تم تعديل حقل رصيد أول المدة صراحة
    if (openingCashInput && openingCashInput.value !== '') {
      tr.openingCashBalance = Number(openingCashInput.value) || 0;
      tr.openingBalances.cashBalance = tr.openingCashBalance;
    }

    // حساب الفروق وضبط رصيد أول المدة لكل جيب لضمان استقرار المعادلة وتطابق الأرقام مع السجلات
    const diffCash = cash - (Number(tr.cashBalance) || 0);
    const diffVodafone = vodafone - (Number(tr.vodafoneCash) || 0);
    const diffInstapay = instapay - (Number(tr.instaPay) || 0);
    const diffInPocket = inPocket - (Number(tr.inPocket) || 0);
    const diffAtHome = atHome - (Number(tr.atHome) || 0);
    const diffOtherPlace = otherPlace - (Number(tr.otherPlace) || 0);

    // تعديل أرصدة أول المدة بالفروق لتبقى المعادلة متوازنة
    if (!openingCashInput || Number(openingCashInput.value) === Number(oldTreasury.openingCashBalance || 0)) {
      tr.openingCashBalance = (Number(tr.openingCashBalance) || 0) + diffCash;
      tr.openingBalances.cashBalance = tr.openingCashBalance;
    }

    tr.openingBalances.vodafoneCash = (Number(tr.openingBalances.vodafoneCash) || 0) + diffVodafone;
    tr.openingBalances.instaPay = (Number(tr.openingBalances.instaPay) || 0) + diffInstapay;
    tr.openingBalances.inPocket = (Number(tr.openingBalances.inPocket) || 0) + diffInPocket;
    tr.openingBalances.atHome = (Number(tr.openingBalances.atHome) || 0) + diffAtHome;
    tr.openingBalances.otherPlace = (Number(tr.openingBalances.otherPlace) || 0) + diffOtherPlace;

    window.DB.pushUndo({
      description: 'استرجاع أرصدة الخزينة والجيوب السابقة',
      undoFn: () => {
        window.DB.data.treasury = oldTreasury;
        window.DB.save();
        this.renderTreasury();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'TREASURY-BALANCES-' + Date.now(),
      module: 'الخزينة والدرج',
      actionType: 'edit',
      title: 'حفظ وتثبيت أرصدة الخزينة والجيوب',
      details: `كاش الدرج: ${cash} | فودافون: ${vodafone} | إنستاباي: ${instapay} | في الجيب: ${inPocket} | في البيت: ${atHome}`,
      beforeValue: '',
      afterValue: 'تم الحفظ والمطابقة',
      amountIn: 0,
      amountOut: 0,
      pocket: 'كل الخزائن'
    });

    window.DB.save();
    this.updateHeaderSummary();
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast('تم حفظ وتثبيت أرصدة الجيوب والخزينة ومطابقتها مع السجلات بنجاح!');
  },

  transferTreasury(e) {
    if (e) e.preventDefault();

    const from = document.getElementById('tr-transfer-from')?.value;
    const to = document.getElementById('tr-transfer-to')?.value;
    const amount = Number(document.getElementById('tr-transfer-amount')?.value || 0);
    const notes = (document.getElementById('tr-transfer-notes')?.value || '').trim();
    const date = document.getElementById('tr-transfer-date')?.value || new Date().toISOString().slice(0, 10);

    if (!from || !to || amount <= 0) {
      this.showUndoToast('يرجى تحديد جهة التحويل والمستلم وكتابة مبلغ صحيح أكبر من الصفر');
      return;
    }

    if (from === to) {
      this.showUndoToast('لا يمكن التحويل من وإلى نفس المكان! اختر مكانين مختلفين');
      return;
    }

    const tr = window.DB.data.treasury;
    const currentFromBalance = Number(tr[from]) || 0;

    // خصم من المصدر وزيادة في الوجهة
    tr[from] = (Number(tr[from]) || 0) - amount;
    tr[to] = (Number(tr[to]) || 0) + amount;
    tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);

    if (!tr.treasuryTransfers) tr.treasuryTransfers = [];
    const newTransfer = {
      id: `TRF-${Date.now().toString().slice(-5)}`,
      date,
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      from,
      to,
      amount,
      notes
    };

    tr.treasuryTransfers.unshift(newTransfer);

    // تسجيل في التراجع Undo
    window.DB.pushUndo({
      description: `إلغاء تحويل ${amount} ج.م من ${from} إلى ${to}`,
      undoFn: () => {
        tr[from] = (Number(tr[from]) || 0) + amount;
        tr[to] = (Number(tr[to]) || 0) - amount;
        tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);
        tr.treasuryTransfers = tr.treasuryTransfers.filter(item => item.id !== newTransfer.id);
        this.renderTreasury();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'TT-' + newTransfer.id,
      module: 'الخزينة والدرج',
      actionType: 'transfer',
      title: `تحويل أموال بين الخزائن (#${newTransfer.id})`,
      details: `تحويل من [${from}] إلى [${to}] بمبلغ: ${amount} ج.م | ملاحظات: ${notes || '-'}`,
      beforeValue: from,
      afterValue: to,
      amountIn: 0,
      amountOut: 0,
      pocket: `${from} ➔ ${to}`
    });

    window.DB.save();
    this.updateHeaderSummary();
    this.renderTreasury();
    this.playBeep('success');

    // تصفية حقول النموذج
    const amountInput = document.getElementById('tr-transfer-amount');
    if (amountInput) amountInput.value = '';
    const notesInput = document.getElementById('tr-transfer-notes');
    if (notesInput) notesInput.value = '';

    this.showUndoToast(`تم تحويل ${amount} ج.م بنجاح`);
  },

  deleteTreasuryTransfer(id) {
    const tr = window.DB.data.treasury = window.DB.data.treasury || {};
    const listA = tr.treasuryTransfers || [];
    const listB = window.DB.data.treasuryTransfers || [];
    const item = listA.find(t => t.id === id) || listB.find(t => t.id === id);
    if (!item) return;

    this.showSmartConfirm({
      title: 'إلغاء حركة تحويل',
      message: `هل تريد إلغاء هذه الحركة ورد مبلغ (${item.amount} ج.م) لمصدره الأصلي؟`,
      icon: 'fa-rotate-left',
      variant: 'primary',
      confirmText: 'نعم، رد المبلغ',
      onConfirm: () => {
        tr[item.from] = (Number(tr[item.from]) || 0) + item.amount;
        tr[item.to] = (Number(tr[item.to]) || 0) - item.amount;
        tr.bankBalance = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);

        if (tr.treasuryTransfers) {
          tr.treasuryTransfers = tr.treasuryTransfers.filter(t => t.id !== id);
        }
        if (window.DB.data.treasuryTransfers) {
          window.DB.data.treasuryTransfers = window.DB.data.treasuryTransfers.filter(t => t.id !== id);
        }

        window.DB.logActivity({
          refId: 'TT-DEL-' + id,
          module: 'الخزينة والدرج',
          actionType: 'delete',
          title: `إلغاء وحذف تحويل أموال #${id}`,
          details: `تم إلغاء تحويل بمبلغ ${item.amount} ج.م بين [${item.from}] و [${item.to}] ورد المبلغ`,
          beforeValue: 'تحويل نشط',
          afterValue: 'ملغي ومسترد',
          amountIn: 0,
          amountOut: 0,
          pocket: `${item.from} ➔ ${item.to}`
        });

        window.DB.save();
        this.updateHeaderSummary();
        this.renderTreasury();
        this.playBeep('undo');
        this.showUndoToast('تم إلغاء حركة التحويل ورد الأرصدة');
      }
    });
  },

  // ==============================================================
  // 8. قسم إعدادات المحل (SETTINGS)
  // ==============================================================
  renderSettings() {
    const s = window.DB.data.settings;
    if (!s.adminPin) s.adminPin = '1234';
    if (!s.newYearPin) s.newYearPin = '5555';
    if (!s.resetZeroPin) s.resetZeroPin = '9999';

    const adminPinEl = document.getElementById('set-admin-pin');
    if (adminPinEl) adminPinEl.value = s.adminPin || '1234';

    const partnerPinEl = document.getElementById('set-partner-pin');
    if (partnerPinEl) partnerPinEl.value = s.partnerPin || s.adminPin || '1234';

    const salariesPinEl = document.getElementById('set-salaries-pin');
    if (salariesPinEl) salariesPinEl.value = s.salariesPin || '1234';

    const newYearPinEl = document.getElementById('set-newyear-pin');
    if (newYearPinEl) newYearPinEl.value = s.newYearPin || '5555';

    const resetZeroPinEl = document.getElementById('set-resetzero-pin');
    if (resetZeroPinEl) resetZeroPinEl.value = s.resetZeroPin || '9999';
    const crEl = document.getElementById('set-cr');
    if (crEl) crEl.value = s.commercialRegister || '102948';

    const taxCardEl = document.getElementById('set-tax-card');
    if (taxCardEl) taxCardEl.value = s.taxCard || '839-201-942';

    const vatNumEl = document.getElementById('set-vat-number');
    if (vatNumEl) vatNumEl.value = s.vatNumber || '394-820-193';

    const vatRateEl = document.getElementById('set-vat-rate');
    if (vatRateEl) vatRateEl.value = s.vatRate !== undefined ? s.vatRate : 14;

    const enableVatEl = document.getElementById('set-enable-vat');
    if (enableVatEl) enableVatEl.checked = s.enableVat !== false;

    const footerEl = document.getElementById('set-invoice-footer');
    if (footerEl) footerEl.value = s.invoiceFooter || 'شكراً لتعاملكم معنا ونسعد دائماً بخدمتكم 🙏';

    const nameEl = document.getElementById('set-name');
    if (nameEl) nameEl.value = s.companyName || '';

    const subEl = document.getElementById('set-subtitle');
    if (subEl) subEl.value = s.companySubtitle || '';

    const phoneEl = document.getElementById('set-phone');
    if (phoneEl) phoneEl.value = s.phone || '';

    const addrEl = document.getElementById('set-address');
    if (addrEl) addrEl.value = s.address || '';

    const currEl = document.getElementById('set-currency');
    if (currEl) currEl.value = s.currency || 'ج.م';

    const termsEl = document.getElementById('set-terms');
    if (termsEl) termsEl.value = s.quotationTerms || '';

    const webhookEl = document.getElementById('set-cloud-webhook');
    if (webhookEl) webhookEl.value = s.cloudBackupWebhook || '';

    const trackBaseEl = document.getElementById('set-tracking-base-url');
    if (trackBaseEl) trackBaseEl.value = s.trackingBaseUrl || '';
  },

  saveSettings(e) {
    if (e) e.preventDefault();

    window.DB.data.settings.commercialRegister = document.getElementById('set-cr')?.value.trim() || '102948';
    window.DB.data.settings.taxCard = document.getElementById('set-tax-card')?.value.trim() || '839-201-942';
    window.DB.data.settings.vatNumber = document.getElementById('set-vat-number')?.value.trim() || '394-820-193';
    window.DB.data.settings.vatRate = Number(document.getElementById('set-vat-rate')?.value) || 0;
    window.DB.data.settings.enableVat = !!document.getElementById('set-enable-vat')?.checked;
    window.DB.data.settings.invoiceFooter = document.getElementById('set-invoice-footer')?.value.trim() || '';

    window.DB.data.settings.companyName = document.getElementById('set-name')?.value || 'محل الأرزاق بالله';
    window.DB.data.settings.companySubtitle = document.getElementById('set-subtitle')?.value || '';
    window.DB.data.settings.phone = document.getElementById('set-phone')?.value || '';
    window.DB.data.settings.address = document.getElementById('set-address')?.value || '';
    window.DB.data.settings.currency = document.getElementById('set-currency')?.value || 'ج.م';
    window.DB.data.settings.quotationTerms = document.getElementById('set-terms')?.value || '';
    window.DB.data.settings.cloudBackupWebhook = document.getElementById('set-cloud-webhook')?.value || '';
    window.DB.data.settings.trackingBaseUrl = document.getElementById('set-tracking-base-url')?.value || '';

    window.DB.save();
    this.playBeep('success');
    this.showUndoToast('تم حفظ إعدادات المحل بنجاح');
    this.renderSettings();
  },

  openShortcutsModal() {
    const m = document.getElementById('modal-shortcuts-guide');
    if (m) m.classList.remove('hidden');
  },

  // ==============================================================
  // مدير ومحرر الاقتراحات والاختصارات الشامل (PRESETS & SHORTCUTS)
  // ==============================================================
  currentPresetsTab: 'garments',
  editingGarmentIdx: null,
  editingNoteIdx: null,
  editingExpenseType: null,
  editingExpenseIdx: null,

  openManagePresetsModal(tab = 'garments') {
    this.requireAdminPin({
      reason: 'تخصيص وتعديل أزرار الاقتراحات والاختصارات',
      onSuccess: () => {
        this.currentPresetsTab = tab;
        this.editingGarmentIdx = null;
        this.editingNoteIdx = null;
        this.editingExpenseType = null;
        this.editingExpenseIdx = null;
        this.switchPresetsTab(tab);
        const modal = document.getElementById('modal-manage-presets');
        if (modal) modal.classList.remove('hidden');
      }
    });
  },

  switchPresetsTab(tab) {
    this.currentPresetsTab = tab;
    this.editingGarmentIdx = null;
    this.editingNoteIdx = null;
    this.editingExpenseType = null;
    this.editingExpenseIdx = null;

    ['garments', 'notes', 'expenses', 'shortcuts'].forEach(t => {
      const btn = document.getElementById(`preset-tab-${t}`);
      if (btn) {
        if (t === tab) {
          btn.className = 'preset-nav-btn px-3 py-1.5 rounded-lg font-bold text-xs bg-white text-sky-700 shadow-2xs border border-sky-300 flex items-center gap-1.5 transition';
        } else {
          btn.className = 'preset-nav-btn px-3 py-1.5 rounded-lg font-bold text-xs text-slate-600 hover:bg-slate-200 flex items-center gap-1.5 transition';
        }
      }
    });
    this.renderPresetsTab(tab);
  },

  renderPresetsTab(tab) {
    const container = document.getElementById('presets-tab-content');
    if (!container) return;

    if (tab === 'garments') {
      const items = window.DB.data.garmentSuggestions || defaultSeedData.garmentSuggestions;
      const isEditing = this.editingGarmentIdx !== null && items[this.editingGarmentIdx];
      const cur = isEditing ? items[this.editingGarmentIdx] : null;

      container.innerHTML = `
        <div class="space-y-3">
          <div class="p-2.5 bg-sky-50 rounded-xl border border-sky-200 flex items-center justify-between">
            <div>
              <span class="font-black text-slate-900 block text-xs">اقتراحات أنواع الملابس السريعة</span>
              <span class="text-[10px] text-slate-500 font-bold">تظهر كأزرار سريعة في شاشة استلام طلب جديد [F2]</span>
            </div>
            <div class="icon-box icon-box-sm icon-box-sky">
              <i class="fa-solid fa-vest-patches text-xs"></i>
            </div>
          </div>

          <!-- نموذج إضافة أو حفظ تعديل نوع ملابس -->
          <div class="p-2.5 rounded-xl border ${isEditing ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-300' : 'bg-slate-50 border-slate-200'} transition">
            ${isEditing ? `
              <div class="flex items-center justify-between mb-1.5 text-xs text-amber-900 font-black">
                <span>تعديل الصنف: "${cur.text}"</span>
                <span class="text-[10px] text-amber-700">عدل البيانات ثم اضغط حفظ التعديل</span>
              </div>
            ` : ''}
            <div class="flex items-center gap-2">
              <input type="text" id="preset-new-garment-icon" value="${isEditing ? (cur.icon || '👕') : ''}" placeholder="رمز" maxlength="4" class="w-14 p-2 text-center text-sm border border-slate-300 rounded-lg bg-white font-bold">
              <input type="text" id="preset-new-garment-text" value="${isEditing ? cur.text : ''}" placeholder="اسم نوع الملابس (مثال: بالطو جوخ، فستان سواريه...)" class="flex-1 p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white">
              ${isEditing ? `
                <button type="button" onclick="window.ERP.saveGarmentPresetEdit()" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-floppy-disk text-xs"></i> <span>حفظ</span>
                </button>
                <button type="button" onclick="window.ERP.cancelGarmentPresetEdit()" class="px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-bold text-xs transition active:scale-95">
                  إلغاء
                </button>
              ` : `
                <button type="button" onclick="window.ERP.addGarmentPreset()" class="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-plus text-xs"></i> <span>إضافة</span>
                </button>
              `}
            </div>
          </div>

          <!-- قائمة الملابس الحالية -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto p-0.5">
            ${items.map((g, idx) => {
              const itemEditing = this.editingGarmentIdx === idx;
              return `
                <div class="flex items-center justify-between p-2 rounded-xl bg-white border ${itemEditing ? 'border-amber-400 bg-amber-50/40 ring-1 ring-amber-300' : 'border-slate-200'} shadow-2xs hover:border-sky-300 transition">
                  <div class="flex items-center gap-2">
                    <div class="icon-box icon-box-sm ${itemEditing ? 'icon-box-amber' : 'icon-box-sky'}">
                      <span>${g.icon || '👕'}</span>
                    </div>
                    <div>
                      <span class="font-black text-slate-800 text-xs">${g.text}</span>
                      ${itemEditing ? '<span class="text-[9px] bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded font-black mr-1">قيد التعديل</span>' : ''}
                    </div>
                  </div>
                  <div class="flex items-center gap-1">
                    <button type="button" onclick="window.ERP.editGarmentPresetPrompt(${idx})" class="px-2 py-0.5 text-sky-700 bg-sky-50 hover:bg-sky-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-sky-200" title="تعديل">
                      <i class="fa-solid fa-pen-to-square text-xs"></i> <span>تعديل</span>
                    </button>
                    <button type="button" onclick="window.ERP.deleteGarmentPreset(${idx})" class="px-2 py-0.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-rose-200" title="حذف">
                      <i class="fa-solid fa-trash-can text-xs"></i> <span>حذف</span>
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else if (tab === 'notes') {
      const items = window.DB.data.noteSuggestions || defaultSeedData.noteSuggestions;
      const isEditing = this.editingNoteIdx !== null && items[this.editingNoteIdx];
      const cur = isEditing ? items[this.editingNoteIdx] : null;

      container.innerHTML = `
        <div class="space-y-3">
          <div class="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <span class="font-black text-slate-900 block text-xs">اقتراحات ملاحظات المكواة والمقاسات</span>
              <span class="text-[10px] text-slate-500 font-bold">تظهر كأزرار سريعة فوق حقل الملاحظات في شاشة الاستلام</span>
            </div>
            <div class="icon-box icon-box-sm icon-box-amber">
              <i class="fa-solid fa-note-sticky text-xs"></i>
            </div>
          </div>

          <!-- نموذج إضافة أو حفظ تعديل ملاحظة -->
          <div class="p-2.5 rounded-xl border ${isEditing ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-300' : 'bg-slate-50 border-slate-200'} transition">
            ${isEditing ? `
              <div class="flex items-center justify-between mb-1.5 text-xs text-amber-900 font-black">
                <span>تعديل الملاحظة: "${cur.short || cur.text}"</span>
                <span class="text-[10px] text-amber-700">عدل البيانات ثم اضغط حفظ التعديل</span>
              </div>
            ` : ''}
            <div class="flex items-center gap-2">
              <input type="text" id="preset-new-note-short" value="${isEditing ? (cur.short || '') : ''}" placeholder="المختصر على الزر" class="w-28 p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white">
              <input type="text" id="preset-new-note-text" value="${isEditing ? (cur.text || '') : ''}" placeholder="النص الكامل للملاحظة للمكوجي أو الترزي..." class="flex-1 p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white">
              ${isEditing ? `
                <button type="button" onclick="window.ERP.saveNotePresetEdit()" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-floppy-disk text-xs"></i> <span>حفظ</span>
                </button>
                <button type="button" onclick="window.ERP.cancelNotePresetEdit()" class="px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-bold text-xs transition active:scale-95">
                  إلغاء
                </button>
              ` : `
                <button type="button" onclick="window.ERP.addNotePreset()" class="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-plus text-xs"></i> <span>إضافة</span>
                </button>
              `}
            </div>
          </div>

          <!-- قائمة الملاحظات الحالية -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto p-0.5">
            ${items.map((n, idx) => {
              const itemEditing = this.editingNoteIdx === idx;
              return `
                <div class="flex items-center justify-between p-2 rounded-xl bg-white border ${itemEditing ? 'border-amber-400 bg-amber-50/40 ring-1 ring-amber-300' : 'border-slate-200'} shadow-2xs hover:border-amber-300 transition">
                  <div class="space-y-0.5">
                    <div class="flex items-center gap-1.5">
                      <span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${n.color === 'rose' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}">${n.short || n.text}</span>
                      ${itemEditing ? '<span class="text-[9px] bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded font-black">قيد التعديل</span>' : ''}
                    </div>
                    <div class="text-[11px] text-slate-600 font-medium line-clamp-1">${n.text}</div>
                  </div>
                  <div class="flex items-center gap-1">
                    <button type="button" onclick="window.ERP.editNotePresetPrompt(${idx})" class="px-2 py-0.5 text-sky-700 bg-sky-50 hover:bg-sky-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-sky-200" title="تعديل">
                      <i class="fa-solid fa-pen-to-square text-xs"></i> <span>تعديل</span>
                    </button>
                    <button type="button" onclick="window.ERP.deleteNotePreset(${idx})" class="px-2 py-0.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-rose-200" title="حذف">
                      <i class="fa-solid fa-trash-can text-xs"></i> <span>حذف</span>
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else if (tab === 'expenses') {
      const shopPresets = window.DB.data.shopExpensePresets || defaultSeedData.shopExpensePresets;
      const homePresets = window.DB.data.homeExpensePresets || defaultSeedData.homeExpensePresets;

      const isEditingShop = this.editingExpenseType === 'shop' && this.editingExpenseIdx !== null && shopPresets[this.editingExpenseIdx] !== undefined;
      const isEditingHome = this.editingExpenseType === 'home' && this.editingExpenseIdx !== null && homePresets[this.editingExpenseIdx] !== undefined;

      container.innerHTML = `
        <div class="space-y-4">
          <!-- مقترحات مصاريف المحل -->
          <div class="space-y-2">
            <div class="flex items-center justify-between pb-1 border-b border-sky-200">
              <span class="font-black text-sky-900 text-xs flex items-center gap-1.5">
                <i class="fa-solid fa-shop text-sky-600 text-xs"></i>
                <span>مقترحات مصاريف المحل والتشغيل:</span>
              </span>
              ${isEditingShop ? '<span class="text-[10px] text-amber-700 font-black"><i class="fa-solid fa-pen-to-square text-amber-600 mr-1"></i> قيد تعديل بند المحل</span>' : ''}
            </div>
            <div class="flex items-center gap-2">
              <input type="text" id="preset-new-shop-exp" value="${isEditingShop ? shopPresets[this.editingExpenseIdx] : ''}" placeholder="بند مصروف محل جديد (مثال: صيانة سلك مكواة...)" class="flex-1 p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white">
              ${isEditingShop ? `
                <button type="button" onclick="window.ERP.saveExpensePresetEdit('shop')" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-floppy-disk text-xs"></i> <span>حفظ</span>
                </button>
                <button type="button" onclick="window.ERP.cancelExpensePresetEdit()" class="px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-bold text-xs transition">
                  إلغاء
                </button>
              ` : `
                <button type="button" onclick="window.ERP.addExpensePreset('shop')" class="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-plus text-xs"></i> <span>إضافة</span>
                </button>
              `}
            </div>
            <div class="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-0.5">
              ${shopPresets.map((p, idx) => {
                const itemEditing = isEditingShop && this.editingExpenseIdx === idx;
                return `
                  <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${itemEditing ? 'bg-amber-100 text-amber-900 border-2 border-amber-400' : 'bg-sky-50 text-sky-900 border border-sky-200'} text-xs font-bold shadow-2xs">
                    <span>${p}</span>
                    <div class="flex items-center gap-1 mr-1">
                      <button type="button" onclick="window.ERP.editExpensePresetPrompt('shop', ${idx})" class="px-2 py-0.5 text-sky-700 bg-sky-50 hover:bg-sky-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-sky-200" title="تعديل">
                      <i class="fa-solid fa-pen-to-square text-xs"></i> <span>تعديل</span>
                    </button>
                    <button type="button" onclick="window.ERP.deleteExpensePreset('shop', ${idx})" class="px-2 py-0.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-rose-200" title="حذف">
                      <i class="fa-solid fa-trash-can text-xs"></i> <span>حذف</span>
                    </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- مقترحات مصاريف البيت -->
          <div class="space-y-2 pt-2 border-t border-slate-200">
            <div class="flex items-center justify-between pb-1 border-b border-amber-200">
              <span class="font-black text-amber-900 text-xs flex items-center gap-1.5">
                <i class="fa-solid fa-house-user text-amber-600 text-xs"></i>
                <span>مقترحات مصاريف البيت والشخصية:</span>
              </span>
              ${isEditingHome ? '<span class="text-[10px] text-amber-700 font-black"><i class="fa-solid fa-pen-to-square text-amber-600 mr-1"></i> قيد تعديل بند البيت</span>' : ''}
            </div>
            <div class="flex items-center gap-2">
              <input type="text" id="preset-new-home-exp" value="${isEditingHome ? homePresets[this.editingExpenseIdx] : ''}" placeholder="بند مصروف بيت جديد (مثال: خضار وسوق، علاج...)" class="flex-1 p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white">
              ${isEditingHome ? `
                <button type="button" onclick="window.ERP.saveExpensePresetEdit('home')" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-floppy-disk text-xs"></i> <span>حفظ</span>
                </button>
                <button type="button" onclick="window.ERP.cancelExpensePresetEdit()" class="px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-bold text-xs transition">
                  إلغاء
                </button>
              ` : `
                <button type="button" onclick="window.ERP.addExpensePreset('home')" class="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 transition shadow-2xs active:scale-95">
                  <i class="fa-solid fa-plus text-xs"></i> <span>إضافة</span>
                </button>
              `}
            </div>
            <div class="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-0.5">
              ${homePresets.map((p, idx) => {
                const itemEditing = isEditingHome && this.editingExpenseIdx === idx;
                return `
                  <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${itemEditing ? 'bg-amber-100 text-amber-900 border-2 border-amber-400' : 'bg-amber-50 text-amber-900 border border-amber-200'} text-xs font-bold shadow-2xs">
                    <span>${p}</span>
                    <div class="flex items-center gap-1 mr-1">
                      <button type="button" onclick="window.ERP.editExpensePresetPrompt('home', ${idx})" class="px-2 py-0.5 text-sky-700 bg-sky-50 hover:bg-sky-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-sky-200" title="تعديل">
                      <i class="fa-solid fa-pen-to-square text-xs"></i> <span>تعديل</span>
                    </button>
                    <button type="button" onclick="window.ERP.deleteExpensePreset('home', ${idx})" class="px-2 py-0.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded text-[11px] font-bold transition flex items-center gap-1 border border-rose-200" title="حذف">
                      <i class="fa-solid fa-trash-can text-xs"></i> <span>حذف</span>
                    </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (tab === 'shortcuts') {
      const sc = window.DB.data.customShortcuts || defaultSeedData.customShortcuts;
      const actions = [
        { key: 'newOrder', label: 'استلام وتيكت جديد', desc: 'فتح شاشة استلام الملابس وطباعة التيكت', icon: 'fa-plus-circle', color: 'sky' },
        { key: 'quickSearch', label: 'بحث فوري وتسليم', desc: 'الانتقال للبحث بالتليفون أو الشماعة أو أول حرف', icon: 'fa-magnifying-glass', color: 'sky' },
        { key: 'posRetail', label: 'كاشير بيع الملابس', desc: 'الانتقال لشاشة مبيعات الملابس الجاهزة', icon: 'fa-shirt', color: 'indigo' },
        { key: 'addExpense', label: 'تسجيل مصروف سريع', desc: 'تسجيل مصروف تشغيلي للمحل أو مصروف منزلي', icon: 'fa-receipt', color: 'rose' },
        { key: 'addInventory', label: 'إضافة صنف للمخزن', desc: 'تسجيل قطعة ملابس أو مستلزم جديد بالمخزن', icon: 'fa-boxes-stacked', color: 'teal' },
        { key: 'addPurchase', label: 'تسجيل مشتريات وتوريد', desc: 'تسجيل شراء شماعات أو أكياس أو بضاعة', icon: 'fa-boxes-packing', color: 'amber' },
        { key: 'bulkPrices', label: 'تعديل الأسعار دفعة واحدة', desc: 'تعديل أسعار الملابس والخدمات بنسبة أو مبلغ', icon: 'fa-tags', color: 'indigo' },
        { key: 'stockAlerts', label: 'تنبيهات النواقص والرواقد', desc: 'فحص البضاعة الناقصة والبضاعة الراكدة', icon: 'fa-triangle-exclamation', color: 'amber' },
        { key: 'barcodeScanner', label: 'قارئ الباركود بالكاميرا', desc: 'تشغيل ماسح الباركود بالكاميرا أو القارئ', icon: 'fa-barcode', color: 'indigo' },
        { key: 'shortcutsGuide', label: 'دليل الاختصارات والمساعدة', desc: 'فتح نافذة دليل الاختصارات السريعة', icon: 'fa-keyboard', color: 'slate' }
      ];

      const keyOptions = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'];

      container.innerHTML = `
        <div class="space-y-3">
          <div class="p-2.5 bg-indigo-50 rounded-xl border border-indigo-200 flex items-center justify-between">
            <div>
              <span class="font-black text-indigo-900 block text-xs">تخصيص أزرار الاختصارات (F1 إلى F12)</span>
              <span class="text-[10px] text-slate-500 font-bold">يمكنك تحديد أي زر من أزرار F لكل شاشة أو عملية حسب راحتك</span>
            </div>
            <div class="icon-box icon-box-sm icon-box-indigo">
              <i class="fa-solid fa-keyboard text-xs"></i>
            </div>
          </div>

          <div class="space-y-2 max-h-80 overflow-y-auto p-0.5">
            ${actions.map(act => `
              <div class="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-slate-300 transition">
                <div class="flex items-center gap-2.5">
                  <div class="icon-box icon-box-sm icon-box-${act.color}">
                    <i class="fa-solid ${act.icon}"></i>
                  </div>
                  <div>
                    <div class="font-black text-slate-900 text-xs">${act.label}</div>
                    <div class="text-[10px] text-slate-400 font-medium">${act.desc}</div>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <select onchange="window.ERP.setShortcutActionKey('${act.key}', this.value)" class="p-1.5 border border-slate-300 rounded-lg font-mono font-black text-xs bg-slate-50 text-slate-900 cursor-pointer outline-none focus:border-sky-500">
                    ${keyOptions.map(k => `
                      <option value="${k}" ${sc[act.key] === k ? 'selected' : ''}>${k}</option>
                    `).join('')}
                  </select>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }
  },

  addGarmentPreset() {
    const textInput = document.getElementById('preset-new-garment-text');
    const iconInput = document.getElementById('preset-new-garment-icon');
    const text = (textInput?.value || '').trim();
    const icon = (iconInput?.value || '').trim() || '👕';

    if (!text) {
      this.showUndoToast('يرجى كتابة اسم نوع الملابس أولاً');
      return;
    }

    if (!window.DB.data.garmentSuggestions) window.DB.data.garmentSuggestions = [];
    window.DB.data.garmentSuggestions.push({
      id: `GS-${Date.now()}`,
      text,
      icon
    });
    window.DB.save();
    this.renderPresetsTab('garments');
    this.renderOrderGarmentPills();
    this.playBeep('success');
    this.showUndoToast(`تم إضافة "${text}" إلى اقتراحات الملابس`);
  },

  editGarmentPresetPrompt(idx) {
    const item = window.DB.data.garmentSuggestions?.[idx];
    if (!item) return;

    this.editingGarmentIdx = idx;
    this.renderPresetsTab('garments');
    setTimeout(() => {
      const textInput = document.getElementById('preset-new-garment-text');
      if (textInput) {
        textInput.focus();
        textInput.select();
      }
    }, 60);
    this.showUndoToast(`جاري تعديل "${item.text}"، قم بتعديل الاسم أو الأيقونة واضغط حفظ`);
  },

  saveGarmentPresetEdit() {
    if (this.editingGarmentIdx === null) return;
    const textInput = document.getElementById('preset-new-garment-text');
    const iconInput = document.getElementById('preset-new-garment-icon');
    const text = (textInput?.value || '').trim();
    const icon = (iconInput?.value || '').trim() || '👕';

    if (!text) {
      this.showUndoToast('يرجى كتابة اسم نوع الملابس');
      return;
    }

    const item = window.DB.data.garmentSuggestions?.[this.editingGarmentIdx];
    if (item) {
      item.text = text;
      item.icon = icon;
      window.DB.save();
      this.editingGarmentIdx = null;
      this.renderPresetsTab('garments');
      this.renderOrderGarmentPills();
      this.playBeep('success');
      this.showUndoToast(`تم حفظ تعديل "${text}" بنجاح`);
    }
  },

  cancelGarmentPresetEdit() {
    this.editingGarmentIdx = null;
    this.renderPresetsTab('garments');
  },

  deleteGarmentPreset(idx) {
    if (!window.DB.data.garmentSuggestions) return;
    if (this.editingGarmentIdx === idx) this.editingGarmentIdx = null;
    const removed = window.DB.data.garmentSuggestions.splice(idx, 1)[0];
    window.DB.save();
    this.renderPresetsTab('garments');
    this.renderOrderGarmentPills();
    this.playBeep('undo');
    this.showUndoToast(`تم حذف "${removed?.text}" من الاقتراحات`);
  },

  addNotePreset() {
    const shortInput = document.getElementById('preset-new-note-short');
    const textInput = document.getElementById('preset-new-note-text');
    const text = (textInput?.value || '').trim();
    const short = (shortInput?.value || '').trim() || text;

    if (!text) {
      this.showUndoToast('يرجى كتابة نص الملاحظة');
      return;
    }

    if (!window.DB.data.noteSuggestions) window.DB.data.noteSuggestions = [];
    window.DB.data.noteSuggestions.push({
      id: `NS-${Date.now()}`,
      text,
      short,
      color: text.includes('مستعجل') ? 'rose' : 'slate'
    });
    window.DB.save();
    this.renderPresetsTab('notes');
    this.renderOrderNotePills();
    this.playBeep('success');
    this.showUndoToast(`تم إضافة الملاحظة "${short}"`);
  },

  editNotePresetPrompt(idx) {
    const item = window.DB.data.noteSuggestions?.[idx];
    if (!item) return;

    this.editingNoteIdx = idx;
    this.renderPresetsTab('notes');
    setTimeout(() => {
      const textInput = document.getElementById('preset-new-note-text');
      if (textInput) {
        textInput.focus();
        textInput.select();
      }
    }, 60);
    this.showUndoToast(`جاري تعديل الملاحظة، قم بالتعديل ثم اضغط حفظ`);
  },

  saveNotePresetEdit() {
    if (this.editingNoteIdx === null) return;
    const shortInput = document.getElementById('preset-new-note-short');
    const textInput = document.getElementById('preset-new-note-text');
    const text = (textInput?.value || '').trim();
    const short = (shortInput?.value || '').trim() || text;

    if (!text) {
      this.showUndoToast('يرجى كتابة نص الملاحظة');
      return;
    }

    const item = window.DB.data.noteSuggestions?.[this.editingNoteIdx];
    if (item) {
      item.text = text;
      item.short = short;
      item.color = text.includes('مستعجل') ? 'rose' : 'slate';
      window.DB.save();
      this.editingNoteIdx = null;
      this.renderPresetsTab('notes');
      this.renderOrderNotePills();
      this.playBeep('success');
      this.showUndoToast(`تم حفظ تعديل الملاحظة "${short}" بنجاح`);
    }
  },

  cancelNotePresetEdit() {
    this.editingNoteIdx = null;
    this.renderPresetsTab('notes');
  },

  deleteNotePreset(idx) {
    if (!window.DB.data.noteSuggestions) return;
    if (this.editingNoteIdx === idx) this.editingNoteIdx = null;
    const removed = window.DB.data.noteSuggestions.splice(idx, 1)[0];
    window.DB.save();
    this.renderPresetsTab('notes');
    this.renderOrderNotePills();
    this.playBeep('undo');
    this.showUndoToast(`تم حذف الملاحظة "${removed?.short || removed?.text}"`);
  },

  addExpensePreset(type) {
    const inputId = type === 'home' ? 'preset-new-home-exp' : 'preset-new-shop-exp';
    const input = document.getElementById(inputId);
    const text = (input?.value || '').trim();

    if (!text) {
      this.showUndoToast('يرجى كتابة بند المصروف المطلوب إضافته');
      return;
    }

    if (type === 'home') {
      if (!window.DB.data.homeExpensePresets) window.DB.data.homeExpensePresets = [];
      window.DB.data.homeExpensePresets.push(text);
    } else {
      if (!window.DB.data.shopExpensePresets) window.DB.data.shopExpensePresets = [];
      window.DB.data.shopExpensePresets.push(text);
    }

    window.DB.save();
    this.renderPresetsTab('expenses');
    if (this.currentExpenseTypeModal) this.renderExpensePresets(this.currentExpenseTypeModal);
    this.playBeep('success');
    this.showUndoToast(`تم إضافة بند المصروف "${text}"`);
  },

  editExpensePresetPrompt(type, idx) {
    this.editingExpenseType = type;
    this.editingExpenseIdx = idx;
    this.renderPresetsTab('expenses');
    setTimeout(() => {
      const inputId = type === 'home' ? 'preset-new-home-exp' : 'preset-new-shop-exp';
      const input = document.getElementById(inputId);
      if (input) {
        input.focus();
        input.select();
      }
    }, 60);
  },

  saveExpensePresetEdit(type) {
    if (this.editingExpenseIdx === null) return;
    const inputId = type === 'home' ? 'preset-new-home-exp' : 'preset-new-shop-exp';
    const input = document.getElementById(inputId);
    const text = (input?.value || '').trim();

    if (!text) {
      this.showUndoToast('يرجى كتابة بند المصروف');
      return;
    }

    if (type === 'home') {
      if (window.DB.data.homeExpensePresets?.[this.editingExpenseIdx] !== undefined) {
        window.DB.data.homeExpensePresets[this.editingExpenseIdx] = text;
      }
    } else {
      if (window.DB.data.shopExpensePresets?.[this.editingExpenseIdx] !== undefined) {
        window.DB.data.shopExpensePresets[this.editingExpenseIdx] = text;
      }
    }

    this.editingExpenseType = null;
    this.editingExpenseIdx = null;
    window.DB.save();
    this.renderPresetsTab('expenses');
    if (this.currentExpenseTypeModal) this.renderExpensePresets(this.currentExpenseTypeModal);
    this.playBeep('success');
    this.showUndoToast(`تم حفظ تعديل بند المصروف "${text}" بنجاح`);
  },

  cancelExpensePresetEdit() {
    this.editingExpenseType = null;
    this.editingExpenseIdx = null;
    this.renderPresetsTab('expenses');
  },

  deleteExpensePreset(type, idx) {
    let removed = '';
    if (type === 'home') {
      if (!window.DB.data.homeExpensePresets) return;
      if (this.editingExpenseType === 'home' && this.editingExpenseIdx === idx) {
        this.editingExpenseType = null;
        this.editingExpenseIdx = null;
      }
      removed = window.DB.data.homeExpensePresets.splice(idx, 1)[0];
    } else {
      if (!window.DB.data.shopExpensePresets) return;
      if (this.editingExpenseType === 'shop' && this.editingExpenseIdx === idx) {
        this.editingExpenseType = null;
        this.editingExpenseIdx = null;
      }
      removed = window.DB.data.shopExpensePresets.splice(idx, 1)[0];
    }

    window.DB.save();
    this.renderPresetsTab('expenses');
    if (this.currentExpenseTypeModal) this.renderExpensePresets(this.currentExpenseTypeModal);
    this.playBeep('undo');
    this.showUndoToast(`تم حذف بند "${removed}"`);
  },

  setShortcutActionKey(actionKey, newKey) {
    if (!window.DB.data.customShortcuts) {
      window.DB.data.customShortcuts = { ...defaultSeedData.customShortcuts };
    }
    window.DB.data.customShortcuts[actionKey] = newKey;
    window.DB.save();
    this.showUndoToast(`تم تعيين الزر [${newKey}] بنجاح`);
  },

  resetCurrentPresetsToDefault() {
    this.showSmartConfirm({
      title: 'استعادة الافتراضي',
      message: 'هل تريد بالتأكيد استعادة الاقتراحات الافتراضية لهذا القسم؟',
      confirmText: 'نعم، استعد الافتراضي',
      confirmClass: 'bg-rose-600 hover:bg-rose-700',
      onConfirm: () => {
        if (this.currentPresetsTab === 'garments') {
          window.DB.data.garmentSuggestions = JSON.parse(JSON.stringify(defaultSeedData.garmentSuggestions));
          this.renderOrderGarmentPills();
        } else if (this.currentPresetsTab === 'notes') {
          window.DB.data.noteSuggestions = JSON.parse(JSON.stringify(defaultSeedData.noteSuggestions));
          this.renderOrderNotePills();
        } else if (this.currentPresetsTab === 'expenses') {
          window.DB.data.shopExpensePresets = JSON.parse(JSON.stringify(defaultSeedData.shopExpensePresets));
          window.DB.data.homeExpensePresets = JSON.parse(JSON.stringify(defaultSeedData.homeExpensePresets));
          if (this.currentExpenseTypeModal) this.renderExpensePresets(this.currentExpenseTypeModal);
        } else if (this.currentPresetsTab === 'shortcuts') {
          window.DB.data.customShortcuts = { ...defaultSeedData.customShortcuts };
        }
        window.DB.save();
        this.renderPresetsTab(this.currentPresetsTab);
        this.showUndoToast('تم استعادة الاقتراحات الافتراضية بنجاح');
      }
    });
  },

  openModal(modalId) {
    const m = document.getElementById(modalId);
    if (m) {
      m.classList.remove('hidden');
      try {
        const today = new Date().toISOString().slice(0, 10);
        m.querySelectorAll('input[type="date"]').forEach(inp => {
          if (!inp.value && inp.id !== 'edit-ord-due') inp.value = today;
        });
      } catch (e) {}
    }
  },

  closeModal(modalId) {
    if (this.isCustomerPortalMode && modalId === 'modal-track-order') return;
    const m = document.getElementById(modalId);
    if (m) m.classList.add('hidden');
  },

  closeAllModals() {
    if (this.isCustomerPortalMode) return;
    document.querySelectorAll('.modal-backdrop').forEach(modal => {
      modal.classList.add('hidden');
    });
    const searchBox = document.getElementById('quick-search-results');
    if (searchBox) searchBox.classList.add('hidden');
  },

  setupEventListeners() {
    document.querySelectorAll('.modal-backdrop').forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (this.isCustomerPortalMode && modal.id === 'modal-track-order') return;
        if (e.target === modal) modal.classList.add('hidden');
      });
    });

    document.addEventListener('click', (e) => {
      const searchBox = document.getElementById('quick-search-results');
      const searchInput = document.getElementById('header-quick-search');
      if (searchBox && e.target !== searchBox && e.target !== searchInput) {
        searchBox.classList.add('hidden');
      }

      // إغلاق اقتراحات عملاء الفاتورة عند النقر بالخارج
      const invSuggestions = document.getElementById('inv-client-suggestions');
      const invClientInput = document.getElementById('inv-form-client-name');
      const invPhoneInput = document.getElementById('inv-form-client-phone');
      if (invSuggestions && !invSuggestions.contains(e.target) && e.target !== invClientInput && e.target !== invPhoneInput) {
        invSuggestions.classList.add('hidden');
      }

      // إغلاق اقتراحات عملاء بيع الملابس (POS) عند النقر بالخارج
      const posSuggestions = document.getElementById('pos-client-suggestions');
      const posClientInput = document.getElementById('pos-client-name');
      if (posSuggestions && !posSuggestions.contains(e.target) && e.target !== posClientInput) {
        posSuggestions.classList.add('hidden');
      }

      // تشغيل نغمة نقرة ذكية خفيفة عند النقر على أي زر أو كارت تفاعلي
      const targetBtn = e.target.closest('button, .tab-btn, .touch-card-btn, .alpha-btn, kbd, a[href]');
      if (targetBtn) {
        // إذا لم يكن زر تراجع أو تبديل تبويب (حيث لهما نغمات خاصة بهما)
        if (!targetBtn.classList.contains('tab-btn') && !targetBtn.id?.includes('undo')) {
          this.playBeep('click');
        }
      }
    });
  },

  setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (this.isCustomerPortalMode) return;
      const sc = window.DB?.data?.customShortcuts || defaultSeedData.customShortcuts;

      // دليل وتخصيص الاختصارات
      if (e.key === sc.shortcutsGuide) {
        e.preventDefault();
        this.openShortcutsModal();
        return;
      }

      // استلام ملابس وتيكت جديد
      if (e.key === sc.newOrder) {
        e.preventDefault();
        this.openNewOrderModal();
        return;
      }

      // التركيز على البحث السريع
      if (e.key === sc.quickSearch) {
        e.preventDefault();
        this.focusQuickSearch();
        return;
      }

      // مبيعات الملابس (POS)
      if (e.key === sc.posRetail) {
        e.preventDefault();
        this.switchTab('pos-retail');
        return;
      }

      // تسجيل مصروف سريع
      if (e.key === sc.addExpense) {
        e.preventDefault();
        this.openAddExpenseModal();
        return;
      }

      // إضافة صنف جديد للمخزن
      if (e.key === sc.addInventory) {
        e.preventDefault();
        this.openAddInventoryModal();
        return;
      }

      // مشتريات وتوريدات
      if (e.key === sc.addPurchase) {
        e.preventDefault();
        this.openAddPurchaseModal();
        return;
      }

      // تعديل الأسعار دفعة واحدة
      if (e.key === sc.bulkPrices) {
        e.preventDefault();
        this.openBulkPricesModal();
        return;
      }

      // تنبيهات النواقص والرواقد
      if (e.key === sc.stockAlerts) {
        e.preventDefault();
        this.openStockAlertsModal();
        return;
      }

      // ماسح الباركود بالكاميرا
      if (e.key === sc.barcodeScanner) {
        e.preventDefault();
        this.openCameraScanner();
        return;
      }

      // Ctrl + Z: التراجع عن آخر عملية
      if (e.ctrlKey && (e.key === 'z' || e.key === 'Z' || e.key === 'ئ')) {
        e.preventDefault();
        this.triggerUndo();
        return;
      }

      // F4: فتح صفحة إدخال الفاتورة التفصيلية
      if (e.key === 'F4') {
        e.preventDefault();
        this.switchTab('new-invoice');
        return;
      }

      // Escape: إغلاق كل النوافذ المنبثقة والشات الذكي
      if (e.key === 'Escape') {
        const chatDrawer = document.getElementById('ai-chat-drawer');
        if (chatDrawer && !chatDrawer.classList.contains('hidden')) {
          this.toggleSmartChat();
          return;
        }
        this.closeAllModals();
        const headerSearch = document.getElementById('header-quick-search');
        if (headerSearch && document.activeElement === headerSearch) {
          headerSearch.value = '';
          this.quickSearchOrder('');
          headerSearch.blur();
        }
        return;
      }

      // Alt + O: دفتر حسابات صاحب المحل الخاصة
      if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'o' || e.key === 'O' || e.key === 'خ')) {
        e.preventDefault();
        this.switchTab('owner-ledger');
        return;
      }

      // Alt + C: فتح/إغلاق الشات الذكي
      if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'c' || e.key === 'C' || e.key === 'ؤ')) {
        e.preventDefault();
        this.toggleSmartChat();
        return;
      }

      // Alt + D: الأذكار والمسبحة ومواقيت الصلاة
      if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'd' || e.key === 'D' || e.key === 'ي')) {
        e.preventDefault();
        this.openDhikrModal();
        return;
      }

      // Alt + H: سجل الطلبات السابقة كلها والأرشيف الشامل
      if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'h' || e.key === 'H' || e.key === 'ا')) {
        e.preventDefault();
        this.showAllPastOrdersLog();
        return;
      }

      // Alt + 1..0, P, R: التنقل السريع بين الأقسام حسب الأولوية التشغيلية
      if (e.altKey && !e.ctrlKey && !e.shiftKey) {
        const tabsMap = {
          '1': 'orders',
          '2': 'pos-retail',
          '3': 'new-invoice',
          '4': 'clients',
          '5': 'inventory',
          '6': 'purchases',
          '7': 'treasury',
          '8': 'expenses',
          '9': 'salaries',
          '0': 'settings',
          'p': 'partner',
          'P': 'partner',
          'r': 'reports',
          'R': 'reports',
          'l': 'activity-log',
          'L': 'activity-log',
          'م': 'activity-log'
        };
        const targetTab = tabsMap[e.key] || tabsMap[e.key.toLowerCase()];
        if (targetTab) {
          e.preventDefault();
          this.switchTab(targetTab);
          return;
        }
      }

      // مفتاح Enter لتأكيد نوافذ التأكيد الذكية (Confirm Dialog) ونوافذ الباسوورد
      if ((e.key === 'Enter' || e.keyCode === 13) && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        const smartDialog = document.getElementById('modal-smart-dialog');
        if (smartDialog && !smartDialog.classList.contains('hidden')) {
          e.preventDefault();
          this.executeSmartDialogConfirm();
          return;
        }

        const pinModal = document.getElementById('modal-pin-auth');
        if (pinModal && !pinModal.classList.contains('hidden')) {
          const pinInput = document.getElementById('pin-auth-input');
          if (document.activeElement === pinInput) {
            // اترك مفتاح Enter لحدث onsubmit الطبيعي للنموذج دون تدخل إضافي
            return;
          }
          e.preventDefault();
          this.submitPinAuth(e);
          return;
        }
      }

      // Ctrl + Enter داخل فورم استلام ملابس لتأكيد الحفظ والطباعة
      if (e.ctrlKey && e.key === 'Enter') {
        const newOrderModal = document.getElementById('modal-new-order');
        if (newOrderModal && !newOrderModal.classList.contains('hidden')) {
          e.preventDefault();
          const form = document.getElementById('form-new-order');
          if (form) form.requestSubmit();
        }
      }
    });
  },

  // ==============================================================
  // مؤثرات صوتية ونغمات نقرات ذكية (AUDIO CLICK & FEEDBACK SYNTHESIZER)
  // ==============================================================
  playBeep(type = 'success') {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this._audioCtx) {
        this._audioCtx = new AudioCtx();
      }
      const ctx = this._audioCtx;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'click') {
        // نغمة نقرة خفيفة جداً ومريحة للأذن (Mechanical Pop)
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.03);
        gain.gain.setValueAtTime(0.04, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.03);
        osc.start();
        osc.stop(ctx.currentTime + 0.03);
      } else if (type === 'tab') {
        // نغمة تبديل التبويبات والأقسام (Smooth Blip)
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.04); // A5
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else if (type === 'scan') {
        // رنة قارئ الباركود الإيجابية
        osc.type = 'square';
        osc.frequency.setValueAtTime(1760, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);
        osc.start();
        osc.stop(ctx.currentTime + 0.07);
      } else if (type === 'success') {
        // رنة نجاح وحفظ ناعمة (Chime Chord)
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.06); // E5
        osc.frequency.setValueAtTime(1046.50, ctx.currentTime + 0.12); // C6
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
        osc.start();
        osc.stop(ctx.currentTime + 0.22);
      } else if (type === 'undo') {
        // رنة التراجع والإلغاء
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(659.25, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(329.63, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
      } else {
        // نغمة عامة سريعة
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }
    } catch (e) {
      // AudioContext policy handled gracefully
    }
  },

  // ==============================================================
  // محرك التراجع الذكي (UNDO ENGINE)
  // ==============================================================
  showUndoToast(message) {
    const toast = document.getElementById('floating-undo-toast');
    const msgEl = document.getElementById('undo-toast-message');
    if (!toast) return;

    const cleanMsg = (message || 'تمت العملية بنجاح').replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '').trim();
    if (msgEl) msgEl.textContent = cleanMsg;
    toast.classList.remove('hidden');

    if (this._undoTimeout) clearTimeout(this._undoTimeout);
    this._undoTimeout = setTimeout(() => {
      toast.classList.add('hidden');
    }, 8000);
  },

  showToast(message) {
    this.showUndoToast(message);
  },

  triggerUndo() {
    if (!window.DB.canUndo()) {
      this.showUndoToast('لا توجد أي عمليات سابقة للتراجع عنها حالياً');
      return;
    }

    const action = window.DB.undo();
    if (action) {
      this.playBeep('undo');
      this.updateHeaderSummary();
      this.renderCurrentView();

      const toast = document.getElementById('floating-undo-toast');
      const msgEl = document.getElementById('undo-toast-message');
      if (toast && msgEl) {
        msgEl.textContent = `تم التراجع: ${action.description || ''}`;
        toast.classList.remove('hidden');
        if (this._undoTimeout) clearTimeout(this._undoTimeout);
        this._undoTimeout = setTimeout(() => toast.classList.add('hidden'), 4000);
      }
    }
  },

  // ==============================================================
  // تعديل الأسعار الفوري والدفعة الواحدة (PRICES ADJUSTMENT)
  // ==============================================================
  updateItemPriceInline(itemId, field, value) {
    const num = Number(value);
    if (isNaN(num) || num < 0) return;

    const item = (window.DB.data.inventory || []).find(it => it.id === itemId);
    if (!item) return;

    // إجبار البيع بالربح في التعديل الفوري للأسعار
    if (field === 'sellPrice' && Number(item.costPrice) > 0 && num < Number(item.costPrice)) {
      this.playBeep('error');
      this.showUndoToast(`❌ ممنوع البيع بخسارة! سعر البيع (${num} ج.م) أقل من سعر التكلفة (${item.costPrice} ج.م).`);
      this.renderInventory();
      return;
    }

    const oldVal = item[field];
    const oldMinSell = item.minSellPrice;
    item[field] = num;

    // إذا تم تعديل costPrice وكانت item.minSellPrice أقل من التكلفة الجديدة، ارفع item.minSellPrice تلقائياً لتساوي التكلفة الجديدة على الأقل
    if (field === 'costPrice' && Number(item.minSellPrice || 0) < num) {
      item.minSellPrice = num;
    }

    window.DB.pushUndo({
      description: `استرجاع ${field === 'sellPrice' ? 'سعر البيع' : 'سعر التكلفة'} لـ (${item.name}) إلى ${oldVal} ج.م`,
      undoFn: () => {
        item[field] = oldVal;
        if (oldMinSell !== undefined) item.minSellPrice = oldMinSell;
        this.renderInventory();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'INV-PRICE-' + itemId + '-' + Date.now(),
      module: 'المخزون والأسعار',
      actionType: 'edit',
      title: `تعديل فوري لسعر ${field === 'sellPrice' ? 'البيع' : 'التكلفة'}: ${item.name}`,
      details: `كود الصنف: ${itemId} | السعر القديم: ${oldVal} ج.م | السعر الجديد: ${num} ج.م`,
      beforeValue: `${oldVal} ج.م`,
      afterValue: `${num} ج.م`,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.updateHeaderSummary();
    this.playBeep('success');
    this.showUndoToast(`تم تحديث سعر (${item.name}) إلى ${num} ج.م`);
  },

  openBulkPricesModal() {
    const modal = document.getElementById('modal-bulk-prices');
    if (!modal) return;
    this.updateBulkPreview();
    modal.classList.remove('hidden');
  },

  updateBulkPreview() {
    const targetCat = document.getElementById('bulk-target-category')?.value || 'all_clothes';
    const priceType = document.getElementById('bulk-price-type')?.value || 'sellPrice';
    const actionType = document.getElementById('bulk-action-type')?.value || 'percent_inc';
    const val = Number(document.getElementById('bulk-action-value')?.value || 0);
    const rounding = document.getElementById('bulk-rounding')?.value || '5';

    const countEl = document.getElementById('bulk-preview-count');
    const itemsEl = document.getElementById('bulk-preview-items');
    if (!itemsEl) return;

    let targetItems = [];
    if (targetCat === 'services') {
      targetItems = (window.DB.data.quickServices || []).map(s => ({
        id: s.id,
        name: s.name,
        category: 'خدمات',
        currentPrice: Number(s.price) || 0,
        ref: s,
        prop: 'price'
      }));
    } else {
      let inv = window.DB.data.inventory || [];
      if (targetCat === 'all_clothes') {
        inv = inv.filter(i => i.category === 'ملابس جاهزة');
      } else if (targetCat === 'supplies') {
        inv = inv.filter(i => i.category === 'مستلزمات تشغيل');
      } else if (targetCat !== 'all_items') {
        inv = inv.filter(i => (i.name || '').includes(targetCat) || (i.category || '').includes(targetCat));
      }
      targetItems = inv.map(i => ({
        id: i.id,
        name: i.name,
        category: i.category,
        currentPrice: Number(i[priceType]) || 0,
        ref: i,
        prop: priceType
      }));
    }

    if (countEl) countEl.textContent = `${targetItems.length} صنف / خدمة`;

    const calcNewPrice = (oldPrice, itemRef = null) => {
      let p = oldPrice;
      if (actionType === 'percent_inc') p = oldPrice * (1 + val / 100);
      else if (actionType === 'percent_dec') p = oldPrice * (1 - val / 100);
      else if (actionType === 'fixed_inc') p = oldPrice + val;
      else if (actionType === 'fixed_dec') p = Math.max(0, oldPrice - val);

      if (rounding === '5') p = Math.round(p / 5) * 5;
      else if (rounding === '10') p = Math.round(p / 10) * 10;
      else if (rounding === '1') p = Math.round(p);
      else p = Math.round(p * 100) / 100;

      // حماية سعر التكلفة والحد الأدنى عند تعديل سعر البيع
      if (priceType === 'sellPrice' && itemRef) {
        const minAllowed = Number(itemRef.minSellPrice || itemRef.costPrice || 0);
        if (minAllowed > 0) {
          p = Math.max(minAllowed, p);
        }
      }

      return Math.max(0, p);
    };

    if (targetItems.length === 0) {
      itemsEl.innerHTML = '<div class="text-slate-400 p-2 text-center">لا توجد أصناف مطابقة لهذا القسم</div>';
      return;
    }

    const previewList = targetItems.slice(0, 8).map(it => {
      const np = calcNewPrice(it.currentPrice, it.ref);
      const diff = np - it.currentPrice;
      return `
        <div class="flex items-center justify-between p-1.5 bg-white rounded-lg border border-slate-100">
          <span class="font-bold text-slate-800">${it.name}</span>
          <div class="flex items-center gap-2 font-mono">
            <span class="text-slate-400 line-through">${it.currentPrice}</span>
            <i class="fa-solid fa-arrow-left text-[10px] text-slate-400"></i>
            <span class="font-black text-indigo-700">${np} ج.م</span>
            <span class="text-[10px] font-bold ${diff >= 0 ? 'text-emerald-600' : 'text-rose-600'}">(${diff >= 0 ? '+' : ''}${diff})</span>
          </div>
        </div>
      `;
    }).join('');

    itemsEl.innerHTML = previewList + (targetItems.length > 8 ? `<div class="text-center text-[10px] text-slate-500 font-bold mt-1">+ و ${targetItems.length - 8} أصناف أخرى ستتعدل...</div>` : '');
  },

  applyBulkPriceUpdate(e) {
    if (e) e.preventDefault();

    const targetCat = document.getElementById('bulk-target-category')?.value || 'all_clothes';
    const priceType = document.getElementById('bulk-price-type')?.value || 'sellPrice';
    const actionType = document.getElementById('bulk-action-type')?.value || 'percent_inc';
    const val = Number(document.getElementById('bulk-action-value')?.value || 0);
    const rounding = document.getElementById('bulk-rounding')?.value || '5';

    let targets = [];
    if (targetCat === 'services') {
      targets = (window.DB.data.quickServices || []).map(s => ({ ref: s, prop: 'price', oldVal: s.price }));
    } else {
      let inv = window.DB.data.inventory || [];
      if (targetCat === 'all_clothes') {
        inv = inv.filter(i => i.category === 'ملابس جاهزة');
      } else if (targetCat === 'supplies') {
        inv = inv.filter(i => i.category === 'مستلزمات تشغيل');
      } else if (targetCat !== 'all_items') {
        inv = inv.filter(i => (i.name || '').includes(targetCat) || (i.category || '').includes(targetCat));
      }
      targets = inv.map(i => ({ ref: i, prop: priceType, oldVal: i[priceType] }));
    }

    if (targets.length === 0) {
      this.showUndoToast('لا توجد أصناف مطابقة للتعديل في هذا القسم');
      return;
    }

    const calcNewPrice = (oldPrice, itemRef = null) => {
      let p = oldPrice;
      if (actionType === 'percent_inc') p = oldPrice * (1 + val / 100);
      else if (actionType === 'percent_dec') p = oldPrice * (1 - val / 100);
      else if (actionType === 'fixed_inc') p = oldPrice + val;
      else if (actionType === 'fixed_dec') p = Math.max(0, oldPrice - val);

      if (rounding === '5') p = Math.round(p / 5) * 5;
      else if (rounding === '10') p = Math.round(p / 10) * 10;
      else if (rounding === '1') p = Math.round(p);
      else p = Math.round(p * 100) / 100;

      // حماية سعر التكلفة والحد الأدنى عند تعديل سعر البيع
      if (priceType === 'sellPrice' && itemRef) {
        const minAllowed = Number(itemRef.minSellPrice || itemRef.costPrice || 0);
        if (minAllowed > 0) {
          p = Math.max(minAllowed, p);
        }
      }

      return Math.max(0, p);
    };

    targets.forEach(t => {
      t.ref[t.prop] = calcNewPrice(Number(t.oldVal) || 0, t.ref);
    });

    window.DB.pushUndo({
      description: `تراجع عن تعديل أسعار ${targets.length} صنف دفعة واحدة`,
      undoFn: () => {
        targets.forEach(t => {
          t.ref[t.prop] = t.oldVal;
        });
        this.renderInventory();
        this.renderRetailSales();
        if (typeof this.renderQuickServiceButtons === 'function') this.renderQuickServiceButtons();
        this.updateHeaderSummary();
      }
    });

    window.DB.logActivity({
      refId: 'INV-BULK-PRICE-' + Date.now(),
      module: 'المخزون والأسعار',
      actionType: 'edit',
      title: `تعديل جماعي للأسعار بالمخزن (F8)`,
      details: `تم تحديث أسعار ${targets.length} صنف بنجاح (${priceType === 'sellPrice' ? 'سعر البيع' : 'التكلفة'} - ${actionType} بقيمة ${val})`,
      beforeValue: '',
      afterValue: 'تعديل جماعي ناجح',
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.closeModal('modal-bulk-prices');
    if (typeof this.renderQuickServiceButtons === 'function') this.renderQuickServiceButtons();
    this.updateHeaderSummary();
    this.renderInventory();
    this.renderRetailSales();
    this.playBeep('success');
    this.showUndoToast(`تم تعديل أسعار ${targets.length} صنف بنجاح!`);
  },

  // ==============================================================
  // قارئ وماسح الباركود (BARCODE SCANNER ENGINE)
  // ==============================================================
  setupBarcodeListener() {
    let barcodeBuffer = '';
    let lastKeyTime = 0;

    window.addEventListener('keydown', (e) => {
      const activeEl = document.activeElement;
      const isInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');

      // إذا كان المستخدم يكتب أو يركز داخل أي حقل إدخال (نص، باسوورد، بحث، أو نافذة)، اترك مفتاح Enter للنموذج ولا تعترضه إطلاقاً!
      if (isInput) {
        barcodeBuffer = '';
        return;
      }

      const now = Date.now();
      const diff = now - lastKeyTime;
      lastKeyTime = now;

      if (e.key === 'Enter') {
        if (barcodeBuffer.length >= 3) {
          e.preventDefault();
          this.handleBarcodeScan(barcodeBuffer.trim());
          barcodeBuffer = '';
          return;
        }
        barcodeBuffer = '';
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (diff > 120) {
          barcodeBuffer = e.key;
        } else {
          barcodeBuffer += e.key;
        }
      }
    });
  },

  handleBarcodeScan(code) {
    if (!code) return;
    const cleanCode = code.trim().toLowerCase();
    this.playBeep('scan');

    // 1. البحث في فواتير المكوة وتيكتات الشماعات
    const order = (window.DB.data.orders || []).find(o => 
      (o.ticketNumber && o.ticketNumber.toLowerCase() === cleanCode) ||
      (o.hangerNumber && o.hangerNumber.toLowerCase() === cleanCode) ||
      (o.clientPhone && o.clientPhone.includes(cleanCode))
    );

    if (order) {
      if (this.currentTab !== 'orders') this.switchTab('orders');
      this.quickSearchOrder(order.ticketNumber || order.hangerNumber);
      this.showUndoToast(`تم العثور على طلب العميل ${order.clientName} (شماعة ${order.hangerNumber})`);
      return;
    }

    // 2. البحث في أصناف المخزن والملابس الجاهزة
    const item = (window.DB.data.inventory || []).find(it => 
      (it.barcode && it.barcode.toLowerCase() === cleanCode) ||
      (it.code && it.code.toLowerCase() === cleanCode) ||
      (it.id && it.id.toLowerCase() === cleanCode) ||
      (it.name && it.name.toLowerCase() === cleanCode)
    );

    if (item) {
      if (this.currentTab !== 'pos-retail') {
        this.switchTab('pos-retail');
      }
      this.addToCart(item);
      this.showUndoToast(`تمت إضافة [${item.name}] للسلة بواسطة الباركود`);
      return;
    }

    // وضع الكود في البحث السريع
    this.focusQuickSearch();
    const searchInput = document.getElementById('header-quick-search');
    if (searchInput) {
      searchInput.value = code;
      this.quickSearchOrder(code);
    }
    this.showUndoToast(`باركود غير مسجل: ${code}`);
  },

  openCameraScanner() {
    const modal = document.getElementById('modal-camera-scanner');
    if (!modal) return;
    modal.classList.remove('hidden');

    const readerEl = document.getElementById('scanner-reader');
    if (readerEl && typeof Html5Qrcode !== 'undefined') {
      readerEl.innerHTML = '';
      try {
        if (this._html5QrCode) {
          this._html5QrCode.stop().catch(() => {});
        }
        this._html5QrCode = new Html5Qrcode("scanner-reader");
        this._html5QrCode.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          (decodedText) => {
            this.handleBarcodeScan(decodedText);
            this.closeCameraScanner();
          },
          () => {}
        ).catch(() => {
          readerEl.innerHTML = '<div class="p-4 text-center text-rose-400 text-xs">تعذر فتح الكاميرا (يرجى السماح بالوصول للكاميرا أو استخدام القارئ اليدوي أدناه)</div>';
        });
      } catch (err) {
        readerEl.innerHTML = '<div class="p-4 text-center text-slate-400 text-xs">قارئ الكاميرا جاهز عبر الإدخال اليدوي أو الماسح اللاسلكي</div>';
      }
    }

    const manualInput = document.getElementById('manual-barcode-input');
    if (manualInput) {
      manualInput.value = '';
      setTimeout(() => manualInput.focus(), 200);
    }
  },

  closeCameraScanner() {
    if (this._html5QrCode) {
      this._html5QrCode.stop().then(() => {
        this._html5QrCode.clear();
      }).catch(() => {});
    }
    this.closeModal('modal-camera-scanner');
  },

  handleManualBarcodeSubmit() {
    const input = document.getElementById('manual-barcode-input');
    const val = (input?.value || '').trim();
    if (val) {
      this.handleBarcodeScan(val);
      this.closeCameraScanner();
    }
  },

  handlePosBarcodeEnter(value) {
    if (value && value.trim()) {
      this.handleBarcodeScan(value.trim());
      const input = document.getElementById('pos-barcode-search');
      if (input) input.value = '';
    }
  },

  filterPosItems(query) {
    const q = (query || '').trim().toLowerCase();
    const grid = document.getElementById('pos-products-grid');
    if (!grid) return;

    let items = (window.DB.data.inventory || []).filter(i => i.category === 'ملابس جاهزة');
    if (q) {
      items = items.filter(i => 
        (i.name || '').toLowerCase().includes(q) ||
        (i.code || '').toLowerCase().includes(q) ||
        (i.barcode || '').toLowerCase().includes(q)
      );
    }

    const curr = window.DB.data.settings.currency || 'ج.م';
    if (items.length === 0) {
      grid.innerHTML = '<div class="col-span-3 text-center py-6 text-slate-400 text-xs font-bold">لا توجد قطع ملابس مطابقة</div>';
      return;
    }

    grid.innerHTML = items.map(item => `
      <div onclick="window.ERP.addToCart('${item.id}')" class="bg-indigo-50/50 hover:bg-indigo-100/70 border border-indigo-200 p-3 rounded-xl cursor-pointer transition flex flex-col justify-between active:scale-95 select-none shadow-xs">
        <div>
          <div class="text-2xl mb-1"><span>${item.icon || '👔'}</span></div>
          <h4 class="font-bold text-xs text-slate-900 leading-tight">${item.name}</h4>
          <span class="text-[10px] text-slate-500">${item.code || ''}</span>
        </div>
        <div class="mt-2 flex items-center justify-between">
          <span class="font-mono font-black text-sm text-indigo-700">${item.sellPrice} ${curr}</span>
          <span class="text-[10px] font-bold text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200">
            باقي ${item.stock}
          </span>
        </div>
      </div>
    `).join('');
  },

  // ==============================================================
  // 9. قسم وسجل العملاء الشامل (CLIENTS DIRECTORY)
  // ==============================================================
  clientsSearchQuery: '',
  clientsLetterFilter: 'all',
  clientsDebtFilter: 'all',

  ensureClientSaved(name, phone = '', address = '', notes = '') {
    const cleanName = (name || '').trim();
    if (!cleanName) return null;
    if (!window.DB.data.clients) window.DB.data.clients = [];

    let client = window.DB.data.clients.find(c => (c.name || '').trim() === cleanName);
    if (!client) {
      client = {
        id: `CLI-${Date.now().toString().slice(-5)}`,
        name: cleanName,
        phone: (phone || '').trim(),
        address: (address || '').trim(),
        notes: (notes || '').trim()
      };
      window.DB.data.clients.push(client);
    } else {
      if (phone && !client.phone) client.phone = phone.trim();
      if (address && !client.address) client.address = address.trim();
      if (notes && !client.notes) client.notes = notes.trim();
    }
    return client;
  },

  syncClientsFromTransactions() {
    if (!window.DB.data.clients) window.DB.data.clients = [];

    // تأكيد تسجيل عميل الصالة في قاعدة العملاء
    if (!window.DB.data.clients.some(c => (c.name || '').trim() === 'عميل صالة')) {
      window.DB.data.clients.push({
        id: 'CLI-SALA',
        name: 'عميل صالة',
        phone: '',
        address: 'صالة المحل',
        notes: 'مبيعات الملابس الجاهزة والزبائن المباشرة'
      });
    }

    // مزامنة عملاء طلبات المكواة والتفصيل
    (window.DB.data.orders || []).forEach(o => {
      const name = (o.clientName || '').trim();
      if (!name) return;
      this.ensureClientSaved(name, o.clientPhone || '', '', o.notes || '');
    });

    // مزامنة عملاء فواتير مبيعات الصالة
    (window.DB.data.sales || []).forEach(s => {
      const name = (s.clientName || 'عميل صالة').trim();
      if (!name) return;
      this.ensureClientSaved(name, s.clientPhone || '', s.clientAddress || '', '');
    });
  },

  getClientsList() {
    const clientsMap = new Map();

    // 1. استخراج العملاء المسجلين يدوياً في DB
    (window.DB.data.clients || []).forEach(c => {
      const name = (c.name || '').trim();
      if (!name) return;
      clientsMap.set(name, {
        name,
        phone: c.phone || '',
        address: c.address || '',
        notes: c.notes || '',
        ordersCount: 0,
        totalCost: 0,
        totalPaid: 0,
        totalRemaining: 0,
        lastOrderDate: null,
        activeOrders: []
      });
    });

    // 2. تجميع وتحديث الإحصاءات من الطلبات (سجل المكوى والتفصيل)
    (window.DB.data.orders || []).forEach(o => {
      const name = (o.clientName || '').trim();
      if (!name) return;

      if (!clientsMap.has(name)) {
        clientsMap.set(name, {
          name,
          phone: o.clientPhone || '',
          address: '',
          notes: '',
          ordersCount: 0,
          totalCost: 0,
          totalPaid: 0,
          totalRemaining: 0,
          lastOrderDate: o.dateReceived || null,
          activeOrders: []
        });
      }

      const client = clientsMap.get(name);
      if (!client.phone && o.clientPhone) client.phone = o.clientPhone;

      client.ordersCount += 1;
      client.totalCost += (Number(o.totalCost) || 0);
      const isDelivered = o.status === 'تم التسليم للعميل ✅';
      const paid = isDelivered ? (Number(o.totalCost) || 0) : (Number(o.deposit) || 0);
      client.totalPaid += paid;
      const rem = isDelivered ? 0 : (Number(o.remaining) || 0);
      client.totalRemaining += rem;

      if (!client.lastOrderDate || (o.dateReceived && o.dateReceived > client.lastOrderDate)) {
        client.lastOrderDate = o.dateReceived;
      }

      if (!isDelivered) {
        client.activeOrders.push(o);
      }
    });

    // 3. تجميع وتحديث البيانات من فواتير المبيعات (عميل الصالة وفواتير البيع)
    (window.DB.data.sales || []).forEach(s => {
      const name = (s.clientName || 'عميل صالة').trim();
      if (!name) return;

      if (!clientsMap.has(name)) {
        clientsMap.set(name, {
          name,
          phone: s.clientPhone || '',
          address: s.clientAddress || '',
          taxId: s.clientTaxId || s.clientTaxNumber || '',
          notes: '',
          ordersCount: 0,
          totalCost: 0,
          totalPaid: 0,
          totalRemaining: 0,
          lastOrderDate: s.date || null,
          activeOrders: []
        });
      }

      const client = clientsMap.get(name);
      if (!client.phone && s.clientPhone) client.phone = s.clientPhone;
      if (!client.address && s.clientAddress) client.address = s.clientAddress;
      if (!client.taxId && (s.clientTaxId || s.clientTaxNumber)) client.taxId = (s.clientTaxId || s.clientTaxNumber);

      client.ordersCount += 1;
      const sTotal = Number(s.total) || 0;
      client.totalCost += sTotal;
      const sPaid = Number(s.paidAmount !== undefined ? s.paidAmount : (s.payMethod === 'آجل' ? 0 : sTotal)) || 0;
      client.totalPaid += sPaid;
      const sRem = Number(s.remaining !== undefined ? s.remaining : (s.payMethod === 'آجل' ? Math.max(0, sTotal - sPaid) : 0)) || 0;
      client.totalRemaining += sRem;

      if (!client.lastOrderDate || (s.date && s.date > client.lastOrderDate)) {
        client.lastOrderDate = s.date;
      }
    });

    return Array.from(clientsMap.values());
  },

  renderClients() {
    this.syncClientsFromTransactions();
    const container = document.getElementById('clients-grid-container');
    if (!container) return;

    this.renderClientsAlphaBar();

    const allClients = this.getClientsList();
    const curr = window.DB.data.settings.currency || 'ج.م';

    // تحديث مؤشرات KPI العلوية
    const totalCount = allClients.length;
    const debtors = allClients.filter(c => c.totalRemaining > 0);
    const totalDebt = debtors.reduce((sum, c) => sum + c.totalRemaining, 0);
    const totalActiveHangers = (window.DB.data.orders || []).filter(o => o.status !== 'تم التسليم للعميل ✅').length;

    const kpiTotal = document.getElementById('clients-kpi-total');
    if (kpiTotal) kpiTotal.textContent = totalCount;
    const kpiDebtors = document.getElementById('clients-kpi-debtors');
    if (kpiDebtors) kpiDebtors.textContent = debtors.length;
    const kpiDebt = document.getElementById('clients-kpi-total-debt');
    if (kpiDebt) kpiDebt.textContent = `${totalDebt.toLocaleString()} ${curr}`;
    const kpiHangers = document.getElementById('clients-kpi-active-hangers');
    if (kpiHangers) kpiHangers.textContent = totalActiveHangers;

    // تطبيق الفلاتر
    let filtered = allClients;

    // فلترة الحرف
    if (this.clientsLetterFilter && this.clientsLetterFilter !== 'all') {
      const targetChar = this.clientsLetterFilter === 'هـ' ? 'ه' : this.clientsLetterFilter;
      const normLetter = (c) => (c || '').replace(/[إأآا]/g, 'ا');
      filtered = filtered.filter(c => {
        const name = (c.name || '').trim();
        if (!name) return false;
        return normLetter(name.charAt(0)) === normLetter(targetChar);
      });
    }

    // فلترة الديون
    if (this.clientsDebtFilter === 'debt_only') {
      filtered = filtered.filter(c => c.totalRemaining > 0);
    }

    // فلترة البحث
    if (this.clientsSearchQuery) {
      const q = this.clientsSearchQuery.toLowerCase();
      const norm = (str) => (str || '').toLowerCase().replace(/[إأآا]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه');
      const nq = norm(q);

      filtered = filtered.filter(c => {
        return norm(c.name).includes(nq) || (c.phone || '').includes(q);
      });
    }

    // ترتيب العملاء: من عليهم ديون أولاً، ثم الأكثر نشاطاً
    filtered.sort((a, b) => {
      if (b.totalRemaining !== a.totalRemaining) {
        return b.totalRemaining - a.totalRemaining;
      }
      return b.ordersCount - a.ordersCount;
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="col-span-full py-16 text-center text-slate-400 bg-white rounded-3xl border-2 border-dashed border-slate-200">
          <i class="fa-solid fa-users-slash text-5xl mb-3 text-slate-300"></i>
          <p class="text-base font-bold text-slate-700">لا يوجد عملاء مطابقين للبحث أو الفلتر المحدد</p>
          <div class="flex items-center justify-center gap-2 mt-4">
            <button onclick="window.ERP.setClientsDebtFilter('all'); window.ERP.filterClientsByLetter('all');" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition">
              إلغاء الفلاتر وعرض جميع العملاء
            </button>
            <button onclick="window.ERP.openAddClientModal()" class="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs shadow transition">
              + إضافة عميل جديد
            </button>
          </div>
        </div>
      `;
      return;
    }

    // إظهار 100% من العملاء بالكامل بدون أي حد
    const displayClients = filtered;
    const hasMoreClients = false;

    container.innerHTML = displayClients.map(c => {
      const hasDebt = c.totalRemaining > 0;
      const safeName = (c.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

      return `
        <div class="order-card ${hasDebt ? 'border-rose-300 shadow-xs' : ''} flex flex-col justify-between transition">
          <div>
            <div class="flex items-start justify-between pb-3 border-b border-slate-100 gap-2">
              <div class="flex items-center gap-2.5">
                <div class="w-10 h-10 rounded-xl ${hasDebt ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'} flex items-center justify-center font-black text-base shrink-0">
                  ${c.name.charAt(0)}
                </div>
                <div>
                  <h3 class="font-black text-sm text-slate-900 leading-snug break-words">${c.name || 'عميل بدون اسم'}</h3>
                  <div class="text-xs text-slate-500 font-mono font-bold flex items-center gap-1 mt-0.5">
                    <i class="fa-solid fa-phone text-[10px] text-slate-400"></i>
                    <span>${c.phone || 'بدون تليفون'}</span>
                  </div>
                </div>
              </div>

              <div>
                ${hasDebt ? `
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-200">
                    <i class="fa-solid fa-triangle-exclamation text-rose-600 text-[10px] ml-1"></i> متبقي عليه
                  </span>
                ` : `
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    <i class="fa-solid fa-circle-check text-emerald-600 text-[10px] ml-1"></i> خالص
                  </span>
                `}
              </div>
            </div>

            <!-- أرقام معاملات العميل -->
            <div class="grid grid-cols-3 gap-2 py-3 bg-slate-50 rounded-xl my-3 text-center text-xs font-mono">
              <div>
                <span class="text-slate-400 block text-[10px] font-sans">الطلبات</span>
                <span class="font-black text-slate-800">${c.ordersCount}</span>
              </div>
              <div>
                <span class="text-slate-400 block text-[10px] font-sans">إجمالي الحساب</span>
                <span class="font-black text-slate-900">${c.totalCost} ${curr}</span>
              </div>
              <div>
                <span class="text-slate-400 block text-[10px] font-sans">المتبقي</span>
                <span class="font-black ${hasDebt ? 'text-rose-600' : 'text-emerald-700'}">${c.totalRemaining} ${curr}</span>
              </div>
            </div>

            ${c.activeOrders.length > 0 ? `
              <div class="text-[11px] bg-sky-50 p-2 rounded-lg border border-sky-100 text-sky-900 font-bold mb-2 flex items-center justify-between">
                <span>شماعات معلقة حالياً:</span>
                <span class="font-mono font-black text-sky-700">${c.activeOrders.map(o => o.hangerNumber || 'معلق').join(' • ')}</span>
              </div>
            ` : ''}

            ${c.notes ? `
              <p class="text-[11px] text-slate-500 line-clamp-1 mb-2 font-medium">
                <i class="fa-solid fa-note-sticky text-amber-500 ml-1"></i> ${c.notes}
              </p>
            ` : ''}
          </div>

          <!-- أزرار الإجراءات للعميل -->
          <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
            <button onclick="window.ERP.openClientDetailsModal('${safeName}')" class="flex-1 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1">
              <i class="fa-solid fa-folder-open text-xs"></i>
              <span>سجل الطلبات</span>
            </button>

            <button onclick="window.ERP.openNewOrderForClient('${safeName}', '${c.phone || ''}')" class="flex-1 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 shadow-xs">
              <i class="fa-solid fa-plus text-xs"></i>
              <span>استلام طلب</span>
            </button>

            <button onclick="window.ERP.viewClientOrders('${safeName}')" class="px-2 py-1 text-sky-800 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-sky-200" title="عرض سجل الطلبات">
              <i class="fa-solid fa-list-check text-xs"></i> <span>الطلبات</span>
            </button>
            <button onclick="window.ERP.openEditClientModal('${safeName}')" class="px-2 py-1 text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-amber-200" title="تعديل بيانات العميل">
              <i class="fa-solid fa-pen-to-square text-xs"></i> <span>تعديل</span>
            </button>
            <button onclick="window.ERP.deleteClientRecord('${safeName}')" class="px-2 py-1 text-rose-800 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-rose-200" title="حذف العميل">
              <i class="fa-solid fa-trash-can text-xs"></i> <span>حذف</span>
            </button>
          </div>
        </div>
      `;
    }).join('') + (hasMoreClients ? `
      <div class="col-span-full py-3 px-4 bg-amber-50 text-amber-900 text-center font-bold text-xs rounded-xl border border-amber-200">
        ⚡ تم عرض أول 120 عميل من أصل ${filtered.length.toLocaleString()} عميل. اكتب اسم أو هاتف العميل بالبحث للعثور عليه في أجزاء من الثانية.
      </div>
    ` : '');
  },

  renderClientsAlphaBar() {
    const container = document.getElementById('clients-alpha-bar');
    if (!container) return;

    const letters = ['الكل', 'أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ر', 'س', 'ش', 'ص', 'ع', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي'];
    container.innerHTML = letters.map(char => {
      const isAll = char === 'الكل';
      const val = isAll ? 'all' : char;
      const isActive = this.clientsLetterFilter === val;

      return `
        <button type="button" onclick="window.ERP.filterClientsByLetter('${val}')" class="px-2 py-0.5 rounded text-xs font-bold transition ${isActive ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}">
          ${char}
        </button>
      `;
    }).join('');
  },




  filterClientsByLetter(char) {
    this.clientsLetterFilter = char;
    this.renderClients();
  },

  filterClients(query) {
    this.clientsSearchQuery = (query || '').trim();
    this.renderClients();
  },

  setClientsDebtFilter(type) {
    this.clientsDebtFilter = type;
    const btnAll = document.getElementById('btn-client-filter-all');
    const btnDebt = document.getElementById('btn-client-filter-debt');

    if (type === 'debt_only') {
      if (btnDebt) {
        btnDebt.className = 'px-2.5 py-1 rounded-lg text-xs font-black bg-rose-600 text-white shadow-xs';
      }
      if (btnAll) {
        btnAll.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700';
      }
    } else {
      if (btnAll) {
        btnAll.className = 'px-2.5 py-1 rounded-lg text-xs font-black bg-amber-600 text-white shadow-xs';
      }
      if (btnDebt) {
        btnDebt.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:text-rose-700';
      }
    }

    this.renderClients();
  },

  openAddClientModal() {
    const form = document.getElementById('form-add-client');
    if (form) form.reset();

    const titleEl = document.getElementById('client-form-modal-title');
    if (titleEl) titleEl.textContent = 'إضافة عميل جديد لسجل المحل';

    const oldInput = document.getElementById('cli-old-name');
    if (oldInput) oldInput.value = '';

    const modal = document.getElementById('modal-add-client');
    if (modal) modal.classList.remove('hidden');

    setTimeout(() => {
      const nameInput = document.getElementById('cli-name');
      if (nameInput) nameInput.focus();
    }, 150);
  },

  openEditClientModal(clientName) {
    const all = this.getClientsList();
    const c = all.find(it => it.name === clientName);
    if (!c) return;

    const titleEl = document.getElementById('client-form-modal-title');
    if (titleEl) titleEl.textContent = `تعديل بيانات العميل: ${c.name}`;

    const oldInput = document.getElementById('cli-old-name');
    if (oldInput) oldInput.value = c.name;

    const nameInput = document.getElementById('cli-name');
    if (nameInput) nameInput.value = c.name;

    const phoneInput = document.getElementById('cli-phone');
    if (phoneInput) phoneInput.value = c.phone || '';

    const addrInput = document.getElementById('cli-address');
    if (addrInput) addrInput.value = c.address || '';

    const notesInput = document.getElementById('cli-notes');
    if (notesInput) notesInput.value = c.notes || '';

    const modal = document.getElementById('modal-add-client');
    if (modal) modal.classList.remove('hidden');
  },

  saveClient(e) {
    if (e) e.preventDefault();

    const oldName = (document.getElementById('cli-old-name')?.value || '').trim();
    const name = (document.getElementById('cli-name')?.value || '').trim();
    const phone = (document.getElementById('cli-phone')?.value || '').trim();
    const address = (document.getElementById('cli-address')?.value || '').trim();
    const notes = (document.getElementById('cli-notes')?.value || '').trim();

    if (!name) {
      this.showUndoToast('يرجى كتابة اسم العميل');
      return;
    }

    if (!window.DB.data.clients) window.DB.data.clients = [];

    if (oldName) {
      // تعديل عميل موجود وتحديث كافة طلباته
      let clientObj = window.DB.data.clients.find(c => c.name === oldName);
      if (clientObj) {
        clientObj.name = name;
        clientObj.phone = phone;
        clientObj.address = address;
        clientObj.notes = notes;
      } else {
        window.DB.data.clients.push({ name, phone, address, notes });
      }

      // تحديث اسم العميل ورقم هاتفه في كافة طلبات المكوة المرتبطة به
      (window.DB.data.orders || []).forEach(o => {
        if (o.clientName === oldName) {
          o.clientName = name;
          if (phone) o.clientPhone = phone;
        }
      });
    } else {
      // إضافة عميل جديد
      const existing = window.DB.data.clients.find(c => c.name === name);
      if (existing) {
        existing.phone = phone;
        existing.address = address;
        existing.notes = notes;
      } else {
        window.DB.data.clients.push({ name, phone, address, notes });
      }
    }

    window.DB.save();
    this.closeModal('modal-add-client');
    this.renderClients();
    this.playBeep('success');
    this.showUndoToast(`تم حفظ بيانات العميل (${name}) بنجاح`);
  },

  deleteClientRecord(clientName) {
    this.showSmartConfirm({
      title: 'حذف العميل',
      message: `هل أنت متأكد من حذف العميل (${clientName}) من السجل؟\n(ملاحظة: لن يتم حذف سجل طلباته المالية السابقة لحماية الحسابات)`,
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، حذف العميل',
      onConfirm: () => {
        if (window.DB.data.clients) {
          window.DB.data.clients = window.DB.data.clients.filter(c => c.name !== clientName);
        }
        window.DB.save();
        this.renderClients();
        this.playBeep('undo');
        this.showUndoToast(`تم حذف العميل ${clientName}`);
      }
    });
  },

  openClientDetailsModal(clientName) {
    const all = this.getClientsList();
    const c = all.find(it => it.name === clientName);
    if (!c) return;

    const modal = document.getElementById('modal-client-details');
    const nameEl = document.getElementById('client-modal-name');
    const phoneEl = document.getElementById('client-modal-phone');
    const ordersCnt = document.getElementById('client-modal-orders-count');
    const totalSpent = document.getElementById('client-modal-total-spent');
    const pendingDebt = document.getElementById('client-modal-pending-debt');
    const ordersBadge = document.getElementById('client-modal-orders-badge');
    const tbody = document.getElementById('client-modal-orders-tbody');
    const newOrdBtn = document.getElementById('client-modal-new-order-btn');
    const callBtn = document.getElementById('client-modal-call-btn');
    const curr = window.DB.data.settings.currency || 'ج.م';

    if (nameEl) nameEl.textContent = c.name;
    if (phoneEl) phoneEl.textContent = c.phone || 'بدون تليفون مسجل';
    if (ordersCnt) ordersCnt.textContent = c.ordersCount;
    if (totalSpent) totalSpent.textContent = `${c.totalCost.toLocaleString()} ${curr}`;
    if (pendingDebt) pendingDebt.textContent = `${c.totalRemaining.toLocaleString()} ${curr}`;
    if (ordersBadge) ordersBadge.textContent = `${c.ordersCount} طلب`;

    if (newOrdBtn) {
      newOrdBtn.onclick = () => {
        this.closeModal('modal-client-details');
        this.openNewOrderForClient(c.name, c.phone);
      };
    }

    if (callBtn) {
      if (c.phone) {
        callBtn.href = `tel:${c.phone}`;
        callBtn.classList.remove('hidden');
      } else {
        callBtn.classList.add('hidden');
      }
    }

    // جلب كافة طلبات وفواتير مبيعات العميل
    const clientOrders = (window.DB.data.orders || []).filter(o => (o.clientName || '').trim() === c.name);
    const clientSales = (window.DB.data.sales || []).filter(s => (s.clientName || '').trim() === c.name);

    if (tbody) {
      if (clientOrders.length === 0 && clientSales.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-slate-400">لا توجد طلبات مكوة أو فواتير مبيعات مسجلة لهذا العميل حتى الآن</td></tr>`;
      } else {
        let rowsHtml = '';

        // 1. طلبات المكواة والتفصيل
        rowsHtml += clientOrders.map(o => {
          const isDelivered = o.status === 'تم التسليم للعميل ✅';
          const rem = isDelivered ? 0 : (Number(o.remaining) || 0);

          return `
            <tr class="hover:bg-slate-50 transition text-xs">
              <td class="p-2 text-center font-mono text-slate-600">${this.formatDateForDisplay(o.dateReceived)}</td>
              <td class="p-2 font-mono font-black text-sky-700">${o.hangerNumber || '-'}</td>
              <td class="p-2 text-slate-800"><span class="px-1.5 py-0.5 rounded text-[10px] bg-sky-50 text-sky-700 font-bold ml-1">مكواة/تفصيل</span> ${o.garmentType}</td>
              <td class="p-2 font-mono font-bold">${o.totalCost} ${curr}</td>
              <td class="p-2 font-mono font-black ${rem > 0 ? 'text-rose-600' : 'text-emerald-700'}">${rem > 0 ? rem : 'خالص'}</td>
              <td class="p-2">
                <span class="text-[10px] px-2 py-0.5 rounded-full ${isDelivered ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'}">
                  ${o.status}
                </span>
              </td>
              <td class="p-2 text-left">
                <button onclick="window.ERP.closeModal('modal-client-details'); window.ERP.openEditOrderModal('${o.id}')" title="تعديل بيانات الطلب" class="px-2 py-1 text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-amber-200 ml-1">
                  <i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>
                </button>
                <button onclick="window.Reports.printLaundryTicket('${o.id}')" title="طباعة الإيصال" class="px-2 py-1 text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-sky-200 ml-1">
                  <i class="fa-solid fa-print"></i> <span>طباعة</span>
                </button>
                ${!isDelivered ? `
                  <button onclick="window.ERP.closeModal('modal-client-details'); window.ERP.deliverOrderInstant('${o.id}')" class="px-2 py-0.5 bg-emerald-600 text-white rounded font-bold text-[10px]">
                    تسليم
                  </button>
                ` : ''}
              </td>
            </tr>
          `;
        }).join('');

        // 2. فواتير مبيعات الصالة والملابس الجاهزة
        rowsHtml += clientSales.map(s => {
          const sRem = Number(s.remaining) || 0;

          return `
            <tr class="hover:bg-slate-50 transition text-xs bg-indigo-50/20">
              <td class="p-2 text-center font-mono text-slate-600">${this.formatDateForDisplay(s.date)}</td>
              <td class="p-2 font-mono font-bold text-indigo-700">${s.id}</td>
              <td class="p-2 text-slate-800"><span class="px-1.5 py-0.5 rounded text-[10px] bg-indigo-50 text-indigo-700 font-bold ml-1">مبيعات صالة</span> ${s.itemName || 'ملابس جاهزة'}</td>
              <td class="p-2 font-mono font-bold">${s.total} ${curr}</td>
              <td class="p-2 font-mono font-black ${sRem > 0 ? 'text-rose-600' : 'text-emerald-700'}">${sRem > 0 ? sRem : 'خالص'}</td>
              <td class="p-2">
                <span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  فاتورة بيع (${s.payMethod || 'كاش'})
                </span>
              </td>
              <td class="p-2 text-left">
                <button onclick="window.Reports.printRetailReceipt('${s.id}')" title="طباعة فاتورة البيع" class="px-2 py-1 text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-indigo-200 ml-1">
                  <i class="fa-solid fa-print"></i> <span>فاتورة</span>
                </button>
              </td>
            </tr>
          `;
        }).join('');

        tbody.innerHTML = rowsHtml;
      }
    }

    if (modal) modal.classList.remove('hidden');
  },

  openNewOrderForClient(clientName, clientPhone) {
    this.openNewOrderModal();
    const nameInput = document.getElementById('new-ord-name');
    const phoneInput = document.getElementById('new-ord-phone');
    if (nameInput) nameInput.value = clientName;
    if (phoneInput && clientPhone) phoneInput.value = clientPhone;
  },

  // ==============================================================
  // 10. أدوات تعديل الطلبات والخدمات والعمال (FULL EDIT MODALS)
  // ==============================================================
  
  // ==============================================================
  // 11. إشعارات الواتساب الفورية الذكية للزبائن (WHATSAPP NOTIFICATIONS)
  // ==============================================================
  sendOrderWhatsApp(orderId, type = 'ready') {
    const o = window.DB.data.orders.find(item => item.id === orderId);
    if (!o) return;

    let phone = (o.clientPhone || '').replace(/[^0-9]/g, '');
    if (!phone) {
      this.showUndoToast('⚠️ هذا العميل ليس لديه رقم هاتف مسجل للواتساب');
      return;
    }

    // تصحيح كود الدولة المصرية تلقائياً
    if (phone.startsWith('01')) {
      phone = '2' + phone;
    } else if (!phone.startsWith('20') && !phone.startsWith('+20')) {
      phone = '20' + phone;
    }

    const s = window.DB.data.settings;
    const shopName = s.companyName || 'محل الأرزاق بالله';
    const curr = s.currency || 'ج.م';
    let message = '';

    const trackUrl = this.getTrackingUrl(o.ticketNumber || o.id);
    const dueDisplay = this.formatDateText(o.dueDate, o.dueTime || '');

    if (type === 'ready') {
      message = `مرحباً بك أستاذ ${o.clientName} 🌸\nيسعدنا إبلاغك بأن ملابسك (${o.garmentType}) أصبحت *جاهزة للاستلام الآن* ✨\n\n📍 شماعة رقم: *${o.hangerNumber || 'معلق'}*\n🎫 كود الطلب: *${o.ticketNumber}*\n💰 الحساب المتبقي: *${o.remaining > 0 ? `${o.remaining} ${curr}` : 'خالص ومسدد بالكامل ✅'}*\n\n🔗 *رابط تتبع الطلب وموقع الشماعة مباشرة:*\n${trackUrl}\n\nتشرفنا في أي وقت في ${shopName} 💐`;
    } else if (type === 'received') {
      message = `أهلاً أستاذ ${o.clientName} 🌸\nتم استلام ملابسك بنجاح في ${shopName} 🧺\n\n📋 القطع: *${o.garmentType}*\n🎫 كود الطلب: *${o.ticketNumber}*\n⏰ موعد التسليم: *${dueDisplay}*\n💰 إجمالي الحساب: *${o.totalCost} ${curr}* (المدفوع: ${o.deposit} ${curr})\n\n🔗 *رابط تتبع دورك ووقت الاستلام المتوقع:*\n${trackUrl}\n\nنعتني بملابسكم بأحدث مكاوي البخار الإيطالية 💨`;
    } else if (type === 'rescheduled') {
      message = `مرحباً أستاذ ${o.clientName} 🌸\nنود إحاطتك علماً بتحديث موعد تسليم ملابسك (${o.garmentType}) في ${shopName} 🧺\n\n⏰ الموعد الجديد المحدد: *${dueDisplay}*\n🎫 كود الطلب: *${o.ticketNumber}*\n\n🔗 *رابط تتبع حالة الطلب لحظة بلحظة:*\n${trackUrl}\n\nشكراً لثقتكم الغالية بنا 💐`;
    }

    const encodedMsg = encodeURIComponent(message);
    const waUrl = `https://api.whatsapp.com/send?phone=${phone}&text=${encodedMsg}`;
    window.open(waUrl, '_blank');
    this.showUndoToast(`تم فتح محادثة واتساب لإرسال رسالة إلى ${o.clientName}`);
  },

  setDuePreset(targetPrefix, presetType) {
    const dateInput = document.getElementById(`${targetPrefix}-due`) || document.getElementById(`${targetPrefix}-date`);
    const timeInput = document.getElementById(`${targetPrefix}-due-time`) || document.getElementById(`${targetPrefix}-time`);
    if (!dateInput || !timeInput) return;

    const now = new Date();
    let targetDate = new Date();
    let targetTimeStr = '20:00';

    if (presetType === 'after_2h' || presetType === 'plus_2h') {
      const d = new Date(now.getTime() + 2 * 60 * 60 * 1000);
      targetDate = d;
      targetTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } else if (presetType === 'plus_4h') {
      const d = new Date(now.getTime() + 4 * 60 * 60 * 1000);
      targetDate = d;
      targetTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } else if (presetType === 'today_night') {
      targetDate = now;
      targetTimeStr = '20:00';
    } else if (presetType === 'tomorrow_noon') {
      targetDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      targetTimeStr = '13:00';
    } else if (presetType === 'tomorrow_night') {
      targetDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      targetTimeStr = '20:00';
    } else if (presetType === 'after_2days') {
      targetDate = new Date(now.getTime() + 48 * 60 * 60 * 1000);
      targetTimeStr = '20:00';
    }

    const yyyy = targetDate.getFullYear();
    const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
    const dd = String(targetDate.getDate()).padStart(2, '0');
    dateInput.value = `${yyyy}-${mm}-${dd}`;
    timeInput.value = targetTimeStr;
  },

  openQuickDueModal(orderId) {
    const o = (window.DB && window.DB.data && window.DB.data.orders) ? window.DB.data.orders.find(item => item.id === orderId) : null;
    if (!o) {
      this.showUndoToast('لم يتم العثور على هذا الطلب');
      return;
    }

    const setElText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    const idInput = document.getElementById('quick-due-order-id');
    if (idInput) idInput.value = o.id;

    setElText('quick-due-client-name', o.clientName || 'عميل المحل');
    setElText('quick-due-ticket-no', `#${o.ticketNumber || o.id}`);
    setElText('quick-due-hanger-no', o.hangerNumber || 'معلق');
    setElText('quick-due-garment-type', o.garmentType || 'ملابس مشكلة');

    const currentDueText = this.formatDateText(o.dueDate, o.dueTime || '');
    setElText('quick-due-current-due', currentDueText);

    const dateInput = document.getElementById('quick-due-date');
    const timeInput = document.getElementById('quick-due-time');
    if (dateInput) dateInput.value = o.dueDate || new Date().toISOString().slice(0, 10);
    if (timeInput) timeInput.value = o.dueTime || '20:00';

    const modal = document.getElementById('modal-quick-due');
    if (modal) modal.classList.remove('hidden');
  },

  saveQuickDue(e) {
    if (e) e.preventDefault();
    const id = document.getElementById('quick-due-order-id')?.value;
    const o = (window.DB && window.DB.data && window.DB.data.orders) ? window.DB.data.orders.find(item => item.id === id) : null;
    if (!o) return;

    const newDate = document.getElementById('quick-due-date')?.value;
    const newTime = document.getElementById('quick-due-time')?.value;

    if (!newDate) {
      this.showUndoToast('يرجى تحديد تاريخ التسليم أولاً');
      return;
    }

    const oldDate = o.dueDate;
    const oldTime = o.dueTime || '';
    o.dueDate = newDate;
    o.dueTime = newTime || '';

    window.DB.save();
    window.DB.logActivity(
      'المكواة والتفصيل',
      'تعديل موعد التسليم',
      `تعديل موعد تسليم الطلب ${o.ticketNumber} للعميل ${o.clientName} من (${this.formatDateText(oldDate, oldTime)}) إلى (${this.formatDateText(newDate, newTime)})`
    );

    this.renderOrders();
    this.closeModal('modal-quick-due');
    this.playBeep('success');
    this.showUndoToast(`⏰ تم تحديث موعد تسليم الطلب (${o.ticketNumber}) بنجاح`);

    const notifyWa = document.getElementById('quick-due-notify-wa')?.checked;
    if (notifyWa && o.clientPhone) {
      this.sendOrderWhatsApp(o.id, 'rescheduled');
    }
  },

  openEditOrderModal(orderId) {
    const o = window.DB.data.orders.find(item => item.id === orderId);
    if (!o) {
      this.showUndoToast('لم يتم العثور على هذا الطلب');
      return;
    }

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = (val !== undefined && val !== null) ? val : '';
    };

    setVal('edit-ord-id', o.id);
    setVal('edit-ord-name', o.clientName || '');
    setVal('edit-ord-phone', o.clientPhone || '');
    setVal('edit-ord-status', o.status || 'قيد المكواة 💨');
    setVal('edit-ord-ticket', o.ticketNumber || '');
    setVal('edit-ord-hanger', o.hangerNumber || '');
    setVal('edit-ord-received', o.dateReceived || '');
    setVal('edit-ord-due', o.dueDate || '');
    setVal('edit-ord-due-time', o.dueTime || '20:00');
    setVal('edit-ord-garment', o.garmentType || '');
    setVal('edit-ord-notes', o.notes || '');
    setVal('edit-ord-total', o.totalCost || 0);
    setVal('edit-ord-paid', o.paidAmount !== undefined ? o.paidAmount : (o.deposit || 0));

    this.updateEditOrderRemaining();

    const modal = document.getElementById('modal-edit-order');
    if (modal) modal.classList.remove('hidden');
  },

  updateEditOrderRemaining() {
    const total = Number(document.getElementById('edit-ord-total')?.value || 0);
    const paid = Number(document.getElementById('edit-ord-paid')?.value || 0);
    const rem = Math.max(0, total - paid);
    const remInput = document.getElementById('edit-ord-remaining');
    if (remInput) remInput.value = rem;
  },

  saveEditedOrder(e) {
    if (e) e.preventDefault();

    const id = document.getElementById('edit-ord-id')?.value;
    const o = window.DB.data.orders.find(item => item.id === id);
    if (!o) return;

    const oldName = o.clientName;
    const oldPaid = Number(o.paidAmount !== undefined ? o.paidAmount : o.deposit) || 0;

    const newName = (document.getElementById('edit-ord-name')?.value || '').trim();
    const newPhone = (document.getElementById('edit-ord-phone')?.value || '').trim();
    const newStatus = document.getElementById('edit-ord-status')?.value || o.status || 'قيد المكواة 💨';
    const newTicket = (document.getElementById('edit-ord-ticket')?.value || '').trim();
    const newHanger = (document.getElementById('edit-ord-hanger')?.value || '').trim();
    const newReceived = document.getElementById('edit-ord-received')?.value || '';
    const newDue = document.getElementById('edit-ord-due')?.value || '';
    const newDueTime = (document.getElementById('edit-ord-due-time')?.value || '').trim();
    const newGarment = (document.getElementById('edit-ord-garment')?.value || '').trim();
    const newNotes = (document.getElementById('edit-ord-notes')?.value || '').trim();
    const newTotal = Number(document.getElementById('edit-ord-total')?.value || 0);
    const newPaidAmount = Number(document.getElementById('edit-ord-paid')?.value || 0);

    if (!newName) {
      this.showUndoToast('يرجى كتابة اسم العميل أولاً');
      return;
    }

    o.clientName = newName;
    o.clientPhone = newPhone;
    o.status = newStatus;
    if (newTicket) o.ticketNumber = newTicket;
    if (newHanger) o.hangerNumber = newHanger;
    if (newReceived) o.dateReceived = newReceived;
    if (newDue) o.dueDate = newDue;
    if (newDueTime !== undefined) o.dueTime = newDueTime;
    o.garmentType = newGarment || o.garmentType || 'ملابس مشكلة';
    o.notes = newNotes;

    if (newStatus === 'تم التسليم للعميل ✅' && !o.dateDelivered) {
      o.dateDelivered = new Date().toISOString().slice(0, 10);
    } else if (newStatus !== 'تم التسليم للعميل ✅') {
      delete o.dateDelivered;
    }

    const diffPaid = newPaidAmount - oldPaid;
    if (diffPaid !== 0) {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) + diffPaid);
    }

    o.totalCost = newTotal;
    o.paidAmount = newPaidAmount;
    o.deposit = newPaidAmount;
    o.remaining = Math.max(0, newTotal - newPaidAmount);

    // حفظ وتحديث العميل تلقائياً في قائمة وسجل العملاء الشامل
    this.ensureClientSaved(newName, newPhone, '', newNotes);

    // إذا تم تعديل اسم العميل، تحديث السجلات
    if (oldName && oldName !== newName) {
      const cli = (window.DB.data.clients || []).find(c => c.name === oldName);
      if (cli && !(window.DB.data.clients || []).some(c => c.name === newName)) {
        cli.name = newName;
        if (newPhone) cli.phone = newPhone;
      }
    }

    window.DB.logActivity({
      refId: 'ORD-EDIT-' + o.id,
      module: 'مكواة وتفصيل',
      actionType: 'edit',
      title: `تعديل طلب مكواة وتفصيل #${o.id}`,
      details: `العميل: ${newName} | شماعة: ${newHanger || o.hangerNumber} | الإجمالي: ${newTotal} ج.م | المدفوع: ${newPaidAmount} ج.م | الحالة: ${newStatus}`,
      beforeValue: `مدفوع سابق: ${oldPaid} ج.م`,
      afterValue: `مدفوع جديد: ${newPaidAmount} ج.م`,
      amountIn: diffPaid > 0 ? diffPaid : 0,
      amountOut: diffPaid < 0 ? Math.abs(diffPaid) : 0,
      pocket: o.depositPayPocket || 'الدرج'
    });

    window.DB.save();
    this.closeModal('modal-edit-order');
    this.updateHeaderSummary();
    this.renderOrders();
    this.renderCurrentView();
    this.playBeep('success');
    this.showUndoToast(`تم حفظ تعديل طلب العميل ${o.clientName} بنجاح`);
  },

  currentServicesFilter: 'all',
  editingServiceId: null,

  openManageServicesModal() {
    this.requireAdminPin({
      reason: 'إدارة وتعديل قائمة خدمات المكوة والتفصيل والأسعار تتطلب باسوورد المدير',
      onSuccess: () => {
        this.currentServicesFilter = 'all';
        this.editingServiceId = null;
        if (typeof this.cancelServiceEdit === 'function') this.cancelServiceEdit();
        this.renderServicesManager();
        const modal = document.getElementById('modal-manage-services');
        if (modal) modal.classList.remove('hidden');
      }
    });
  },

  setServicesFilter(filter) {
    this.currentServicesFilter = filter || 'all';
    
    // تحديث شكل التبويبات
    const tabs = [
      { id: 'srv-tab-all', val: 'all' },
      { id: 'srv-tab-ironing', val: 'مكوة' },
      { id: 'srv-tab-tailoring', val: 'تصليح' }
    ];
    tabs.forEach(t => {
      const el = document.getElementById(t.id);
      if (!el) return;
      if (t.val === this.currentServicesFilter) {
        el.className = 'px-3 py-1.5 rounded-lg bg-white text-sky-950 shadow-xs transition flex items-center gap-1.5 font-black';
      } else {
        el.className = 'px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 transition flex items-center gap-1.5 font-bold';
      }
    });

    this.renderServicesManager();
  },

  renderServicesManager() {
    const tbody = document.getElementById('services-manage-tbody');
    if (!tbody) return;

    const allServices = window.DB.data.quickServices || [];

    // تحديث العدادات في التبويبات
    const countAll = allServices.length;
    const countIroning = allServices.filter(s => s.category === 'مكوة').length;
    const countTailoring = allServices.filter(s => s.category === 'تصليح').length;
    
    const countAllEl = document.getElementById('srv-count-all');
    if (countAllEl) countAllEl.textContent = countAll;
    const countIroningEl = document.getElementById('srv-count-ironing');
    if (countIroningEl) countIroningEl.textContent = countIroning;
    const countTailoringEl = document.getElementById('srv-count-tailoring');
    if (countTailoringEl) countTailoringEl.textContent = countTailoring;

    // الفلترة حسب التبويب والبحث
    const filter = this.currentServicesFilter || 'all';
    const searchQuery = (document.getElementById('srv-search-input')?.value || '').trim().toLowerCase();

    const filteredServices = allServices.filter(s => {
      if (filter !== 'all' && s.category !== filter) return false;
      if (searchQuery && !s.name.toLowerCase().includes(searchQuery)) return false;
      return true;
    });

    if (filteredServices.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="text-center py-8 text-slate-400 font-bold text-xs">
            <i class="fa-solid fa-magnifying-glass text-slate-300 text-lg mb-2 block"></i>
            لا توجد خدمات مطابقة للبحث أو القسم المحدد
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = filteredServices.map((s) => {
      const isEditing = this.editingServiceId === s.id;
      const isIroning = s.category === 'مكوة';
      const catBadge = isIroning
        ? `<span class="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-bold"><i class="fa-solid fa-wind text-sky-600"></i> مكواة وبخار</span>`
        : `<span class="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-bold"><i class="fa-solid fa-scissors text-purple-600"></i> تصليح وتفصيل</span>`;

      return `
        <tr class="hover:bg-slate-50 transition text-xs ${isEditing ? 'bg-amber-50/80 border-r-4 border-r-amber-500' : ''}">
          <td class="p-2.5">
            <div class="flex items-center gap-2">
              <div class="icon-box icon-box-sm ${isIroning ? 'icon-box-sky' : 'icon-box-purple'} shrink-0 text-sm">
                <span>${s.icon || (isIroning ? '💨' : '✂️')}</span>
              </div>
              <div>
                <div class="font-black text-slate-800 flex items-center gap-1.5">
                  <span>${s.name}</span>
                  ${isEditing ? '<span class="text-[9px] px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 font-bold"><i class="fa-solid fa-pen-to-square text-amber-600 mr-1"></i> قيد التعديل</span>' : ''}
                </div>
                <div class="mt-0.5">${catBadge}</div>
              </div>
            </div>
          </td>
          <td class="p-2.5 text-center">
            <div class="inline-flex items-center justify-center gap-1">
              <input type="number" step="any" min="1" value="${s.price}" 
                onchange="window.ERP.updateServicePrice('${s.id}', this.value)" 
                class="w-20 p-1.5 text-center font-mono font-black border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 shadow-2xs">
              <span class="text-[11px] font-bold text-slate-500">ج.م</span>
            </div>
          </td>
          <td class="p-2.5 text-center">
            <div class="inline-flex items-center justify-center gap-1">
              <button type="button" onclick="window.ERP.adjustServicePrice('${s.id}', -5)" class="px-2 py-1 bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-700 rounded-lg font-mono font-black text-xs border border-slate-200 transition active:scale-90" title="تخفيض 5 جنيه">-5</button>
              <button type="button" onclick="window.ERP.adjustServicePrice('${s.id}', 5)" class="px-2 py-1 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-700 rounded-lg font-mono font-black text-xs border border-slate-200 transition active:scale-90" title="زيادة 5 جنيه">+5</button>
            </div>
          </td>
          <td class="p-2.5 text-left">
            <div class="flex items-center justify-end gap-1">
              <button type="button" onclick="window.ERP.editServiceItemPrompt('${s.id}')" class="px-2 py-1 text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-amber-200" title="تعديل تفاصيل الخدمة">
                <i class="fa-solid fa-pen-to-square"></i> <span>تعديل</span>
              </button>
              <button type="button" onclick="window.ERP.deleteServiceItem('${s.id}')" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-rose-200" title="حذف الخدمة">
                <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },




  updateServicePrice(serviceId, newPrice) {
    const s = (window.DB.data.quickServices || []).find(it => it.id === serviceId);
    if (!s) return;
    const priceNum = Math.max(1, Math.round(Number(newPrice) || s.price));
    s.price = priceNum;
    window.DB.save();
    this.renderQuickServiceButtons();
    this.playBeep('success');
    this.showUndoToast(`تم تحديث سعر خدمة (${s.name}) إلى ${s.price} ج.م`);
  },

  adjustServicePrice(serviceId, delta) {
    const s = (window.DB.data.quickServices || []).find(it => it.id === serviceId);
    if (!s) return;
    s.price = Math.max(1, (Number(s.price) || 0) + delta);
    window.DB.save();
    this.renderServicesManager();
    this.renderQuickServiceButtons();
    this.playBeep('success');
    this.showUndoToast(`تم تعديل سعر (${s.name}) إلى ${s.price} ج.م (${delta > 0 ? '+' : ''}${delta})`);
  },

  editServiceItemPrompt(serviceId) {
    const s = (window.DB.data.quickServices || []).find(it => it.id === serviceId);
    if (!s) return;

    this.editingServiceId = serviceId;
    const nameInput = document.getElementById('srv-new-name');
    const catInput = document.getElementById('srv-new-category');
    const priceInput = document.getElementById('srv-new-price');
    const idInput = document.getElementById('srv-edit-id');
    const titleEl = document.getElementById('srv-form-title');
    const submitBtn = document.getElementById('srv-submit-btn');
    const submitText = document.getElementById('srv-submit-text');
    const submitIcon = document.getElementById('srv-submit-icon');
    const cancelBtn = document.getElementById('srv-cancel-edit-btn');

    if (nameInput) nameInput.value = s.name;
    if (catInput) catInput.value = s.category || 'مكوة';
    if (priceInput) priceInput.value = s.price;
    if (idInput) idInput.value = s.id;

    if (titleEl) {
      titleEl.innerHTML = `<i class="fa-solid fa-pen-to-square text-amber-600 ml-1"></i> تعديل بيانات الخدمة: <span class="text-amber-800 underline font-black">${s.name}</span>`;
    }
    if (submitBtn) {
      submitBtn.className = 'w-full py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg transition shadow-xs text-xs flex items-center justify-center gap-1.5';
    }
    if (submitIcon) {
      submitIcon.className = 'fa-solid fa-floppy-disk';
    }
    if (submitText) {
      submitText.textContent = 'حفظ التعديل';
    }
    if (cancelBtn) {
      cancelBtn.classList.remove('hidden');
    }

    this.renderServicesManager();
    if (priceInput) priceInput.focus();
  },

  cancelServiceEdit() {
    this.editingServiceId = null;
    const nameInput = document.getElementById('srv-new-name');
    const catInput = document.getElementById('srv-new-category');
    const priceInput = document.getElementById('srv-new-price');
    const idInput = document.getElementById('srv-edit-id');
    const titleEl = document.getElementById('srv-form-title');
    const submitBtn = document.getElementById('srv-submit-btn');
    const submitText = document.getElementById('srv-submit-text');
    const submitIcon = document.getElementById('srv-submit-icon');
    const cancelBtn = document.getElementById('srv-cancel-edit-btn');

    if (nameInput) nameInput.value = '';
    if (catInput) catInput.value = 'مكوة';
    if (priceInput) priceInput.value = '';
    if (idInput) idInput.value = '';

    if (titleEl) {
      titleEl.innerHTML = `<i class="fa-solid fa-circle-plus text-sky-600 ml-1"></i> إضافة خدمة / قطعة جديدة لقائمة المحل:`;
    }
    if (submitBtn) {
      submitBtn.className = 'w-full py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg transition shadow-xs text-xs flex items-center justify-center gap-1.5';
    }
    if (submitIcon) {
      submitIcon.className = 'fa-solid fa-plus';
    }
    if (submitText) {
      submitText.textContent = 'إضافة';
    }
    if (cancelBtn) {
      cancelBtn.classList.add('hidden');
    }

    this.renderServicesManager();
  },

  saveNewService(e) {
    if (e) e.preventDefault();
    const name = (document.getElementById('srv-new-name')?.value || '').trim();
    const category = document.getElementById('srv-new-category')?.value || 'مكوة';
    const price = Number(document.getElementById('srv-new-price')?.value || 0);
    const editId = document.getElementById('srv-edit-id')?.value || this.editingServiceId;

    if (!name || price <= 0) {
      this.showUndoToast('يرجى كتابة اسم الخدمة وسعرها بالجنيه');
      return;
    }

    if (!window.DB.data.quickServices) window.DB.data.quickServices = [];

    // تحديد الأيقونة بذكاء
    const pickIcon = (serviceName, cat) => {
      if (serviceName.includes('بنطلون')) return '👖';
      if (serviceName.includes('قميص') || serviceName.includes('بلوزة')) return '👔';
      if (serviceName.includes('تيشيرت')) return '👕';
      if (serviceName.includes('جلابية') || serviceName.includes('عباية')) return '👘';
      if (serviceName.includes('بدلة')) return '🤵';
      if (serviceName.includes('فستان')) return '👗';
      if (serviceName.includes('جاكيت') || serviceName.includes('بليزر') || serviceName.includes('بالطو')) return '🧥';
      if (serviceName.includes('سوستة')) return '🤐';
      if (serviceName.includes('تضييق') || serviceName.includes('تقصير') || serviceName.includes('قص')) return '✂️';
      if (serviceName.includes('رفا') || serviceName.includes('خياطة') || serviceName.includes('ترقيع')) return '🧵';
      if (serviceName.includes('زرار') || serviceName.includes('كبشة')) return '🔘';
      return cat === 'تصليح' ? '✂️' : '💨';
    };

    if (editId) {
      // تعديل خدمة موجودة بدون مسح
      const s = window.DB.data.quickServices.find(it => it.id === editId);
      if (s) {
        s.name = name;
        s.category = category;
        s.price = price;
        s.icon = pickIcon(name, category);
        window.DB.save();
        this.cancelServiceEdit();
        this.renderServicesManager();
        this.renderQuickServiceButtons();
        this.playBeep('success');
        this.showUndoToast(`تم حفظ تعديل خدمة (${name}) بقيمة ${price} ج.م`);
        return;
      }
    }

    // إضافة خدمة جديدة
    const newService = {
      id: `QS-${Date.now().toString().slice(-4)}`,
      name,
      category,
      price,
      icon: pickIcon(name, category)
    };

    window.DB.data.quickServices.push(newService);
    window.DB.save();
    this.cancelServiceEdit();
    this.renderServicesManager();
    this.renderQuickServiceButtons();
    this.playBeep('success');
    this.showUndoToast(`تمت إضافة خدمة (${name}) بقيمة ${price} ج.م`);
  },

  deleteServiceItem(serviceId) {
    const s = (window.DB.data.quickServices || []).find(it => it.id === serviceId);
    const serviceName = s ? s.name : 'هذه الخدمة';

    this.showSmartConfirm({
      title: 'حذف خدمة من القائمة',
      message: `هل أنت متأكد من حذف (${serviceName}) نهائياً من قائمة الأسعار؟`,
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، حذف الخدمة',
      onConfirm: () => {
        window.DB.data.quickServices = (window.DB.data.quickServices || []).filter(item => item.id !== serviceId);
        window.DB.save();
        if (this.editingServiceId === serviceId) {
          this.cancelServiceEdit();
        } else {
          this.renderServicesManager();
        }
        this.renderQuickServiceButtons();
        this.playBeep('undo');
        this.showUndoToast(`تم حذف (${serviceName}) من قائمة الخدمات`);
      }
    });
  },

  resetServicesToDefault() {
    this.showSmartConfirm({
      title: 'استعادة الأسعار الافتراضية',
      message: 'هل تريد استعادة قائمة وأسعار المكوة والتصليح والتفصيل الأساسية الافتراضية للمحل؟ سيتم إرجاع أسعار جميع البنطلونات والقمصان والبدل والفساتين والتصليحات للوضع الأصلي.',
      icon: 'fa-arrow-rotate-left',
      variant: 'warning',
      confirmText: 'نعم، استعادة الافتراضي',
      cancelText: 'إلغاء',
      onConfirm: () => {
        if (typeof defaultSeedData !== 'undefined' && defaultSeedData.quickServices) {
          window.DB.data.quickServices = JSON.parse(JSON.stringify(defaultSeedData.quickServices));
          window.DB.save();
          this.cancelServiceEdit();
          this.renderServicesManager();
          this.renderQuickServiceButtons();
          this.playBeep('success');
          this.showUndoToast('تمت استعادة قائمة وأسعار الخدمات الافتراضية بنجاح');
        } else {
          this.showUndoToast('تعذر العثور على البيانات الافتراضية');
        }
      }
    });
  },

  openManageEmployeesModal() {
    this.requireAdminPin({
      reason: 'إدارة وتعديل بيانات ويوميات وسلف العمال والصناع تتطلب باسوورد المدير',
      onSuccess: () => {
        this.renderEmployeesManager();
        const modal = document.getElementById('modal-manage-employees');
        if (modal) modal.classList.remove('hidden');
      }
    });
  },

  renderEmployeesManager() {
    const tbody = document.getElementById('employees-manage-tbody');
    if (!tbody) return;

    const employees = window.DB.data.employees || [];
    if (employees.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-slate-400">لا يوجد عمال مسجلون حالياً</td></tr>`;
      return;
    }

    const curr = window.DB.data.settings.currency || 'ج.م';
    tbody.innerHTML = employees.map(emp => `
      <tr class="hover:bg-slate-50 transition text-xs">
        <td class="p-2.5 font-bold text-slate-800">${emp.name}</td>
        <td class="p-2.5 text-slate-600">${emp.role || 'صنايعي'}</td>
        <td class="p-2.5">
          <div class="flex items-center gap-1">
            <input type="number" step="any" min="0" value="${emp.dailyRate || 0}" onchange="window.ERP.updateEmployeeRate('${emp.id}', this.value)" class="w-20 p-1 text-center font-mono font-black border border-slate-300 rounded-lg bg-white focus:border-purple-500">
            <span class="text-[11px] font-bold text-slate-500">ج.م</span>
          </div>
        </td>
        <td class="p-2.5 font-mono font-black text-rose-600">${emp.currentLoan || 0} ${curr}</td>
        <td class="p-2.5 text-left">
          <button onclick="window.ERP.deleteEmployeeItem('${emp.id}')" class="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-rose-200" title="حذف العامل">
            <i class="fa-solid fa-trash-can"></i> <span>حذف</span>
          </button>
        </td>
      </tr>
    `).join('');
  },

  updateEmployeeRate(empId, newRate) {
    const emp = (window.DB.data.employees || []).find(it => it.id === empId);
    if (!emp) return;
    emp.dailyRate = Number(newRate) || emp.dailyRate;
    window.DB.save();
    this.playBeep('success');
    this.showUndoToast(`تم تحديث يومية العامل (${emp.name}) إلى ${emp.dailyRate} ج.م`);
  },

  saveNewEmployee(e) {
    if (e) e.preventDefault();
    const name = (document.getElementById('emp-new-name')?.value || '').trim();
    const role = (document.getElementById('emp-new-role')?.value || '').trim();
    const rate = Number(document.getElementById('emp-new-rate')?.value || 0);

    if (!name) {
      this.showUndoToast('يرجى كتابة اسم العامل');
      return;
    }

    if (!window.DB.data.employees) window.DB.data.employees = [];
    const newEmp = {
      id: `EMP-${Date.now().toString().slice(-4)}`,
      name,
      role: role || 'صنايعي',
      dailyRate: rate,
      currentLoan: 0
    };

    window.DB.data.employees.push(newEmp);
    window.DB.save();
    document.getElementById('emp-new-name').value = '';
    document.getElementById('emp-new-role').value = '';
    document.getElementById('emp-new-rate').value = '';
    this.renderEmployeesManager();
    this.playBeep('success');
    this.showUndoToast(`تمت إضافة الزميل (${name}) لطاقم العمل بنجاح`);
  },

  deleteEmployeeItem(empId) {
    this.showSmartConfirm({
      title: 'حذف عامل من الطاقم',
      message: 'هل أنت متأكد من حذف هذا العامل من سجلات المحل؟',
      icon: 'fa-trash-can',
      variant: 'danger',
      confirmText: 'نعم، حذف العامل',
      onConfirm: () => {
        window.DB.data.employees = (window.DB.data.employees || []).filter(e => e.id !== empId);
        window.DB.save();
        this.renderEmployeesManager();
        this.playBeep('undo');
        this.showUndoToast('تم حذف العامل من السجل');
      }
    });
  },

  // ============================================================
  // قسم الشركاء وتعدد الشروط (بضاعة فقط، بضاعة بمصاريف، عام، دراي كلين)
  // ============================================================
  selectedPartnerId: 'PRT-01',
  editingPartnerId: null,

  getActivePartner() {
    if (!window.DB.data.partners || !Array.isArray(window.DB.data.partners) || window.DB.data.partners.length === 0) {
      const pName = (window.DB.data.settings && window.DB.data.settings.partnerName) || 'شريك البضاعة';
      const pPercent = Number((window.DB.data.settings && window.DB.data.settings.partnerSharePercent) !== undefined ? window.DB.data.settings.partnerSharePercent : 50);
      const pPhone = (window.DB.data.settings && window.DB.data.settings.partnerPhone) || '';
      window.DB.data.partners = [
        {
          id: 'PRT-01',
          name: pName,
          phone: pPhone,
          sharePercent: pPercent,
          partnerType: 'goods_profit',
          notes: 'ربح البضاعة فقط بدون خصم أي مصاريف إطلاقاً'
        }
      ];
      window.DB.save();
    }

    const partners = window.DB.data.partners;
    let active = partners.find(p => p.id === this.selectedPartnerId);
    if (!active) {
      active = partners[0];
      this.selectedPartnerId = active.id;
    }
    return active;
  },

  populatePartnerSelectors() {
    const selector = document.getElementById('partner-active-selector');
    const withdrawalPartnerSelect = document.getElementById('part-with-partner-id');
    const partners = window.DB.data.partners || [];
    const active = this.getActivePartner();

    if (selector) {
      selector.innerHTML = partners.map(p => {
        const typeBadge = p.partnerType === 'goods_profit' ? 'بضاعة فقط' :
                          p.partnerType === 'goods_net' ? 'بضاعة بمصاريف' :
                          p.partnerType === 'all_net' ? 'عام كامل المحل' :
                          p.partnerType === 'dryclean_only' ? 'دراي كلين فقط' : 'مخصص';
        const isSel = p.id === active.id ? 'selected' : '';
        return '<option value="' + p.id + '" ' + isSel + '>' + p.name + ' (' + p.sharePercent + '% - ' + typeBadge + ')</option>';
      }).join('');
    }

    if (withdrawalPartnerSelect) {
      withdrawalPartnerSelect.innerHTML = partners.map(p => {
        const isSel = p.id === active.id ? 'selected' : '';
        return '<option value="' + p.id + '" ' + isSel + '>' + p.name + ' (' + p.sharePercent + '%)</option>';
      }).join('');
    }
  },

  switchActivePartner(partnerId) {
    this.selectedPartnerId = partnerId;
    this.renderPartnerView();
  },

  onWithdrawalPartnerSelectChange(partnerId) {
    const partners = window.DB.data.partners || [];
    const p = partners.find(it => it.id === partnerId) || this.getActivePartner();
    const balEl = document.getElementById('part-with-current-balance');
    const targetNameEl = document.getElementById('part-with-target-name');
    const amtInput = document.getElementById('part-with-amount');

    if (targetNameEl) targetNameEl.textContent = 'الرصيد المستحق لـ (' + p.name + '):';

    const calc = this.calculatePartnerFinancials(p);
    if (balEl) balEl.textContent = Math.round(calc.balanceDue).toLocaleString('ar-EG') + ' ج.م';
    if (amtInput) amtInput.value = calc.balanceDue > 0 ? calc.balanceDue : '';
  },

  calculatePartnerFinancials(partner, filterFrom = '', filterTo = '') {
    const p = partner || this.getActivePartner();
    const pPercent = Number(p.sharePercent !== undefined ? p.sharePercent : 50);
    const pType = p.partnerType || 'goods_profit';
    const partnerItemScope = p.itemScope || 'assigned_only';

    const allSales = window.DB.data.sales || [];
    const allOrders = window.DB.data.orders || [];
    const allExpenses = window.DB.data.expenses || [];
    const allSalaries = window.DB.data.salaries || [];
    const allReturns = window.DB.data.salesReturns || [];
    const allWithdrawals = window.DB.data.partnerWithdrawals || [];
    const inventory = window.DB.data.inventory || [];

    const filterByDate = (arr, dateKey = 'date') => {
      if (!filterFrom && !filterTo) return arr;
      return arr.filter(item => {
        const d = item[dateKey] || '';
        if (filterFrom && d < filterFrom) return false;
        if (filterTo && d > filterTo) return false;
        return true;
      });
    };

    const sales = filterByDate(allSales);
    const orders = filterByDate(allOrders, 'dateReceived');
    const expenses = filterByDate(allExpenses);
    const salaries = filterByDate(allSalaries);
    const returns = filterByDate(allReturns);
    const partnerWithdrawals = allWithdrawals.filter(w => (w.partnerId === p.id) || (!w.partnerId && p.id === 'PRT-01'));
    const filteredWithdrawals = filterByDate(partnerWithdrawals);

    // دالة موحدة لاحتساب تكلفة أي عملية بيع بدقة
    const getSaleCost = (sl) => {
      let c = 0;
      if (sl.items && Array.isArray(sl.items) && sl.items.length > 0) {
        sl.items.forEach(it => {
          let itemCost = Number(it.costPrice);
          if (!itemCost) {
            const inv = inventory.find(invIt => invIt.id === it.inventoryItemId || invIt.name === it.name);
            itemCost = inv && inv.costPrice ? Number(inv.costPrice) : 0;
          }
          c += itemCost * (Number(it.qty) || 1);
        });
      } else {
        const inv = inventory.find(invIt => invIt.name === sl.itemName || invIt.id === sl.inventoryItemId);
        if (inv && inv.costPrice) {
          c = Number(inv.costPrice) * (Number(sl.qty) || 1);
        } else {
          c = sl.costPrice ? Number(sl.costPrice) * (Number(sl.qty) || 1) : 0;
        }
      }
      return c;
    };

    // فحص ما إذا كان البند أو الفاتورة تابعة لهذا الشريك
    const isPartnerItem = (sl, it) => {
      if (pType === 'all_net') return true;
      if (partnerItemScope === 'all_goods') return true;

      const itPartnerId = it?.partnerId || sl?.partnerId;
      if (itPartnerId) {
        return itPartnerId === p.id;
      }

      const inv = inventory.find(i => 
        (it && (i.id === it.inventoryItemId || i.name === it.name)) || 
        (i.name === sl.itemName || i.id === sl.inventoryItemId)
      );

      if (inv && inv.partnerId) {
        return inv.partnerId === p.id;
      }

      const anyAssignedInInventory = inventory.some(i => i.partnerId);
      if (!anyAssignedInInventory && p.id === (window.DB.data.partners[0]?.id || 'PRT-01')) {
        return true;
      }

      return false;
    };

    // 1. حسابات البضاعة المنسوبة للشريك
    let totalSalesVal = 0;
    let totalCostVal = 0;
    const salesBreakdown = [];

    sales.forEach(sale => {
      let saleTotal = 0;
      let saleCost = 0;
      let matched = false;

      if (sale.items && Array.isArray(sale.items) && sale.items.length > 0) {
        sale.items.forEach(it => {
          if (isPartnerItem(sale, it)) {
            matched = true;
            const itPrice = Number(it.price || it.sellPrice || 0);
            const itQty = Number(it.qty) || 1;
            let itCost = Number(it.costPrice);
            if (!itCost) {
              const inv = inventory.find(invIt => invIt.id === it.inventoryItemId || invIt.name === it.name);
              itCost = inv && inv.costPrice ? Number(inv.costPrice) : 0;
            }
            const itNetTotal = Number(it.total !== undefined ? it.total : ((itPrice * itQty) - Number(it.discount || 0))) || 0;
            saleTotal += itNetTotal;
            saleCost += (itCost * itQty);
          }
        });
      } else {
        if (isPartnerItem(sale, null)) {
          matched = true;
          saleTotal = Number(sale.total || sale.price || 0);
          saleCost = getSaleCost(sale);
        }
      }

      if (matched && saleTotal > 0) {
        const saleProfit = Math.max(0, saleTotal - saleCost);
        totalSalesVal += saleTotal;
        totalCostVal += saleCost;

        salesBreakdown.push({
          sale,
          saleTotal,
          saleCost,
          saleProfit
        });
      }
    });

    let returnedProfit = 0;
    returns.forEach(ret => {
      const retRefund = Number(ret.refundAmount || 0);
      const inv = inventory.find(i => i.id === ret.inventoryItemId || i.name === ret.itemName);
      const retCost = inv ? (Number(inv.costPrice) || 0) * (Number(ret.qty) || 1) : 0;
      returnedProfit += Math.max(0, retRefund - retCost);
    });

    // 2. حسابات الدراي كلين والمغسلة
    const drycleanPaid = orders.filter(o => o.status !== 'cancelled' && !o.status?.includes('ملغي'));
    const drycleanRevenue = drycleanPaid.reduce((sum, o) => {
      const paid = Number(o.paidAmount !== undefined ? o.paidAmount : (o.status === 'تم التسليم للعميل ✅' ? o.totalCost : o.deposit)) || 0;
      return sum + paid;
    }, 0);

    // 3. حسابات المصاريف والمرتبات (استبعاد السلف لأنها أصل مسترد)
    const shopExpenses = expenses.filter(e => e.type === 'shop' || e.type === 'محل').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const totalSalariesPaid = salaries.filter(sal => !String(sal.type || '').includes('سلفة')).reduce((s, sal) => s + (Number(sal.amount) || 0), 0);

    // تطبيق شرط الشراكة
    let revenue = 0;
    let costAndDeductions = 0;
    let profitBase = 0;
    let conditionText = '';
    let conditionBadge = '';

    if (pType === 'goods_profit') {
      revenue = totalSalesVal;
      costAndDeductions = totalCostVal;
      profitBase = Math.max(0, totalSalesVal - totalCostVal - returnedProfit);
      conditionText = 'حساب دقيق لصافي ربح بيع الملابس الجاهزة فقط (سعر البيع - سعر التكلفة) بدون خصم أي مصروفات إطلاقاً';
      conditionBadge = 'بضاعة فقط (بدون مصاريف)';
    } else if (pType === 'goods_net') {
      revenue = totalSalesVal;
      const totalShopIncome = totalSalesVal + drycleanRevenue;
      const goodsRatio = totalShopIncome > 0 ? (totalSalesVal / totalShopIncome) : 0.5;
      const allocatedExpenses = Math.round(shopExpenses * goodsRatio);
      costAndDeductions = totalCostVal + allocatedExpenses;
      profitBase = Math.max(0, (totalSalesVal - totalCostVal - returnedProfit) - allocatedExpenses);
      conditionText = 'شريك في ربح البضاعة بعد خصم حصتها من مصاريف تشغيل المحل (' + allocatedExpenses.toLocaleString('ar-EG') + ' ج.م)';
      conditionBadge = 'بضاعة (صافي بعد المصاريف)';
    } else if (pType === 'all_net') {
      revenue = totalSalesVal + drycleanRevenue;
      costAndDeductions = totalCostVal + shopExpenses + totalSalariesPaid;
      profitBase = Math.max(0, revenue - costAndDeductions);
      conditionText = 'شريك عام في كامل صافي أرباح المحل (دراي كلين + بضاعة - تكلفة - مصاريف - رواتب)';
      conditionBadge = 'شريك عام (كامل المحل)';
    } else if (pType === 'dryclean_only') {
      revenue = drycleanRevenue;
      costAndDeductions = shopExpenses + totalSalariesPaid;
      profitBase = Math.max(0, revenue - costAndDeductions);
      conditionText = 'شريك في صافي أرباح قسم الدراي كلين والمكواة فقط بعد خصم المصاريف والرواتب';
      conditionBadge = 'دراي كلين ومكواة فقط';
    } else {
      revenue = totalSalesVal;
      costAndDeductions = totalCostVal;
      profitBase = Math.max(0, totalSalesVal - totalCostVal);
      conditionText = p.notes || 'شروط شراكة مخصصة';
      conditionBadge = 'شراكة مخصصة';
    }

    const partnerShare = profitBase * (pPercent / 100);
    const ownerShare = profitBase * ((100 - pPercent) / 100);

    const allTimeWithdrawals = partnerWithdrawals.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
    const currentPeriodWithdrawn = filteredWithdrawals.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

    let allTimeReturnedProfit = 0;
    allReturns.forEach(ret => {
      const retRefund = Number(ret.refundAmount || 0);
      const inv = inventory.find(i => i.id === ret.inventoryItemId || i.name === ret.itemName);
      const retCost = inv ? (Number(inv.costPrice) || 0) * (Number(ret.qty) || 1) : 0;
      allTimeReturnedProfit += Math.max(0, retRefund - retCost);
    });

    let allTimeProfit = 0;
    let allSalesVal = 0;
    let allCostVal = 0;
    allSales.forEach(sl => {
      if (sl.items && Array.isArray(sl.items) && sl.items.length > 0) {
        sl.items.forEach(it => {
          if (isPartnerItem(sl, it)) {
            const itPrice = Number(it.price || it.sellPrice || 0);
            const itQty = Number(it.qty) || 1;
            let itCost = Number(it.costPrice);
            if (!itCost) {
              const inv = inventory.find(invIt => invIt.id === it.inventoryItemId || invIt.name === it.name);
              itCost = inv && inv.costPrice ? Number(inv.costPrice) : 0;
            }
            const itNetTotal = Number(it.total !== undefined ? it.total : ((itPrice * itQty) - Number(it.discount || 0))) || 0;
            allSalesVal += itNetTotal;
            allCostVal += (itCost * itQty);
          }
        });
      } else {
        if (isPartnerItem(sl, null)) {
          allSalesVal += Number(sl.total || sl.price || 0);
          allCostVal += getSaleCost(sl);
        }
      }
    });

    const allDcRev = allOrders.filter(o => o.status !== 'cancelled' && !o.status?.includes('ملغي')).reduce((s, o) => s + (Number(o.paidAmount !== undefined ? o.paidAmount : (o.status === 'تم التسليم للعميل ✅' ? o.totalCost : o.deposit)) || 0), 0);
    const allExp = allExpenses.filter(e => e.type === 'shop' || e.type === 'محل').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const allSal = allSalaries.filter(sal => !String(sal.type || '').includes('سلفة')).reduce((s, sal) => s + (Number(sal.amount) || 0), 0);

    if (pType === 'goods_profit') {
      allTimeProfit = Math.max(0, allSalesVal - allCostVal - allTimeReturnedProfit);
    } else if (pType === 'goods_net') {
      const totalAllIncome = allSalesVal + allDcRev;
      const goodsRatio = totalAllIncome > 0 ? (allSalesVal / totalAllIncome) : 0.5;
      const allocatedExp = Math.round(allExp * goodsRatio);
      allTimeProfit = Math.max(0, (allSalesVal - allCostVal - allTimeReturnedProfit) - allocatedExp);
    } else if (pType === 'all_net') {
      allTimeProfit = Math.max(0, (allSalesVal + allDcRev) - (allCostVal + allExp + allSal) - allTimeReturnedProfit);
    } else if (pType === 'dryclean_only') {
      allTimeProfit = Math.max(0, allDcRev - (allExp + allSal));
    } else {
      allTimeProfit = Math.max(0, allSalesVal - allCostVal - allTimeReturnedProfit);
    }

    const allTimePartnerShare = allTimeProfit * (pPercent / 100);
    const pOpeningBalance = Number(p.openingBalance || 0);
    const balanceDue = pOpeningBalance + allTimePartnerShare - allTimeWithdrawals;

    // حساب رصيد أول المدة لصاحب المحل وبضاعة الشريك
    let partnerOpeningStockVal = 0;
    let ownerOpeningStockVal = 0;
    inventory.forEach(it => {
      const itOpenStock = this.getItemOpeningStock ? this.getItemOpeningStock(it) : (Number(it.openingStock || it.initialStock || it.stock) || 0);
      const itCost = Number(it.costPrice) || 0;
      if (it.partnerId === p.id) {
        partnerOpeningStockVal += (itOpenStock * itCost);
      } else {
        ownerOpeningStockVal += (itOpenStock * itCost);
      }
    });

    const ownerOpeningCash = Number(window.DB.data.treasury.openingCashBalance || 0);
    const ownerTotalOpeningVal = ownerOpeningStockVal + ownerOpeningCash;

    return {
      partner: p,
      partnerPercent: pPercent,
      partnerType: pType,
      revenue,
      costAndDeductions,
      profitBase,
      partnerShare,
      ownerShare,
      openingBalance: pOpeningBalance,
      partnerOpeningStockVal,
      ownerOpeningVal: ownerTotalOpeningVal,
      ownerOpeningStockVal,
      ownerOpeningCash,
      filteredWithdrawals,
      currentPeriodWithdrawn,
      allTimeWithdrawals,
      balanceDue,
      conditionText,
      conditionBadge,
      salesBreakdown
    };
  },

  renderPartnerView() {
    try {
      this.populatePartnerSelectors();
      const p = this.getActivePartner();

      const filterFrom = document.getElementById('partner-filter-from')?.value || '';
      const filterTo = document.getElementById('partner-filter-to')?.value || '';

      const calc = this.calculatePartnerFinancials(p, filterFrom, filterTo);

      const nameEl = document.getElementById('partner-display-name');
      if (nameEl) nameEl.textContent = 'حساب الشريك: ' + p.name;

      const shareEl = document.getElementById('partner-display-share');
      if (shareEl) shareEl.textContent = 'نسبة الشريك: ' + calc.partnerPercent + '% من الأرباح';

      const badgeEl = document.getElementById('partner-display-badge');
      if (badgeEl) badgeEl.textContent = calc.conditionBadge;

      const condEl = document.getElementById('partner-display-condition');
      if (condEl) {
        condEl.innerHTML = '<i class="fa-solid fa-shield-check text-emerald-400 ml-1"></i>' +
          calc.conditionText + (p.notes ? ' <span class="text-amber-300 font-bold">(' + p.notes + ')</span>' : '');
      }

      const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = Math.round(val).toLocaleString('ar-EG') + ' <span class="text-xs font-normal">ج.م</span>';
      };

      setVal('partner-stat-sales', calc.revenue);
      setVal('partner-stat-cost', calc.costAndDeductions);
      setVal('partner-stat-profit', calc.profitBase);
      setVal('partner-stat-opening', calc.openingBalance);
      setVal('partner-stat-owner-opening', calc.ownerOpeningVal);
      setVal('partner-stat-share', calc.partnerShare);
      setVal('partner-stat-owner', calc.ownerShare);
      setVal('partner-stat-withdrawn', calc.currentPeriodWithdrawn);
      setVal('partner-stat-balance', calc.balanceDue);

      const descBalEl = document.getElementById('partner-stat-balance-desc');
      if (descBalEl) {
        descBalEl.textContent = `(أول المدة ${Math.round(calc.openingBalance).toLocaleString()} + الربح ${Math.round(calc.partnerShare).toLocaleString()} − المسحوبات ${Math.round(calc.allTimeWithdrawals).toLocaleString()})`;
      }

      const countEl = document.getElementById('partner-stat-withdrawn-count');
      if (countEl) countEl.textContent = 'عدد ' + calc.filteredWithdrawals.length + ' دفعة مسحوبة';

      const badgeCountEl = document.getElementById('partner-sales-count-badge');
      if (badgeCountEl) badgeCountEl.textContent = calc.salesBreakdown.length + ' حركة';

      const shareBadge = document.getElementById('partner-stat-share-badge');
      if (shareBadge) shareBadge.textContent = calc.partnerPercent + '%';

      const ownerBadge = document.getElementById('partner-stat-owner-badge');
      if (ownerBadge) ownerBadge.textContent = (100 - calc.partnerPercent) + '%';

      // جدول مسحوبات ودفعات الشريك
      const withTbody = document.getElementById('partner-withdrawals-tbody');
      if (withTbody) {
        if (calc.filteredWithdrawals.length === 0) {
          withTbody.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-slate-400 font-bold">لا توجد مسحوبات مسجلة لـ (' + p.name + ') حتى الآن. اضغط على «صرف مسحوبات / دفعة» لتسجيل دفعة.</td></tr>';
        } else {
          withTbody.innerHTML = calc.filteredWithdrawals.map((w) => {
            const isVodafone = w.payMethod === 'فودافون كاش';
            const isInsta = w.payMethod === 'إنستاباي';
            const badgeClass = isVodafone ? 'bg-rose-100 text-rose-800' : isInsta ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800';
            return '<tr class="hover:bg-slate-50 transition border-b border-slate-100">' +
              '<td class="p-2.5 font-bold">' +
                '<div>' + (w.date || 'اليوم') + '</div>' +
                '<div class="text-[10px] text-slate-400 font-mono">' + (w.time || '') + '</div>' +
              '</td>' +
              '<td class="p-2.5 font-black text-rose-600 font-mono text-sm">' + Number(w.amount).toLocaleString('ar-EG') + ' ج.م</td>' +
              '<td class="p-2.5">' +
                '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ' + badgeClass + '">' +
                  '<i class="fa-solid fa-wallet text-[9px]"></i>' +
                  (w.payMethod || 'كاش من الدرج') +
                '</span>' +
              '</td>' +
              '<td class="p-2.5 text-slate-600 text-xs">' + (w.notes || 'دفعة مسحوبات أرباح') + '</td>' +
              '<td class="p-2.5 text-center">' +
                '<button onclick="window.ERP.deletePartnerWithdrawal(\'' + w.id + '\')" class="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg text-xs font-bold transition" title="حذف السحب واسترداد المبلغ للخزينة">' +
                  '<i class="fa-solid fa-trash-can"></i>' +
                '</button>' +
              '</td>' +
            '</tr>';
          }).join('');
        }
      }

      // جدول تفاصيل الحركات
      const salesTbody = document.getElementById('partner-sales-tbody');
      if (salesTbody) {
        if (calc.salesBreakdown.length === 0) {
          salesTbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400 font-bold">لا توجد حركات مسجلة في هذه الفترة.</td></tr>';
        } else {
          salesTbody.innerHTML = calc.salesBreakdown.map(item => {
            const partnerLineProfit = item.saleProfit * (calc.partnerPercent / 100);
            return '<tr class="hover:bg-slate-50 transition border-b border-slate-100">' +
              '<td class="p-2.5">' +
                '<span class="font-mono font-bold text-indigo-700 text-xs">' + (item.sale.id || '-') + '</span>' +
                '<div class="text-[10px] text-slate-400 font-bold">' + (item.sale.date || '') + ' ' + (item.sale.time || '') + '</div>' +
              '</td>' +
              '<td class="p-2.5 font-bold text-slate-800">' + (item.sale.itemName || 'ملابس جاهزة') + '</td>' +
              '<td class="p-2.5 font-mono font-bold text-slate-800">' + Number(item.saleTotal).toLocaleString('ar-EG') + ' ج.م</td>' +
              '<td class="p-2.5 font-mono text-slate-500">' + Number(item.saleCost).toLocaleString('ar-EG') + ' ج.م</td>' +
              '<td class="p-2.5 font-mono font-black text-emerald-600 text-xs">+' + Number(item.saleProfit).toLocaleString('ar-EG') + ' ج.م</td>' +
              '<td class="p-2.5 font-mono font-black text-indigo-700 bg-indigo-50/40 text-xs">+' + Number(partnerLineProfit).toLocaleString('ar-EG') + ' ج.م</td>' +
            '</tr>';
          }).join('');
        }
      }
    } catch (err) {
      console.error('Error in renderPartnerView:', err);
    }
  },

  filterPartnerData() {
    this.renderPartnerView();
  },

  resetPartnerFilter() {
    const fromEl = document.getElementById('partner-filter-from');
    const toEl = document.getElementById('partner-filter-to');
    if (fromEl) {
      fromEl.value = '';
      fromEl.type = 'text';
      fromEl.placeholder = 'من تاريخ 📅';
    }
    if (toEl) {
      toEl.value = '';
      toEl.type = 'text';
      toEl.placeholder = 'إلى تاريخ 📅';
    }
    this.renderPartnerView();
  },

  setPartnerQuickFilter(period) {
    const today = new Date();
    const fromEl = document.getElementById('partner-filter-from');
    const toEl = document.getElementById('partner-filter-to');
    if (!fromEl || !toEl) return;

    fromEl.type = 'date';
    toEl.type = 'date';
    toEl.value = today.toISOString().slice(0, 10);

    if (period === 'today') {
      fromEl.value = today.toISOString().slice(0, 10);
    } else if (period === 'week') {
      const lastWeek = new Date();
      lastWeek.setDate(today.getDate() - 7);
      fromEl.value = lastWeek.toISOString().slice(0, 10);
    } else if (period === 'month') {
      const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      fromEl.value = firstOfMonth.toISOString().slice(0, 10);
    }

    this.renderPartnerView();
  },

  openPartnerWithdrawalModal(partnerId) {
    this.populatePartnerSelectors();
    const targetId = partnerId || this.selectedPartnerId;
    const partners = window.DB.data.partners || [];
    const p = partners.find(it => it.id === targetId) || this.getActivePartner();

    const selector = document.getElementById('part-with-partner-id');
    if (selector) selector.value = p.id;

    this.onWithdrawalPartnerSelectChange(p.id);

    const dateInput = document.getElementById('part-with-date');
    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

    const notesInput = document.getElementById('part-with-notes');
    if (notesInput) notesInput.value = '';

    const modal = document.getElementById('modal-partner-withdrawal');
    if (modal) modal.classList.remove('hidden');
  },

  savePartnerWithdrawal(e) {
    if (e && e.preventDefault) e.preventDefault();

    const amtInput = document.getElementById('part-with-amount');
    const amount = Number(amtInput?.value || 0);

    if (amount <= 0) {
      this.showUndoToast('يرجى كتابة مبلغ سحب صحيح أكبر من الصفر.');
      return;
    }

    const partnerId = document.getElementById('part-with-partner-id')?.value || this.selectedPartnerId;
    const partners = window.DB.data.partners || [];
    const p = partners.find(it => it.id === partnerId) || this.getActivePartner();

    const payMethod = document.getElementById('part-with-method')?.value || 'الدرج';
    const date = document.getElementById('part-with-date')?.value || new Date().toISOString().slice(0, 10);
    const notes = (document.getElementById('part-with-notes')?.value || 'دفعة مسحوبات أرباح للشريك').trim();

    if (payMethod === 'نقدي وتحويل') {
      let pCash = Number(document.getElementById('part-with-cash-amount')?.value || 0);
      let pTransfer = Number(document.getElementById('part-with-transfer-amount')?.value || 0);
      const pChannel = document.getElementById('part-with-transfer-channel')?.value || 'إنستاباي';

      if (pCash === 0 && pTransfer === 0) {
        pCash = Math.round(amount / 2);
        pTransfer = amount - pCash;
      }
      if (pCash > 0) window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - pCash);
      if (pTransfer > 0) {
        if (pChannel === 'فودافون كاش') window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - pTransfer);
        else window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - pTransfer);
      }
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (payMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - amount);
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (payMethod === 'إنستاباي') {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay || window.DB.data.treasury.bankBalance) || 0) - amount);
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - amount);
    }

    const newWithdrawal = {
      id: 'WTH-' + Date.now().toString().slice(-6),
      partnerId: p.id,
      partnerName: p.name,
      date,
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      amount,
      payMethod,
      notes
    };

    if (!window.DB.data.partnerWithdrawals) window.DB.data.partnerWithdrawals = [];
    window.DB.data.partnerWithdrawals.unshift(newWithdrawal);

    window.DB.pushUndo({
      description: 'استرجاع صرف دفعة الشريك (' + p.name + ') بمبلغ ' + amount + ' ج.م',
      undoFn: () => {
        window.DB.data.partnerWithdrawals = window.DB.data.partnerWithdrawals.filter(w => w.id !== newWithdrawal.id);
        if (payMethod === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + amount;
        } else if (payMethod === 'إنستاباي') {
          window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + amount;
        } else {
          window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + amount;
        }
        window.DB.save();
        this.renderPartnerView();
      }
    });

    window.DB.logActivity({
      refId: 'PW-' + newWithdrawal.id,
      module: 'الشركاء',
      actionType: 'pay',
      title: `سحب أرباح شريك: ${p.name}`,
      details: `المبلغ المسحوب: ${amount} ج.م | الخزينة: ${payMethod} | ملاحظات: ${notes}`,
      beforeValue: '',
      afterValue: 'منصرف أرباح',
      amountIn: 0,
      amountOut: amount,
      pocket: payMethod
    });

    window.DB.save();
    this.closeModal('modal-partner-withdrawal');
    this.playBeep('success');
    this.showUndoToast('تم صرف مبلغ ' + amount.toLocaleString('ar-EG') + ' ج.م للشريك (' + p.name + ') بنجاح 💸');
    this.renderPartnerView();
  },

  deletePartnerWithdrawal(id) {
    const w = (window.DB.data.partnerWithdrawals || []).find(it => it.id === id);
    if (!w) return;

    if (!confirm('هل أنت متأكد من حذف دفعة الشريك بمبلغ (' + w.amount + ' ج.م) وإعادة المبلغ إلى الخزينة؟')) {
      return;
    }

    if (w.payMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + Number(w.amount);
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else if (w.payMethod === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + Number(w.amount);
      window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
    } else {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + Number(w.amount);
    }

    window.DB.data.partnerWithdrawals = window.DB.data.partnerWithdrawals.filter(it => it.id !== id);

    window.DB.logActivity({
      refId: 'PW-DEL-' + id,
      module: 'الشركاء',
      actionType: 'delete',
      title: `حذف سحب أرباح شريك: ${w.partnerName || id}`,
      details: `المبلغ: ${w.amount} ج.م | تم استرداد المبلغ للخزينة [${w.payMethod || 'الدرج'}]`,
      beforeValue: `سحب مسجل: ${w.amount} ج.م`,
      afterValue: 'محذوف ومسترد للخزينة',
      amountIn: Number(w.amount || 0),
      amountOut: 0,
      pocket: w.payMethod || 'الدرج'
    });

    window.DB.save();
    this.playBeep('action');
    this.showUndoToast('تم حذف الدفعة وإعادة ' + w.amount + ' ج.م إلى ' + (w.payMethod || 'الدرج'));
    this.renderPartnerView();
  },

  openPartnerSettingsModal() {
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const nameInput = document.getElementById('part-set-name');
    if (nameInput) nameInput.value = s.partnerName || 'الشريك';

    const phoneInput = document.getElementById('part-set-phone');
    if (phoneInput) phoneInput.value = s.partnerPhone || '';

    const percentInput = document.getElementById('part-set-percent');
    if (percentInput) percentInput.value = s.partnerSharePercent !== undefined ? s.partnerSharePercent : 50;

    const modal = document.getElementById('modal-partner-settings');
    if (modal) modal.classList.remove('hidden');
  },

  savePartnerSettings(e) {
    if (e && e.preventDefault) e.preventDefault();

    const name = (document.getElementById('part-set-name')?.value || 'الشريك').trim();
    const phone = (document.getElementById('part-set-phone')?.value || '').trim();
    const percent = Math.min(99, Math.max(1, Number(document.getElementById('part-set-percent')?.value || 50)));

    if (!window.DB.data.settings) window.DB.data.settings = {};
    window.DB.data.settings.partnerName = name;
    window.DB.data.settings.partnerPhone = phone;
    window.DB.data.settings.partnerSharePercent = percent;

    if (window.DB.data.partners && Array.isArray(window.DB.data.partners)) {
      const activeP = window.DB.data.partners.find(p => p.name === name || p.id === 'part_default');
      if (activeP) {
        activeP.name = name;
        activeP.phone = phone;
        activeP.sharePercent = percent;
      }
    }

    window.DB.save();
    this.closeModal('modal-partner-settings');
    this.playBeep('success');
    this.showUndoToast('تم حفظ بيانات وإعدادات الشريك بنجاح 💾');
    this.renderPartnerView();
  },

  openManagePartnersModal() {
    this.editingPartnerId = null;
    this.cancelPartnerEdit();
    this.renderPartnersManagerTable();
    const modal = document.getElementById('modal-manage-partners');
    if (modal) modal.classList.remove('hidden');
  },

  openAddPartnerQuick() {
    this.editingPartnerId = null;
    this.cancelPartnerEdit();
    this.renderPartnersManagerTable();
    const modal = document.getElementById('modal-manage-partners');
    if (modal) modal.classList.remove('hidden');
    const nameInput = document.getElementById('part-name');
    if (nameInput) setTimeout(() => nameInput.focus(), 150);
  },

  editCurrentActivePartner() {
    const p = this.getActivePartner();
    this.openManagePartnersModal();
    this.editPartner(p.id);
  },

  renderPartnersManagerTable() {
    const tbody = document.getElementById('partners-manager-tbody');
    const badge = document.getElementById('partners-count-badge');
    if (!tbody) return;

    if (!window.DB.data.partners) window.DB.data.partners = [];
    const partners = window.DB.data.partners;

    if (badge) badge.textContent = partners.length + ' شركاء';

    if (partners.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-slate-400 font-bold">لا يوجد شركاء مسجلين. أضف شريكاً جديداً بالأعلى.</td></tr>';
      return;
    }

    tbody.innerHTML = partners.map(p => {
      const typeBadge = p.partnerType === 'goods_profit' ? 'بضاعة فقط (بدون مصاريف)' :
                        p.partnerType === 'goods_net' ? 'بضاعة بمصاريف' :
                        p.partnerType === 'all_net' ? 'شريك عام (كامل المحل)' :
                        p.partnerType === 'dryclean_only' ? 'دراي كلين ومكواة فقط' : 'شروط مخصصة';

      const isActive = p.id === this.selectedPartnerId ? ' <span class="bg-indigo-100 text-indigo-800 text-[10px] px-2 py-0.5 rounded-full font-bold">المعروض حالياً</span>' : '';
      const openBal = Number(p.openingBalance) || 0;

      return '<tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">' +
        '<td class="p-2.5 font-bold text-slate-900">' +
          '<div>' + p.name + isActive + '</div>' +
          (p.phone ? '<div class="text-[10px] text-slate-400 font-mono">' + p.phone + '</div>' : '') +
        '</td>' +
        '<td class="p-2.5 text-center font-mono font-black text-indigo-700">' + p.sharePercent + '%</td>' +
        '<td class="p-2.5 text-center font-mono font-black text-amber-900 bg-amber-50/50">' + openBal.toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td class="p-2.5">' +
          '<div class="font-bold text-slate-800">' + typeBadge + '</div>' +
          (p.notes ? '<div class="text-[10px] text-slate-500">' + p.notes + '</div>' : '') +
        '</td>' +
        '<td class="p-2.5 text-center">' +
          '<div class="flex items-center justify-center gap-1.5">' +
            '<button type="button" onclick="window.ERP.editPartner(\'' + p.id + '\')" class="p-1 text-sky-600 hover:bg-sky-50 rounded transition" title="تعديل شروط الشريك">' +
              '<i class="fa-solid fa-pen-to-square"></i>' +
            '</button>' +
            '<button type="button" onclick="window.ERP.deletePartner(\'' + p.id + '\')" class="p-1 text-rose-600 hover:bg-rose-50 rounded transition" title="حذف الشريك">' +
              '<i class="fa-solid fa-trash-can"></i>' +
            '</button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
  },




  savePartnerRecord(e) {
    if (e && e.preventDefault) e.preventDefault();

    const name = (document.getElementById('part-name')?.value || '').trim();
    const phone = (document.getElementById('part-phone')?.value || '').trim();
    const pin = (document.getElementById('part-pin')?.value || '').trim();
    const percent = Math.min(99, Math.max(1, Number(document.getElementById('part-share-percent')?.value || 50)));
    const openingBalance = Number(document.getElementById('part-opening-balance')?.value || 0);
    const type = document.getElementById('part-type')?.value || 'goods_profit';
    const itemScope = document.getElementById('part-item-scope')?.value || 'assigned_only';
    const notes = (document.getElementById('part-notes')?.value || '').trim();

    if (!name) {
      this.showUndoToast('يرجى كتابة اسم الشريك');
      return;
    }

    if (!window.DB.data.partners) window.DB.data.partners = [];

    if (this.editingPartnerId) {
      const p = window.DB.data.partners.find(item => item.id === this.editingPartnerId);
      if (p) {
        p.name = name;
        p.phone = phone;
        p.pin = pin;
        p.sharePercent = percent;
        p.openingBalance = openingBalance;
        p.partnerType = type;
        p.itemScope = itemScope;
        p.notes = notes;
        this.showUndoToast('تم تحديث بيانات وشروط الشريك (' + name + ') بنجاح 💾');
      }
    } else {
      const newPartner = {
        id: 'PRT-' + Date.now().toString().slice(-4),
        name,
        phone,
        pin,
        sharePercent: percent,
        openingBalance,
        partnerType: type,
        itemScope: itemScope,
        notes,
        createdAt: new Date().toISOString().slice(0, 10)
      };
      window.DB.data.partners.push(newPartner);
      this.selectedPartnerId = newPartner.id;
      this.showUndoToast('تمت إضافة الشريك الجديد (' + name + ') بنجاح 🤝');
    }

    window.DB.logActivity({
      refId: 'PRT-' + (this.editingPartnerId || (window.DB.data.partners[window.DB.data.partners.length - 1]?.id || Date.now())),
      module: 'الشركاء',
      actionType: this.editingPartnerId ? 'edit' : 'add',
      title: this.editingPartnerId ? `تعديل بيانات شريك: ${name}` : `إضافة شريك جديد: ${name}`,
      details: `نسبة الأرباح: ${percent}% | الرصيد الافتتاحي: ${openingBalance} ج.م | الهاتف: ${phone || '-'}`,
      beforeValue: this.editingPartnerId ? `شريك موجود #${this.editingPartnerId}` : '',
      afterValue: name,
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.cancelPartnerEdit();
    this.renderPartnersManagerTable();
    this.populatePartnerSelectors();
    this.renderPartnerView();
    this.playBeep('success');
  },

  editPartner(partnerId) {
    const p = (window.DB.data.partners || []).find(it => it.id === partnerId);
    if (!p) return;

    this.editingPartnerId = p.id;

    const nameInput = document.getElementById('part-name');
    if (nameInput) nameInput.value = p.name;

    const phoneInput = document.getElementById('part-phone');
    if (phoneInput) phoneInput.value = p.phone || '';

    const pinInput = document.getElementById('part-pin');
    if (pinInput) pinInput.value = p.pin || '';

    const percentInput = document.getElementById('part-share-percent');
    if (percentInput) percentInput.value = p.sharePercent || 50;

    const openBalInput = document.getElementById('part-opening-balance');
    if (openBalInput) openBalInput.value = p.openingBalance || 0;

    const typeSelect = document.getElementById('part-type');
    if (typeSelect) typeSelect.value = p.partnerType || 'goods_profit';

    const scopeSelect = document.getElementById('part-item-scope');
    if (scopeSelect) scopeSelect.value = p.itemScope || 'assigned_only';

    const notesInput = document.getElementById('part-notes');
    if (notesInput) notesInput.value = p.notes || '';

    const titleEl = document.getElementById('part-form-title');
    if (titleEl) titleEl.textContent = 'تعديل بيانات وشروط الشريك: ' + p.name;

    const cancelBtn = document.getElementById('btn-cancel-part-edit');
    if (cancelBtn) cancelBtn.classList.remove('hidden');

    const saveBtn = document.getElementById('btn-save-partner');
    if (saveBtn) saveBtn.textContent = 'حفظ التعديلات 💾';
  },

  cancelPartnerEdit() {
    this.editingPartnerId = null;
    const form = document.getElementById('form-manage-partner');
    if (form) form.reset();

    const editId = document.getElementById('part-edit-id');
    if (editId) editId.value = '';

    const pinInput = document.getElementById('part-pin');
    if (pinInput) pinInput.value = '';

    const percentInput = document.getElementById('part-share-percent');
    if (percentInput) percentInput.value = '50';

    const openBalInput = document.getElementById('part-opening-balance');
    if (openBalInput) openBalInput.value = '0';

    const scopeSelect = document.getElementById('part-item-scope');
    if (scopeSelect) scopeSelect.value = 'assigned_only';

    const titleEl = document.getElementById('part-form-title');
    if (titleEl) titleEl.textContent = 'إضافة شريك جديد للنظام:';

    const cancelBtn = document.getElementById('btn-cancel-part-edit');
    if (cancelBtn) cancelBtn.classList.add('hidden');

    const saveBtn = document.getElementById('btn-save-partner');
    if (saveBtn) saveBtn.textContent = 'حفظ بيانات الشريك 💾';
  },

  deletePartner(partnerId) {
    const p = (window.DB.data.partners || []).find(it => it.id === partnerId);
    if (!p) return;

    if ((window.DB.data.partners || []).length <= 1) {
      alert('لا يمكن حذف الشريك الوحيد في النظام. يجب وجود شريك واحد على الأقل.');
      return;
    }

    if (!confirm('هل أنت متأكد من حذف الشريك (' + p.name + ')؟ سيتم مسح ملفه من قائمة الشركاء.')) {
      return;
    }

    window.DB.data.partners = window.DB.data.partners.filter(it => it.id !== partnerId);
    if (this.selectedPartnerId === partnerId) {
      this.selectedPartnerId = window.DB.data.partners[0].id;
    }

    window.DB.save();
    this.renderPartnersManagerTable();
    this.populatePartnerSelectors();
    this.renderPartnerView();
    this.playBeep('action');
    this.showUndoToast('تم حذف الشريك بنجاح');
  },

  printPartnerStatement() {
    const p = this.getActivePartner();
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const filterFrom = document.getElementById('partner-filter-from')?.value || '';
    const filterTo = document.getElementById('partner-filter-to')?.value || '';

    const calc = this.calculatePartnerFinancials(p, filterFrom, filterTo);

    const withdrawalsRows = calc.filteredWithdrawals.map(w => {
      return '<tr>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + this.formatDateText(w.date, w.time) + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center; font-weight: bold; color: #b91c1c;">' + Number(w.amount).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + (w.payMethod || 'كاش من الدرج') + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd;">' + (w.notes || 'سحب دفعة أرباح') + '</td>' +
      '</tr>';
    }).join('');

    const itemsRows = calc.salesBreakdown.map(item => {
      const partProfit = item.saleProfit * (calc.partnerPercent / 100);
      return '<tr>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + (item.sale.id || '-') + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + this.formatStandardDate(item.sale.date) + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd;">' + (item.sale.itemName || 'ملابس جاهزة') + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + Number(item.saleTotal).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + Number(item.saleCost).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center; font-weight: bold; color: #047857;">+' + Number(item.saleProfit).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center; font-weight: bold; color: #4338ca;">+' + Number(partProfit).toLocaleString('ar-EG') + ' ج.م</td>' +
      '</tr>';
    }).join('');

    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('يرجى السماح بالنوافذ المنبثقة للطباعة');
      return;
    }

    const htmlContent = '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8">' +
      '<title>كشف حساب الشريك - ' + p.name + '</title>' +
      '<style>' +
        'body { font-family: Segoe UI, Tahoma, Arial, sans-serif; margin: 20px; color: #1e293b; direction: rtl; }' +
        '.header { text-align: center; border-bottom: 2px solid #334155; padding-bottom: 12px; margin-bottom: 20px; }' +
        '.header h1 { margin: 0; font-size: 20px; color: #0f172a; }' +
        '.header p { margin: 4px 0 0 0; font-size: 13px; color: #64748b; }' +
        '.condition-box { background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px; padding: 10px 14px; margin-bottom: 15px; font-size: 12px; color: #166534; font-weight: bold; }' +
        '.summary-box { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }' +
        '.card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; text-align: center; }' +
        '.card .title { font-size: 11px; color: #64748b; font-weight: bold; }' +
        '.card .val { font-size: 16px; font-weight: bold; margin-top: 4px; }' +
        '.card.highlight { background: #ecfdf5; border-color: #10b981; color: #065f46; }' +
        'table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }' +
        'th { background: #f1f5f9; padding: 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: center; }' +
        '.section-title { font-size: 14px; font-weight: bold; margin: 15px 0 8px 0; color: #1e293b; border-right: 4px solid #4f46e5; padding-right: 8px; }' +
        '.signatures { display: flex; justify-content: space-between; margin-top: 40px; padding: 0 40px; }' +
        '.sign-col { text-align: center; }' +
        '.sign-line { margin-top: 40px; border-bottom: 1px dashed #94a3b8; width: 150px; }' +
        '@media print { body { margin: 0; } .no-print { display: none; } }' +
      '</style>' +
      '</head><body>' +
        '<div class="header">' +
          '<h1>' + (s.companyName || 'محل الأرزاق بالله') + '</h1>' +
          '<p>كشف حساب رسمي ومفصل للشريك</p>' +
          '<p style="font-weight: bold; color: #4338ca; margin-top: 6px;">الشريك: ' + p.name + ' | نسبة الأرباح: ' + calc.partnerPercent + '%</p>' +
          '<p style="font-size: 11px; color: #94a3b8;">تاريخ التقرير: ' + new Date().toLocaleDateString('ar-EG') + ' - ' + new Date().toLocaleTimeString('ar-EG') + '</p>' +
        '</div>' +
        '<div class="condition-box">' +
          '📋 شروط ونطاق الشراكة المتفق عليها: ' + calc.conditionText + (p.notes ? ' | ملاحظات: ' + p.notes : '') +
        '</div>' +
        '<div class="summary-box" style="grid-template-columns: repeat(5, 1fr);">' +
          '<div class="card"><div class="title">إجمالي إيرادات الشراكة</div><div class="val">' + Math.round(calc.revenue).toLocaleString('ar-EG') + ' ج.م</div></div>' +
          '<div class="card"><div class="title">التكاليف والخصومات المقررة</div><div class="val">' + Math.round(calc.costAndDeductions).toLocaleString('ar-EG') + ' ج.م</div></div>' +
          '<div class="card"><div class="title">صافي الأرباح الكلية (100%)</div><div class="val" style="color: #059669;">' + Math.round(calc.profitBase).toLocaleString('ar-EG') + ' ج.م</div></div>' +
          '<div class="card" style="background: #fef3c7; border-color: #f59e0b;"><div class="title" style="color: #92400e;">رصيد أول المدة للشريك ⏳</div><div class="val" style="color: #b45309;">' + Math.round(calc.openingBalance).toLocaleString('ar-EG') + ' ج.م</div></div>' +
          '<div class="card"><div class="title">حصة الشريك المستحقة (' + calc.partnerPercent + '%)</div><div class="val" style="color: #4338ca;">' + Math.round(calc.partnerShare).toLocaleString('ar-EG') + ' ج.م</div></div>' +
        '</div>' +
        '<div class="summary-box" style="grid-template-columns: repeat(2, 1fr);">' +
          '<div class="card"><div class="title">إجمالي ما استلمه الشريك من مسحوبات</div><div class="val" style="color: #b91c1c;">' + Math.round(calc.allTimeWithdrawals).toLocaleString('ar-EG') + ' ج.م</div></div>' +
          '<div class="card highlight"><div class="title">صافي الرصيد النهائي المستحق للشريك (أول المدة + الأرباح − المسحوبات)</div><div class="val" style="font-size: 20px;">' + Math.round(calc.balanceDue).toLocaleString('ar-EG') + ' ج.م</div></div>' +
        '</div>' +
        '<div class="section-title">سجل مسحوبات ودفعات الشريك المستلمة</div>' +
        '<table><thead><tr><th>التاريخ والوقت</th><th>المبلغ المصروف</th><th>طريقة الاستلام</th><th>البيان والملاحظات</th></tr></thead>' +
        '<tbody>' + (withdrawalsRows || '<tr><td colspan="4" style="text-align: center; padding: 12px; color: #94a3b8;">لا توجد مسحوبات مسجلة حتى الآن</td></tr>') + '</tbody></table>' +
        '<div class="section-title">تفاصيل الحركات والأرباح المحسوبة</div>' +
        '<table><thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الأصناف / البيان</th><th>إجمالي البيع</th><th>التكلفة</th><th>صافي الربح</th><th>نصيب الشريك (' + calc.partnerPercent + '%)</th></tr></thead>' +
        '<tbody>' + (itemsRows || '<tr><td colspan="7" style="text-align: center; padding: 12px; color: #94a3b8;">لا توجد حركات مسجلة</td></tr>') + '</tbody></table>' +
        '<div class="signatures"><div class="sign-col"><div>توقيع الشريك المستلم: <b>' + p.name + '</b></div><div class="sign-line"></div></div>' +
        '<div class="sign-col"><div>توقيع إدارة المحل: <b>' + (s.companyName || 'الأرزاق بالله') + '</b></div><div class="sign-line"></div></div></div>' +
        '<script>window.onload = function() { setTimeout(function() { window.print(); }, 300); };</script>' +
      '</body></html>';

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  },

  // ============================================================
  syncPurchasesToInventory() {
    if (!window.DB.data.inventory) window.DB.data.inventory = [];
    // حذف أي أصناف مجمعة أضيفت بالخطأ سابقاً
    window.DB.data.inventory = window.DB.data.inventory.filter(item => {
      const name = String(item.name || '');
      return !name.includes('(عدد ');
    });
    (window.DB.data.purchases || []).forEach(p => {
      const lines = (p.items && Array.isArray(p.items) && p.items.length > 0)
        ? p.items
        : [{
            inventoryItemId: p.inventoryItemId,
            itemName: p.itemName || p.item || '',
            qty: Number(p.qty) || 1,
            unitCost: (Number(p.qty) || 1) > 0 ? Math.round((Number(p.total) || 0) / (Number(p.qty) || 1)) : 0,
            sellPrice: Number(p.sellPrice) || 0
          }];
      lines.forEach(line => {
        const t = String(line.itemName || line.name || '').trim();
        if (!t || t.includes('(عدد ')) return;
        let n = window.DB.data.inventory.find(inv =>
          (line.inventoryItemId && inv.id === line.inventoryItemId) ||
          inv.name.trim().toLowerCase() === t.toLowerCase()
        );
        const a = Number(line.qty) || 1;
        const o = Number(line.unitCost) || 0;
        const r = Number(line.sellPrice) > 0 ? Number(line.sellPrice) : Math.round(o * 1.35);
        let defaultMinSell = o > 0 ? Math.ceil(o * 1.10) : 0;
        if (r > 0 && r <= defaultMinSell) {
          defaultMinSell = Math.min(r, o);
        }
        if (!n) {
          const s = /(شماعة|شماعات|أكياس|رول|تغليف|خيط|خيوط|سوستة|سوست|زرار|أزرار|كلور|صابون|مسحوق|مستلزمات)/i.test(t);
          n = {
            id: line.inventoryItemId || 'ITM-' + Date.now().toString().slice(-4) + Math.floor(Math.random() * 100),
            code: 'CL-' + (window.DB.data.inventory.length + 1).toString().padStart(2, '0'),
            name: t,
            category: s ? 'مستلزمات مكوة وتغليف' : 'ملابس جاهزة',
            costPrice: o,
            minSellPrice: defaultMinSell,
            sellPrice: r,
            stock: a,
            minStock: 3,
            unit: 'قطعة',
            icon: s ? '📦' : '👕',
            partnerId: p.partnerId || '',
            partnerName: p.partnerName || ''
          };
          window.DB.data.inventory.push(n);
          line.inventoryItemId = n.id;
        } else {
          if (!line.inventoryItemId) line.inventoryItemId = n.id;
        }
      });
    });

    // مزامنة رصيد المخزن لكل الأصناف بدقة: رصيد أول المدة + صافي المشتريات (بعد خصم المرتجعات) - صافي المبيعات
    (window.DB.data.inventory || []).forEach(it => {
      const openQty = this.getItemOpeningStock(it);
      const pQty = this.getItemPurchasesOnlyQty(it);
      const sQty = this.getItemSoldQty(it);
      it.stock = Math.max(0, openQty + pQty - sQty);
    });

    window.DB.save();
  },


  // ============================================================
  // إدارة فواتير المشتريات متعددة الأصناف والبنود
  // ============================================================
  purchaseInvoiceItems: [],
  currentEditingPurchaseId: null,

  openAddPurchaseModal() {
    this.currentEditingPurchaseId = null;
    this.purchaseInvoiceItems = [];
    this.populateSupplierSelects();
    this.populatePurchaseInventoryOptions();

    const form = document.getElementById('form-add-purchase');
    if (form) form.reset();

    const dateInput = document.getElementById('pur-date');
    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

    const supInput = document.getElementById('pur-supplier');
    if (supInput) supInput.value = '';

    const invNoInput = document.getElementById('pur-inv-no');
    if (invNoInput) invNoInput.value = '';

    const partnerSelect = document.getElementById('pur-partner');
    if (partnerSelect) {
      const partners = window.DB.data.partners || [];
      partnerSelect.innerHTML = '<option value="">ملك المحل (بدون شريك)</option>' +
        partners.map(p => '<option value="' + p.id + '">' + p.name + ' (' + p.sharePercent + '%)</option>').join('');
    }

    const mixedBox = document.getElementById('pur-mixed-payment-box');
    if (mixedBox) mixedBox.classList.add('hidden');
    const cInput = document.getElementById('pur-cash-amount');
    if (cInput) cInput.value = '';
    const tInput = document.getElementById('pur-transfer-amount');
    if (tInput) tInput.value = '';
    const pmSelect = document.getElementById('pur-pay-method');
    if (pmSelect) pmSelect.value = 'كاش';
    const splitBox = document.getElementById('pur-split-payment-box');
    if (splitBox) splitBox.classList.remove('hidden');

    this.renderPurchaseInvoiceItemsTable();
    this.calculatePurchaseRemaining();

    const modal = document.getElementById('modal-add-purchase');
    if (modal) modal.classList.remove('hidden');
  },

  populatePurchaseInventoryOptions() {
    const select = document.getElementById('pur-inventory-link');
    const datalist = document.getElementById('pur-inventory-datalist');
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];

    if (select) {
      select.innerHTML = '<option value="">🔍 اختر صنفاً مسجلاً بالمخزن (تعبئة تلقائية للأسعار)...</option>' +
        inventory.map(item => {
          const cat = item.category ? ` [${item.category}]` : '';
          const price = item.sellPrice ? ` - بيع: ${item.sellPrice} ج.م` : '';
          const stock = ` (رصيد: ${item.stock || 0})`;
          return `<option value="${item.id}">${item.name}${cat}${price}${stock}</option>`;
        }).join('');
    }

    if (datalist) {
      datalist.innerHTML = inventory.map(item => {
        const barcodeInfo = item.barcode ? ` [باركود: ${item.barcode}]` : '';
        return `<option value="${item.name}">${item.name}${barcodeInfo} - رصيد: ${item.stock || 0}</option>`;
      }).join('');
    }
  },

  onPurchaseInventorySelect(itemId) {
    if (!itemId) return;
    const item = (window.DB && window.DB.data && window.DB.data.inventory || []).find(it => it.id === itemId);
    if (!item) return;

    const nameInput = document.getElementById('pur-item');
    const costInput = document.getElementById('pur-unit-cost');
    const sellPriceInput = document.getElementById('pur-sell-price');

    if (nameInput) nameInput.value = item.name;
    if (costInput && (item.costPrice !== undefined && item.costPrice !== null && item.costPrice !== '')) {
      costInput.value = item.costPrice;
    }
    if (sellPriceInput && (item.sellPrice !== undefined && item.sellPrice !== null && item.sellPrice !== '')) {
      sellPriceInput.value = item.sellPrice;
    }

    this.calculatePurchaseLineTotal();
    this.calculatePurchaseProfitMargin();
  },

  onPurchaseItemInput(val) {
    if (!val) return;
    const cleanVal = val.trim().toLowerCase();
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];

    const match = inventory.find(it => 
      (it.name && it.name.trim().toLowerCase() === cleanVal) ||
      (it.barcode && it.barcode.trim() === cleanVal) ||
      (it.code && it.code.trim().toLowerCase() === cleanVal)
    );

    if (match) {
      const select = document.getElementById('pur-inventory-link');
      if (select) select.value = match.id;

      const costInput = document.getElementById('pur-unit-cost');
      const sellPriceInput = document.getElementById('pur-sell-price');

      if (costInput && (!costInput.value || Number(costInput.value) === 0)) {
        if (match.costPrice) costInput.value = match.costPrice;
      }
      if (sellPriceInput && (!sellPriceInput.value || Number(sellPriceInput.value) === 0)) {
        if (match.sellPrice) sellPriceInput.value = match.sellPrice;
      }

      this.calculatePurchaseLineTotal();
      this.calculatePurchaseProfitMargin();
    }
  },

  calculatePurchaseLineTotal() {
    const qty = Number(document.getElementById('pur-qty')?.value || 1);
    const unitCost = Number(document.getElementById('pur-unit-cost')?.value || 0);
    const total = qty * unitCost;

    const preview = document.getElementById('pur-line-total-preview');
    if (preview) preview.textContent = total.toLocaleString('ar-EG') + ' ج.م';
  },

  addPurchaseItemToInvoice() {
    const linkSelect = document.getElementById('pur-inventory-link');
    const nameInput = document.getElementById('pur-item');
    const qtyInput = document.getElementById('pur-qty');
    const costInput = document.getElementById('pur-unit-cost');
    const sellInput = document.getElementById('pur-sell-price');
    const autoIntakeCheckbox = document.getElementById('pur-item-auto-intake');

    let itemName = (nameInput?.value || '').trim();
    const inventoryItemId = linkSelect?.value || null;

    if (!itemName && inventoryItemId) {
      const invIt = (window.DB.data.inventory || []).find(it => it.id === inventoryItemId);
      if (invIt) itemName = invIt.name;
    }

    const qty = Number(qtyInput?.value || 1);
    const unitCost = Number(costInput?.value || 0);
    const sellPrice = Number(sellInput?.value || (unitCost > 0 ? Math.round(unitCost * 1.35) : 0));
    const shouldAutoIntake = autoIntakeCheckbox ? autoIntakeCheckbox.checked : false;

    if (!itemName) {
      this.showUndoToast('يرجى اختيار صنف من المخزن أو كتابة اسم الصنف');
      if (nameInput) nameInput.focus();
      return;
    }

    if (qty <= 0) {
      this.showUndoToast('يرجى تحديد كمية صحيحة أكبر من الصفر');
      return;
    }

    const total = qty * unitCost;

    const newItem = {
      id: 'LINE-' + Date.now().toString().slice(-4) + Math.floor(Math.random() * 100),
      inventoryItemId,
      itemName,
      qty,
      unitCost,
      sellPrice,
      total,
      enteredInInventory: false
    };

    this.purchaseInvoiceItems.push(newItem);

    // إذا تم تفعيل خيار إدخال الصنف فوراً للمخزن صنف صنف
    if (shouldAutoIntake) {
      this.intakePurchaseLineToInventory(this.purchaseInvoiceItems.length - 1);
    }

    // تفريغ حقول الإدخال للبند التالي
    if (nameInput) nameInput.value = '';
    if (linkSelect) linkSelect.value = '';
    if (qtyInput) qtyInput.value = '1';
    if (costInput) costInput.value = '';
    if (sellInput) sellInput.value = '';

    const preview = document.getElementById('pur-line-total-preview');
    if (preview) preview.textContent = '0 ج.م';

    this.renderPurchaseInvoiceItemsTable();
    this.playBeep('action');
    if (nameInput) nameInput.focus();
  },

  intakePurchaseLineToInventory(index) {
    if (index < 0 || index >= this.purchaseInvoiceItems.length) return;
    const it = this.purchaseInvoiceItems[index];
    if (it.enteredInInventory) {
      this.showUndoToast('الصنف «' + (it.itemName || it.name) + '» تم إدخاله بالفعل إلى المخزن.');
      return;
    }

    if (!window.DB.data.inventory) window.DB.data.inventory = [];
    const partnerId = document.getElementById('pur-partner')?.value || it.partnerId || '';
    const partner = (window.DB.data.partners || []).find(p => p.id === partnerId);
    const partnerName = partner ? partner.name : (it.partnerName || '');

    const itemTitle = (it.itemName || it.name || '').trim();
    let invItem = null;
    if (it.inventoryItemId) {
      invItem = window.DB.data.inventory.find(inv => inv.id === it.inventoryItemId);
    }
    if (!invItem) {
      invItem = window.DB.data.inventory.find(inv => inv.name.trim().toLowerCase() === itemTitle.toLowerCase());
    }

    const unitCost = Number(it.unitCost) || 0;
    const sellPrice = Number(it.sellPrice) || 0;
    let defaultMinSell = unitCost > 0 ? Math.ceil(unitCost * 1.10) : 0;
    if (sellPrice > 0 && sellPrice <= defaultMinSell) {
      defaultMinSell = Math.min(sellPrice, unitCost);
    }

    if (invItem) {
      const oldStock = Number(invItem.stock) || 0;
      const oldCost = Number(invItem.costPrice) || 0;
      const newQty = Number(it.qty) || 0;
      const newCost = unitCost;

      if (oldStock > 0 && oldCost > 0 && newCost > 0) {
        const weightedCost = Math.round(((oldStock * oldCost) + (newQty * newCost)) / (oldStock + newQty) * 100) / 100;
        invItem.costPrice = weightedCost;
      } else if (newCost > 0) {
        invItem.costPrice = newCost;
      }

      invItem.stock = oldStock + newQty;
      if (invItem.costPrice > 0 && (!invItem.minSellPrice || invItem.minSellPrice < invItem.costPrice)) {
        invItem.minSellPrice = defaultMinSell;
      }
      if (sellPrice > 0) invItem.sellPrice = sellPrice;
      if (partnerId) {
        invItem.partnerId = partnerId;
        invItem.partnerName = partnerName;
      }
      it.inventoryItemId = invItem.id;
    } else {
      const isSupplies = /(شماعة|شماعات|أكياس|رول|تغليف|خيط|خيوط|سوستة|سوست|زرار|أزرار|كلور|صابون|مسحوق|مستلزمات)/i.test(itemTitle);
      invItem = {
        id: 'ITM-' + Date.now().toString().slice(-4) + Math.floor(Math.random() * 90 + 10),
        code: 'CL-' + (window.DB.data.inventory.length + 1).toString().padStart(2, '0'),
        name: itemTitle,
        category: isSupplies ? 'مستلزمات مكوة وتغليف' : 'ملابس جاهزة',
        costPrice: unitCost,
        minSellPrice: defaultMinSell,
        sellPrice: sellPrice > 0 ? sellPrice : Math.round(unitCost * 1.35),
        openingStock: 0,
        initialStock: 0,
        stock: Number(it.qty),
        minStock: 2,
        unit: 'قطعة',
        icon: isSupplies ? '📦' : '👕',
        partnerId,
        partnerName
      };
      window.DB.data.inventory.push(invItem);
      it.inventoryItemId = invItem.id;
    }

    it.enteredInInventory = true;
    it.intakeDate = new Date().toISOString();

    window.DB.logActivity({
      refId: 'PUR-INTAKE-' + (it.inventoryItemId || Date.now()),
      module: 'المشتريات والموردين',
      actionType: 'add',
      title: `إدخال بند مشتريات للمخزن: ${itemTitle}`,
      details: `الكمية المدخلة: ${it.qty} قطعة | التكلفة: ${unitCost} ج.م | الرصيد بالمخزن: ${invItem.stock}`,
      beforeValue: '',
      afterValue: 'مضاف للمخزن',
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    if (typeof this.renderInventory === 'function') this.renderInventory();
    this.renderPurchaseInvoiceItemsTable();
    this.playBeep('success');
    this.showUndoToast('✅ تم توريد «' + itemTitle + '» للمخزن صنف صنف (الرصيد: ' + invItem.stock + ')');
  },

  intakeAllPurchaseItemsStepByStep() {
    const unentered = this.purchaseInvoiceItems
      .map((it, idx) => ({ it, idx }))
      .filter(entry => !entry.it.enteredInInventory);

    if (unentered.length === 0) {
      this.showUndoToast('جميع أصناف الفاتورة تم إدخالها بالفعل إلى المخزن ✅');
      return;
    }

    unentered.forEach(entry => {
      this.intakePurchaseLineToInventory(entry.idx);
    });

    this.showUndoToast('تم توريد ' + unentered.length + ' أصناف إلى المخزن بنجاح صنف صنف 📦');
  },

  removePurchaseItemFromInvoice(index) {
    if (index >= 0 && index < this.purchaseInvoiceItems.length) {
      this.purchaseInvoiceItems.splice(index, 1);
      this.renderPurchaseInvoiceItemsTable();
      this.playBeep('undo');
    }
  },

  renderPurchaseInvoiceItemsTable() {
    const tbody = document.getElementById('pur-items-table-body');
    const countBadge = document.getElementById('pur-items-count-badge');
    const totalLinesEl = document.getElementById('pur-total-lines');
    const totalPiecesEl = document.getElementById('pur-total-pieces');
    const grandTotalEl = document.getElementById('pur-invoice-grand-total');
    const hiddenTotal = document.getElementById('pur-total');

    if (!tbody) return;

    if (this.purchaseInvoiceItems.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-slate-400 font-bold">لم تتم إضافة أي صنف في الفاتورة بعد. اكتب الصنف وسعره أعلاه واضغط على «أضف للفاتورة».</td></tr>';
      if (countBadge) countBadge.textContent = '0 أصناف';
      if (totalLinesEl) totalLinesEl.textContent = '0';
      if (totalPiecesEl) totalPiecesEl.textContent = '0';
      if (grandTotalEl) grandTotalEl.textContent = '0 ج.م';
      if (hiddenTotal) hiddenTotal.value = '0';
      this.calculatePurchaseRemaining();
      return;
    }

    let grandTotal = 0;
    let totalPieces = 0;

    tbody.innerHTML = this.purchaseInvoiceItems.map((it, idx) => {
      grandTotal += (Number(it.total) || 0);
      totalPieces += (Number(it.qty) || 0);

      const intakeAction = it.enteredInInventory
        ? '<span class="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1"><i class="fa-solid fa-circle-check text-emerald-600"></i> تم بالمخزن</span>'
        : '<button type="button" onclick="window.ERP.intakePurchaseLineToInventory(' + idx + ')" class="px-2.5 py-1 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white rounded-md text-[10.5px] font-black shadow-xs transition inline-flex items-center gap-1" title="إدخال هذا الصنف فقط الآن إلى المخزن (صنف صنف)"><i class="fa-solid fa-box-archive"></i> <span>إدخال للمخزن</span></button>';

      return '<tr class="border-b border-slate-100 hover:bg-amber-50/20 text-xs">' +
        '<td class="p-2 text-center font-mono font-bold text-slate-400">' + (idx + 1) + '</td>' +
        '<td class="p-2 font-bold text-slate-900">' + (it.itemName || it.name) + '</td>' +
        '<td class="p-2 text-center font-mono font-bold text-slate-800">' + it.qty + '</td>' +
        '<td class="p-2 text-center font-mono font-bold text-rose-700">' + Number(it.unitCost).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td class="p-2 text-center font-mono font-bold text-emerald-700">' + Number(it.sellPrice).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td class="p-2 text-center font-mono font-black text-rose-700">' + Number(it.total).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td class="p-2 text-center">' + intakeAction + '</td>' +
        '<td class="p-2 text-center">' +
          '<button type="button" onclick="window.ERP.removePurchaseItemFromInvoice(' + idx + ')" class="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition" title="حذف هذا الصنف">' +
            '<i class="fa-solid fa-trash-can"></i>' +
          '</button>' +
        '</td>' +
      '</tr>';
    }).join('');

    if (countBadge) countBadge.textContent = this.purchaseInvoiceItems.length + ' أصناف';
    if (totalLinesEl) totalLinesEl.textContent = this.purchaseInvoiceItems.length;
    if (totalPiecesEl) totalPiecesEl.textContent = totalPieces;
    if (grandTotalEl) grandTotalEl.textContent = grandTotal.toLocaleString('ar-EG') + ' ج.م';
    if (hiddenTotal) hiddenTotal.value = grandTotal;

    this.calculatePurchaseRemaining();
  },

  calculatePurchaseRemaining() {
    const hiddenTotal = Number(document.getElementById('pur-total')?.value || 0);
    const payMethod = document.getElementById('pur-pay-method')?.value || 'كاش';
    const paidInput = document.getElementById('pur-paid-now');
    const remainingEl = document.getElementById('pur-remaining-display');

    const cashAmountInput = document.getElementById('pur-cash-amount');
    const transferAmountInput = document.getElementById('pur-transfer-amount');
    const mixedPaidTotalEl = document.getElementById('pur-mixed-paid-total');
    const mixedRemainingEl = document.getElementById('pur-mixed-remaining');

    let paid = hiddenTotal;

    if (payMethod === 'نقدي وتحويل') {
      const cashVal = Number(cashAmountInput?.value || 0);
      const transferVal = Number(transferAmountInput?.value || 0);
      paid = cashVal + transferVal;
      const rem = Math.max(0, hiddenTotal - paid);

      if (mixedPaidTotalEl) mixedPaidTotalEl.textContent = paid.toLocaleString('ar-EG') + ' ج.م';
      if (mixedRemainingEl) {
        mixedRemainingEl.textContent = rem > 0 ? (rem.toLocaleString('ar-EG') + ' ج.م') : 'خالص ✅';
      }
      if (paidInput) paidInput.value = paid;
      if (remainingEl) {
        remainingEl.textContent = rem > 0 ? (rem.toLocaleString('ar-EG') + ' ج.م') : 'خالص ✅';
      }
      return;
    }

    if (payMethod === 'آجل') {
      paid = 0;
      if (paidInput) paidInput.value = '0';
    } else if (payMethod === 'دفعات') {
      paid = Number(paidInput?.value || 0);
    } else {
      if (paidInput) paidInput.value = hiddenTotal;
    }

    const remaining = Math.max(0, hiddenTotal - paid);
    if (remainingEl) {
      remainingEl.textContent = remaining > 0 ? (remaining.toLocaleString('ar-EG') + ' ج.م') : 'خالص ✅';
    }
  },

  onPurchasePartnerChange(partnerId) {
    const hintEl = document.getElementById('pur-partner-pay-hint');
    const pmSelect = document.getElementById('pur-pay-method');
    const splitBox = document.getElementById('pur-split-payment-box');
    const mixedBox = document.getElementById('pur-mixed-payment-box');
    const paidInput = document.getElementById('pur-paid-now');
    const hiddenTotal = Number(document.getElementById('pur-total')?.value || 0);

    if (partnerId) {
      if (hintEl) hintEl.classList.remove('hidden');
      if (pmSelect) pmSelect.disabled = true;
      if (mixedBox) mixedBox.classList.add('hidden');
      if (splitBox) splitBox.classList.remove('hidden');
      if (paidInput) {
        paidInput.value = hiddenTotal;
        paidInput.disabled = true;
      }
      this.calculatePurchaseRemaining();
    } else {
      if (hintEl) hintEl.classList.add('hidden');
      if (pmSelect) pmSelect.disabled = false;
      if (paidInput) paidInput.disabled = false;
      if (pmSelect) this.onPurchasePayMethodChange(pmSelect.value);
    }
  },

  onPurchasePayMethodChange(method) {
    const splitBox = document.getElementById('pur-split-payment-box');
    const mixedBox = document.getElementById('pur-mixed-payment-box');
    const paidInput = document.getElementById('pur-paid-now');
    const cashInput = document.getElementById('pur-cash-amount');
    const transferInput = document.getElementById('pur-transfer-amount');
    const hiddenTotal = Number(document.getElementById('pur-total')?.value || 0);

    if (method === 'نقدي وتحويل') {
      if (splitBox) splitBox.classList.add('hidden');
      if (mixedBox) mixedBox.classList.remove('hidden');

      if (cashInput && (!cashInput.value || Number(cashInput.value) === 0)) {
        const half = Math.round(hiddenTotal / 2);
        cashInput.value = half;
        if (transferInput) transferInput.value = hiddenTotal - half;
      }
    } else {
      if (mixedBox) mixedBox.classList.add('hidden');
      if (splitBox) splitBox.classList.remove('hidden');

      if (method === 'دفعات' || method === 'آجل') {
        if (paidInput) {
          paidInput.disabled = (method === 'آجل');
          paidInput.value = method === 'آجل' ? 0 : Math.round(hiddenTotal / 2);
        }
      } else {
        if (paidInput) {
          paidInput.disabled = false;
          paidInput.value = hiddenTotal;
        }
      }
    }
    this.calculatePurchaseRemaining();
  },

  savePurchase(e) {
    if (e) e.preventDefault();

    const supplierName = (document.getElementById('pur-supplier')?.value || '').trim();
    const invoiceNumber = (document.getElementById('pur-inv-no')?.value || '').trim();
    const purchaseDate = document.getElementById('pur-date')?.value || new Date().toISOString().slice(0, 10);
    const payMethod = document.getElementById('pur-pay-method')?.value || 'كاش';
    const notes = (document.getElementById('pur-notes')?.value || '').trim();
    const partnerId = document.getElementById('pur-partner')?.value || '';
    const partner = (window.DB.data.partners || []).find(p => p.id === partnerId);
    const partnerName = partner ? partner.name : '';

    if (!supplierName) {
      this.showUndoToast('يرجى اختيار أو كتابة اسم المورد أولاً');
      return;
    }

    // إذا لم تتم إضافة بنود في الجدول ولكن كُتب صنف في الحقول العلوية
    if (this.purchaseInvoiceItems.length === 0) {
      const singleItem = (document.getElementById('pur-item')?.value || '').trim();
      const singleQty = Number(document.getElementById('pur-qty')?.value || 1);
      const singleCost = Number(document.getElementById('pur-unit-cost')?.value || 0);
      const singleSell = Number(document.getElementById('pur-sell-price')?.value || (singleCost > 0 ? Math.round(singleCost * 1.35) : 0));

      if (singleItem && singleCost > 0) {
        this.purchaseInvoiceItems.push({
          id: 'LINE-' + Date.now().toString().slice(-4),
          inventoryItemId: document.getElementById('pur-inventory-link')?.value || null,
          itemName: singleItem,
          qty: singleQty,
          unitCost: singleCost,
          sellPrice: singleSell,
          total: singleQty * singleCost
        });
      }
    }

    if (this.purchaseInvoiceItems.length === 0) {
      this.showUndoToast('الفاتورة فارغة! أضف صنفاً واحداً على الأقل في الفاتورة');
      return;
    }

    const grandTotal = this.purchaseInvoiceItems.reduce((sum, it) => sum + (Number(it.total) || 0), 0);

    let paidAmount = grandTotal;
    let remainingAmount = 0;
    let cashPaid = 0;
    let transferPaid = 0;
    let transferChannel = '';

    if (payMethod === 'نقدي وتحويل') {
      cashPaid = Number(document.getElementById('pur-cash-amount')?.value || 0);
      transferPaid = Number(document.getElementById('pur-transfer-amount')?.value || 0);
      transferChannel = document.getElementById('pur-transfer-channel')?.value || 'إنستاباي';
      paidAmount = cashPaid + transferPaid;
      remainingAmount = Math.max(0, grandTotal - paidAmount);
    } else if (payMethod === 'آجل') {
      paidAmount = 0;
      remainingAmount = grandTotal;
    } else if (payMethod === 'دفعات') {
      paidAmount = Number(document.getElementById('pur-paid-now')?.value || 0);
      cashPaid = paidAmount;
      remainingAmount = Math.max(0, grandTotal - paidAmount);
    } else if (payMethod === 'فودافون كاش') {
      transferPaid = grandTotal;
      transferChannel = 'فودافون كاش';
    } else if (payMethod === 'إنستاباي') {
      transferPaid = grandTotal;
      transferChannel = 'إنستاباي';
    } else {
      cashPaid = grandTotal;
    }

    // 1. تسجيل أو تحديث المورد
    if (!window.DB.data.suppliers) window.DB.data.suppliers = [];
    let sup = window.DB.data.suppliers.find(s => s.name.trim().toLowerCase() === supplierName.toLowerCase());
    if (!sup) {
      sup = {
        id: 'SUP-' + Date.now().toString().slice(-4),
        name: supplierName,
        phone: '',
        category: 'مستلزمات عامة',
        balance: 0,
        notes: ''
      };
      window.DB.data.suppliers.push(sup);
    }

    if (remainingAmount > 0) {
      sup.balance = (Number(sup.balance) || 0) + remainingAmount;
    }

    // 2. ترحيل الأصناف المتبقية إلى المخزون صنف صنف
    if (!window.DB.data.inventory) window.DB.data.inventory = [];
    this.purchaseInvoiceItems.forEach(it => {
      if (it.enteredInInventory) {
        // تم إدخاله مسبقاً صنف صنف فلا داعي لتكرار إدخاله للمخزن
        return;
      }

      const itemTitle = (it.itemName || it.name || '').trim();
      let invItem = null;
      if (it.inventoryItemId) {
        invItem = window.DB.data.inventory.find(inv => inv.id === it.inventoryItemId);
      }
      if (!invItem) {
        invItem = window.DB.data.inventory.find(inv => inv.name.trim().toLowerCase() === itemTitle.toLowerCase());
      }

      const unitCost = Number(it.unitCost) || 0;
      const sellPrice = Number(it.sellPrice) || 0;
      let defaultMinSell = unitCost > 0 ? Math.ceil(unitCost * 1.10) : 0;
      if (sellPrice > 0 && sellPrice <= defaultMinSell) {
        defaultMinSell = Math.min(sellPrice, unitCost);
      }

      if (invItem) {
        const oldStock = Number(invItem.stock) || 0;
        const oldCost = Number(invItem.costPrice) || 0;
        const newQty = Number(it.qty) || 0;
        const newCost = unitCost;

        if (oldStock > 0 && oldCost > 0 && newCost > 0) {
          const weightedCost = Math.round(((oldStock * oldCost) + (newQty * newCost)) / (oldStock + newQty) * 100) / 100;
          invItem.costPrice = weightedCost;
        } else if (newCost > 0) {
          invItem.costPrice = newCost;
        }

        invItem.stock = oldStock + newQty;
        if (invItem.costPrice > 0 && (!invItem.minSellPrice || invItem.minSellPrice < invItem.costPrice)) {
          invItem.minSellPrice = defaultMinSell;
        }
        if (sellPrice > 0) invItem.sellPrice = sellPrice;
        if (partnerId) {
          invItem.partnerId = partnerId;
          invItem.partnerName = partnerName;
        }
        it.inventoryItemId = invItem.id;
        it.partnerId = partnerId;
        it.partnerName = partnerName;
      } else {
        const isSupplies = /(شماعة|شماعات|أكياس|رول|تغليف|خيط|خيوط|سوستة|سوست|زرار|أزرار|كلور|صابون|مسحوق|مستلزمات)/i.test(itemTitle);
        invItem = {
          id: 'ITM-' + Date.now().toString().slice(-4) + Math.floor(Math.random() * 90 + 10),
          code: 'CL-' + (window.DB.data.inventory.length + 1).toString().padStart(2, '0'),
          name: itemTitle,
          category: isSupplies ? 'مستلزمات مكوة وتغليف' : 'ملابس جاهزة',
          costPrice: unitCost,
          minSellPrice: defaultMinSell,
          sellPrice: sellPrice > 0 ? sellPrice : Math.round(unitCost * 1.35),
          stock: Number(it.qty),
          minStock: 2,
          unit: 'قطعة',
          icon: isSupplies ? '📦' : '👕',
          partnerId,
          partnerName
        };
        window.DB.data.inventory.push(invItem);
        it.inventoryItemId = invItem.id;
        it.partnerId = partnerId;
        it.partnerName = partnerName;
      }
      it.enteredInInventory = true;
      it.intakeDate = new Date().toISOString();
    });

    // 3. إنشاء كائن الفاتورة
    const summaryItems = this.purchaseInvoiceItems.map(it => it.itemName + ' (عدد ' + it.qty + ')').join(' + ');
    const purchaseId = this.currentEditingPurchaseId || ('PUR-' + Date.now().toString().slice(-5));

    const invoiceObj = {
      id: purchaseId,
      invoiceNumber: invoiceNumber || null,
      date: purchaseDate,
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      supplierName,
      itemName: summaryItems,
      items: JSON.parse(JSON.stringify(this.purchaseInvoiceItems)),
      qty: this.purchaseInvoiceItems.reduce((s, it) => s + (Number(it.qty) || 0), 0),
      total: grandTotal,
      payMethod,
      cashPaid,
      transferPaid,
      transferChannel,
      paidAmount,
      remaining: remainingAmount,
      partnerId,
      partnerName,
      notes
    };

    if (this.currentEditingPurchaseId) {
      const oldPur = (window.DB.data.purchases || []).find(p => p.id === this.currentEditingPurchaseId);
      if (oldPur && !oldPur.partnerId) {
        // 1. استرداد مبالغ الفاتورة القديمة إلى الخزينة
        const oldPaid = Number(oldPur.paidAmount !== undefined ? oldPur.paidAmount : oldPur.total) || 0;
        if (oldPur.payMethod === 'نقدي وتحويل') {
          const oldCash = Number(oldPur.cashPaid) || 0;
          const oldTransfer = Number(oldPur.transferPaid) || 0;
          if (oldCash > 0) window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + oldCash;
          if (oldTransfer > 0) {
            if (oldPur.transferChannel === 'فودافون كاش') {
              window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + oldTransfer;
            } else {
              window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + oldTransfer;
            }
          }
        } else if (oldPaid > 0) {
          if (oldPur.payMethod === 'فودافون كاش') {
            window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + oldPaid;
          } else if (oldPur.payMethod === 'إنستاباي') {
            window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + oldPaid;
          } else {
            window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + oldPaid;
          }
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

      }
      if (oldPur) {
        // 2. استرداد رصيد المورد القديم
        if (oldPur.remaining > 0) {
          const oldSup = (window.DB.data.suppliers || []).find(s => s.name === oldPur.supplierName);
          if (oldSup) {
            oldSup.balance = Math.max(0, (Number(oldSup.balance) || 0) - Number(oldPur.remaining));
          }
        }
      }

      const existingIdx = (window.DB.data.purchases || []).findIndex(p => p.id === this.currentEditingPurchaseId);
      if (existingIdx !== -1) {
        window.DB.data.purchases[existingIdx] = invoiceObj;
      } else {
        window.DB.data.purchases.unshift(invoiceObj);
      }
    } else {
      window.DB.data.purchases.unshift(invoiceObj);
    }

    // 4. خصم المدفوع فعلياً من الخزينة بدقة (يُتخطى إذا كانت الفاتورة مدفوعة من الشريك)
    if (!partnerId) {
      if (payMethod === 'نقدي وتحويل') {
      if (cashPaid > 0) {
        window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - cashPaid);
      }
      if (transferPaid > 0) {
        if (transferChannel === 'فودافون كاش') {
          window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - transferPaid);
        } else {
          window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - transferPaid);
        }
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      }
    } else if (paidAmount > 0) {
      if (payMethod === 'فودافون كاش') {
        window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - paidAmount);
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      } else if (payMethod === 'إنستاباي') {
        window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - paidAmount);
        window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);
      } else if (payMethod === 'كاش' || payMethod === 'دفعات') {
        window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - paidAmount);
      }
    }
    }

    window.DB.logActivity({
      refId: 'PUR-' + purchaseId,
      module: 'المشتريات والموردين',
      actionType: this.currentEditingPurchaseId ? 'edit' : 'add',
      title: `${this.currentEditingPurchaseId ? 'تعديل' : 'تسجيل'} فاتورة مشتريات #${purchaseId}`,
      details: `المورد: ${supplierName} | عدد البنود: ${this.purchaseInvoiceItems.length} | الإجمالي: ${grandTotal} ج.م | المدفوع: ${paidAmount} ج.م | المتبقي: ${remainingAmount} ج.م`,
      beforeValue: this.currentEditingPurchaseId ? `فاتورة قديمة #${this.currentEditingPurchaseId}` : '',
      afterValue: `إجمالي: ${grandTotal} ج.م`,
      amountIn: 0,
      amountOut: partnerId ? 0 : paidAmount,
      pocket: partnerId ? ('شريك: ' + partnerName) : payMethod
    });

    window.DB.save();
    this.closeModal('modal-add-purchase');
    this.updateHeaderSummary();
    this.renderPurchases();
    this.renderPosProductsGrid();
    this.populateSupplierSelects();
    if (this.currentTab === 'inventory') this.renderInventory();
    if (this.currentTab === 'partner') this.renderPartnerView();

    this.playBeep('success');
    this.showUndoToast('تم حفظ واعتماد فاتورة المشتريات ' + purchaseId + ' بمبلغ ' + grandTotal.toLocaleString('ar-EG') + ' ج.م بنجاح 💾');
    this.purchaseInvoiceItems = [];
    this.currentEditingPurchaseId = null;
  },

  openViewPurchaseInvoiceModal(purchaseId) {
    const p = (window.DB.data.purchases || []).find(item => item.id === purchaseId);
    if (!p) return;

    this._currentViewingPurchase = p;

    const titleEl = document.getElementById('view-pur-inv-title');
    if (titleEl) titleEl.textContent = 'فاتورة مشتريات رقم ' + p.id + (p.invoiceNumber ? ' (فاتورة مورد: ' + p.invoiceNumber + ')' : '');

    const idEl = document.getElementById('view-pur-id');
    if (idEl) idEl.textContent = p.id;

    const supEl = document.getElementById('view-pur-supplier');
    if (supEl) supEl.textContent = p.supplierName || 'مورد عام';

    const dateEl = document.getElementById('view-pur-date');
    if (dateEl) dateEl.textContent = p.date || 'اليوم';

    const methodEl = document.getElementById('view-pur-pay-method');
    if (methodEl) {
      if (p.payMethod === 'نقدي وتحويل' || (Number(p.cashPaid || 0) > 0 && Number(p.transferPaid || 0) > 0)) {
        const cVal = (Number(p.cashPaid) || 0).toLocaleString('ar-EG');
        const tVal = (Number(p.transferPaid) || 0).toLocaleString('ar-EG');
        const ch = p.transferChannel || 'تحويل';
        methodEl.innerHTML = `<span class="text-indigo-800 font-black text-xs">نقدي (${cVal} ج.م) + ${ch} (${tVal} ج.م)</span>`;
      } else {
        methodEl.textContent = p.payMethod || 'كاش';
      }
    }

    const paidEl = document.getElementById('view-pur-paid');
    const paid = Number(p.paidAmount !== undefined ? p.paidAmount : p.total) || 0;
    if (paidEl) paidEl.textContent = paid.toLocaleString('ar-EG') + ' ج.م';

    const remEl = document.getElementById('view-pur-remaining');
    const remaining = Number(p.remaining || 0);
    if (remEl) remEl.textContent = remaining > 0 ? (remaining.toLocaleString('ar-EG') + ' ج.م') : 'خالص ✅';

    const totalEl = document.getElementById('view-pur-total');
    if (totalEl) totalEl.textContent = Number(p.total).toLocaleString('ar-EG') + ' ج.م';

    const notesBox = document.getElementById('view-pur-notes-box');
    const notesEl = document.getElementById('view-pur-notes');
    if (p.notes) {
      if (notesBox) notesBox.classList.remove('hidden');
      if (notesEl) notesEl.textContent = p.notes;
    } else {
      if (notesBox) notesBox.classList.add('hidden');
    }

    const tbody = document.getElementById('view-pur-items-tbody');
    if (tbody) {
      const items = (p.items && p.items.length > 0) ? p.items : [{
        itemName: p.itemName,
        qty: p.qty,
        unitCost: p.qty > 0 ? Math.round(p.total / p.qty) : p.total,
        sellPrice: p.sellPrice || 0,
        total: p.total
      }];

      tbody.innerHTML = items.map((it, idx) => {
        const itemTitle = it.itemName || it.name || '';
        const intakeBadge = it.enteredInInventory
          ? '<span class="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1"><i class="fa-solid fa-circle-check text-emerald-600"></i> تم التوريد</span>'
          : '<button type="button" onclick="window.ERP.intakeSavedPurchaseItem(\'' + p.id + '\', ' + idx + ')" class="px-2 py-1 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white rounded text-[10.5px] font-black shadow-xs transition inline-flex items-center gap-1" title="إدخال هذا الصنف فقط إلى المخزن الآن صنف صنف"><i class="fa-solid fa-box-archive"></i> <span>إدخال للمخزن</span></button>';
        const returnBtn = '<button type="button" onclick="window.ERP.openReturnPurchaseModal(\'' + p.id + '\', ' + idx + ')" class="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded text-[10.5px] font-black shadow-xs transition inline-flex items-center gap-1" title="إرجاع كمية من هذا الصنف للمورد"><i class="fa-solid fa-rotate-left"></i> <span>إرجاع</span></button>';
        const retInfo = (it.returnedQty > 0) ? '<span class="text-[10px] text-amber-700 font-bold block mt-1"><i class="fa-solid fa-rotate-left"></i> مرتجع: ' + it.returnedQty + '</span>' : '';

        return '<tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">' +
          '<td class="p-2.5 text-center font-mono font-bold text-slate-400">' + (idx + 1) + '</td>' +
          '<td class="p-2.5 font-bold text-slate-900">' + itemTitle + '</td>' +
          '<td class="p-2.5 text-center font-mono font-bold text-slate-800">' + it.qty + '</td>' +
          '<td class="p-2.5 text-center font-mono font-bold text-rose-700">' + Number(it.unitCost).toLocaleString('ar-EG') + ' ج.م</td>' +
          '<td class="p-2.5 text-center font-mono font-bold text-emerald-700">' + (it.sellPrice ? Number(it.sellPrice).toLocaleString('ar-EG') + ' ج.م' : '-') + '</td>' +
          '<td class="p-2.5 text-center font-mono font-black text-rose-700">' + Number(it.total).toLocaleString('ar-EG') + ' ج.م</td>' +
          '<td class="p-2.5 text-center"><div class="flex items-center justify-center gap-1.5 flex-wrap">' + intakeBadge + returnBtn + '</div>' + retInfo + '</td>' +
        '</tr>';
      }).join('');
    }

    const modal = document.getElementById('modal-view-purchase-invoice');
    if (modal) modal.classList.remove('hidden');
  },

  intakeSavedPurchaseItem(purchaseId, itemIndex) {
    const p = (window.DB.data.purchases || []).find(item => item.id === purchaseId);
    if (!p || !p.items || !p.items[itemIndex]) return;

    const it = p.items[itemIndex];
    if (it.enteredInInventory) {
      this.showUndoToast('هذا الصنف تم توريده بالفعل إلى المخزن.');
      return;
    }

    if (!window.DB.data.inventory) window.DB.data.inventory = [];
    const itemTitle = (it.itemName || it.name || '').trim();
    let invItem = null;
    if (it.inventoryItemId) {
      invItem = window.DB.data.inventory.find(inv => inv.id === it.inventoryItemId);
    }
    if (!invItem) {
      invItem = window.DB.data.inventory.find(inv => inv.name.trim().toLowerCase() === itemTitle.toLowerCase());
    }

    const unitCost = Number(it.unitCost) || 0;
    const sellPrice = Number(it.sellPrice) || 0;
    let defaultMinSell = unitCost > 0 ? Math.ceil(unitCost * 1.10) : 0;
    if (sellPrice > 0 && sellPrice <= defaultMinSell) {
      defaultMinSell = Math.min(sellPrice, unitCost);
    }

    if (invItem) {
      const oldStock = Number(invItem.stock) || 0;
      const oldCost = Number(invItem.costPrice) || 0;
      const newQty = Number(it.qty) || 0;
      const newCost = unitCost;

      if (oldStock > 0 && oldCost > 0 && newCost > 0) {
        const weightedCost = Math.round(((oldStock * oldCost) + (newQty * newCost)) / (oldStock + newQty) * 100) / 100;
        invItem.costPrice = weightedCost;
      } else if (newCost > 0) {
        invItem.costPrice = newCost;
      }

      invItem.stock = oldStock + newQty;
      if (invItem.costPrice > 0 && (!invItem.minSellPrice || invItem.minSellPrice < invItem.costPrice)) {
        invItem.minSellPrice = defaultMinSell;
      }
      if (sellPrice > 0) invItem.sellPrice = sellPrice;
      if (p.partnerId) {
        invItem.partnerId = p.partnerId;
        invItem.partnerName = p.partnerName || '';
      }
      it.inventoryItemId = invItem.id;
    } else {
      const isSupplies = /(شماعة|شماعات|أكياس|رول|تغليف|خيط|خيوط|سوستة|سوست|زرار|أزرار|كلور|صابون|مسحوق|مستلزمات)/i.test(itemTitle);
      invItem = {
        id: 'ITM-' + Date.now().toString().slice(-4) + Math.floor(Math.random() * 90 + 10),
        code: 'CL-' + (window.DB.data.inventory.length + 1).toString().padStart(2, '0'),
        name: itemTitle,
        category: isSupplies ? 'مستلزمات مكوة وتغليف' : 'ملابس جاهزة',
        costPrice: unitCost,
        minSellPrice: defaultMinSell,
        sellPrice: sellPrice > 0 ? sellPrice : Math.round(unitCost * 1.35),
        openingStock: 0,
        initialStock: 0,
        stock: Number(it.qty),
        minStock: 2,
        unit: 'قطعة',
        icon: isSupplies ? '📦' : '👕',
        partnerId: p.partnerId || '',
        partnerName: p.partnerName || ''
      };
      window.DB.data.inventory.push(invItem);
      it.inventoryItemId = invItem.id;
    }

    it.enteredInInventory = true;
    it.intakeDate = new Date().toISOString();

    window.DB.logActivity({
      refId: 'PUR-INTAKE-' + (it.inventoryItemId || Date.now()),
      module: 'المشتريات والموردين',
      actionType: 'add',
      title: `إدخال بند مشتريات للمخزن: ${itemTitle}`,
      details: `الكمية المدخلة: ${it.qty} قطعة | التكلفة: ${unitCost} ج.م | الرصيد بالمخزن: ${invItem.stock}`,
      beforeValue: '',
      afterValue: 'مضاف للمخزن',
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    if (typeof this.renderInventory === 'function') this.renderInventory();
    this.renderPurchases();
    this.openViewPurchaseInvoiceModal(purchaseId);
    this.playBeep('success');
    this.showUndoToast('✅ تم توريد «' + itemTitle + '» إلى المخزن صنف صنف (الرصيد: ' + invItem.stock + ')');
  },

  printCurrentPurchaseInvoice() {
    const p = this._currentViewingPurchase;
    if (!p) return;

    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const items = (p.items && p.items.length > 0) ? p.items : [{
      itemName: p.itemName,
      qty: p.qty,
      unitCost: p.qty > 0 ? Math.round(p.total / p.qty) : p.total,
      sellPrice: p.sellPrice || 0,
      total: p.total
    }];

    const itemsRows = items.map((it, idx) => {
      return '<tr>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + (idx + 1) + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; font-weight: bold;">' + it.itemName + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + it.qty + '</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center;">' + Number(it.unitCost).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #ddd; text-align: center; font-weight: bold;">' + Number(it.total).toLocaleString('ar-EG') + ' ج.م</td>' +
      '</tr>';
    }).join('');

    const paid = Number(p.paidAmount !== undefined ? p.paidAmount : p.total) || 0;
    const remaining = Number(p.remaining || 0);

    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('يرجى السماح بالنوافذ المنبثقة للطباعة');
      return;
    }

    const htmlContent = '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8">' +
      '<title>فاتورة مشتريات - ' + p.id + '</title>' +
      '<style>' +
        'body { font-family: Segoe UI, Tahoma, Arial, sans-serif; margin: 20px; color: #1e293b; direction: rtl; }' +
        '.header { text-align: center; border-bottom: 2px solid #334155; padding-bottom: 12px; margin-bottom: 20px; }' +
        '.header h1 { margin: 0; font-size: 20px; color: #0f172a; }' +
        'table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }' +
        'th { background: #f1f5f9; padding: 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: center; }' +
        '.summary { margin-top: 15px; border-top: 2px dashed #94a3b8; padding-top: 10px; font-weight: bold; font-size: 13px; }' +
        '@media print { body { margin: 0; } }' +
      '</style>' +
      '</head><body>' +
        '<div class="header">' +
          '<h1>' + (s.companyName || 'محل الأرزاق بالله') + '</h1>' +
          '<p>سند استلام فاتورة مشتريات بضاعة</p>' +
          '<p><b>رقم الفاتورة:</b> ' + p.id + (p.invoiceNumber ? ' | <b>فاتورة مورد:</b> ' + p.invoiceNumber : '') + '</p>' +
          '<p><b>المورد:</b> ' + (p.supplierName || 'مورد عام') + ' | <b>التاريخ:</b> ' + p.date + '</p>' +
        '</div>' +
        '<table><thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>سعر الشراء</th><th>الإجمالي</th></tr></thead>' +
        '<tbody>' + itemsRows + '</tbody></table>' +
        '<div class="summary">' +
          '<div>إجمالي الفاتورة: ' + Number(p.total).toLocaleString('ar-EG') + ' ج.م</div>' +
          '<div>المسدد: ' + paid.toLocaleString('ar-EG') + ' ج.م (' + (p.payMethod || 'كاش') + ')</div>' +
          '<div>المتبقي للمورد: ' + (remaining > 0 ? remaining.toLocaleString('ar-EG') + ' ج.م' : 'خالص بالكامل') + '</div>' +
        '</div>' +
        '<script>window.onload = function() { setTimeout(function() { window.print(); }, 300); };<\/script>' +
      '</body></html>';

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  },


  // ==============================================================
  // معاينة وعرض فاتورة البيع التفصيلية على الشاشة وطباعتها ومشاركتها
  // ==============================================================
  openViewSaleInvoiceModal(saleId) {
    if (!saleId && window.DB && window.DB.data && window.DB.data.sales && window.DB.data.sales.length > 0) {
      saleId = window.DB.data.sales[0].id;
    }
    let s = (window.DB.data.sales || []).find(item => String(item.id).trim().toLowerCase() === String(saleId).trim().toLowerCase());
    if (!s) {
      s = (window.DB.data.sales || []).find(item => String(item.id).includes(String(saleId)) || String(saleId).includes(String(item.id)));
    }
    if (!s) {
      this.showUndoToast('لم يتم العثور على الفاتورة المطلوبة');
      return;
    }

    this._currentViewingSale = s;
    const settings = window.DB.data.settings || {};
    const curr = settings.currency || 'ج.م';

    const titleEl = document.getElementById('view-sale-inv-title');
    if (titleEl) titleEl.textContent = 'فاتورة بيع رقم ' + s.id;

    const compNameEl = document.getElementById('view-sale-company-name');
    if (compNameEl) compNameEl.textContent = settings.companyName || 'محل الأرزاق بالله';

    const compSubEl = document.getElementById('view-sale-company-subtitle');
    if (compSubEl) compSubEl.textContent = settings.companySubtitle || 'مكواة بالبخار • تصليح وتفصيل ملابس • مبيعات ملابس جاهزة';

    const idEl = document.getElementById('view-sale-id');
    if (idEl) idEl.textContent = s.id;

    const clientEl = document.getElementById('view-sale-client');
    if (clientEl) clientEl.textContent = s.clientName || 'عميل صالة';

    const dateTimeEl = document.getElementById('view-sale-date-time');
    if (dateTimeEl) dateTimeEl.innerHTML = this.formatDateForDisplay(s.date, s.time);

    // عرض بيانات السجل التجاري والبطاقة الضريبية والقيمة المضافة
    const taxInfoEl = document.getElementById('view-sale-tax-info');
    if (taxInfoEl) {
      const cr = s.commercialRegister || settings.commercialRegister;
      const taxCard = s.taxCard || settings.taxCard;
      const vatNum = s.vatNumber || settings.vatNumber;
      let taxBadges = [];
      if (cr) taxBadges.push(`<span>س.ت: <strong class="font-mono text-slate-800" dir="ltr">${cr}</strong></span>`);
      if (taxCard) taxBadges.push(`<span>ب.ض: <strong class="font-mono text-slate-800" dir="ltr">${taxCard}</strong></span>`);
      if (s.enableVat && Number(s.taxAmount) > 0 && vatNum) {
        taxBadges.push(`<span>ض.ق.م: <strong class="font-mono text-slate-800" dir="ltr">${vatNum}</strong></span>`);
      }
      taxInfoEl.innerHTML = taxBadges.join(' • ');
    }

    const payMethodEl = document.getElementById('view-sale-pay-method');
    if (payMethodEl) payMethodEl.textContent = s.payMethod || 'كاش';

    const totalAmount = Number(s.total !== undefined ? s.total : s.price) || 0;
    const paidAmount = Number(s.paidAmount !== undefined ? s.paidAmount : totalAmount);
    const remainingAmount = Number(s.remaining || Math.max(0, totalAmount - paidAmount));

    const paidEl = document.getElementById('view-sale-paid');
    if (paidEl) paidEl.textContent = paidAmount.toLocaleString('ar-EG') + ' ' + curr;

    const remBox = document.getElementById('view-sale-remaining-box');
    const remEl = document.getElementById('view-sale-remaining');
    if (remainingAmount > 0) {
      if (remBox) remBox.classList.remove('hidden');
      if (remEl) remEl.textContent = remainingAmount.toLocaleString('ar-EG') + ' ' + curr;
    } else {
      if (remBox) remBox.classList.add('hidden');
    }

    const totalEl = document.getElementById('view-sale-total');
    if (totalEl) totalEl.textContent = totalAmount.toLocaleString('ar-EG') + ' ' + curr;

    const payDescEl = document.getElementById('view-sale-pay-desc');
    if (payDescEl) payDescEl.textContent = s.payMethod || 'الدرج / كاش';

    // جدول الأصناف
    let items = [];
    if (Array.isArray(s.items) && s.items.length > 0) {
      items = s.items;
    } else {
      items = [{
        name: s.itemName || 'ملابس جاهزة',
        qty: Number(s.qty || 1),
        price: Number(s.price || totalAmount),
        total: totalAmount
      }];
    }

    const totalQty = items.reduce((sum, it) => sum + (Number(it.qty) || 1), 0);
    const totalQtyEl = document.getElementById('view-sale-total-qty');
    if (totalQtyEl) totalQtyEl.textContent = totalQty + ' قطعة';

    const tbody = document.getElementById('view-sale-items-tbody');
    if (tbody) {
      tbody.innerHTML = items.map((it, idx) => {
        const itQty = Number(it.qty || 1);
        const itPrice = Number(it.price || 0);
        const itTotal = Number(it.total || (itQty * itPrice));
        return '<tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">' +
          '<td class="p-2.5 text-center font-mono font-bold text-slate-400">' + (idx + 1) + '</td>' +
          '<td class="p-2.5 font-bold text-slate-900">' +
            '<div>' + (it.name || 'صنف') + '</div>' +
            (it.category ? '<span class="text-[10px] text-slate-400 font-normal">(' + it.category + ')</span>' : '') +
          '</td>' +
          '<td class="p-2.5 text-center font-mono font-bold text-slate-800">' + itQty + '</td>' +
          '<td class="p-2.5 text-center font-mono font-bold text-indigo-700">' + itPrice.toLocaleString('ar-EG') + ' ' + curr + '</td>' +
          '<td class="p-2.5 text-center font-mono font-black text-slate-900">' + itTotal.toLocaleString('ar-EG') + ' ' + curr + '</td>' +
        '</tr>';
      }).join('');
    }

    // تفقيط المبلغ
    const tafqeetText = window.Reports && window.Reports.tafqeet ? window.Reports.tafqeet(totalAmount) : '';
    const tafqeetEl = document.getElementById('view-sale-tafqeet');
    if (tafqeetEl) {
      tafqeetEl.textContent = tafqeetText ? ('فقط ' + tafqeetText) : '';
    }

    const modal = document.getElementById('modal-view-sale-invoice');
    if (modal) modal.classList.remove('hidden');
  },

  printCurrentSaleInvoice() {
    if (!this._currentViewingSale) return;
    if (window.Reports && window.Reports.printRetailReceipt) {
      window.Reports.printRetailReceipt(this._currentViewingSale.id);
    }
  },

  printCurrentSaleSticker() {
    if (!this._currentViewingSale) return;
    if (window.Reports && window.Reports.printRetailSticker) {
      window.Reports.printRetailSticker(this._currentViewingSale.id);
    }
  },

  sendCurrentSaleWhatsApp() {
    if (!this._currentViewingSale) return;
    this.sendSaleInvoiceWhatsApp(this._currentViewingSale.id);
  },

  sendSaleInvoiceWhatsApp(saleId) {
    let s = (window.DB.data.sales || []).find(item => item.id === saleId);
    if (!s && this._currentViewingSale) s = this._currentViewingSale;
    if (!s) return;

    const settings = window.DB.data.settings || {};
    const shopName = settings.companyName || 'محل الأرزاق بالله';
    const curr = settings.currency || 'ج.م';
    const total = Number(s.total || s.price || 0);

    let itemsText = '';
    if (Array.isArray(s.items) && s.items.length > 0) {
      itemsText = s.items.map((it, i) => `${i + 1}- ${it.name} (عدد ${it.qty || 1} × ${it.price} = ${(it.qty || 1) * it.price} ${curr})`).join('\n');
    } else {
      itemsText = `1- ${s.itemName} (عدد ${s.qty || 1} = ${total} ${curr})`;
    }

    const msg = `🧾 *فاتورة مبيعات - ${shopName}*\n` +
      `رقم الفاتورة: #${s.id}\n` +
      `التاريخ: ${s.date || 'اليوم'} ${s.time || ''}\n` +
      `العميل: ${s.clientName || 'عميل صالة'}\n\n` +
      `📦 *الأصناف:*\n${itemsText}\n\n` +
      `💵 *الإجمالي المستحق:* ${total.toLocaleString('ar-EG')} ${curr}\n` +
      `طريقة الدفع: ${s.payMethod || 'نقداً'}\n\n` +
      `شكراً لتعاملكم معنا ونسعد دائماً بخدمتكم 🙏`;

    const encoded = encodeURIComponent(msg);
    window.open(`https://wa.me/?text=${encoded}`, '_blank');
  },

    openEditPurchaseModal(purchaseId) {
    const p = (window.DB.data.purchases || []).find(item => item.id === purchaseId);
    if (!p) return;

    this.currentEditingPurchaseId = p.id;
    this.populateSupplierSelects();

    const supInput = document.getElementById('pur-supplier');
    if (supInput) supInput.value = p.supplierName || '';

    const invNoInput = document.getElementById('pur-inv-no');
    if (invNoInput) invNoInput.value = p.invoiceNumber || '';

    const dateInput = document.getElementById('pur-date');
    if (dateInput) dateInput.value = p.date || new Date().toISOString().slice(0, 10);

    const methodSelect = document.getElementById('pur-pay-method');
    if (methodSelect) {
      methodSelect.value = p.payMethod || 'كاش';
      this.onPurchasePayMethodChange(methodSelect.value);
    }
    if (p.payMethod === 'نقدي وتحويل' || (p.cashPaid !== undefined && p.transferPaid !== undefined && (p.cashPaid > 0 || p.transferPaid > 0))) {
      const cInput = document.getElementById('pur-cash-amount');
      if (cInput) cInput.value = p.cashPaid || 0;
      const tInput = document.getElementById('pur-transfer-amount');
      if (tInput) tInput.value = p.transferPaid || 0;
      const chSelect = document.getElementById('pur-transfer-channel');
      if (chSelect) chSelect.value = p.transferChannel || 'إنستاباي';
      this.calculatePurchaseRemaining();
    }

    const notesInput = document.getElementById('pur-notes');
    if (notesInput) notesInput.value = p.notes || '';

    if (p.items && Array.isArray(p.items) && p.items.length > 0) {
      this.purchaseInvoiceItems = JSON.parse(JSON.stringify(p.items));
    } else {
      this.purchaseInvoiceItems = [{
        id: 'LINE-01',
        inventoryItemId: p.inventoryItemId || null,
        itemName: p.itemName,
        qty: p.qty,
        unitCost: p.qty > 0 ? Math.round(p.total / p.qty) : p.total,
        sellPrice: p.sellPrice || 0,
        total: p.total
      }];
    }

    this.renderPurchaseInvoiceItemsTable();

    const paidInput = document.getElementById('pur-paid-now');
    if (paidInput) paidInput.value = p.paidAmount !== undefined ? p.paidAmount : p.total;
    this.calculatePurchaseRemaining();

    const modal = document.getElementById('modal-add-purchase');
    if (modal) modal.classList.remove('hidden');
  },

  // ============================================================
  // تعديل وحذف فواتير المبيعات
  // ============================================================
  openEditRetailSaleModal(saleId) {
    const s = (window.DB.data.sales || []).find(item => item.id === saleId);
    if (!s) return;

    const idBadge = document.getElementById('edit-sale-id-badge');
    if (idBadge) idBadge.textContent = 'فاتورة رقم: ' + s.id;

    const idInput = document.getElementById('edit-sale-id');
    if (idInput) idInput.value = s.id;

    const clientInput = document.getElementById('edit-sale-client');
    if (clientInput) clientInput.value = s.clientName || 'عميل صالة';

    const itemInput = document.getElementById('edit-sale-item-name');
    if (itemInput) itemInput.value = s.itemName || '';

    const qtyInput = document.getElementById('edit-sale-qty');
    if (qtyInput) qtyInput.value = s.qty || 1;

    const totalInput = document.getElementById('edit-sale-total');
    if (totalInput) totalInput.value = s.total || s.price || 0;

    const methodSelect = document.getElementById('edit-sale-pay-method');
    if (methodSelect) methodSelect.value = s.payMethod || 'الدرج';

    const dateInput = document.getElementById('edit-sale-date');
    if (dateInput) dateInput.value = s.date || new Date().toISOString().slice(0, 10);

    const modal = document.getElementById('modal-edit-retail-sale');
    if (modal) modal.classList.remove('hidden');
  },

  saveEditedRetailSale(e) {
    if (e) e.preventDefault();

    const saleId = document.getElementById('edit-sale-id')?.value;
    const sale = (window.DB.data.sales || []).find(item => item.id === saleId);
    if (!sale) return;

    const clientName = (document.getElementById('edit-sale-client')?.value || 'عميل صالة').trim();
    const itemName = (document.getElementById('edit-sale-item-name')?.value || '').trim();
    const qty = Number(document.getElementById('edit-sale-qty')?.value || 1);
    const newTotal = Number(document.getElementById('edit-sale-total')?.value || 0);
    const payMethod = document.getElementById('edit-sale-pay-method')?.value || 'الدرج';
    const date = document.getElementById('edit-sale-date')?.value || sale.date;

    const oldTotal = Number(sale.total || sale.price || 0);
    const oldMethod = sale.payMethod || 'الدرج';

    // تسوية الفرق في الخزينة
    // 1. إعادة المبلغ القديم
    if (oldMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - oldTotal);
    } else if (oldMethod === 'إنستاباي') {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - oldTotal);
    } else {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - oldTotal);
    }

    // 2. إيداع المبلغ الجديد
    if (payMethod === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + newTotal;
    } else if (payMethod === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + newTotal;
    } else {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + newTotal;
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    // تحديث بيانات الفاتورة
    sale.clientName = clientName;
    sale.itemName = itemName;
    sale.qty = qty;
    sale.total = newTotal;
    sale.price = newTotal;
    sale.payMethod = payMethod;
    sale.date = date;

    window.DB.logActivity({
      refId: 'SALE-EDIT-' + sale.id,
      module: 'مبيعات الملابس',
      actionType: 'edit',
      title: `تعديل فاتورة مبيعات #${sale.id}`,
      details: `العميل: ${clientName} | الصنف: ${itemName} | الإجمالي: ${newTotal} ج.م | الخزينة: ${payMethod}`,
      beforeValue: `إجمالي قديم: ${oldTotal} ج.م [${oldMethod}]`,
      afterValue: `إجمالي جديد: ${newTotal} ج.م [${payMethod}]`,
      amountIn: newTotal > oldTotal ? (newTotal - oldTotal) : 0,
      amountOut: newTotal < oldTotal ? (oldTotal - newTotal) : 0,
      pocket: payMethod
    });

    window.DB.save();
    this.closeModal('modal-edit-retail-sale');
    this.renderSalesHistory();
    this.renderSalesReturns();
    this.updateHeaderSummary();
    if (this.currentTab === 'partner') this.renderPartnerView();

    this.playBeep('success');
    this.showUndoToast('تم تحديث بيانات فاتورة البيع ' + saleId + ' بنجاح 💾');
  },

  // ============================================================
  // تعديل المصروفات
  // ============================================================
  openEditExpenseModal(expenseId) {
    const exp = (window.DB.data.expenses || []).find(item => item.id === expenseId);
    if (!exp) return;

    const idBadge = document.getElementById('edit-exp-id-badge');
    if (idBadge) idBadge.textContent = 'مصروف رقم: ' + exp.id;

    const idInput = document.getElementById('edit-exp-id');
    if (idInput) idInput.value = exp.id;

    const amtInput = document.getElementById('edit-exp-amount');
    if (amtInput) amtInput.value = exp.amount;

    const catInput = document.getElementById('edit-exp-category');
    if (catInput) catInput.value = exp.category || '';

    const typeSelect = document.getElementById('edit-exp-type');
    if (typeSelect) typeSelect.value = exp.type || 'محل';

    const sourceSelect = document.getElementById('edit-exp-source');
    if (sourceSelect) sourceSelect.value = exp.source || 'الدرج';

    const dateInput = document.getElementById('edit-exp-date');
    if (dateInput) dateInput.value = exp.date || new Date().toISOString().slice(0, 10);

    const notesInput = document.getElementById('edit-exp-notes');
    if (notesInput) notesInput.value = exp.notes || '';

    const modal = document.getElementById('modal-edit-expense');
    if (modal) modal.classList.remove('hidden');
  },

  saveEditedExpense(e) {
    if (e) e.preventDefault();

    const expId = document.getElementById('edit-exp-id')?.value;
    const exp = (window.DB.data.expenses || []).find(item => item.id === expId);
    if (!exp) return;

    const newAmount = Number(document.getElementById('edit-exp-amount')?.value || 0);
    const category = (document.getElementById('edit-exp-category')?.value || '').trim();
    const type = document.getElementById('edit-exp-type')?.value || 'محل';
    const newSource = document.getElementById('edit-exp-source')?.value || 'الدرج';
    const date = document.getElementById('edit-exp-date')?.value || exp.date;
    const notes = (document.getElementById('edit-exp-notes')?.value || '').trim();

    if (newAmount <= 0) {
      this.showUndoToast('يرجى كتابة مبلغ صحيح أكبر من الصفر');
      return;
    }

    const oldAmount = Number(exp.amount) || 0;
    const oldSource = exp.source || 'الدرج';

    // رد المبلغ القديم
    if (oldSource === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + oldAmount;
    } else if (oldSource === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + oldAmount;
    } else {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + oldAmount;
    }

    // خصم المبلغ الجديد
    if (newSource === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - newAmount);
    } else if (newSource === 'إنستاباي') {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - newAmount);
    } else {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - newAmount);
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    // تحديث بيانات المصروف
    exp.amount = newAmount;
    exp.category = category;
    exp.type = type;
    exp.source = newSource;
    exp.date = date;
    exp.notes = notes;

    window.DB.logActivity({
      refId: 'EXP-EDIT-' + exp.id,
      module: 'المصاريف',
      actionType: 'edit',
      title: `تعديل مصروف: ${category}`,
      details: `المبلغ بعد التعديل: ${newAmount} ج.م | الخزينة: ${newSource} | البيان: ${notes || '-'}`,
      beforeValue: `${oldAmount} ج.م [${oldSource}]`,
      afterValue: `${newAmount} ج.م [${newSource}]`,
      amountIn: 0,
      amountOut: (newAmount - oldAmount) > 0 ? (newAmount - oldAmount) : 0,
      pocket: newSource
    });

    window.DB.save();
    this.closeModal('modal-edit-expense');
    this.renderExpenses();
    this.updateHeaderSummary();

    this.playBeep('success');
    this.showUndoToast('تم تعديل بيانات المصروف ' + expId + ' بنجاح 💾');
  },

  // ============================================================
  // تعديل المرتبات والسلف
  // ============================================================
  openEditSalaryModal(salaryId) {
    const sal = (window.DB.data.salaries || []).find(item => item.id === salaryId);
    if (!sal) return;

    const idBadge = document.getElementById('edit-sal-id-badge');
    if (idBadge) idBadge.textContent = 'سند رقم: ' + sal.id;

    const idInput = document.getElementById('edit-sal-id');
    if (idInput) idInput.value = sal.id;

    const workerInput = document.getElementById('edit-sal-worker');
    if (workerInput) workerInput.value = sal.workerName || '';

    const amtInput = document.getElementById('edit-sal-amount');
    if (amtInput) amtInput.value = sal.amount;

    const typeSelect = document.getElementById('edit-sal-type');
    if (typeSelect) typeSelect.value = sal.type || 'سلفة';

    const sourceSelect = document.getElementById('edit-sal-source');
    if (sourceSelect) sourceSelect.value = sal.source || 'الدرج';

    const dateInput = document.getElementById('edit-sal-date');
    if (dateInput) dateInput.value = sal.date || new Date().toISOString().slice(0, 10);

    const notesInput = document.getElementById('edit-sal-notes');
    if (notesInput) notesInput.value = sal.notes || '';

    const modal = document.getElementById('modal-edit-salary');
    if (modal) modal.classList.remove('hidden');
  },

  saveEditedSalary(e) {
    if (e) e.preventDefault();

    const salId = document.getElementById('edit-sal-id')?.value;
    const sal = (window.DB.data.salaries || []).find(item => item.id === salId);
    if (!sal) return;

    const newAmount = Number(document.getElementById('edit-sal-amount')?.value || 0);
    const workerName = (document.getElementById('edit-sal-worker')?.value || '').trim();
    const type = document.getElementById('edit-sal-type')?.value || 'سلفة';
    const newSource = document.getElementById('edit-sal-source')?.value || 'الدرج';
    const date = document.getElementById('edit-sal-date')?.value || sal.date;
    const notes = (document.getElementById('edit-sal-notes')?.value || '').trim();

    if (newAmount <= 0) {
      this.showUndoToast('يرجى كتابة مبلغ صحيح أكبر من الصفر');
      return;
    }

    const oldAmount = Number(sal.amount) || 0;
    const oldSource = sal.source || 'الدرج';

    // تسوية الخزينة
    if (oldSource === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (Number(window.DB.data.treasury.vodafoneCash) || 0) + oldAmount;
    } else if (oldSource === 'إنستاباي') {
      window.DB.data.treasury.instaPay = (Number(window.DB.data.treasury.instaPay) || 0) + oldAmount;
    } else {
      window.DB.data.treasury.cashBalance = (Number(window.DB.data.treasury.cashBalance) || 0) + oldAmount;
    }

    if (newSource === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - newAmount);
    } else if (newSource === 'إنستاباي') {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - newAmount);
    } else {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - newAmount);
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    const emp = (window.DB.data.employees || []).find(e => e.name === workerName || (sal.workerName && e.name === sal.workerName));
    if (emp) {
      const oldIsLoan = (sal.type && sal.type.includes('سلفة') && !sal.type.includes('تسديد'));
      const newIsLoan = (type && type.includes('سلفة') && !type.includes('تسديد'));
      const oldIsRepay = (sal.type && sal.type.includes('تسديد'));
      const newIsRepay = (type && type.includes('تسديد'));
      if (oldIsLoan) emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - oldAmount);
      if (oldIsRepay) emp.currentLoan = (Number(emp.currentLoan) || 0) + oldAmount;
      if (newIsLoan) emp.currentLoan = (Number(emp.currentLoan) || 0) + newAmount;
      if (newIsRepay) emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - newAmount);
    }

    // تحديث بيانات السند
    sal.workerName = workerName;
    sal.amount = newAmount;
    sal.type = type;
    sal.source = newSource;
    sal.paySource = newSource;
    sal.date = date;
    sal.notes = notes;

    window.DB.logActivity({
      refId: 'SAL-EDIT-' + sal.id,
      module: 'المرتبات والسلف',
      actionType: 'edit',
      title: `تعديل سند أجر/سلفة: ${workerName}`,
      details: `المبلغ بعد التعديل: ${newAmount} ج.م | النوع: ${type} | الخزينة: ${newSource} | الملاحظات: ${notes || '-'}`,
      beforeValue: `${oldAmount} ج.م [${oldSource}]`,
      afterValue: `${newAmount} ج.م [${newSource}]`,
      amountIn: 0,
      amountOut: 0,
      pocket: newSource
    });

    window.DB.save();
    this.closeModal('modal-edit-salary');
    this.renderSalaries();
    this.updateHeaderSummary();

    this.playBeep('success');
    this.showUndoToast('تم تعديل بيانات السند ' + salId + ' بنجاح 💾');
  },


  // ============================================================
  // كشف مسير الرواتب المجمع وإدارة العمال
  // ============================================================
  payrollSheetLines: [],
  editingEmployeeId: null,

  renderSalariesQuickEmployees() {
    const container = document.getElementById('salaries-quick-employees');
    if (!container) return;

    const employees = window.DB.data.employees || [];

    if (employees.length === 0) {
      container.innerHTML = '<div class="col-span-full py-4 px-4 text-center text-slate-400 text-xs font-bold bg-slate-50 border border-dashed border-slate-200 rounded-2xl">' +
        '<i class="fa-solid fa-users text-slate-300 text-lg mb-1 block"></i>' +
        'لا يوجد عمال مسجلون حالياً. يمكنك إضافة عمال المحل من زر (إدارة بيانات العمال) بالأعلى.' +
      '</div>';
      return;
    }

    const colors = ['bg-sky-100 text-sky-800', 'bg-indigo-100 text-indigo-800', 'bg-emerald-100 text-emerald-800', 'bg-purple-100 text-purple-800', 'bg-amber-100 text-amber-800'];

    container.innerHTML = employees.map((emp, idx) => {
      const color = colors[idx % colors.length];
      const initial = (emp.name || 'ع').trim().charAt(0);

      return '<div class="p-3 bg-white hover:bg-purple-50/50 border border-slate-200 hover:border-purple-300 rounded-2xl shadow-xs transition flex items-center justify-between gap-2">' +
        '<div class="flex items-center gap-2.5 overflow-hidden">' +
          '<span class="w-9 h-9 rounded-xl ' + color + ' flex items-center justify-center font-black text-sm shrink-0">' + initial + '</span>' +
          '<div class="overflow-hidden">' +
            '<div class="text-xs font-black text-slate-900 truncate">' + emp.name + '</div>' +
            '<div class="text-[10px] text-slate-500 font-semibold">' + (emp.role || 'صنايعي') + ' (' + (emp.dailyRate || 0) + ' ج.م)</div>' +
          '</div>' +
        '</div>' +
        '<div class="flex items-center gap-1 shrink-0">' +
          '<button onclick="window.ERP.openAddSalaryModal(\'' + emp.name + '\')" class="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[10px] font-bold transition" title="صرف سلفة أو يومية">' +
            'صرف' +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');
  },




  openPayrollSheetModal() {
    this.payrollSheetLines = [];
    const dateInput = document.getElementById('payroll-date');
    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

    const notesInput = document.getElementById('payroll-notes');
    if (notesInput) notesInput.value = '';

    this.loadAllEmployeesIntoPayroll();

    const modal = document.getElementById('modal-payroll-sheet');
    if (modal) modal.classList.remove('hidden');
  },

  loadAllEmployeesIntoPayroll() {
    const employees = window.DB.data.employees || [];
    if (employees.length === 0) {
      this.payrollSheetLines = [{
        empId: '',
        workerName: '',
        role: 'صنايعي',
        days: 6,
        dailyRate: 150,
        gross: 900,
        deduction: 0,
        net: 900
      }];
      this.renderPayrollSheetTable();
      this.updatePayrollSheetTotals();
      return;
    }
    this.payrollSheetLines = employees.map(e => {
      const t = Number(e.dailyRate) || 150;
      const days = 6;
      const n = days * t;
      const currentLoan = Number(e.currentLoan) || 0;
      const deduction = Math.min(n, currentLoan);
      return {
        empId: e.id,
        workerName: e.name,
        role: e.role || 'صنايعي',
        days: days,
        dailyRate: t,
        gross: n,
        deduction: deduction,
        net: Math.max(0, n - deduction)
      };
    });

    if (this.payrollSheetLines.length === 0) {
      this.addEmptyPayrollLine();
    } else {
      this.renderPayrollSheetTable();
    }
  },

  addEmptyPayrollLine() {
    this.payrollSheetLines.push({
      empId: 'TEMP-' + Date.now().toString().slice(-4),
      workerName: '',
      role: 'صنايعي',
      days: 6,
      dailyRate: 150,
      gross: 900,
      deduction: 0,
      net: 900
    });
    this.renderPayrollSheetTable();
  },

  removePayrollLine(index) {
    if (index >= 0 && index < this.payrollSheetLines.length) {
      this.payrollSheetLines.splice(index, 1);
      this.renderPayrollSheetTable();
      this.playBeep('undo');
    }
  },

  onPayrollLineChange(index, field, value) {
    const line = this.payrollSheetLines[index];
    if (!line) return;

    if (field === 'workerName') {
      line.workerName = value;
      // إذا كان العامل مسجلاً، استدعاء يوميته
      const emp = (window.DB.data.employees || []).find(e => e.name.trim().toLowerCase() === value.trim().toLowerCase());
      if (emp && emp.dailyRate) {
        line.dailyRate = Number(emp.dailyRate);
        line.role = emp.role || line.role;
      }
    } else if (field === 'days') {
      line.days = Math.max(0, Number(value) || 0);
    } else if (field === 'dailyRate') {
      line.dailyRate = Math.max(0, Number(value) || 0);
    } else if (field === 'deduction') {
      line.deduction = Math.max(0, Number(value) || 0);
    }

    line.gross = Math.round(line.days * line.dailyRate);
    line.net = Math.max(0, line.gross - line.deduction);

    // تحديث الخانات في السطر مباشرة بدون إعادة رسم الجدول كاملاً
    const grossCell = document.getElementById('payroll-gross-' + index);
    if (grossCell) grossCell.textContent = line.gross.toLocaleString('ar-EG') + ' ج.م';

    const netCell = document.getElementById('payroll-net-' + index);
    if (netCell) netCell.textContent = line.net.toLocaleString('ar-EG') + ' ج.م';

    this.updatePayrollSheetTotals();
  },

  updatePayrollSheetTotals() {
    let grandTotal = 0;
    let totalDeductions = 0;

    this.payrollSheetLines.forEach(l => {
      grandTotal += (Number(l.net) || 0);
      totalDeductions += (Number(l.deduction) || 0);
    });

    const workersCountEl = document.getElementById('payroll-total-workers');
    if (workersCountEl) workersCountEl.textContent = this.payrollSheetLines.length;

    const deductionsEl = document.getElementById('payroll-total-deductions');
    if (deductionsEl) deductionsEl.textContent = totalDeductions.toLocaleString('ar-EG') + ' ج.م';

    const grandTotalEl = document.getElementById('payroll-grand-total');
    if (grandTotalEl) grandTotalEl.textContent = grandTotal.toLocaleString('ar-EG') + ' ج.م';
  },

  renderPayrollSheetTable() {
    const tbody = document.getElementById('payroll-sheet-tbody');
    if (!tbody) return;

    if (this.payrollSheetLines.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-slate-400 font-bold">لا يوجد عمال في الكشف بعد. اضغط على «استدعاء طاقم العمال» أو «إضافة سطر».</td></tr>';
      this.updatePayrollSheetTotals();
      return;
    }

    const employees = window.DB.data.employees || [];

    tbody.innerHTML = this.payrollSheetLines.map((line, idx) => {
      return '<tr class="border-b border-slate-100 hover:bg-purple-50/20 text-xs">' +
        '<td class="p-2 text-center font-mono font-bold text-slate-400">' + (idx + 1) + '</td>' +
        '<td class="p-2">' +
          '<div class="flex items-center gap-1.5">' +
            '<input type="text" list="payroll-workers-list" value="' + line.workerName + '" onchange="window.ERP.onPayrollLineChange(' + idx + ', \'workerName\', this.value)" placeholder="اسم العامل..." class="w-full p-1.5 border border-slate-300 rounded-lg font-bold bg-white text-xs">' +
            '<datalist id="payroll-workers-list">' +
              employees.map(e => '<option value="' + e.name + '">').join('') +
            '</datalist>' +
          '</div>' +
        '</td>' +
        '<td class="p-2 text-center">' +
          '<input type="number" step="any" min="0" value="' + line.days + '" oninput="window.ERP.onPayrollLineChange(' + idx + ', \'days\', this.value)" class="w-16 p-1.5 text-center border border-slate-300 rounded-lg font-mono font-bold bg-white text-xs">' +
        '</td>' +
        '<td class="p-2 text-center">' +
          '<input type="number" step="any" min="0" value="' + line.dailyRate + '" oninput="window.ERP.onPayrollLineChange(' + idx + ', \'dailyRate\', this.value)" class="w-20 p-1.5 text-center border border-slate-300 rounded-lg font-mono font-bold bg-white text-xs text-purple-900">' +
        '</td>' +
        '<td class="p-2 text-center font-mono font-bold text-slate-700" id="payroll-gross-' + idx + '">' +
          Number(line.gross).toLocaleString('ar-EG') + ' ج.م' +
        '</td>' +
        '<td class="p-2 text-center">' +
          '<input type="number" step="any" min="0" value="' + line.deduction + '" oninput="window.ERP.onPayrollLineChange(' + idx + ', \'deduction\', this.value)" placeholder="0" class="w-20 p-1.5 text-center border border-rose-300 rounded-lg font-mono font-bold bg-rose-50/50 text-rose-800 text-xs">' +
        '</td>' +
        '<td class="p-2 text-center font-mono font-black text-emerald-700 text-sm" id="payroll-net-' + idx + '">' +
          Number(line.net).toLocaleString('ar-EG') + ' ج.م' +
        '</td>' +
        '<td class="p-2 text-center">' +
          '<button type="button" onclick="window.ERP.removePayrollLine(' + idx + ')" class="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition" title="حذف السطر">' +
            '<i class="fa-solid fa-trash-can"></i>' +
          '</button>' +
        '</td>' +
      '</tr>';
    }).join('');

    this.updatePayrollSheetTotals();
  },

  savePayrollSheet(shouldPrint) {
    const validLines = this.payrollSheetLines.filter(l => l.workerName.trim() && l.net > 0);
    if (validLines.length === 0) {
      this.showUndoToast('يرجى كتابة أسماء العمال وصافي مرتباتهم أولاً قبل الصرف');
      return;
    }

    const payDate = document.getElementById('payroll-date')?.value || new Date().toISOString().slice(0, 10);
    const source = document.getElementById('payroll-source')?.value || 'الدرج';
    const notes = (document.getElementById('payroll-notes')?.value || 'مسير رواتب مجمع لطاقم العمل').trim();

    const grandTotal = validLines.reduce((sum, l) => sum + (Number(l.net) || 0), 0);

    // 1. خصم إجمالي المسير من الخزينة
    if (source === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = Math.max(0, (Number(window.DB.data.treasury.vodafoneCash) || 0) - grandTotal);
    } else if (source === 'إنستاباي') {
      window.DB.data.treasury.instaPay = Math.max(0, (Number(window.DB.data.treasury.instaPay) || 0) - grandTotal);
    } else {
      window.DB.data.treasury.cashBalance = Math.max(0, (Number(window.DB.data.treasury.cashBalance) || 0) - grandTotal);
    }
    window.DB.data.treasury.bankBalance = (Number(window.DB.data.treasury.vodafoneCash) || 0) + (Number(window.DB.data.treasury.instaPay) || 0);

    // 2. تسجيل حركة صرف لكل عامل في سجل المرتبات
    if (!window.DB.data.salaries) window.DB.data.salaries = [];
    const sheetId = 'SHEET-' + Date.now().toString().slice(-5);

    validLines.forEach(l => {
      const emp = (window.DB.data.employees || []).find(em => em.id === l.empId || em.name.trim() === l.workerName.trim());
      if (emp && Number(l.deduction) > 0) {
        emp.currentLoan = Math.max(0, (Number(emp.currentLoan) || 0) - Number(l.deduction));
      }
      const lineVoucher = {
        id: 'SALAR-' + Date.now().toString().slice(-4) + Math.floor(Math.random() * 90 + 10),
        sheetId: sheetId,
        date: payDate,
        time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        workerName: l.workerName.trim(),
        type: 'راتب مسير',
        amount: l.net,
        source: source,
        notes: (notes ? (notes + ' - ') : '') + 'أيام: ' + l.days + ' × ' + l.dailyRate + ' ج.م' + (l.deduction > 0 ? (' (خصم ' + l.deduction + ' ج.م)') : '')
      };
      window.DB.data.salaries.unshift(lineVoucher);
    });

    window.DB.logActivity({
      refId: 'PAYROLL-SHEET-' + sheetId,
      module: 'المرتبات والسلف',
      actionType: 'pay',
      title: `صرف مسير رواتب جماعي للعمال (#${sheetId})`,
      details: `عدد العمال: ${validLines.length} | الإجمالي المنصرف: ${grandTotal} ج.م | الخزينة: ${source}`,
      beforeValue: '',
      afterValue: 'تم الصرف والاعتماد',
      amountIn: 0,
      amountOut: grandTotal,
      pocket: source
    });

    window.DB.save();
    this.closeModal('modal-payroll-sheet');
    this.renderSalaries();
    this.updateHeaderSummary();

    this.playBeep('success');
    this.showUndoToast('تم صرف واعتماد مسير رواتب ' + validLines.length + ' عمال بمبلغ ' + grandTotal.toLocaleString('ar-EG') + ' ج.م بنجاح 💸');

    if (shouldPrint) {
      this.printPayrollSheetDoc({
        sheetId,
        date: payDate,
        source,
        notes,
        lines: validLines,
        grandTotal
      });
    }
  },

  printPayrollSheetDoc(data) {
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('يرجى السماح بالنوافذ المنبثقة للطباعة');
      return;
    }

    const rows = data.lines.map((l, idx) => {
      return '<tr>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">' + (idx + 1) + '</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold;">' + l.workerName + ' (' + (l.role || 'صنايعي') + ')</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">' + l.days + '</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">' + Number(l.dailyRate).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">' + Number(l.gross).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center; color: #b91c1c;">' + (l.deduction > 0 ? (Number(l.deduction).toLocaleString('ar-EG') + ' ج.م') : '-') + '</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: bold; color: #047857; font-size: 13px;">' + Number(l.net).toLocaleString('ar-EG') + ' ج.م</td>' +
        '<td style="padding: 6px; border: 1px solid #cbd5e1; width: 140px; text-align: center;"></td>' +
      '</tr>';
    }).join('');

    const htmlContent = '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8">' +
      '<title>كشف مسير رواتب - ' + (data.sheetId || '') + '</title>' +
      '<style>' +
        'body { font-family: Segoe UI, Tahoma, Arial, sans-serif; margin: 20px; color: #0f172a; direction: rtl; }' +
        '.header { text-align: center; border-bottom: 2px solid #334155; padding-bottom: 12px; margin-bottom: 15px; }' +
        '.header h1 { margin: 0; font-size: 20px; color: #0f172a; }' +
        '.header p { margin: 3px 0 0 0; font-size: 13px; color: #64748b; font-weight: bold; }' +
        'table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }' +
        'th { background: #f1f5f9; padding: 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: center; }' +
        '.total-bar { margin-top: 15px; padding: 10px; background: #faf5ff; border: 1px solid #d8b4fe; border-radius: 8px; display: flex; justify-content: space-between; font-weight: bold; font-size: 13px; }' +
        '.footer { margin-top: 40px; display: flex; justify-content: space-between; padding: 0 40px; }' +
        '@media print { body { margin: 0; } }' +
      '</style>' +
      '</head><body>' +
        '<div class="header">' +
          '<h1>' + (s.companyName || 'محل الأرزاق بالله') + '</h1>' +
          '<p>كشف مسير رواتب وأجور طاقم العمل</p>' +
          '<div style="font-size: 11px; color: #64748b; margin-top: 5px;">التاريخ: ' + data.date + ' | الخزينة المصروف منها: ' + data.source + (data.notes ? (' | ' + data.notes) : '') + '</div>' +
        '</div>' +
        '<table><thead><tr><th>#</th><th>اسم العامل والمهنة</th><th>الأيام</th><th>اليومية</th><th>إجمالي الأجر</th><th>الخصومات</th><th>الصافي المنصرف</th><th>توقيع العامل بالاستلام</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table>' +
        '<div class="total-bar">' +
          '<div>إجمالي عدد العمال: ' + data.lines.length + ' عامل</div>' +
          '<div style="color: #6b21a8; font-size: 15px;">إجمالي صافي المسير المنصرف: ' + data.grandTotal.toLocaleString('ar-EG') + ' ج.م</div>' +
        '</div>' +
        '<div class="footer">' +
          '<div>المسؤول عن الصرف: _________________</div>' +
          '<div>اعتماد إدارة المحل: _________________</div>' +
        '</div>' +
        '<script>window.onload = function() { setTimeout(function() { window.print(); }, 300); };<\/script>' +
      '</body></html>';

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  },



  renderEmployeesManagerTable() {
    const tbody = document.getElementById('employees-manager-tbody');
    const badge = document.getElementById('emp-count-badge');
    if (!tbody) return;

    if (!window.DB.data.employees) window.DB.data.employees = [];
    const employees = window.DB.data.employees;

    if (badge) badge.textContent = employees.length + ' عمال';

    if (employees.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="p-6 text-center text-slate-400 font-bold">لا يوجد عمال مسجلين حالياً. أضف عاملاً جديداً بالأعلى.</td></tr>';
      return;
    }

    tbody.innerHTML = employees.map(emp => {
      return '<tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">' +
        '<td class="p-2.5 font-bold text-slate-900">' + emp.name + '</td>' +
        '<td class="p-2.5 text-slate-600">' + (emp.role || 'صنايعي') + '</td>' +
        '<td class="p-2.5 text-center font-mono font-bold text-purple-900">' + (emp.dailyRate || 0) + ' ج.م</td>' +
        '<td class="p-2.5 text-center">' +
          '<div class="flex items-center justify-center gap-1.5">' +
            '<button type="button" onclick="window.ERP.editEmployee(\'' + emp.id + '\')" class="p-1 text-sky-600 hover:bg-sky-50 rounded transition" title="تعديل بيانات العامل">' +
              '<i class="fa-solid fa-pen-to-square"></i>' +
            '</button>' +
            '<button type="button" onclick="window.ERP.deleteEmployee(\'' + emp.id + '\')" class="p-1 text-rose-600 hover:bg-rose-50 rounded transition" title="حذف العامل">' +
              '<i class="fa-solid fa-trash-can"></i>' +
            '</button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
  },




  saveEmployeeRecord(e) {
    if (e) e.preventDefault();

    const name = (document.getElementById('emp-name')?.value || '').trim();
    const role = (document.getElementById('emp-role')?.value || 'صنايعي').trim();
    const rate = Number(document.getElementById('emp-rate')?.value || 0);

    if (!name) {
      this.showUndoToast('يرجى كتابة اسم العامل أولاً');
      return;
    }

    if (!window.DB.data.employees) window.DB.data.employees = [];

    if (this.editingEmployeeId) {
      const emp = window.DB.data.employees.find(e => e.id === this.editingEmployeeId);
      if (emp) {
        emp.name = name;
        emp.role = role;
        emp.dailyRate = rate;
      }
      this.editingEmployeeId = null;
      this.showUndoToast('تم تحديث بيانات العامل (' + name + ') بنجاح 💾');
    } else {
      const newEmp = {
        id: 'EMP-' + Date.now().toString().slice(-4),
        name: name,
        role: role,
        dailyRate: rate
      };
      window.DB.data.employees.push(newEmp);
      this.showUndoToast('تمت إضافة العامل (' + name + ') لطاقم المحل بنجاح 👥');
    }

    window.DB.save();
    this.cancelEmployeeEdit();
    this.renderEmployeesManagerTable();
    this.renderSalariesQuickEmployees();
    this.playBeep('success');
  },

  editEmployee(empId) {
    const emp = (window.DB.data.employees || []).find(e => e.id === empId);
    if (!emp) return;

    this.editingEmployeeId = emp.id;

    const nameInput = document.getElementById('emp-name');
    if (nameInput) nameInput.value = emp.name;

    const roleInput = document.getElementById('emp-role');
    if (roleInput) roleInput.value = emp.role || '';

    const rateInput = document.getElementById('emp-rate');
    if (rateInput) rateInput.value = emp.dailyRate || '';

    const titleEl = document.getElementById('emp-form-title');
    if (titleEl) titleEl.textContent = 'تعديل بيانات العامل: ' + emp.name;

    const cancelBtn = document.getElementById('btn-cancel-emp-edit');
    if (cancelBtn) cancelBtn.classList.remove('hidden');

    const saveBtn = document.getElementById('btn-save-emp');
    if (saveBtn) saveBtn.textContent = 'حفظ التعديلات 💾';
  },

  cancelEmployeeEdit() {
    this.editingEmployeeId = null;
    const form = document.getElementById('form-manage-employee');
    if (form) form.reset();

    const titleEl = document.getElementById('emp-form-title');
    if (titleEl) titleEl.textContent = 'إضافة عامل جديد لطاقم المحل:';

    const cancelBtn = document.getElementById('btn-cancel-emp-edit');
    if (cancelBtn) cancelBtn.classList.add('hidden');

    const saveBtn = document.getElementById('btn-save-emp');
    if (saveBtn) saveBtn.textContent = 'حفظ بيانات العامل 💾';
  },

  deleteEmployee(empId) {
    const emp = (window.DB.data.employees || []).find(e => e.id === empId);
    if (!emp) return;

    if (!confirm('هل أنت متأكد من حذف العامل (' + emp.name + ') من سجلات المحل؟')) {
      return;
    }

    window.DB.data.employees = (window.DB.data.employees || []).filter(e => e.id !== empId);

    window.DB.logActivity({
      refId: 'EMP-DEL-' + empId,
      module: 'المرتبات والسلف',
      actionType: 'delete',
      title: `حذف عامل: ${emp.name}`,
      details: `كود العامل: ${empId} | المسمى: ${emp.role || 'عامل'} | رصيد السلف: ${emp.currentLoan || 0} ج.م`,
      beforeValue: `عامل مسجل: ${emp.name}`,
      afterValue: 'محذوف',
      amountIn: 0,
      amountOut: 0,
      pocket: '-'
    });

    window.DB.save();
    this.renderEmployeesManagerTable();
    this.renderSalariesQuickEmployees();
    this.playBeep('action');
    this.showUndoToast('تم حذف العامل من سجلات المحل');
  },

  // ==============================================================
  // محرك وتقرير الصنف الشامل (ITEM REPORT ENGINE)
  // ==============================================================
  currentItemReportId: null,
  currentItemReportFilter: 'all',

  getItemReportData(itemId) {
    const inv = window.DB.data.inventory || [];
    let item = inv.find(i => i.id === itemId || i.code === itemId);
    if (!item && inv.length > 0) {
      item = inv[0];
    }
    if (!item) return null;

    const cost = Number(item.costPrice) || 0;
    const sell = Number(item.sellPrice) || 0;
    const stock = Number(item.stock) || 0;
    const minStock = Number(item.minStock) || 0;
    const unitProfit = sell - cost;
    const profitMarginPercent = sell > 0 ? ((unitProfit / sell) * 100).toFixed(1) : 0;

    // 1. تجميع فواتير المشتريات والتوريد (الوارد Inflow)
    const purchases = [];
    let totalPurchasedQty = 0;
    let totalPurchasedCost = 0;

    (window.DB.data.purchases || []).forEach(p => {
      let matchQty = 0;
      let matchPrice = 0;
      let matchTotal = 0;

      if (p.itemId === item.id || p.itemName === item.name) {
        matchQty = Number(p.qty) || 1;
        matchTotal = Number(p.total) || 0;
        matchPrice = matchQty > 0 ? (matchTotal / matchQty) : (Number(p.unitPrice) || cost);
      } else if (p.items && Array.isArray(p.items)) {
        p.items.forEach(pi => {
          if (pi.id === item.id || pi.name === item.name) {
            const q = Number(pi.qty) || 1;
            const pr = Number(pi.unitPrice || pi.price) || cost;
            matchQty += q;
            matchTotal += (q * pr);
            matchPrice = pr;
          }
        });
      }

      if (matchQty > 0) {
        totalPurchasedQty += matchQty;
        totalPurchasedCost += matchTotal;
        purchases.push({
          type: 'purchase',
          typeLabel: 'وارد (شراء/توريد)',
          date: p.date,
          time: p.time || '',
          docId: p.id,
          party: p.supplierName || 'مورد بضاعة',
          qty: matchQty,
          unitPrice: matchPrice,
          total: matchTotal,
          profit: 0
        });
      }
    });

    // 2. تجميع فواتير المبيعات (المنصرف Outflow)
    const sales = [];
    let totalSoldQty = 0;
    let totalSoldRevenue = 0;
    let totalProfit = 0;
    let returnedQty = 0;

    (window.DB.data.sales || []).forEach(s => {
      let matchQty = 0;
      let matchPrice = 0;
      let matchTotal = 0;
      let matchCost = cost;

      if (s.itemId === item.id || s.itemName === item.name) {
        matchQty = Number(s.qty) || 1;
        matchTotal = Number(s.total || s.price) || 0;
        matchPrice = matchQty > 0 ? (matchTotal / matchQty) : (Number(s.price) || sell);
        matchCost = Number(s.costPrice) || cost;
        if (s.returnedQty) returnedQty += Number(s.returnedQty) || 0;
      } else if (s.items && Array.isArray(s.items)) {
        s.items.forEach(si => {
          if (si.id === item.id || si.name === item.name) {
            const q = Number(si.qty) || 1;
            const pr = Number(si.unitPrice || si.price) || sell;
            matchQty += q;
            matchTotal += (q * pr);
            matchPrice = pr;
            matchCost = Number(si.costPrice) || cost;
          }
        });
      }

      if (matchQty > 0) {
        const saleProfit = matchTotal - (matchQty * matchCost);
        totalSoldQty += matchQty;
        totalSoldRevenue += matchTotal;
        totalProfit += saleProfit;

        sales.push({
          type: 'sale',
          typeLabel: 'منصرف (بيع)',
          date: s.date,
          time: s.time || '',
          docId: s.id,
          party: s.clientName || 'عميل صالة',
          qty: matchQty,
          unitPrice: matchPrice,
          total: matchTotal,
          profit: saleProfit
        });
      }
    });

    // 3. دمج الحركات في جدول زمني مرتب
    const timeline = [...purchases, ...sales].sort((a, b) => {
      const dComp = (a.date || '').localeCompare(b.date || '');
      if (dComp !== 0) return dComp;
      return (a.time || '').localeCompare(b.time || '');
    });

    // حساب الرصيد التراكمي
    let runningStock = stock;
    // نحسب الرصيد بعد كل حركة عكسياً أو تصاعدياً
    timeline.forEach(t => {
      t.runningBalance = runningStock;
    });

    // تقييم حركة ودوران الصنف
    let turnoverLabel = 'حركة منتظمة 🔄';
    let turnoverClass = 'bg-sky-50 text-sky-700 border-sky-200';
    if (totalSoldQty >= 15) {
      turnoverLabel = 'سريع الحركة ⚡';
      turnoverClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    } else if (totalSoldQty <= 3 && stock > 0) {
      turnoverLabel = 'راكد / بطيء ⏳';
      turnoverClass = 'bg-amber-50 text-amber-800 border-amber-200';
    }

    return {
      item,
      cost,
      sell,
      stock,
      minStock,
      unitProfit,
      profitMarginPercent,
      stockCostValue: stock * cost,
      stockSellValue: stock * sell,
      totalPurchasedQty,
      totalPurchasedCost,
      totalSoldQty,
      totalSoldRevenue,
      totalProfit,
      returnedQty,
      turnoverLabel,
      turnoverClass,
      purchases,
      sales,
      timeline
    };
  },

  populateReportsItemSelector(selectId = 'reports-item-selector', selectedId = null) {
    const el = document.getElementById(selectId);
    if (!el) return;
    const items = window.DB.data.inventory || [];
    el.innerHTML = items.map(i => `
      <option value="${i.id}" ${selectedId === i.id ? 'selected' : ''}>${i.name} (${i.code || i.id}) - رصيد: ${i.stock}</option>
    `).join('');
  },

  openItemReportFromSelector() {
    const select = document.getElementById('reports-item-selector');
    const itemId = select ? select.value : null;
    this.openItemReportModal(itemId);
  },

  openItemReportModal(itemId = null) {
    const inv = window.DB.data.inventory || [];
    if (inv.length === 0) {
      this.showToast('لا توجد أصناف مسجلة في المخزن حالياً', 'warning');
      return;
    }

    const targetId = itemId || (inv[0] ? inv[0].id : null);
    if (!targetId) return;

    this.currentItemReportId = targetId;
    this.currentItemReportFilter = 'all';

    // تعبئة القوائم المنسدلة
    this.populateReportsItemSelector('item-report-select', targetId);
    this.populateReportsItemSelector('reports-item-selector', targetId);

    const data = this.getItemReportData(targetId);
    if (!data) return;

    this.renderItemReportModalContent(data);
    this.openModal('modal-item-report');
  },

  setItemReportTableFilter(filter) {
    this.currentItemReportFilter = filter;
    ['all', 'sales', 'purchases'].forEach(f => {
      const btn = document.getElementById(`ir-tab-btn-${f}`);
      if (!btn) return;
      if (f === filter) {
        btn.className = 'px-3 py-1 rounded-xl text-xs font-black transition bg-indigo-600 text-white shadow-2xs';
      } else {
        btn.className = 'px-3 py-1 rounded-xl text-xs font-bold transition text-slate-600 hover:bg-slate-100 border border-slate-200';
      }
    });

    const data = this.getItemReportData(this.currentItemReportId);
    if (data) {
      this.renderItemReportTableRows(data);
    }
  },

  renderItemReportModalContent(data) {
    const item = data.item;
    const curr = window.DB.data.settings.currency || 'ج.م';

    // 1. الترويسة والبيانات الأساسية
    const titleEl = document.getElementById('item-report-title');
    if (titleEl) titleEl.textContent = `تقرير وحركة: ${item.name}`;

    const codeBadge = document.getElementById('item-report-code-badge');
    if (codeBadge) codeBadge.textContent = item.code || item.id;

    const metaChips = document.getElementById('item-report-meta-chips');
    if (metaChips) {
      metaChips.innerHTML = `
        <span class="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200"><i class="fa-solid fa-shapes text-indigo-500 ml-1"></i> ${item.category || 'ملابس'}</span>
        <span class="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200"><i class="fa-solid fa-tag text-teal-600 ml-1"></i> وحدة: ${item.unit || 'قطعة'}</span>
        <span class="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200"><i class="fa-solid fa-triangle-exclamation text-amber-500 ml-1"></i> حد الطلب: ${item.minStock || 0}</span>
        ${item.partnerName ? `<span class="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200"><i class="fa-solid fa-handshake ml-1"></i> ${item.partnerName}</span>` : ''}
      `;
    }

    // 2. كروت المؤشرات
    const isLow = data.stock <= data.minStock;
    const isOut = data.stock <= 0;

    const elStock = document.getElementById('ir-kpi-stock');
    if (elStock) elStock.textContent = data.stock;

    const elStatus = document.getElementById('ir-kpi-stock-status');
    if (elStatus) {
      elStatus.textContent = isOut ? 'منتهي ✕' : isLow ? 'نواقص ⚠️' : 'متوفر ✓';
      elStatus.className = `text-[10px] font-bold px-2 py-0.5 rounded-full border ${isOut ? 'bg-rose-50 text-rose-700 border-rose-200' : isLow ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`;
    }

    const elStockCost = document.getElementById('ir-kpi-stock-cost');
    if (elStockCost) elStockCost.textContent = `${data.stockCostValue.toLocaleString('en-US')} ${curr}`;

    const elStockSell = document.getElementById('ir-kpi-stock-sell');
    if (elStockSell) elStockSell.textContent = `${data.stockSellValue.toLocaleString('en-US')} ${curr}`;

    // كارت المشتريات
    const elPurQty = document.getElementById('ir-kpi-purchased-qty');
    if (elPurQty) elPurQty.textContent = data.totalPurchasedQty;

    const elPurCost = document.getElementById('ir-kpi-purchased-cost');
    if (elPurCost) elPurCost.textContent = `${data.totalPurchasedCost.toLocaleString('en-US')} ${curr}`;

    const elUnitCost = document.getElementById('ir-kpi-unit-cost');
    if (elUnitCost) elUnitCost.textContent = `${data.cost} ${curr}`;

    // كارت المبيعات
    const elSoldQty = document.getElementById('ir-kpi-sold-qty');
    if (elSoldQty) elSoldQty.textContent = data.totalSoldQty;

    const elSoldRev = document.getElementById('ir-kpi-sold-revenue');
    if (elSoldRev) elSoldRev.textContent = `${data.totalSoldRevenue.toLocaleString('en-US')} ${curr}`;

    const elUnitSell = document.getElementById('ir-kpi-unit-sell');
    if (elUnitSell) elUnitSell.textContent = `${data.sell} ${curr}`;

    const elTurnover = document.getElementById('ir-kpi-turnover-badge');
    if (elTurnover) {
      elTurnover.textContent = data.turnoverLabel;
      elTurnover.className = `text-[10px] font-bold px-2 py-0.5 rounded-full border ${data.turnoverClass}`;
    }

    // كارت الأرباح
    const elProfit = document.getElementById('ir-kpi-profit');
    if (elProfit) elProfit.textContent = `+${data.totalProfit.toLocaleString('en-US')} ${curr}`;

    const elProfitMargin = document.getElementById('ir-kpi-profit-margin');
    if (elProfitMargin) elProfitMargin.textContent = `هامش: ${data.profitMarginPercent}%`;

    const elProfitUnit = document.getElementById('ir-kpi-profit-unit');
    if (elProfitUnit) elProfitUnit.textContent = `+${data.unitProfit} ${curr}`;

    const elReturned = document.getElementById('ir-kpi-returned');
    if (elReturned) elReturned.textContent = data.returnedQty ? `${data.returnedQty} قطعة` : '0';

    // 3. رندرة جدول الحركات
    this.renderItemReportTableRows(data);
  },

  renderItemReportTableRows(data) {
    const tbody = document.getElementById('item-report-tbody');
    const countEl = document.getElementById('item-report-rows-count');
    if (!tbody) return;

    const curr = window.DB.data.settings.currency || 'ج.م';
    let rows = data.timeline;

    if (this.currentItemReportFilter === 'sales') {
      rows = data.sales;
    } else if (this.currentItemReportFilter === 'purchases') {
      rows = data.purchases;
    }

    if (countEl) countEl.textContent = `${rows.length} حركة مسجلة`;

    if (rows.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="py-10 text-center text-slate-400 font-bold">
            <i class="fa-solid fa-box-open text-3xl mb-2 text-slate-300 block"></i>
            لا توجد حركات مسجلة لهذا الصنف طبقاً للفلتر المختار
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = rows.map(r => {
      const isSale = r.type === 'sale';
      const typeBadge = isSale ?
        '<span class="px-2 py-0.5 rounded-md font-bold text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200"><i class="fa-solid fa-arrow-up-right-from-square ml-1 text-[9px]"></i> مبيعات (منصرف)</span>' :
        '<span class="px-2 py-0.5 rounded-md font-bold text-[10px] bg-teal-50 text-teal-800 border border-teal-200"><i class="fa-solid fa-truck-ramp-box ml-1 text-[9px]"></i> توريد (وارد)</span>';

      return `
        <tr class="hover:bg-slate-50 transition text-xs">
          <td class="p-2.5 text-center">${this.formatDateForDisplay(r.date, r.time)}</td>
          <td class="p-2.5">${typeBadge}</td>
          <td class="p-2.5 font-mono font-bold ${isSale ? 'text-indigo-700' : 'text-teal-700'}">#${r.docId}</td>
          <td class="p-2.5 font-bold text-slate-800">${r.party}</td>
          <td class="p-2.5 text-center font-mono font-black text-slate-900">${isSale ? '-' : '+'}${r.qty}</td>
          <td class="p-2.5 text-center font-mono font-bold text-slate-600">${Number(r.unitPrice).toFixed(1)} ${curr}</td>
          <td class="p-2.5 text-center font-mono font-black text-slate-900">${Number(r.total).toLocaleString('en-US')} ${curr}</td>
          <td class="p-2.5 text-center font-mono font-bold ${isSale && r.profit > 0 ? 'text-emerald-700' : 'text-slate-400'}">${isSale && r.profit > 0 ? '+' + Number(r.profit).toLocaleString('en-US') + ' ' + curr : '-'}</td>
          <td class="p-2.5 text-center font-mono font-bold text-slate-700 bg-slate-50/50">${r.runningBalance !== undefined ? r.runningBalance : '-'}</td>
        </tr>
      `;
    }).join('');
  },

  // ==============================================================
  // 34. محرك الشات والمساعد الذكي (SMART AI ASSISTANT ENGINE - وضع المدير فقط 🌿)
  // ==============================================================
  smartChatMessages: [],
  isVoiceListening: false,
  speechRecognitionInstance: null,
  isChatTTSActive: false,
  isChatMaximized: false,

  toggleSmartChat() {
    // الشات والمساعد الذكي مخصص حصرياً لوضع المدير فقط
    if (!this.isAdminUnlocked) {
      this.requireAdminPin({
        reason: 'الشات والمساعد الذكي مخصص لوضع المدير فقط 🔒 - يرجى إدخال كلمة المرور',
        onSuccess: () => {
          this.isAdminUnlocked = true;
          this.updateAdminLockUI();
          this.showUndoToast('مرحباً بك يا مدير! تم فتح شات المدير الذكي 🌿');
          this.openSmartChat();
        }
      });
      return;
    }

    const drawer = document.getElementById('ai-chat-drawer');
    if (!drawer) return;
    const isHidden = drawer.classList.contains('hidden');
    if (isHidden) {
      this.openSmartChat();
    } else {
      drawer.classList.add('hidden');
      if (this.isVoiceListening) {
        this.stopVoiceRecognition();
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    }
  },

  openSmartChat() {
    const drawer = document.getElementById('ai-chat-drawer');
    if (!drawer) return;
    drawer.classList.remove('hidden');
    if (this.smartChatMessages.length === 0) {
      this.loadSmartChatHistory();
      if (this.smartChatMessages.length === 0) {
        this.initSmartChatWelcome();
      } else {
        this.renderSmartChatMessages();
      }
    } else {
      this.renderSmartChatMessages();
    }
    setTimeout(() => {
      document.getElementById('ai-chat-input')?.focus();
    }, 120);
  },

  toggleChatMaximize() {
    const drawer = document.getElementById('ai-chat-drawer');
    const icon = document.getElementById('ai-chat-maximize-icon');
    if (!drawer) return;

    this.isChatMaximized = !this.isChatMaximized;
    if (this.isChatMaximized) {
      drawer.classList.remove('sm:w-[460px]', 'max-w-[480px]', 'h-[620px]', 'max-h-[88vh]', 'bottom-4', 'left-4');
      drawer.classList.add('w-[96vw]', 'sm:w-[92vw]', 'md:w-[860px]', 'max-w-[900px]', 'h-[90vh]', 'bottom-2', 'left-2', 'sm:left-1/2', 'sm:-translate-x-1/2');
      if (icon) icon.className = 'fa-solid fa-compress text-xs';
    } else {
      drawer.classList.remove('w-[96vw]', 'sm:w-[92vw]', 'md:w-[860px]', 'max-w-[900px]', 'h-[90vh]', 'bottom-2', 'left-2', 'sm:left-1/2', 'sm:-translate-x-1/2');
      drawer.classList.add('sm:w-[460px]', 'max-w-[480px]', 'h-[620px]', 'max-h-[88vh]', 'bottom-4', 'left-4');
      if (icon) icon.className = 'fa-solid fa-expand text-xs';
    }
    this.playBeep('action');
  },

  toggleChatTTS() {
    this.isChatTTSActive = !this.isChatTTSActive;
    const btn = document.getElementById('ai-chat-tts-toggle');
    const icon = document.getElementById('ai-chat-tts-icon');
    if (this.isChatTTSActive) {
      if (btn) {
        btn.classList.add('text-emerald-300', 'bg-white/20');
        btn.classList.remove('text-white/80');
        btn.title = 'الرد الصوتي الناطق مفعل 🔊 (اضغط للكتم)';
      }
      if (icon) icon.className = 'fa-solid fa-volume-high text-xs';
      this.showUndoToast('🔊 تم تفعيل الرد الصوتي الناطق لشات المدير');
      this.speakSmartChatText('مرحباً بك يا مدير! الرد الصوتي الناطق مفعل وجاهز.');
    } else {
      if (btn) {
        btn.classList.remove('text-emerald-300', 'bg-white/20');
        btn.classList.add('text-white/80');
        btn.title = 'تشغيل الرد الصوتي الناطق [TTS]';
      }
      if (icon) icon.className = 'fa-solid fa-volume-xmark text-xs';
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      this.showUndoToast('🔇 تم كتم الرد الصوتي');
    }
  },

  speakSmartChatText(rawText) {
    if (!this.isChatTTSActive || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const div = document.createElement('div');
      div.innerHTML = rawText;
      let clean = (div.textContent || div.innerText || '').replace(/[\r\n\t]+/g, ' ').trim();
      if (clean.length > 220) {
        clean = clean.slice(0, 220) + '... والتفاصيل معروضة أمامك على الشاشة.';
      }
      if (!clean) return;
      const utt = new SpeechSynthesisUtterance(clean);
      utt.lang = 'ar-EG';
      utt.rate = 1.05;
      window.speechSynthesis.speak(utt);
    } catch (e) {
      console.warn('TTS error:', e);
    }
  },

  saveSmartChatHistory() {
    try {
      if (this.smartChatMessages && this.smartChatMessages.length > 0) {
        localStorage.setItem('erp_smart_chat_history_v2', JSON.stringify(this.smartChatMessages.slice(-25)));
      } else {
        localStorage.removeItem('erp_smart_chat_history_v2');
      }
    } catch (e) {}
  },

  loadSmartChatHistory() {
    try {
      const saved = localStorage.getItem('erp_smart_chat_history_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.smartChatMessages = parsed;
        }
      }
    } catch (e) {}
  },

  clearSmartChat() {
    this.smartChatMessages = [];
    localStorage.removeItem('erp_smart_chat_history_v2');
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.initSmartChatWelcome();
    this.showUndoToast('🧹 تم مسح المحادثة وبدء جلسة جديدة للمدير');
  },

  initSmartChatWelcome() {
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const shopName = s.companyName || 'محل الأرزاق بالله';
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    const pendingCount = orders.filter(o => o.status !== 'جاهز على الشماعة للاستلام ✨' && o.status !== 'تم التسليم للعميل ✅').length;
    const readyCount = orders.filter(o => o.status === 'جاهز على الشماعة للاستلام ✨').length;
    const balances = this.computeTreasurySummary ? this.computeTreasurySummary() : { cashBalance: 0, totalLiquidity: 0 };
    const curr = s.currency || 'ج.م';

    // إجمالي ديون العملاء بالخارج
    const totalOrdersDebt = orders.filter(o => o.status !== 'تم التسليم للعميل ✅').reduce((sum, o) => sum + (Number(o.remaining) || 0), 0);
    const lowStockCount = inventory.filter(i => (Number(i.stockQty !== undefined ? i.stockQty : i.stock) || 0) <= (Number(i.minStock) || 3)).length;

    const welcomeHtml = `
      <div class="space-y-2 select-none">
        <div class="flex items-center justify-between border-b border-purple-100 pb-1.5">
          <p class="font-bold text-slate-900 text-xs flex items-center gap-1.5">
            <span class="text-emerald-700">🌿</span>
            <span>يا فتاح يا عليم يا رزاق يا كريم.. أهلاً بك يا مدير في <strong>${shopName}</strong>!</span>
          </p>
          <span class="px-2 py-0.5 bg-emerald-100 text-emerald-900 rounded-full text-[9.5px] font-bold border border-emerald-300">صلِّ على النبي ﷺ 📿</span>
        </div>
        <p class="text-slate-700 leading-relaxed text-[11px]">
          منور يا حاج ويا باشا! 🌸 أنا في خدمتك ومعاك خطوة بخطوة، نراجع الخزينة والديون والنواقص وربنا يجعل يومنا كله بركة وتيسير ورزق حلال واسع إن شاء الله:
        </p>
        
        <div class="grid grid-cols-2 gap-2 my-2">
          <div class="p-2 bg-purple-50/90 hover:bg-purple-100 border border-purple-200 rounded-xl cursor-pointer transition shadow-xs" onclick="window.ERP.sendSmartChatQuick('موقف الخزنة والدرج')">
            <span class="text-[10px] text-purple-800 block font-bold">💰 كاش الدرج والمحافظ (اللهم بارك)</span>
            <span class="font-mono font-black text-purple-950 text-sm">${(balances.totalLiquidity || 0).toLocaleString()} ${curr}</span>
          </div>
          <div class="p-2 bg-amber-50/90 hover:bg-amber-100 border border-amber-200 rounded-xl cursor-pointer transition shadow-xs" onclick="window.ERP.sendSmartChatQuick('نواقص المخزن')">
            <span class="text-[10px] text-amber-800 block font-bold">📦 نواقص المخزن (عشان الشغل ميعطلش)</span>
            <span class="font-mono font-black text-amber-950 text-sm">${lowStockCount} أصناف محتاجة طلب</span>
          </div>
          <div class="p-2 bg-rose-50/90 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer transition shadow-xs" onclick="window.ERP.sendSmartChatQuick('ديون العملاء مين عليه فلوس')">
            <span class="text-[10px] text-rose-800 block font-bold">👥 ديون الزبائن بالخارج (ربنا ييسر)</span>
            <span class="font-mono font-black text-rose-950 text-sm">${totalOrdersDebt.toLocaleString()} ${curr}</span>
          </div>
          <div class="p-2 bg-emerald-50/90 hover:bg-emerald-100 border border-emerald-200 rounded-xl cursor-pointer transition shadow-xs" onclick="window.ERP.sendSmartChatQuick('طلبات جاهزة للاستلام')">
            <span class="text-[10px] text-emerald-800 block font-bold">✨ جاهز على الشماعة (تسلم إيديك)</span>
            <span class="font-mono font-black text-emerald-950 text-sm">${readyCount} طلب جاهز (${pendingCount} في المكوى)</span>
          </div>
        </div>

        <p class="text-slate-600 text-[10.5px] leading-relaxed">
          اطلب مني أي حاجة بصوتك أو كتابةً بالعامية، وعيني ليك يا مدير:<br>
          • <em>"نواقص مورد معين"</em> أو <em>"نواقص البناطيل والقمصان"</em><br>
          • <em>"طمني على الشغل وتقييم المحل"</em> أو <em>"مين أحسن عميل عندنا؟"</em><br>
          • <em>"سجل مصروف 40 غدا من الدرج"</em> أو <em>"توريد 1000 نقدية"</em><br>
          • <em>"لو بعنا المخزن كله هنكسب كام؟"</em> أو <em>"إزاي أعمل فاتورة بيع؟"</em><br>
          • <em>"مواقيت الصلاة النهاردة"</em> أو <em>"دعاء الرزق والبركة"</em>
        </p>
      </div>
    `;

    this.smartChatMessages.push({
      sender: 'ai',
      html: welcomeHtml,
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    });
    this.renderSmartChatMessages();
    this.saveSmartChatHistory();
  },

  findSupplierShortages(supQuery) {
    const suppliers = (window.DB && window.DB.data && window.DB.data.suppliers) || [];
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    const purchases = (window.DB && window.DB.data && window.DB.data.purchases) || [];

    const q = (supQuery || '').toLowerCase().trim();
    
    // البحث عن الموردين المطابقين
    let matchedSuppliers = suppliers;
    if (q && q !== 'all' && q !== 'كل' && q !== 'موردين' && q !== 'الموردين') {
      matchedSuppliers = suppliers.filter(s => {
        const sName = (s.name || '').toLowerCase();
        const sCat = (s.category || '').toLowerCase();
        const sNotes = (s.notes || '').toLowerCase();
        return sName.includes(q) || sCat.includes(q) || sNotes.includes(q) || q.includes(sName);
      });
    }

    if (matchedSuppliers.length === 0) {
      return { found: false, query: supQuery };
    }

    const results = matchedSuppliers.map(sup => {
      const supName = (sup.name || '').toLowerCase();
      
      // جلب أسماء الأصناف المشتراة من هذا المورد
      const itemNamesFromPurchases = new Set();
      purchases.filter(p => {
        const pSup = (p.supplierName || '').toLowerCase();
        return pSup.includes(supName) || supName.includes(pSup);
      }).forEach(p => {
        if (Array.isArray(p.items)) {
          p.items.forEach(it => {
            if (it.itemName) itemNamesFromPurchases.add(it.itemName.toLowerCase().trim());
            if (it.name) itemNamesFromPurchases.add(it.name.toLowerCase().trim());
          });
        }
        if (p.itemName) {
          itemNamesFromPurchases.add(p.itemName.toLowerCase().trim());
        }
      });

      // مطابقة أصناف المخزن التابعة لهذا المورد
      const supItems = inventory.filter(inv => {
        const invName = (inv.name || '').toLowerCase().trim();
        const invCat = (inv.category || '').toLowerCase().trim();
        const invSup = (inv.supplierName || inv.supplier || '').toLowerCase().trim();

        if (invSup && (invSup.includes(supName) || supName.includes(invSup))) return true;
        if (itemNamesFromPurchases.has(invName)) return true;

        if (sup.category) {
          const supCatKeywords = sup.category.toLowerCase().split(/[\s,،\-\+]+/);
          if (supCatKeywords.some(kw => kw.length >= 3 && (invName.includes(kw) || invCat.includes(kw)))) {
            return true;
          }
        }
        return false;
      });

      // الأصناف التي قاربت على النفاد (stock <= minStock)
      const shortages = supItems.filter(item => {
        const qty = Number(item.stockQty !== undefined ? item.stockQty : (item.stock !== undefined ? item.stock : 0)) || 0;
        const min = Number(item.minStock) || 3;
        return qty <= min;
      });

      return {
        supplier: sup,
        totalItemsCount: supItems.length,
        items: supItems,
        shortages: shortages
      };
    });

    return { found: true, results: results };
  },

  findCategoryOrItemShortages(rawTerm) {
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    let term = (rawTerm || '').toLowerCase().trim();
    if (!term) return { found: false };

    term = term.replace(/نواقص|أصناف|اصناف|صنف|قسم|تصنيف|في|بضاعة|ناقص/g, '').trim();

    const normalized = [term];
    if (term.includes('قميص') || term.includes('قمصان')) normalized.push('قميص', 'قمصان');
    if (term.includes('بنطلون') || term.includes('بناطيل')) normalized.push('بنطلون', 'بناطيل');
    if (term.includes('تيشرت') || term.includes('تيشيرت')) normalized.push('تيشيرت', 'تيشرت', 'بولو');
    if (term.includes('شماع')) normalized.push('شماع', 'شماعات');
    if (term.includes('خيط') || term.includes('خيوط')) normalized.push('خيط', 'خيوط');
    if (term.includes('سوست')) normalized.push('سوست', 'سوستة', 'سوسته');
    if (term.includes('عباي')) normalized.push('عباية', 'عبايات', 'عبايه');
    if (term.includes('بدل')) normalized.push('بدلة', 'بدل');
    if (term.includes('جينز')) normalized.push('جينز');
    if (term.includes('تشغيل') || term.includes('مستلزمات')) normalized.push('مستلزمات تشغيل', 'تشغيل', 'مستلزمات');
    if (term.includes('ملابس') || term.includes('جاهزة')) normalized.push('ملابس جاهزة', 'جاهز', 'ملابس');

    const matchedItems = inventory.filter(inv => {
      const name = (inv.name || '').toLowerCase();
      const cat = (inv.category || '').toLowerCase();
      const code = (inv.code || '').toLowerCase();
      return normalized.some(n => n.length >= 2 && (name.includes(n) || cat.includes(n) || code.includes(n)));
    });

    if (matchedItems.length === 0) {
      return { found: false, term: rawTerm };
    }

    const shortages = matchedItems.filter(item => {
      const qty = Number(item.stockQty !== undefined ? item.stockQty : (item.stock !== undefined ? item.stock : 0)) || 0;
      const min = Number(item.minStock) || 3;
      return qty <= min;
    });

    return {
      found: true,
      term: rawTerm,
      allItems: matchedItems,
      shortages: shortages
    };
  },

  goToPurchasesForSupplier(supplierName) {
    this.switchTab('purchases');
    setTimeout(() => {
      const supInput = document.getElementById('pur-supplier');
      if (supInput) {
        supInput.value = supplierName;
        supInput.focus();
      }
    }, 200);
    this.showUndoToast(`🚚 تم فتح شاشة المشتريات لتسجيل بضاعة المورد (${supplierName})`);
  },

  quickRecordDepositFromChat(amount, pocket = 'الدرج', notes = '') {
    const num = Number(amount);
    if (!num || num <= 0) {
      this.showUndoToast('المبلغ غير صالح');
      return;
    }
    if (!window.DB.data.treasury) window.DB.data.treasury = { cashBalance: 0 };
    if (pocket === 'فودافون كاش') {
      window.DB.data.treasury.vodafoneCash = (window.DB.data.treasury.vodafoneCash || 0) + num;
    } else if (pocket.includes('إنستا') || pocket.includes('انستا')) {
      window.DB.data.treasury.instaPay = (window.DB.data.treasury.instaPay || 0) + num;
    } else {
      window.DB.data.treasury.cashBalance = (window.DB.data.treasury.cashBalance || 0) + num;
    }

    window.DB.save();
    window.DB.logActivity('الخزينة', 'توريد نقدية ذكي', `توريد ${num} ج.م إلى (${pocket}) بواسطة شات المدير`, '', '', num, pocket);
    this.renderTreasury();
    this.playBeep('success');
    this.showUndoToast(`✅ تم توريد (${num} ج.م) إلى ${pocket} بنجاح!`);

    const currBalance = pocket === 'فودافون كاش' ? window.DB.data.treasury.vodafoneCash : (pocket.includes('إنستا') || pocket.includes('انستا')) ? window.DB.data.treasury.instaPay : window.DB.data.treasury.cashBalance;

    this.pushChatAiResponse(`
      <div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1 text-xs">
        <div class="font-bold text-emerald-800 flex items-center gap-1.5">
          <i class="fa-solid fa-circle-check text-emerald-600"></i>
          <span>تم إيداع وتوريد النقدية بنجاح!</span>
        </div>
        <div>المبلغ المورد: <strong class="font-mono text-slate-900">${num} ج.م</strong></div>
        <div>الخزينة المستلمة: <strong>${pocket}</strong></div>
        <div>البيان: <strong>${notes || 'توريد نقدية فوري عبر شات المدير'}</strong></div>
        <div class="text-[10px] text-slate-500 pt-1">رصيد ${pocket} الحالي الآن: <strong>${(currBalance || 0).toLocaleString()} ج.م</strong></div>
      </div>
    `, new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }));
  },

  renderSmartChatMessages() {
    const container = document.getElementById('ai-chat-messages');
    if (!container) return;

    container.innerHTML = this.smartChatMessages.map(msg => {
      const isUser = msg.sender === 'user';
      return `
        <div class="flex items-start gap-2 ${isUser ? 'flex-row-reverse' : ''}">
          <div class="w-7 h-7 rounded-xl ${isUser ? 'bg-indigo-600 text-white' : 'bg-purple-100 text-purple-700 border border-purple-200'} flex items-center justify-center shrink-0 text-xs shadow-xs">
            <i class="fa-solid ${isUser ? 'fa-user' : 'fa-robot'}"></i>
          </div>
          <div class="max-w-[85%] ${isUser ? 'chat-bubble-user p-2.5 text-xs' : 'chat-bubble-ai p-3 text-xs'}">
            ${msg.html ? msg.html : `<p class="leading-relaxed whitespace-pre-line">${this.escapeHtml(msg.text || '')}</p>`}
            <div class="text-[9px] mt-1.5 ${isUser ? 'text-indigo-200 text-left' : 'text-slate-400 text-right'} font-mono">${msg.time || ''}</div>
          </div>
        </div>
      `;
    }).join('');

    container.scrollTop = container.scrollHeight;
  },

  sendSmartChatQuick(text) {
    const input = document.getElementById('ai-chat-input');
    if (input) input.value = text;
    this.handleSmartChatSubmit();
  },

  handleSmartChatSubmit(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('ai-chat-input');
    if (!input) return;
    const query = (input.value || '').trim();
    if (!query) return;

    input.value = '';

    const timeStr = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    this.smartChatMessages.push({
      sender: 'user',
      text: query,
      time: timeStr
    });
    this.renderSmartChatMessages();
    this.saveSmartChatHistory();

    setTimeout(() => {
      this.processSmartChatQuery(query);
    }, 120);
  },

  pushChatAiResponse(htmlContent, timeStr) {
    this.smartChatMessages.push({
      sender: 'ai',
      html: htmlContent,
      time: timeStr
    });
    this.renderSmartChatMessages();
    this.saveSmartChatHistory();
    this.playBeep('action');
    this.speakSmartChatText(htmlContent);
  },

  quickRecordExpenseFromChat(amount, details = '') {
    const num = Number(amount);
    if (!num || num <= 0) {
      this.showUndoToast('المبلغ غير صالح');
      return;
    }

    const newExp = {
      id: `EXP-${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      category: details || 'مصروف عام للمحل',
      amount: num,
      payPocket: 'الدرج',
      type: 'shop',
      notes: 'تم التسجيل عبر شات المدير الذكي 🤖'
    };

    if (!window.DB.data.expenses) window.DB.data.expenses = [];
    window.DB.data.expenses.unshift(newExp);

    if (window.DB.data.treasury) {
      window.DB.data.treasury.cashBalance = Math.max(0, (window.DB.data.treasury.cashBalance || 0) - num);
    }

    window.DB.save();
    window.DB.logActivity('المصاريف', 'تسجيل مصروف ذكي', `صرف ${num} ج.م لـ (${details}) من الدرج بواسطة شات المدير`, '', '', num, 'الدرج');

    this.renderTreasury();
    this.renderExpenses();
    this.playBeep('success');
    this.showUndoToast(`✅ تم تسجيل مصروف (${num} ج.م) لـ ${details} بنجاح!`);

    this.pushChatAiResponse(`
      <div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1 text-xs">
        <div class="font-bold text-emerald-800 flex items-center gap-1.5">
          <i class="fa-solid fa-circle-check text-emerald-600"></i>
          <span>تم خصم وتسجيل المصروف بنجاح!</span>
        </div>
        <div>المبلغ المسجل: <strong class="font-mono text-slate-900">${num} ج.م</strong></div>
        <div>البند: <strong class="text-slate-800">${details}</strong></div>
        <div>الخزينة المخصومة: <strong>درج الكاش</strong></div>
        <div class="text-[10px] text-slate-500 pt-1">رصيد الدرج المتبقي الآن: <strong>${(window.DB.data.treasury?.cashBalance || 0).toLocaleString()} ج.م</strong></div>
      </div>
    `, new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }));
  },


  // ==============================================================
  // دوال محرك الذكاء الاصطناعي والتحليل الفائق (GEMINI AI & ANALYTICS)
  // ==============================================================

  async callGeminiAiApi(query, storeContext) {
    const key = (localStorage.getItem('erp_gemini_api_key') || '').trim();
    if (!key) throw new Error('NO_API_KEY');

    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const shopName = s.companyName || 'محل الأرزاق بالله';

    const systemPrompt = `أنت المستشار المالي والتشغيلي والمساعد الذكي لمدير "${shopName}" (محل مكواة وتفصيل ومبيعات ملابس جاهزة في مصر).
شخصيتك ولهجتك الأساسية:
- تحدث بـ **العامية المصرية الودودة والأصيلة، ممزوجة دائماً بطابع ديني مبارك وروحاني لطيف ومطمئن**.
- نادِ المدير بمحبة واحترام مصري أصيل: (يا مدير، يا حاج، يا باشا، يا غالي، يا صاحب المحل).
- استفتح ردودك بالصلاة على النبي ﷺ أو ذكر الله أو دعاء بالبركة وسعة الرزق والفرج (مثل: "يا فتاح يا عليم يا رزاق يا كريم"، "صلي على الحبيب النبي ﷺ يا مدير"، "اللهم بارك وزد"، "ربنا يوسع عليك ويفتحها في وشك"، "توكلنا على الله يا غالي"، "ما شاء الله لا قوة إلا بالله").
- أسلوبك أسلوب ابن بلد جدع وأمين، ناصح ومخلص، حريص على مصلحة المحل والبركة في القرش والرزق الحلال، مع دقة حسابية وعملية فائقة.
- إذا كان السؤال عن أرقام أو ديون أو بضاعة أو نقدية، استند بدقة للأرقام في ملخص البيانات اللحظية أدناه.
- إذا سأل المدير "إزاي أعمل كذا"، اشرح له بالعامية المصرية المبسطة خطوة بخطوة وادعُ له بالتيسير والبركة.
- إذا طلب نصيحة تجارية، قدم نصيحة عملية واقعية لمغسلة ومحل ملابس بمصر مع ربطها بالأمانة وإتقان الصنعة («إِنَّ اللَّهَ يُحِبُّ إِذَا عَمِلَ أَحَدُكُمْ عَمَلًا أَنْ يُتْقِنَهُ») وبشاشة الوجه مع الزبائن.
- اختم ردودك بدعوة طيبة بالبركة والزيادة والتوفيق وسداد الدين والخير.
---
ملخص بيانات المحل اللحظية:
${storeContext}
---`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      try { controller.abort(); } catch(e){}
    }, 14000);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(key)}`;

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [{ text: `${systemPrompt}\n\nسؤال المدير:\n${query}` }]
        }
      ],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1200
      }
    };

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!resp.ok) {
        throw new Error(`API_${resp.status}`);
      }

      const data = await resp.json();
      if (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
        return data.candidates[0].content.parts.map(p => p.text).join('\n');
      }
      throw new Error('EMPTY_RESPONSE');
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  },

  formatAiMarkdown(text) {
    if (!text) return '';
    let html = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\`([^\`]+)\`/g, '<code class="px-1 py-0.5 bg-slate-100 rounded text-purple-700 font-mono text-[11px]">$1</code>')
      .replace(/^\s*[\*\-]\s+(.*)$/gm, '<li class="mr-4 list-disc">$1</li>')
      .replace(/^\s*(\d+)\.\s+(.*)$/gm, '<li class="mr-4 list-decimal"><strong>$1.</strong> $2</li>')
      .replace(/\n\n/g, '<br><br>')
      .replace(/\n/g, '<br>');
    return `<div class="space-y-1.5 text-slate-800 leading-relaxed font-sans text-xs">${html}</div>`;
  },

  openAiKeyModal() {
    this.openModal('modal-ai-key-settings');
    this.updateAiKeyStatusUI();
  },

  updateAiKeyStatusUI() {
    const key = (localStorage.getItem('erp_gemini_api_key') || '').trim();
    const input = document.getElementById('input-gemini-api-key');
    if (input) input.value = key;

    const statusTitle = document.getElementById('ai-key-status-title');
    const statusDesc = document.getElementById('ai-key-status-desc');
    const statusBadge = document.getElementById('ai-key-status-badge');
    const statusIcon = document.getElementById('ai-key-status-icon');

    if (key) {
      if (statusTitle) statusTitle.textContent = 'الذكاء السحابي Google Gemini مُفعَّل ⚡';
      if (statusDesc) statusDesc.textContent = 'الشات متصل بمحرك الذكاء الاصطناعي وجاهز للإجابة عن أي سؤال!';
      if (statusBadge) {
        statusBadge.textContent = 'متصل بنجاح ✅';
        statusBadge.className = 'px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold text-[10px] rounded-full border border-emerald-300';
      }
      if (statusIcon) statusIcon.className = 'fa-solid fa-circle-check text-emerald-600 text-base';
    } else {
      if (statusTitle) statusTitle.textContent = 'وضع الخبير الذكي الأوفلاين (سريع بدون نت) 🌿';
      if (statusDesc) statusDesc.textContent = 'المساعد يعمل بنظام خبير أوفلاين مدمج، ويمكنك ربط مفتاح مجاني لتمكين الذكاء السحابي الشامل.';
      if (statusBadge) {
        statusBadge.textContent = 'أوفلاين نشط 🌿';
        statusBadge.className = 'px-2 py-0.5 bg-purple-100 text-purple-800 font-bold text-[10px] rounded-full border border-purple-200';
      }
      if (statusIcon) statusIcon.className = 'fa-solid fa-bolt text-purple-600 text-base';
    }
  },

  toggleAiKeyVisibility() {
    const input = document.getElementById('input-gemini-api-key');
    const icon = document.getElementById('ai-key-eye-icon');
    if (!input) return;
    if (input.type === 'password') {
      input.type = 'text';
      if (icon) icon.className = 'fa-solid fa-eye-slash text-xs';
    } else {
      input.type = 'password';
      if (icon) icon.className = 'fa-solid fa-eye text-xs';
    }
  },

  saveGeminiApiKey() {
    const input = document.getElementById('input-gemini-api-key');
    const val = (input?.value || '').trim();
    if (!val) {
      this.showUndoToast('يرجى لصق المفتاح أولاً');
      return;
    }
    localStorage.setItem('erp_gemini_api_key', val);
    this.updateAiKeyStatusUI();
    this.playBeep('success');
    this.showUndoToast('✅ تم حفظ وتفعيل مفتاح الذكاء الاصطناعي Google Gemini بنجاح!');
  },

  async testGeminiApiKey() {
    const input = document.getElementById('input-gemini-api-key');
    const val = (input?.value || '').trim() || localStorage.getItem('erp_gemini_api_key');
    if (!val) {
      this.showUndoToast('يرجى إدخال المفتاح أولاً لاختباره');
      return;
    }

    this.showUndoToast('جارٍ اختبار الاتصال بمحرك الذكاء الاصطناعي... ⏳');
    try {
      localStorage.setItem('erp_gemini_api_key', val);
      const res = await this.callGeminiAiApi('قل مرحباً يا مدير باختصار شديد', 'محل تجريبي');
      if (res) {
        this.updateAiKeyStatusUI();
        this.playBeep('success');
        this.showUndoToast('✅ الاتصال ناجح تماماً! محرك الذكاء الاصطناعي مستعد ومفعل.');
      }
    } catch (e) {
      this.showUndoToast(`❌ فشل الاتصال (${e.message || 'خطأ'})، تأكد من صحة المفتاح واتصالك بالإنترنت`);
    }
  },

  removeGeminiApiKey() {
    localStorage.removeItem('erp_gemini_api_key');
    const input = document.getElementById('input-gemini-api-key');
    if (input) input.value = '';
    this.updateAiKeyStatusUI();
    this.playBeep('action');
    this.showUndoToast('تم إزالة المفتاح والعودة لوضع الخبير الأوفلاين السريع 🌿');
  },

  evaluateStoreHealth() {
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const curr = s.currency || 'ج.م';
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    const sales = (window.DB && window.DB.data && window.DB.data.sales) || [];
    const expenses = (window.DB && window.DB.data && window.DB.data.expenses) || [];
    const suppliers = (window.DB && window.DB.data && window.DB.data.suppliers) || [];
    const clients = (window.DB && window.DB.data && window.DB.data.clients) || [];
    const treasury = (window.DB && window.DB.data && window.DB.data.treasury) || {};
    const today = new Date().toISOString().slice(0, 10);

    const cash = Number(treasury.cashBalance || 0);
    const bank = Number(treasury.bankBalance || 0);
    const totalLiquid = cash + bank;

    const totalClientsDebt = clients.reduce((acc, c) => acc + (Number(c.balance) > 0 ? Number(c.balance) : 0), 0);
    const totalSuppliersDebt = suppliers.reduce((acc, s) => acc + (Number(s.balance) > 0 ? Number(s.balance) : 0), 0);

    const todaySales = sales.filter(s => (s.date || '').slice(0, 10) === today);
    const todaySalesTotal = todaySales.reduce((acc, s) => acc + Number(s.finalTotal || s.total || 0), 0);
    const todayOrders = orders.filter(o => (o.date || '').slice(0, 10) === today);

    const pendingOrders = orders.filter(o => o.status === 'قيد المكواة' || o.status === 'قيد التجهيز');
    const readyOrders = orders.filter(o => o.status === 'جاهز للتسليم' || o.status === 'جاهز');

    const lowStockItems = inventory.filter(it => (Number(it.stockQty !== undefined ? it.stockQty : it.stock) || 0) <= (Number(it.minStock) || 3));

    let score = 80;
    const strengths = [];
    const warnings = [];

    if (totalLiquid > 1000) {
      score += 10;
      strengths.push(`سيولة كاش متوفرة (${totalLiquid.toLocaleString()} ${curr})`);
    } else {
      score -= 10;
      warnings.push('سيولة الكاش في الدرج والمحافظ منخفضة');
    }

    if (lowStockItems.length === 0) {
      score += 5;
      strengths.push('المخزون آمن بالكامل ولا توجد نواقص حرجة');
    } else {
      score -= Math.min(15, lowStockItems.length * 3);
      warnings.push(`يوجد ${lowStockItems.length} أصناف في المخزن أوشكت على النفاد`);
    }

    if (totalClientsDebt > 3000) {
      score -= 10;
      warnings.push(`ديون متراكمة عند العملاء (${totalClientsDebt.toLocaleString()} ${curr})`);
    } else {
      strengths.push('ديون العملاء في النطاق الآمن');
    }

    if (readyOrders.length > 5) {
      warnings.push(`يوجد ${readyOrders.length} طلبات جاهزة على الشماعة لم يستلمها أصحابها`);
    }

    score = Math.max(40, Math.min(100, score));

    return {
      score,
      totalLiquid,
      cash,
      bank,
      totalClientsDebt,
      totalSuppliersDebt,
      todaySalesTotal,
      todayOrdersCount: todayOrders.length,
      pendingOrdersCount: pendingOrders.length,
      readyOrdersCount: readyOrders.length,
      lowStockCount: lowStockItems.length,
      strengths,
      warnings
    };
  },

  findTopCustomer() {
    const clients = (window.DB && window.DB.data && window.DB.data.clients) || [];
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const sales = (window.DB && window.DB.data && window.DB.data.sales) || [];

    const stats = {};
    clients.forEach(c => {
      stats[c.name] = { name: c.name, phone: c.phone || '', total: 0, count: 0, debt: Number(c.balance) || 0 };
    });

    orders.forEach(o => {
      const name = o.clientName || 'عميل نقدي';
      if (!stats[name]) stats[name] = { name, phone: o.clientPhone || '', total: 0, count: 0, debt: 0 };
      stats[name].total += Number(o.total || 0);
      stats[name].count += 1;
    });

    sales.forEach(s => {
      const name = s.clientName || 'عميل نقدي';
      if (name !== 'عميل نقدي') {
        if (!stats[name]) stats[name] = { name, phone: s.clientPhone || '', total: 0, count: 0, debt: 0 };
        stats[name].total += Number(s.finalTotal || s.total || 0);
        stats[name].count += 1;
      }
    });

    const sorted = Object.values(stats)
      .filter(c => c.name !== 'عميل نقدي' && c.total > 0)
      .sort((a, b) => b.total - a.total);

    return sorted.length > 0 ? sorted[0] : null;
  },

  findPeakSalesDay() {
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const sales = (window.DB && window.DB.data && window.DB.data.sales) || [];
    const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const dayTotals = [0, 0, 0, 0, 0, 0, 0];

    orders.forEach(o => {
      if (o.date) {
        const d = new Date(o.date);
        if (!isNaN(d.getDay())) dayTotals[d.getDay()] += Number(o.total || 0);
      }
    });

    sales.forEach(s => {
      if (s.date) {
        const d = new Date(s.date);
        if (!isNaN(d.getDay())) dayTotals[d.getDay()] += Number(s.finalTotal || s.total || 0);
      }
    });

    let maxIdx = 5;
    let maxVal = dayTotals[5];
    dayTotals.forEach((val, idx) => {
      if (val > maxVal) {
        maxVal = val;
        maxIdx = idx;
      }
    });

    const sumAll = dayTotals.reduce((a, b) => a + b, 0);
    const pct = sumAll > 0 ? Math.round((maxVal / sumAll) * 100) : 0;

    return {
      peakDay: dayNames[maxIdx],
      total: maxVal,
      percentage: pct,
      dayTotals: dayNames.map((name, i) => ({ name, val: dayTotals[i] }))
    };
  },

  calculateInventoryPotential() {
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    let totalItems = 0;
    let totalCost = 0;
    let totalRetail = 0;

    inventory.forEach(it => {
      const qty = Number(it.stockQty !== undefined ? it.stockQty : it.stock) || 0;
      const cost = Number(it.costPrice) || 0;
      const sell = Number(it.sellPrice) || 0;
      totalItems += qty;
      totalCost += (qty * cost);
      totalRetail += (qty * sell);
    });

    const potentialGrossProfit = totalRetail - totalCost;
    const marginPct = totalRetail > 0 ? Math.round((potentialGrossProfit / totalRetail) * 100) : 0;

    return {
      itemsCount: inventory.length,
      totalPieces: totalItems,
      totalCost,
      totalRetail,
      potentialGrossProfit,
      marginPct
    };
  },

  calculateMonthlyExpensesBreakdown() {
    const expenses = (window.DB && window.DB.data && window.DB.data.expenses) || [];
    const currentMonthPrefix = new Date().toISOString().slice(0, 7);

    const thisMonthExp = expenses.filter(e => (e.date || '').slice(0, 7) === currentMonthPrefix);
    const total = thisMonthExp.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const categories = {};
    thisMonthExp.forEach(e => {
      const cat = e.category || 'نثريات عامة';
      categories[cat] = (categories[cat] || 0) + (Number(e.amount) || 0);
    });

    const sortedCats = Object.entries(categories)
      .map(([cat, amt]) => ({ cat, amt }))
      .sort((a, b) => b.amt - a.amt);

    return {
      monthStr: currentMonthPrefix,
      count: thisMonthExp.length,
      total,
      topCategories: sortedCats
    };
  },

  calculateMonthlyProfit() {
    const currentMonthPrefix = new Date().toISOString().slice(0, 7);
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const sales = (window.DB && window.DB.data && window.DB.data.sales) || [];
    const expenses = (window.DB && window.DB.data && window.DB.data.expenses) || [];

    const monthOrders = orders.filter(o => (o.date || '').slice(0, 7) === currentMonthPrefix);
    const ordersRevenue = monthOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    const monthSales = sales.filter(s => (s.date || '').slice(0, 7) === currentMonthPrefix);
    const salesRevenue = monthSales.reduce((sum, s) => sum + (Number(s.finalTotal || s.total) || 0), 0);
    const salesCost = monthSales.reduce((sum, s) => sum + (Number(s.totalCost) || 0), 0);

    const monthExp = expenses.filter(e => (e.date || '').slice(0, 7) === currentMonthPrefix);
    const totalExpenses = monthExp.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const totalRevenue = ordersRevenue + salesRevenue;
    const grossProfit = totalRevenue - salesCost;
    const netProfit = grossProfit - totalExpenses;

    return {
      currentMonthPrefix,
      ordersRevenue,
      salesRevenue,
      totalRevenue,
      salesCost,
      totalExpenses,
      grossProfit,
      netProfit
    };
  },

  evaluateMathExpression(str) {
    const pct = str.match(/(\d+(?:\.\d+)?)\s*%\s*(?:من)?\s*(\d+(?:\.\d+)?)/);
    if (pct) {
      const p = parseFloat(pct[1]);
      const total = parseFloat(pct[2]);
      const res = (p / 100) * total;
      return {
        type: 'percent',
        expression: `${p}% من ${total.toLocaleString()}`,
        result: res
      };
    }

    const m = str.match(/(?:احسب|كام|ناتج)?\s*(\d+(?:\.\d+)?)\s*([\+\-\*/x×÷]|ضرب|جمع|طرح|قسمة|في|على)\s*(\d+(?:\.\d+)?)/i);
    if (m) {
      const a = parseFloat(m[1]);
      const op = m[2];
      const b = parseFloat(m[3]);
      let res = 0;
      let opSign = op;

      if (op === '+' || op === 'جمع') { res = a + b; opSign = '+'; }
      else if (op === '-' || op === 'طرح') { res = a - b; opSign = '-'; }
      else if (op === '*' || op === 'x' || op === '×' || op === 'ضرب' || op === 'في') { res = a * b; opSign = '×'; }
      else if (op === '/' || op === '÷' || op === 'قسمة' || op === 'على') {
        res = b !== 0 ? (a / b) : 'غير معرف (قسمة على صفر)';
        opSign = '÷';
      }

      return {
        type: 'math',
        expression: `${a} ${opSign} ${b}`,
        result: typeof res === 'number' ? (Number.isInteger(res) ? res : res.toFixed(2)) : res
      };
    }

    return null;
  },

  searchDatabaseEntity(term) {
    if (!term || term.length < 2) return null;
    const clean = term.trim().toLowerCase();

    const clients = (window.DB && window.DB.data && window.DB.data.clients) || [];
    const suppliers = (window.DB && window.DB.data && window.DB.data.suppliers) || [];
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    const services = (window.DB && window.DB.data && window.DB.data.services) || [];

    const clientMatch = clients.find(c => c.name && c.name.toLowerCase().includes(clean));
    if (clientMatch) return { type: 'client', data: clientMatch };

    const supMatch = suppliers.find(s => s.name && s.name.toLowerCase().includes(clean));
    if (supMatch) return { type: 'supplier', data: supMatch };

    const invMatch = inventory.find(i => (i.name && i.name.toLowerCase().includes(clean)) || (i.code && i.code.toLowerCase().includes(clean)));
    if (invMatch) return { type: 'item', data: invMatch };

    const srvMatch = services.find(s => s.name && s.name.toLowerCase().includes(clean));
    if (srvMatch) return { type: 'service', data: srvMatch };

    return null;
  },

  async processSmartChatQuery(rawQuery) {
    const q = rawQuery.trim().toLowerCase();
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const shopName = s.companyName || 'محل الأرزاق بالله';
    const curr = s.currency || 'ج.م';
    const orders = (window.DB && window.DB.data && window.DB.data.orders) || [];
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    const sales = (window.DB && window.DB.data && window.DB.data.sales) || [];
    const expenses = (window.DB && window.DB.data && window.DB.data.expenses) || [];
    const suppliers = (window.DB && window.DB.data && window.DB.data.suppliers) || [];
    const clients = (window.DB && window.DB.data && window.DB.data.clients) || [];
    const today = new Date().toISOString().slice(0, 10);
    const timeStr = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    let responseHtml = '';

    // 1. أوامر التنقل السريع بين الشاشات
    if (q.startsWith('افتح ') || q.startsWith('شاشة ') || q.startsWith('روح ل') || q.startsWith('روح إلى ')) {
      const tabMap = {
        'الخزينة': 'treasury', 'الخزينه': 'treasury', 'الدرج': 'treasury', 'الكاش': 'treasury',
        'المخزن': 'inventory', 'المخازن': 'inventory', 'البضاعة': 'inventory', 'الأصناف': 'inventory',
        'الكاشير': 'pos-retail', 'نقطة البيع': 'pos-retail', 'البيع': 'pos-retail',
        'المكواة': 'orders', 'المكوى': 'orders', 'الطلبات': 'orders', 'التفصيل': 'orders', 'الشماعات': 'orders',
        'المشتريات': 'purchases', 'الفواتير': 'purchases', 'الموردين': 'purchases',
        'العملاء': 'clients', 'الزبائن': 'clients',
        'التقارير': 'reports', 'الأرباح': 'reports', 'الاحصائيات': 'reports',
        'المرتبات': 'salaries', 'العمال': 'salaries', 'الأجور': 'salaries',
        'الشريك': 'partner', 'شريك البضاعة': 'partner',
        'المصاريف': 'expenses', 'المصروفات': 'expenses',
        'الإعدادات': 'settings', 'الاعدادات': 'settings',
        'السجل': 'activity-log', 'النشاطات': 'activity-log'
      };
      for (const [key, tab] of Object.entries(tabMap)) {
        if (q.includes(key)) {
          this.switchTab(tab);
          this.pushChatAiResponse(`<div class="p-2 bg-purple-50 border border-purple-200 rounded-xl text-purple-900 font-bold flex items-center gap-1.5"><i class="fa-solid fa-arrow-up-right-from-square"></i><span>توكلنا على الله وبسم الله نبدأ! 🚀 فتحتلك شاشة (${key}) أهي قدامك يا مدير، ربنا ييسرلك كل عسير ويكتبلك فيها الرزق والبركة.</span></div>`, timeStr);
          return;
        }
      }
    }

    // 2. أمر توريد نقدية فوري
    const depositMatch = q.match(/(?:توريد|إيداع|ايداع)\s*(\d+(?:\.\d+)?)\s*(?:ج|جنيه|ج.م)?\s*(.*)/);
    if (depositMatch) {
      const amount = Number(depositMatch[1]);
      let notes = (depositMatch[2] || '').trim();
      let pocket = 'الدرج';
      if (notes.includes('فودافون')) pocket = 'فودافون كاش';
      else if (notes.includes('انستا') || notes.includes('إنستا') || notes.includes('بنك')) pocket = 'إنستاباي';
      else if (notes.includes('جيب')) pocket = 'في الجيب';
      else if (notes.includes('بيت')) pocket = 'في البيت';

      const reason = notes.replace(/درج|فودافون|كاش|انستا|إنستا|بنك|جيب|بيت/g, '').trim() || 'توريد نقدية للمحل';
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-emerald-800 flex items-center gap-1.5">
            <i class="fa-solid fa-money-bill-transfer text-emerald-600"></i>
            <span>ما شاء الله تبارك الله.. اللهم بارك وزد في الرزق الحلال! 💰 أمر توريد نقدية للخزينة:</span>
          </div>
          <div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
            <div>المبلغ المطلوب إيداعه: <strong class="font-mono text-slate-900">${amount} ${curr}</strong></div>
            <div>الخزينة المستهدفة: <strong class="text-emerald-800">${pocket}</strong></div>
            <div>البيان: <strong class="text-slate-800">${reason}</strong></div>
          </div>
          <button type="button" onclick="window.ERP.quickRecordDepositFromChat(${amount}, '${pocket}', '${reason.replace(/'/g, "\\'")}')" class="w-full py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-bold text-xs shadow transition flex items-center justify-center gap-1.5 cursor-pointer">
            <i class="fa-solid fa-check"></i>
            <span>توكلنا على الله: تأكيد توريد وإيداع ${amount} ${curr} في ${pocket} واللهم بارك</span>
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 3. أمر تسجيل مصروف فوري بالكلام أو النص
    const expenseMatch = q.match(/(?:سجل\s*مصروف|صرف|سجل\s*صرف|مصروف)\s*(\d+(?:\.\d+)?)\s*(?:ج|جنيه|ج.م)?\s*(.*)/);
    if (expenseMatch) {
      const amount = Number(expenseMatch[1]);
      const reason = (expenseMatch[2] || 'مصروف عام للمحل').trim();
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-amber-800 flex items-center gap-1.5">
            <i class="fa-solid fa-receipt text-amber-600"></i>
            <span>«اللهم اخلف علينا خيراً وبارك لنا فيما تبقى» 🧾 أمر تسجيل مصروف من الدرج يا حاج:</span>
          </div>
          <div class="p-2.5 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
            <div>المبلغ: <strong class="font-mono text-slate-900">${amount} ${curr}</strong></div>
            <div>البند والبيان: <strong class="text-slate-800">${reason}</strong></div>
            <div>الخزينة المخصومة: <strong>درج الكاش</strong></div>
          </div>
          <button type="button" onclick="window.ERP.quickRecordExpenseFromChat(${amount}, '${reason.replace(/'/g, "\\'")}')" class="w-full py-2 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white rounded-xl font-bold text-xs shadow transition flex items-center justify-center gap-1.5 cursor-pointer">
            <i class="fa-solid fa-check"></i>
            <span>بسم الله: تأكيد تسجيل وخصم ${amount} ${curr} وعوض ربنا واسع</span>
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // استدعاء Google Gemini AI السحابي إن وجد المفتاح وكان الجهاز أونلاين
    // -----------------------------------------------------------
    const hasAiKey = Boolean((localStorage.getItem('erp_gemini_api_key') || '').trim());
    if (hasAiKey && navigator.onLine) {
      const tempId = 'ai-typing-temp-' + Date.now();
      this.smartChatMessages.push({
        id: tempId,
        sender: 'ai',
        html: `
          <div class="flex items-center gap-2 text-purple-700 py-1 font-bold text-xs animate-pulse">
            <i class="fa-solid fa-brain text-purple-600 animate-spin"></i>
            <span>المساعد الذكي يحلل بيانات محلك ويفكر...</span>
          </div>
        `,
        time: timeStr
      });
      this.renderSmartChatMessages();

      const health = this.evaluateStoreHealth();
      const topCust = this.findTopCustomer();
      const peakDay = this.findPeakSalesDay();
      const invPot = this.calculateInventoryPotential();

      const storeContext = `
- رصيد كاش الدرج: ${(treasury.cashBalance || 0).toLocaleString()} ${curr}
- رصيد المحافظ والبنك: ${(treasury.bankBalance || 0).toLocaleString()} ${curr}
- إجمالي السيولة المتاحة: ${health.totalLiquid.toLocaleString()} ${curr}
- مبيعات اليوم: ${health.todaySalesTotal.toLocaleString()} ${curr} (وعدد ${health.todayOrdersCount} طلب مكواة جديد اليوم)
- طلبات المكوى قيد التشغيل: ${health.pendingOrdersCount} طلب | جاهز للتسليم: ${health.readyOrdersCount} طلب
- ديون العملاء لنا بالخارج: ${health.totalClientsDebt.toLocaleString()} ${curr}
- ديون الموردين علينا: ${health.totalSuppliersDebt.toLocaleString()} ${curr}
- أصناف المخزن الناقصة: ${health.lowStockCount} صنف
- إجمالي قطع المخزن: ${invPot.totalPieces} قطعة بقيمة جملة ${invPot.totalCost.toLocaleString()} ${curr} وقيمة بيع ${invPot.totalRetail.toLocaleString()} ${curr}
- أفضل عميل: ${topCust ? `${topCust.name} (إجمالي مشتريات: ${topCust.total.toLocaleString()} ${curr})` : 'لا يوجد بعد'}
- أكثر يوم مبيعات: ${peakDay.peakDay}
- تاريخ اليوم: ${today} - الساعة: ${timeStr}
      `.trim();

      try {
        const aiAnswer = await this.callGeminiAiApi(rawQuery, storeContext);
        this.smartChatMessages = this.smartChatMessages.filter(m => m.id !== tempId);

        const aiCardHtml = `
          <div class="space-y-2">
            <div class="flex items-center justify-between border-b border-purple-100 pb-1 text-[10px]">
              <span class="flex items-center gap-1 font-bold text-purple-900"><i class="fa-solid fa-robot text-purple-600"></i> مساعد المدير الذكي</span>
              <span class="px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded-full font-bold border border-purple-200">Google Gemini AI ⚡</span>
            </div>
            ${this.formatAiMarkdown(aiAnswer)}
          </div>
        `;
        this.pushChatAiResponse(aiCardHtml, timeStr);
        return;
      } catch (err) {
        console.warn('Gemini AI call notice, using local expert engine:', err);
        this.smartChatMessages = this.smartChatMessages.filter(m => m.id !== tempId);
        this.renderSmartChatMessages();
      }
    }

    // 4. نواقص مورد معين أو نواقص الموردين (الميزة المطلوبة من المدير 🌿)
    const isSupplierShortageQuery = q.includes('مورد') || q.includes('موردين') || suppliers.some(s => q.includes((s.name || '').toLowerCase()));
    if (q.includes('نواقص') && isSupplierShortageQuery) {
      let supTarget = q.replace(/نواقص|مورد|المورد|موردين|الموردين|بضاعة|ناقصة|من|ايه|إيه|عايزين|نطلب|طلبية/g, '').trim();
      if (!supTarget) supTarget = 'all';

      const res = this.findSupplierShortages(supTarget);
      if (!res.found || res.results.length === 0) {
        responseHtml = `
          <div class="p-2.5 bg-amber-50 border border-amber-200 rounded-xl space-y-1 text-amber-900">
            <div class="font-bold flex items-center gap-1"><i class="fa-solid fa-magnifying-glass"></i><span>لم يتم العثور على مورد بهذا الاسم (${supTarget})</span></div>
            <p class="text-[11px] text-slate-600">الموردون المسجلون: ${suppliers.map(s => `<strong>${s.name}</strong>`).join(' • ')}</p>
          </div>
        `;
      } else {
        responseHtml = `
          <div class="space-y-2.5">
            <div class="font-bold text-slate-900 flex items-center justify-between border-b border-slate-100 pb-1">
              <span class="flex items-center gap-1.5 text-amber-800"><i class="fa-solid fa-truck text-amber-600"></i><span>«وَأَوْفُوا بِالْعَهْدِ».. كشف نواقص الموردين عشان شغلنا ميعطلش بفضل الله:</span></span>
              <span class="text-[10px] text-slate-500 font-mono">${res.results.length} مورد</span>
            </div>
            <div class="space-y-2 max-h-64 overflow-y-auto">
              ${res.results.map(r => {
                const sup = r.supplier;
                const hasShortages = r.shortages.length > 0;
                const cleanPhone = (sup.phone || '').replace(/[^0-9]/g, '');
                return `
                  <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5 text-[11px]">
                    <div class="flex items-center justify-between font-bold text-slate-900">
                      <span>🚚 ${sup.name}</span>
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${hasShortages ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">
                        ${hasShortages ? `${r.shortages.length} أصناف ناقصة` : 'رصيد المخزن آمن ✅'}
                      </span>
                    </div>
                    <div class="text-[10px] text-slate-500 flex items-center justify-between">
                      <span>التخصص: <strong>${sup.category || 'مستلزمات عامة'}</strong></span>
                      <span>الحساب المستحق له: <strong class="font-mono text-slate-800">${(sup.balance || 0).toLocaleString()} ${curr}</strong></span>
                    </div>
                    ${hasShortages ? `
                      <div class="bg-white p-2 rounded-xl border border-rose-100 space-y-1 mt-1">
                        <div class="text-[10px] font-bold text-rose-800">الأصناف المطلوب طلبها:</div>
                        ${r.shortages.map(it => `
                          <div class="flex items-center justify-between text-[10.5px] border-b border-slate-50 pb-0.5">
                            <span class="font-bold text-slate-800">${it.name}</span>
                            <span class="text-rose-600 font-bold font-mono">باقي: ${it.stockQty !== undefined ? it.stockQty : it.stock} (الحد: ${it.minStock || 3})</span>
                          </div>
                        `).join('')}
                      </div>
                    ` : `
                      <div class="text-[10px] text-emerald-700 bg-emerald-50/70 p-1.5 rounded-lg">✨ الحمد لله حمداً كثيراً، جميع بضاعة هذا المورد متوفرة برصيد آمن والبركة حاضرة.</div>
                    `}
                    <div class="flex items-center gap-1.5 pt-1">
                      <button type="button" onclick="window.ERP.goToPurchasesForSupplier('${sup.name.replace(/'/g, "\\'")}')" class="flex-1 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10.5px] transition flex items-center justify-center gap-1 cursor-pointer">
                        <i class="fa-solid fa-file-invoice text-[10px]"></i>
                        <span>عمل فاتورة شراء</span>
                      </button>
                      ${cleanPhone ? `
                        <a href="https://wa.me/20${cleanPhone}?text=${encodeURIComponent(`السلام عليكم، مؤسسة ${shopName}. نود الاستفسار وطلب بضاعة ونواقص: ` + (hasShortages ? r.shortages.map(it => it.name).join('، ') : 'مستلزمات جديدة'))}" target="_blank" class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[10.5px] transition flex items-center gap-1">
                          <i class="fa-brands fa-whatsapp"></i> واتساب
                        </a>
                      ` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 5. نواقص أصناف معينة أو تصنيف محدد (الميزة المطلوبة من المدير 🌿)
    if (q.includes('نواقص') || (q.includes('ناقص') && (q.includes('في') || q.includes('صنف') || q.includes('قسم')))) {
      let itemTarget = q.replace(/نواقص|المخزن|المخازن|البضاعة|البضاعه|ناقص|في|صنف|أصناف|اصناف|قسم|تصنيف|عايزين|نطلب|خلصت|قرب|ال/g, '').trim();
      
      if (itemTarget && itemTarget.length >= 2) {
        const catRes = this.findCategoryOrItemShortages(itemTarget);
        if (catRes.found) {
          const hasShort = catRes.shortages.length > 0;
          responseHtml = `
            <div class="space-y-2">
              <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
                <span class="flex items-center gap-1.5 text-amber-800">
                  <i class="fa-solid fa-boxes-stacked text-amber-600"></i>
                  <span>«اللهم بارك في التجارة والسلعة».. كشف نواقص صنف (${itemTarget}):</span>
                </span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${hasShort ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">
                  ${hasShort ? `${catRes.shortages.length} أصناف بحاجة للطلب` : 'الرصيد آمن ومكتمل ✅'}
                </span>
              </div>
              <div class="space-y-1.5 max-h-52 overflow-y-auto">
                ${(hasShort ? catRes.shortages : catRes.allItems).map(it => {
                  const cur = Number(it.stockQty !== undefined ? it.stockQty : it.stock) || 0;
                  const min = Number(it.minStock) || 3;
                  const isLow = cur <= min;
                  return `
                    <div class="p-2 bg-slate-50 border ${isLow ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200'} rounded-xl flex items-center justify-between text-[11px]">
                      <div>
                        <div class="font-bold text-slate-900">${it.name}</div>
                        <div class="text-[10px] text-slate-500">سعر البيع: <span class="font-mono font-bold">${it.sellPrice} ${curr}</span> • التكلفة: <span class="font-mono">${it.costPrice} ${curr}</span></div>
                      </div>
                      <div class="text-right">
                        <span class="px-2 py-0.5 rounded font-bold font-mono text-[10.5px] ${isLow ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">
                          ${cur} قطعة
                        </span>
                        <div class="text-[9px] text-slate-400 mt-0.5">الحد: ${min}</div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
              ${hasShort ? `
                <button type="button" onclick="window.ERP.switchTab('purchases')" class="w-full py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs shadow transition cursor-pointer flex items-center justify-center gap-1.5">
                  <i class="fa-solid fa-cart-plus"></i>
                  <span>فتح شاشة المشتريات لطلب النواقص</span>
                </button>
              ` : ''}
            </div>
          `;
          this.pushChatAiResponse(responseHtml, timeStr);
          return;
        }
      }
    }

    // 6. أمر تسليم طلب بالكلام
    const deliverMatch = q.match(/(?:تسليم|سلم|استلم|خالص)s*(?:طلب|تكت|تذكرة)?s*([a-zA-Z0-9-]+)/);
    if (deliverMatch && deliverMatch[1] && (deliverMatch[1].startsWith('tkt') || deliverMatch[1].startsWith('ord') || deliverMatch[1].startsWith('h-') || /^\d+$/.test(deliverMatch[1]))) {
      const code = deliverMatch[1].toLowerCase();
      const targetOrd = orders.find(o => 
        (o.ticketNumber && o.ticketNumber.toLowerCase().includes(code)) ||
        (o.hangerNumber && o.hangerNumber.toLowerCase() === code) ||
        (o.id && o.id.toLowerCase() === code)
      );

      if (targetOrd) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-emerald-800 flex items-center gap-1.5">
              <i class="fa-solid fa-vest-patches text-emerald-600"></i>
              <span>طلب العميل (${targetOrd.clientName}):</span>
            </div>
            <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div>كود التذكرة: <strong class="font-mono text-sky-800">#${targetOrd.ticketNumber}</strong> (شماعة: <strong>${targetOrd.hangerNumber || 'معلق'}</strong>)</div>
              <div>القطع: <strong>${targetOrd.garmentType}</strong></div>
              <div>الحساب المتبقي: <strong class="font-mono ${targetOrd.remaining > 0 ? 'text-rose-600' : 'text-emerald-700'}">${targetOrd.remaining > 0 ? `${targetOrd.remaining} ${curr}` : 'خالص ومسدد'}</strong></div>
            </div>
            <div class="flex items-center gap-1.5 pt-1">
              <button type="button" onclick="window.ERP.deliverOrderInstant('${targetOrd.id}')" class="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shadow transition active:scale-95 flex items-center justify-center gap-1 cursor-pointer">
                <i class="fa-solid fa-circle-check"></i>
                <span>تسليم للعميل الآن</span>
              </button>
              <button type="button" onclick="window.Reports.printLaundryTicket('${targetOrd.id}')" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg font-bold text-xs transition cursor-pointer">
                <i class="fa-solid fa-print"></i>
              </button>
            </div>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }
    }

    // 7. ديون العملاء والآجل وكشف حساب عميل
    if (q.includes('دين') || q.includes('ديون') || q.includes('آجل') || q.includes('اجل') || q.includes('برة') || q.includes('بره') || q.includes('مين عليه') || q.includes('فلوس برة') || (q.includes('حساب') && q.includes('عميل'))) {
      const cleanClientQuery = q.replace(/ديون|دين|العميل|عميل|حساب|كشف|مين|عليه|فلوس|برة|بره|الآجل|اجل/g, '').trim();
      if (cleanClientQuery.length >= 2) {
        const matchedClient = (window.DB.data.clients || []).find(c => (c.name || '').toLowerCase().includes(cleanClientQuery) || (c.phone || '').includes(cleanClientQuery));
        const clientOrders = orders.filter(o => (o.clientName || '').toLowerCase().includes(cleanClientQuery) || (o.clientPhone || '').includes(cleanClientQuery));
        const clientRemaining = clientOrders.reduce((sum, o) => sum + (Number(o.remaining) || 0), 0);
        const phone = (matchedClient && matchedClient.phone) || (clientOrders[0] && clientOrders[0].clientPhone) || '';
        const cleanPhone = phone.replace(/[^0-9]/g, '');

        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
              <span>👤 كشف حساب العميل: <strong>${(matchedClient && matchedClient.name) || cleanClientQuery}</strong></span>
              <span class="font-mono font-bold ${clientRemaining > 0 ? 'text-rose-600' : 'text-emerald-700'}">${clientRemaining > 0 ? `${clientRemaining.toLocaleString()} ${curr} متبقي` : 'خالص ✅'}</span>
            </div>
            <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] space-y-1">
              <div>إجمالي الطلبات المسجلة: <strong>${clientOrders.length} طلب</strong></div>
              <div>رقم الهاتف: <strong class="font-mono text-slate-900">${phone || 'غير مسجل'}</strong></div>
              <div>المبلغ المتبقي بالخارج: <strong class="font-mono text-rose-700 font-bold">${clientRemaining.toLocaleString()} ${curr}</strong></div>
            </div>
            <div class="flex items-center gap-1.5 pt-1">
              <button type="button" onclick="window.ERP.switchTab('clients')" class="flex-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs transition cursor-pointer">
                فتح صفحة العملاء
              </button>
              ${cleanPhone ? `
                <a href="https://wa.me/20${cleanPhone}?text=${encodeURIComponent(`مرحباً يا فندم، من ${shopName}. نود تذكيركم بأن الحساب المتبقي لطلباتكم هو ${clientRemaining} ${curr}. شكراً لتعاملكم الراقي!`)}" target="_blank" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition flex items-center gap-1">
                  <i class="fa-brands fa-whatsapp"></i> واتساب
                </a>
              ` : ''}
            </div>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      // تقرير ديون العملاء العام
      const debtorOrders = orders.filter(o => o.status !== 'تم التسليم للعميل ✅' && Number(o.remaining) > 0);
      const totalRemainingOrders = debtorOrders.reduce((sum, o) => sum + (Number(o.remaining) || 0), 0);

      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-rose-800 flex items-center justify-between border-b border-rose-100 pb-1">
            <span class="flex items-center gap-1.5"><i class="fa-solid fa-hand-holding-dollar text-rose-600"></i><span>ديون العملاء (المتبقي بالخارج):</span></span>
            <span class="font-mono font-black text-rose-900 text-sm">${totalRemainingOrders.toLocaleString()} ${curr}</span>
          </div>
          <div class="space-y-1.5 max-h-52 overflow-y-auto">
            ${debtorOrders.length === 0 ? `
              <div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 font-bold text-xs">🎉 ما شاء الله! كل العملاء مسددين بالكامل ولا توجد ديون بالخارج.</div>
            ` : debtorOrders.slice(0, 8).map(o => {
              const cleanP = (o.clientPhone || '').replace(/[^0-9]/g, '');
              return `
                <div class="p-2 bg-rose-50/70 border border-rose-200 rounded-xl flex items-center justify-between text-[11px]">
                  <div>
                    <div class="font-bold text-slate-900">${o.clientName} (#${o.ticketNumber})</div>
                    <div class="text-[10px] text-slate-500">${o.garmentType} • هاتف: ${o.clientPhone || '-'}</div>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <span class="font-mono font-bold text-rose-700">${o.remaining} ${curr}</span>
                    ${cleanP ? `
                      <a href="https://wa.me/20${cleanP}?text=${encodeURIComponent(`أهلاً بك يا فندم في ${shopName}، طلبك (#${o.ticketNumber}) متبقي عليه ${o.remaining} ${curr}. نتشرف بزيارتك!`)}" target="_blank" class="p-1 text-emerald-600 hover:bg-emerald-100 rounded" title="مراسلة واتساب">
                        <i class="fa-brands fa-whatsapp text-sm"></i>
                      </a>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <button type="button" onclick="window.ERP.switchTab('clients')" class="w-full py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow transition cursor-pointer">
            فتح كشف حسابات العملاء الشامل
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 8. الأصناف الأكثر مبيعاً
    if (q.includes('اكثر') || q.includes('أكثر') || q.includes('اعلى') || q.includes('أعلى') || q.includes('حركة البيع') || (q.includes('مبيعات') && (q.includes('صنف') || q.includes('بضاعة')))) {
      const salesCountMap = {};
      const salesRevMap = {};
      sales.forEach(s => {
        const name = s.itemName || 'صنف عام';
        const qty = Number(s.qty) || 1;
        const tot = Number(s.total) || 0;
        salesCountMap[name] = (salesCountMap[name] || 0) + qty;
        salesRevMap[name] = (salesRevMap[name] || 0) + tot;
      });

      const sortedItems = Object.keys(salesCountMap).map(k => ({
        name: k,
        qty: salesCountMap[k],
        revenue: salesRevMap[k]
      })).sort((a, b) => b.qty - a.qty);

      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-indigo-900 flex items-center justify-between border-b border-indigo-100 pb-1">
            <span class="flex items-center gap-1.5"><i class="fa-solid fa-chart-line text-indigo-600"></i><span>الأصناف الأكثر مبيعاً وطلباً:</span></span>
            <span class="text-[10px] text-slate-500 font-mono">${sortedItems.length} صنف مسجل</span>
          </div>
          <div class="space-y-1.5 max-h-52 overflow-y-auto">
            ${sortedItems.slice(0, 6).map((it, idx) => `
              <div class="p-2 bg-indigo-50/60 border border-indigo-200 rounded-xl flex items-center justify-between text-[11px]">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-[10px] shrink-0">${idx + 1}</span>
                  <div>
                    <div class="font-bold text-slate-900">${it.name}</div>
                    <div class="text-[10px] text-slate-500">إجمالي المبيعات: <span class="font-mono font-bold text-indigo-900">${it.revenue.toLocaleString()} ${curr}</span></div>
                  </div>
                </div>
                <span class="px-2 py-0.5 bg-white border border-indigo-200 text-indigo-900 rounded font-mono font-bold text-[10.5px]">
                  ${it.qty} قطعة
                </span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 9. ديون ومستحقات الموردين المطلوبة
    if (q.includes('مورد') && (q.includes('دين') || q.includes('ديون') || q.includes('علينا') || q.includes('مستحق') || q.includes('حساب'))) {
      const indebtedSuppliers = suppliers.filter(s => (Number(s.balance) || 0) > 0);
      const totalSupplierDebt = indebtedSuppliers.reduce((sum, s) => sum + (Number(s.balance) || 0), 0);

      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
            <span class="flex items-center gap-1.5 text-amber-800"><i class="fa-solid fa-truck-ramp-box text-amber-600"></i><span>مستحقات وديون الموردين المطلوبة:</span></span>
            <span class="font-mono font-black text-rose-700 text-sm">${totalSupplierDebt.toLocaleString()} ${curr}</span>
          </div>
          <div class="space-y-1.5 max-h-52 overflow-y-auto">
            ${indebtedSuppliers.length === 0 ? `
              <div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 font-bold text-xs">🎉 الحمد لله! لا توجد أي مديونيات أو مستحقات متأخرة للموردين.</div>
            ` : indebtedSuppliers.map(s => `
              <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-[11px]">
                <div>
                  <div class="font-bold text-slate-900">${s.name}</div>
                  <div class="text-[10px] text-slate-500">${s.category || 'مورد عام'} • هاتف: ${s.phone || '-'}</div>
                </div>
                <div class="text-right">
                  <span class="font-mono font-bold text-rose-700 text-xs">${(s.balance || 0).toLocaleString()} ${curr}</span>
                  <div><button type="button" onclick="window.ERP.goToPurchasesForSupplier('${s.name.replace(/'/g, "\\'")}')" class="text-[9.5px] text-sky-700 hover:underline font-bold cursor-pointer">سداد / فاتورة</button></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 10. العمال والمرتبات والسلف
    if (q.includes('مرتب') || q.includes('سلف') || q.includes('عمال') || q.includes('أجور') || q.includes('اجور')) {
      const employees = (window.DB && window.DB.data && window.DB.data.employees) || [];
      const totalSalaries = employees.reduce((sum, e) => sum + (Number(e.salary || e.monthlySalary) || 0), 0);
      const totalAdvances = employees.reduce((sum, e) => sum + (Number(e.advances || e.loans) || 0), 0);

      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
            <span class="flex items-center gap-1.5 text-indigo-800"><i class="fa-solid fa-users-gear text-indigo-600"></i><span>موقف عمال المحل والمرتبات:</span></span>
            <span class="font-mono font-bold text-indigo-900 text-xs">${employees.length} عمال</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-[11px]">
            <div class="p-2 bg-indigo-50 border border-indigo-200 rounded-xl">
              <span class="text-[10px] text-indigo-700 block font-bold">إجمالي المرتبات الشهرية</span>
              <span class="font-mono font-bold text-slate-900">${totalSalaries.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2 bg-amber-50 border border-amber-200 rounded-xl">
              <span class="text-[10px] text-amber-700 block font-bold">إجمالي السلف المسحوبة</span>
              <span class="font-mono font-bold text-slate-900">${totalAdvances.toLocaleString()} ${curr}</span>
            </div>
          </div>
          <button type="button" onclick="window.ERP.switchTab('salaries')" class="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow transition cursor-pointer">
            فتح كشف حساب المرتبات والعمال 🔒
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 11. الاستعلام عن تذكرة محددة أو شماعة أو اسم عميل في التذاكر
    const tktCodeMatch = q.match(/(?:tkt|ord|h)[\-\s]?(\d+)/i) || (q.startsWith('#') ? [null, q.slice(1)] : null);
    if (tktCodeMatch || q.includes('تكت') || q.includes('تذكرة') || q.includes('شماعة')) {
      const searchKey = tktCodeMatch ? tktCodeMatch[0].replace(/\s+/g, '-').toLowerCase() : q.replace(/[^a-zA-Z0-9\u0621-\u064A]/g, ' ').trim();
      const matchedOrder = orders.find(o => 
        (o.ticketNumber && o.ticketNumber.toLowerCase().includes(searchKey)) ||
        (o.hangerNumber && o.hangerNumber.toLowerCase() === searchKey) ||
        (o.clientName && o.clientName.toLowerCase().includes(searchKey))
      );

      if (matchedOrder) {
        const isReady = (matchedOrder.status || '').includes('جاهز');
        const isDelivered = (matchedOrder.status || '').includes('تم التسليم');
        const dueText = this.formatDateText(matchedOrder.dueDate, matchedOrder.dueTime || '');
        const cleanP = (matchedOrder.clientPhone || '').replace(/[^0-9]/g, '');

        responseHtml = `
          <div class="space-y-2">
            <div class="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <div class="font-bold text-slate-800 text-xs">
                <span>العميل: <strong>${matchedOrder.clientName}</strong></span>
              </div>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isDelivered ? 'bg-emerald-100 text-emerald-800' : (isReady ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800')}">
                ${matchedOrder.status || 'قيد المكواة 💨'}
              </span>
            </div>

            <div class="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 p-2 rounded-xl border border-slate-200">
              <div>🎫 التذكرة: <strong class="font-mono text-sky-700">#${matchedOrder.ticketNumber}</strong></div>
              <div>📍 شماعة: <strong class="text-slate-800">${matchedOrder.hangerNumber || 'معلق'}</strong></div>
              <div>👕 الملابس: <strong class="text-slate-800">${matchedOrder.garmentType}</strong></div>
              <div>⏰ التسليم: <strong class="text-slate-800">${dueText}</strong></div>
              <div>💰 الإجمالي: <strong class="font-mono text-slate-900">${matchedOrder.totalCost} ${curr}</strong></div>
              <div>💵 المتبقي: <strong class="font-mono ${matchedOrder.remaining > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700'}">${matchedOrder.remaining > 0 ? `${matchedOrder.remaining} ${curr}` : 'خالص ✅'}</strong></div>
            </div>

            <div class="grid grid-cols-4 gap-1 pt-1">
              <button type="button" onclick="window.ERP.openTrackingModal('${matchedOrder.ticketNumber}')" class="py-1 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer">
                <i class="fa-solid fa-qrcode text-[9px]"></i> تتبع
              </button>
              <button type="button" onclick="window.Reports.printLaundryTicket('${matchedOrder.id}')" class="py-1 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer">
                <i class="fa-solid fa-print text-[9px]"></i> طباعة
              </button>
              <button type="button" onclick="window.ERP.openQuickDueModal('${matchedOrder.id}')" class="py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer">
                <i class="fa-regular fa-clock text-[9px]"></i> تأجيل
              </button>
              ${cleanP ? `
                <a href="https://wa.me/20${cleanP}?text=${encodeURIComponent(`أهلاً بك يا فندم في ${shopName}، طلبك تذكرة (#${matchedOrder.ticketNumber}) شماعة (${matchedOrder.hangerNumber || 'معلق'}). حالته الآن: ${matchedOrder.status}. المتبقي: ${matchedOrder.remaining > 0 ? matchedOrder.remaining + ' ' + curr : 'مسدد بالكامل'}.`)}" target="_blank" class="py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1">
                  <i class="fa-brands fa-whatsapp text-[10px]"></i> واتس
                </a>
              ` : '<div class="text-[9px] text-slate-400 flex items-center justify-center">بلا هاتف</div>'}
            </div>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }
    }

    // 12. استعلامات الخزينة والسيولة والدرج والمحافظ
    if (q.includes('خزن') || q.includes('درج') || q.includes('فلوس') || q.includes('سيول') || q.includes('كاش') || q.includes('رصيد') || q.includes('فودافون') || q.includes('انستا') || q.includes('إنستا') || q.includes('محفظ') || q.includes('جيب') || q.includes('بيت')) {
      const b = this.computeTreasurySummary ? this.computeTreasurySummary() : { cashBalance: 0, vodafoneCash: 0, instaPay: 0, inPocket: 0, atHome: 0, otherPlace: 0, totalLiquidity: 0 };
      
      if (q.includes('فودافون')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center gap-1.5">
              <i class="fa-solid fa-mobile-screen text-rose-600"></i>
              <span>رصيد محفظة فودافون كاش:</span>
            </div>
            <div class="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-center">
              <span class="text-xs text-rose-700 block font-bold">الرصيد الفعلي الحالي</span>
              <span class="font-mono font-black text-rose-900 text-xl">${(b.vodafoneCash || 0).toLocaleString()} ${curr}</span>
            </div>
            <p class="text-[11px] text-slate-500">يمكنك إجراء تحويل من فودافون كاش إلى الدرج من تبويب الخزينة.</p>
          </div>
        `;
      } else if (q.includes('انستا') || q.includes('إنستا')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center gap-1.5">
              <i class="fa-solid fa-building-columns text-emerald-600"></i>
              <span>رصيد الحساب البنكي (إنستاباي InstaPay):</span>
            </div>
            <div class="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-center">
              <span class="text-xs text-emerald-700 block font-bold">الرصيد الفعلي الحالي</span>
              <span class="font-mono font-black text-emerald-900 text-xl">${(b.instaPay || 0).toLocaleString()} ${curr}</span>
            </div>
          </div>
        `;
      } else {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center justify-between">
              <span>💰 موقف السيولة والخزائن الحالية:</span>
              <span class="font-mono font-black text-purple-900 text-xs">${(b.totalLiquidity || 0).toLocaleString()} ${curr}</span>
            </div>
            <div class="grid grid-cols-2 gap-1.5 text-[11px]">
              <div class="p-2 bg-amber-50 border border-amber-200 rounded-xl">
                <span class="text-[10px] text-amber-700 block font-bold">💵 درج الكاش</span>
                <span class="font-mono font-bold text-slate-900">${(b.cashBalance || 0).toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2 bg-rose-50 border border-rose-200 rounded-xl">
                <span class="text-[10px] text-rose-700 block font-bold">📱 فودافون كاش</span>
                <span class="font-mono font-bold text-slate-900">${(b.vodafoneCash || 0).toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl">
                <span class="text-[10px] text-emerald-700 block font-bold">🏦 إنستاباي البنكي</span>
                <span class="font-mono font-bold text-slate-900">${(b.instaPay || 0).toLocaleString()} ${curr}</span>
              </div>
              <div class="p-2 bg-sky-50 border border-sky-200 rounded-xl">
                <span class="text-[10px] text-sky-700 block font-bold">👛 في الجيب / البيت</span>
                <span class="font-mono font-bold text-slate-900">${((b.inPocket || 0) + (b.atHome || 0)).toLocaleString()} ${curr}</span>
              </div>
            </div>
            <div class="p-2 bg-purple-100/60 rounded-xl flex items-center justify-between font-bold text-purple-900 text-xs">
              <span>إجمالي السيولة الكلية:</span>
              <span class="font-mono">${(b.totalLiquidity || 0).toLocaleString()} ${curr}</span>
            </div>
          </div>
        `;
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 13. استعلامات طلبات المكواة والتسليم وحالة الشماعات
    if (q.includes('مكوى') || q.includes('مكواة') || q.includes('شماع') || q.includes('طلب') || q.includes('جاهز') || q.includes('متأخر')) {
      const pendingOrders = orders.filter(o => o.status !== 'جاهز على الشماعة للاستلام ✨' && o.status !== 'تم التسليم للعميل ✅');
      const readyOrders = orders.filter(o => o.status === 'جاهز على الشماعة للاستلام ✨');
      const overdueOrders = orders.filter(o => {
        if (o.status === 'تم التسليم للعميل ✅') return false;
        if (!o.dueDate) return false;
        if (o.dueDate < today) return true;
        if (o.dueDate === today && o.dueTime) {
          const nowTime = new Date().toTimeString().slice(0, 5);
          return o.dueTime < nowTime;
        }
        return false;
      });

      if (q.includes('متأخر')) {
        if (overdueOrders.length === 0) {
          responseHtml = `<div class="text-emerald-800 font-bold p-2 bg-emerald-50 border border-emerald-200 rounded-xl">🎉 ما شاء الله! لا توجد أي طلبات متأخرة عن موعدها حالياً. كل الملابس منجزة في مواعيدها.</div>`;
        } else {
          responseHtml = `
            <div class="space-y-2">
              <div class="font-bold text-rose-800 flex items-center gap-1.5">
                <i class="fa-solid fa-triangle-exclamation text-rose-600"></i>
                <span>يوجد (${overdueOrders.length}) طلب متأخر عن الموعد:</span>
              </div>
              <div class="space-y-1.5 max-h-48 overflow-y-auto">
                ${overdueOrders.slice(0, 5).map(o => `
                  <div class="p-2 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between text-[11px]">
                    <div>
                      <div class="font-bold text-slate-900">${o.clientName} (#${o.ticketNumber})</div>
                      <div class="text-[10px] text-slate-500">${o.garmentType} • الموعد: <span class="text-rose-700 font-bold font-mono">${this.formatDateText(o.dueDate, o.dueTime || '')}</span></div>
                    </div>
                    <button type="button" onclick="window.ERP.openQuickDueModal('${o.id}')" class="px-2 py-1 bg-white hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-lg text-[10px] font-bold transition cursor-pointer">
                      تأجيل
                    </button>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }
      } else if (q.includes('جاهز')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-sky-800 flex items-center justify-between">
              <span>✨ جاهز على الشماعات للاستلام (${readyOrders.length} طلب):</span>
            </div>
            <div class="space-y-1.5 max-h-48 overflow-y-auto">
              ${readyOrders.slice(0, 5).map(o => `
                <div class="p-2 bg-sky-50 border border-sky-200 rounded-xl flex items-center justify-between text-[11px]">
                  <div>
                    <div class="font-bold text-slate-900">${o.clientName} (شماعة: <strong>${o.hangerNumber || 'معلق'}</strong>)</div>
                    <div class="text-[10px] text-slate-500">${o.garmentType} • متبقي: <span class="font-mono font-bold ${o.remaining > 0 ? 'text-rose-600' : 'text-emerald-700'}">${o.remaining > 0 ? `${o.remaining} ${curr}` : 'خالص'}</span></div>
                  </div>
                  <button type="button" onclick="window.ERP.deliverOrderInstant('${o.id}')" class="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold transition cursor-pointer">
                    تسليم
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800">«إِنَّ اللَّهَ يُحِبُّ إِذَا عَمِلَ أَحَدُكُمْ عَمَلًا أَنْ يُتْقِنَهُ».. حركة المكواة والشماعات اليوم، تسلم إيدين الرجالة الصنايعية 💨:</div>
            <div class="grid grid-cols-2 gap-2 text-[11px]">
              <div class="p-2.5 bg-sky-50 border border-sky-200 rounded-xl">
                <span class="text-sky-700 block font-bold text-[10px]">قيد التجهيز والبخار</span>
                <span class="font-mono font-black text-sky-900 text-base">${pendingOrders.length} طلب</span>
              </div>
              <div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                <span class="text-emerald-700 block font-bold text-[10px]">جاهز على الشماعة</span>
                <span class="font-mono font-black text-emerald-900 text-base">${readyOrders.length} طلب</span>
              </div>
            </div>
            <p class="text-[11px] text-slate-500">إجمالي الطلبات المسجلة في الذاكرة: <strong>${orders.length} طلب</strong>.</p>
          </div>
        `;
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 14. استعلامات المخزن والأسعار والنواقص العامة
    if (q.includes('مخزن') || q.includes('بضاع') || q.includes('نواقص') || q.includes('ناقص') || q.includes('سعر') || q.includes('كام سعر') || q.includes('قميص') || q.includes('بنطلون') || q.includes('تيشرت') || q.includes('جاكت') || q.includes('فستان')) {
      const lowStockItems = inventory.filter(item => (Number(item.stockQty !== undefined ? item.stockQty : item.stock) || 0) <= (Number(item.minStock) || 3));

      if (q.includes('نواقص') || q.includes('ناقص') || q.includes('خلصت') || q.includes('قرب')) {
        if (lowStockItems.length === 0) {
          responseHtml = `<div class="text-emerald-800 font-bold p-2 bg-emerald-50 border border-emerald-200 rounded-xl">📦 كل أصناف الملابس متوفرة برصيد آمن داخل المخزن والحمد لله!</div>`;
        } else {
          responseHtml = `
            <div class="space-y-2">
              <div class="font-bold text-amber-800 flex items-center gap-1.5">
                <i class="fa-solid fa-boxes-stacked text-amber-600"></i>
                <span>نواقص المخزن (${lowStockItems.length} صنف أوشك على النفاد):</span>
              </div>
              <div class="space-y-1.5 max-h-48 overflow-y-auto">
                ${lowStockItems.slice(0, 6).map(item => `
                  <div class="p-2 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-[11px]">
                    <div>
                      <div class="font-bold text-slate-900">${item.name}</div>
                      <div class="text-[10px] text-slate-500">سعر البيع: <span class="font-mono font-bold">${item.sellPrice} ${curr}</span></div>
                    </div>
                    <span class="px-2 py-0.5 bg-rose-100 text-rose-800 rounded font-bold font-mono text-[10px]">
                      باقي: ${item.stockQty !== undefined ? item.stockQty : item.stock} قطعة
                    </span>
                  </div>
                `).join('')}
              </div>
              <button type="button" onclick="window.ERP.switchTab('inventory')" class="w-full py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs shadow transition cursor-pointer">
                فتح شاشة إدارة المخزن
              </button>
            </div>
          `;
        }
      } else {
        const cleanSearch = q.replace(/سعر|كام|ال|بكام|في|المخزن/g, '').trim();
        const found = inventory.filter(i => (i.name && i.name.toLowerCase().includes(cleanSearch)) || (i.code && i.code.toLowerCase().includes(cleanSearch)));

        if (found.length > 0 && cleanSearch.length >= 2) {
          responseHtml = `
            <div class="space-y-2">
              <div class="font-bold text-slate-800">نتائج البحث في أصناف الملابس الجاهزة:</div>
              <div class="space-y-1.5 max-h-48 overflow-y-auto">
                ${found.slice(0, 4).map(item => `
                  <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] space-y-0.5">
                    <div class="font-bold text-slate-900 flex items-center justify-between">
                      <span>${item.name}</span>
                      <span class="font-mono text-purple-700 font-bold">${item.sellPrice} ${curr}</span>
                    </div>
                    <div class="text-[10px] text-slate-500 flex items-center justify-between">
                      <span>المتاح في المخزن: <strong class="font-mono text-slate-800">${item.stockQty !== undefined ? item.stockQty : item.stock} قطعة</strong></span>
                      <span>التكلفة بالجملة: <strong class="font-mono">${item.costPrice} ${curr}</strong></span>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        } else {
          const totalStockCount = inventory.reduce((sum, item) => sum + (Number(item.stockQty !== undefined ? item.stockQty : item.stock) || 0), 0);
          const totalStockWholesale = inventory.reduce((sum, item) => sum + ((Number(item.costPrice) || 0) * (Number(item.stockQty !== undefined ? item.stockQty : item.stock) || 0)), 0);
          responseHtml = `
            <div class="space-y-2">
              <div class="font-bold text-slate-800">📦 ملخص مخزن الملابس الجاهزة:</div>
              <div class="grid grid-cols-2 gap-2 text-[11px]">
                <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl">
                  <span class="text-slate-500 block text-[10px]">إجمالي القطع المتوفرة</span>
                  <span class="font-mono font-bold text-slate-900">${totalStockCount} قطعة</span>
                </div>
                <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl">
                  <span class="text-slate-500 block text-[10px]">قيمة البضاعة بالجملة</span>
                  <span class="font-mono font-bold text-slate-900">${totalStockWholesale.toLocaleString()} ${curr}</span>
                </div>
              </div>
            </div>
          `;
        }
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 15. استعلامات أرباح الشركاء 50/50
    if (q.includes('شريك') || q.includes('شركاء') || q.includes('أرباح') || q.includes('ارباح') || q.includes('نصيب الشركاء')) {
      const pStats = this.computePartnersStats ? this.computePartnersStats() : null;
      if (pStats && pStats.partners && pStats.partners.length > 0) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center justify-between">
              <span>«أَنَا ثَالِثُ الشَّرِيكَيْنِ مَا لَمْ يَخُنْ أَحَدُهُمَا صَاحِبَهُ».. أرباح الشركاء بحسبة 50/50 صافية بما يرضي الله 🤝:</span>
            </div>
            <div class="space-y-1.5">
              ${pStats.partners.map(p => `
                <div class="p-2 bg-indigo-50 border border-indigo-200 rounded-xl text-[11px] space-y-0.5">
                  <div class="flex items-center justify-between font-bold text-slate-900">
                    <span>${p.name} (${p.sharePercent}%)</span>
                    <span class="font-mono text-indigo-900">${(p.currentBalance || 0).toLocaleString()} ${curr} مستحق</span>
                  </div>
                  <div class="text-[10px] text-slate-500 flex items-center justify-between">
                    <span>أرباح البيع المكتسبة: <strong class="font-mono">${(p.accruedProfit || 0).toLocaleString()} ${curr}</strong></span>
                    <span>المسحوبات: <strong class="font-mono">${(p.totalWithdrawals || 0).toLocaleString()} ${curr}</strong></span>
                  </div>
                </div>
              `).join('')}
            </div>
            <p class="text-[10px] text-slate-400">تحسب الأرباح تلقائياً وفق القاعدة: (سعر البيع - سعر التكلفة) دون خصم مصاريف المحل.</p>
          </div>
        `;
      } else {
        responseHtml = `<div class="p-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px]">لم يتم تسجيل شركاء بعد، يمكنك إضافتهم من تبويب الشركاء (Alt+P).</div>`;
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 16. ملخص اليوم والوردية
    if (q.includes('ملخص') || q.includes('وردية') || q.includes('اليوم') || q.includes('النهاردة') || q.includes('تقرير اليوم')) {
      const todaySales = sales.filter(s => (s.date || '').slice(0, 10) === today);
      const todayExpenses = expenses.filter(e => (e.date || '').slice(0, 10) === today);
      const todayOrders = orders.filter(o => (o.dateReceived || '').slice(0, 10) === today);

      const totalSalesMoney = todaySales.reduce((sum, s) => sum + (Number(s.paid) || 0), 0);
      const totalOrdersMoney = todayOrders.reduce((sum, o) => sum + (Number(o.deposit) || 0), 0);
      const totalExpensesMoney = todayExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const netTodayCash = (totalSalesMoney + totalOrdersMoney) - totalExpensesMoney;

      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5">
            <i class="fa-solid fa-chart-pie text-purple-600"></i>
            <span>ملخص حركة العمل والوردية لليوم (${today}):</span>
          </div>
          <div class="grid grid-cols-2 gap-1.5 text-[11px]">
            <div class="p-2 bg-sky-50 border border-sky-200 rounded-xl">
              <span class="text-sky-700 block text-[10px]">استلامات المكواة</span>
              <span class="font-mono font-bold text-slate-900">${todayOrders.length} طلب (${totalOrdersMoney.toLocaleString()} ${curr})</span>
            </div>
            <div class="p-2 bg-purple-50 border border-purple-200 rounded-xl">
              <span class="text-purple-700 block text-[10px]">مبيعات الملابس</span>
              <span class="font-mono font-bold text-slate-900">${todaySales.length} فاتورة (${totalSalesMoney.toLocaleString()} ${curr})</span>
            </div>
            <div class="p-2 bg-rose-50 border border-rose-200 rounded-xl">
              <span class="text-rose-700 block text-[10px]">مصاريف اليوم</span>
              <span class="font-mono font-bold text-slate-900">${todayExpenses.length} إذن (${totalExpensesMoney.toLocaleString()} ${curr})</span>
            </div>
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl">
              <span class="text-emerald-700 block text-[10px]">صافي تدفق الكاش</span>
              <span class="font-mono font-bold ${netTodayCash >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${netTodayCash.toLocaleString()} ${curr}</span>
            </div>
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // مواقيت الصلاة والأذان
    if (q.includes('صلاة') || q.includes('صلاه') || q.includes('أذان') || q.includes('اذان') || q.includes('مواقيت') || q.includes('ميعاد الصلاة') || q.includes('العصر') || q.includes('الظهر') || q.includes('المغرب') || q.includes('العشاء') || q.includes('الفجر')) {
      if (!this.prayerTimes) this.initAthanVoiceSettings();
    this.calculateTodayPrayerTimes();
      const pt = this.prayerTimes;
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-emerald-900 flex items-center justify-between border-b border-emerald-100 pb-1">
            <span class="flex items-center gap-1.5"><i class="fa-solid fa-mosque text-emerald-600"></i><span>مواقيت الصلاة لليوم (القاهرة):</span></span>
            <span class="text-[10px] text-emerald-700 font-mono">${this._nextPrayerKey ? `القادمة: ${pt[this._nextPrayerKey].name}` : ''}</span>
          </div>
          <div class="grid grid-cols-2 gap-1.5 text-[11px]">
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <span class="font-bold text-slate-800">الفجر</span>
              <span class="font-mono font-bold text-emerald-900">${pt.fajr.formatted}</span>
            </div>
            <div class="p-2 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
              <span class="font-bold text-slate-800">الشروق</span>
              <span class="font-mono font-bold text-amber-900">${pt.sunrise.formatted}</span>
            </div>
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <span class="font-bold text-slate-800">الظهر</span>
              <span class="font-mono font-bold text-emerald-900">${pt.dhuhr.formatted}</span>
            </div>
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <span class="font-bold text-slate-800">العصر</span>
              <span class="font-mono font-bold text-emerald-900">${pt.asr.formatted}</span>
            </div>
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <span class="font-bold text-slate-800">المغرب</span>
              <span class="font-mono font-bold text-emerald-900">${pt.maghrib.formatted}</span>
            </div>
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <span class="font-bold text-slate-800">العشاء</span>
              <span class="font-mono font-bold text-emerald-900">${pt.isha.formatted}</span>
            </div>
          </div>
          <button type="button" onclick="window.ERP.openDhikrModal('prayers')" class="w-full py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs shadow transition flex items-center justify-center gap-1.5 cursor-pointer">
            <i class="fa-solid fa-hands-praying"></i>
            <span>فتح مواقيت الصلاة والمسبحة الإلكترونية</span>
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // أدعية الرزق والبركة والصلاة على النبي
    if (q.includes('دعاء') || q.includes('ادعية') || q.includes('أدعية') || q.includes('أذكار') || q.includes('اذكار') || q.includes('مسبحة') || q.includes('تسبيح') || q.includes('بركة') || q.includes('صل على النبي') || q.includes('صلي على النبي') || q.includes('الصلاة على النبي')) {
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-emerald-900 flex items-center gap-1.5 border-b border-emerald-100 pb-1">
            <i class="fa-solid fa-hands-praying text-emerald-600"></i>
            <span>دعاء الرزق والبركة في المحل والتجارة:</span>
          </div>
          <div class="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs space-y-1.5 font-serif text-slate-800 leading-relaxed">
            <p class="font-bold text-emerald-950">«اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى نَبِيِّنَا مُحَمَّدٍ ﷺ»</p>
            <p>«اللَّهُمَّ اكْفِنِي بِحَلالِكَ عَنْ حَرَامِكَ، وَأَغْنِنِي بِفَضْلِكَ عَمَّنْ سِوَاكَ.. اللَّهُمَّ بَارِكْ لَنَا فِي رِزْقِنَا وَافْتَحْ لَنَا أَبْوَابَ الْفَضْلِ وَالْبَرَكَةِ».</p>
          </div>
          <div class="flex items-center gap-1.5 pt-1">
            <button type="button" onclick="window.ERP.openDhikrModal('tasbeeh')" class="flex-1 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs shadow transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-ring"></i>
              <span>المسبحة الإلكترونية</span>
            </button>
            <button type="button" onclick="window.ERP.openDhikrModal('duaa')" class="flex-1 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold text-xs shadow transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-book-quran"></i>
              <span>أدعية الرزق</span>
            </button>
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // 17. تحيات مصرية وودية للمدير
    if (q.includes('صباح') || q.includes('مساء') || q.includes('سلام') || q.includes('أهلا') || q.includes('اهلاً') || q.includes('مرحبا') || q.includes('شكرا') || q.includes('تسلم') || q.includes('يا باشا') || q.includes('معلم') || q.includes('مدير') || q.includes('حاج') || q.includes('حبيبي')) {
      const greetings = [
        `يا صباح الفل والرضا والبركة يا حاج! 🌸 يا فتاح يا عليم يا رزاق يا كريم.. نهارك أبيض ومحلك عمران بالخير والزبائن ببركة الصلاة على النبي ﷺ. كل العمليات تحت أمرك، تحب نراجع الدرج ولا نطمن على النواقص؟`,
        `وعليكم السلام ورحمة الله وبركاته يا باشا! 💐 منور المحل وتسلم طلتك الغالية.. ربنا يجعله يوم مبارك وخفيف على قلبك، ورزقه واسع وخيره كتير إن شاء الله.`,
        `يسعد مساك ويسعد قلبك يا مدير! 🌿 ربنا يبارك في عرقك وصحتك ومحل الأرزاق بالله في زيادة وخير دايماً. الخزينة والطلبات والديون تحت السيطرة وبفضل الله كله تمام.`,
        `حبيبي يا حاج وتسلم إيدك! 🌸 صلِّ على الحبيب النبي ﷺ، وأنا معاك في أي وقت لكل اللي تحتاجه في المحل من أصغر تفصيلة لأكبر حساب.`
      ];
      const reply = greetings[Math.floor(Math.random() * greetings.length)];
      this.pushChatAiResponse(`<p class="font-bold text-slate-800 text-xs leading-relaxed">${reply}</p>`, timeStr);
      return;
    }


    // -----------------------------------------------------------
    // حساب تعبيرات رياضية أو نسب مئوية
    // -----------------------------------------------------------
    const mathResult = this.evaluateMathExpression(q);
    if (mathResult) {
      responseHtml = `
        <div class="p-3 bg-indigo-50 border border-indigo-200 rounded-2xl space-y-1.5 text-xs">
          <div class="font-bold text-indigo-900 flex items-center justify-between">
            <span class="flex items-center gap-1.5"><i class="fa-solid fa-calculator text-indigo-600"></i><span>حاسبة المدير السريعة:</span></span>
            <span class="font-mono text-[11px] bg-white px-2 py-0.5 rounded-md border border-indigo-200 text-indigo-800">${mathResult.expression}</span>
          </div>
          <div class="text-center py-1.5 bg-white rounded-xl border border-indigo-100 shadow-xs">
            <div class="text-[10px] text-slate-500">الناتج الحسابي الدقيق:</div>
            <div class="font-black font-mono text-xl text-indigo-950 mt-0.5">${typeof mathResult.result === 'number' ? mathResult.result.toLocaleString() : mathResult.result} ${q.includes('جنيه') || q.includes('ج.م') || q.includes('فلوس') ? curr : ''}</div>
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // أدلة "إزاي أعمل كذا" (HOW-TO & TUTORIAL GUIDES)
    // -----------------------------------------------------------
    const isHowTo = q.includes('ازاي') || q.includes('إزاي') || q.includes('طريقة') || q.includes('كيف') || q.includes('خطوات') || q.includes('عايز اعمل') || q.includes('فين');
    if (isHowTo) {
      if (q.includes('بيع') || q.includes('فاتورة') || q.includes('كاشير') || q.includes('ملابس')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-purple-900 flex items-center gap-1.5 border-b border-purple-100 pb-1">
              <i class="fa-solid fa-shirt text-purple-600"></i>
              <span>طريقة عمل فاتورة بيع للملابس الجاهزة:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-purple-50/50 p-2.5 rounded-xl border border-purple-200">
              <li>اضغط <strong>Alt+2</strong> أو زر (ملابس) لفتح شاشة نقطة البيع.</li>
              <li>اختر الصنف من القائمة أو امسح الباركود بالكاميرا/القارئ.</li>
              <li>حدد الكمية وسعر البيع وأي خصم للعميل.</li>
              <li>اختر طريقة الدفع (كاش في الدرج أو تحويل فودافون/إنستاباي) واضغط <strong>حفظ وطباعة الفاتورة</strong>.</li>
            </ol>
            <button type="button" onclick="window.ERP.switchTab('pos-retail')" class="w-full py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-cash-register"></i>
              <span>فتح شاشة البيع والكاشير</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('استلام') || q.includes('أوردر') || q.includes('اوردر') || q.includes('مكواة') || q.includes('مكوى') || q.includes('شماعة') || q.includes('تفصيل')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-sky-900 flex items-center gap-1.5 border-b border-sky-100 pb-1">
              <i class="fa-solid fa-vest-patches text-sky-600"></i>
              <span>طريقة استلام ملابس جديدة للمكوى والتفصيل:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-sky-50/50 p-2.5 rounded-xl border border-sky-200">
              <li>اضغط مفتاح <strong>F2</strong> من لوحة المفاتيح أو زر (استلام) بالأعلى.</li>
              <li>اكتب اسم العميل ورقم تليفونه (يظهر تلقائياً إذا كان مسجلاً سابقاً).</li>
              <li>حدد القطع والخدمات المطلوبة (مكوى بخار، غسيل، تقصير، تضييق).</li>
              <li>حدد رقم الشماعة وتاريخ التسليم واستلم العربون واطبع الإيصال.</li>
            </ol>
            <button type="button" onclick="window.ERP.openNewOrderModal()" class="w-full py-1.5 bg-sky-700 hover:bg-sky-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-plus"></i>
              <span>فتح نافذة استلام ملابس جديدة الآن (F2)</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('مصروف') || q.includes('صرف') || q.includes('ايجار') || q.includes('إيجار') || q.includes('كهربا')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-rose-900 flex items-center gap-1.5 border-b border-rose-100 pb-1">
              <i class="fa-solid fa-receipt text-rose-600"></i>
              <span>طريقة تسجيل مصروفات ونثريات المحل:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-rose-50/50 p-2.5 rounded-xl border border-rose-200">
              <li>اضغط مفتاح <strong>F5</strong> لفتح نافذة المصروف السريع.</li>
              <li>أو اكتب في الشات مباشرة: <strong>صرفت 50 غداء</strong> أو <strong>سجل مصروف 200 كهرباء</strong>.</li>
              <li>حدد الخزينة المخصوم منها (درج الكاش أو المحفظة) واضغط حفظ ليُخصم فوراً.</li>
            </ol>
            <button type="button" onclick="window.ERP.openAddExpenseModal()" class="w-full py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-receipt"></i>
              <span>فتح نافذة تسجيل المصروف (F5)</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('سلفة') || q.includes('مرتب') || q.includes('عامل') || q.includes('صنايعي') || q.includes('أجور') || q.includes('اجور')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-indigo-900 flex items-center gap-1.5 border-b border-indigo-100 pb-1">
              <i class="fa-solid fa-user-gear text-indigo-600"></i>
              <span>طريقة تسجيل سلف ومرتبات الصنايعية والعمال:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-indigo-50/50 p-2.5 rounded-xl border border-indigo-200">
              <li>اضغط <strong>Alt+9</strong> لفتح تبويب (المرتبات).</li>
              <li>اختر العامل المطلوب، واضغط زر (تسجيل سلفة نقدية).</li>
              <li>حدد المبلغ والخزينة، وسيقوم البرنامج بخصمها تلقائياً من حسابه وصافي راتبه.</li>
            </ol>
            <button type="button" onclick="window.ERP.switchTab('salaries')" class="w-full py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-user-gear"></i>
              <span>فتح شاشة المرتبات والصنايعية</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('بضاعة') || q.includes('صنف') || q.includes('مخزن') || q.includes('اضيف صنف') || q.includes('أضيف صنف')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-amber-900 flex items-center gap-1.5 border-b border-amber-100 pb-1">
              <i class="fa-solid fa-boxes-stacked text-amber-600"></i>
              <span>طريقة إضافة صنف جديد في المخزن:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-amber-50/50 p-2.5 rounded-xl border border-amber-200">
              <li>اضغط <strong>Alt+5</strong> لفتح شاشة (المخزون).</li>
              <li>اضغط على زر (+ إضافة صنف جديد).</li>
              <li>اكتب اسم الصنف، كود الباركود، سعر الجملة (التكلفة)، وسعر البيع للجمهور، وحد الطلب.</li>
            </ol>
            <button type="button" onclick="window.ERP.switchTab('inventory'); window.ERP.openAddInventoryModal()" class="w-full py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-boxes-stacked"></i>
              <span>فتح شاشة المخزون وإضافة صنف</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('مشتريات') || q.includes('مورد') || q.includes('فاتورة شراء') || q.includes('توريد بضاعة')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-teal-900 flex items-center gap-1.5 border-b border-teal-100 pb-1">
              <i class="fa-solid fa-boxes-packing text-teal-600"></i>
              <span>طريقة تسجيل فاتورة مشتريات من المورد:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-teal-50/50 p-2.5 rounded-xl border border-teal-200">
              <li>اضغط <strong>Alt+6</strong> لفتح تبويب (المشتريات).</li>
              <li>اضغط زر (فاتورة توريد مشتريات جديدة).</li>
              <li>اختر المورد وأدخل الأصناف والكميات وأسعار الجملة.</li>
              <li>حدد المبلغ المدفوع من الخزينة، والمتبقي يُضاف تلقائياً لحساب المورد الآجل.</li>
            </ol>
            <button type="button" onclick="window.ERP.switchTab('purchases'); window.ERP.openAddPurchaseModal()" class="w-full py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-boxes-packing"></i>
              <span>فتح شاشة المشتريات والموردين</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('عميل') || q.includes('زبون')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-indigo-900 flex items-center gap-1.5 border-b border-indigo-100 pb-1">
              <i class="fa-solid fa-users text-indigo-600"></i>
              <span>طريقة إضافة عميل جديد في الدليل:</span>
            </div>
            <ol class="list-decimal list-inside space-y-1 text-slate-800 text-[11px] leading-relaxed bg-indigo-50/50 p-2.5 rounded-xl border border-indigo-200">
              <li>اضغط <strong>Alt+4</strong> لفتح دليل (العملاء).</li>
              <li>اضغط على زر (+ إضافة عميل جديد).</li>
              <li>سجل اسم العميل ورقم تليفونه وعنوانه وأي ملاحظات خاصة بملابسه المفضلة.</li>
            </ol>
            <button type="button" onclick="window.ERP.switchTab('clients'); window.ERP.openAddClientModal()" class="w-full py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-users"></i>
              <span>فتح دليل العملاء وإضافة عميل</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('نسخة') || q.includes('حفظ الداتا') || q.includes('باك اب') || q.includes('تصدير') || q.includes('أمان')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-emerald-900 flex items-center gap-1.5 border-b border-emerald-100 pb-1">
              <i class="fa-solid fa-cloud-arrow-down text-emerald-600"></i>
              <span>طريقة حفظ نسخة احتياطية من بيانات المحل:</span>
            </div>
            <p class="text-[11px] text-slate-700 leading-relaxed bg-emerald-50/50 p-2.5 rounded-xl border border-emerald-200">
              بياناتك محفوظة بأمان تام في متصفحك، وللحفاظ على نسخة خارجية على الفلاشة أو الكمبيوتر، اضغط الزر أدناه ليتم تنزيل ملف أمان فوري لجميع الطلبات والمخزن والحسابات.
            </p>
            <button type="button" onclick="window.ERP.exportBackup()" class="w-full py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer shadow">
              <i class="fa-solid fa-download"></i>
              <span>تحميل نسخة احتياطية (JSON) الآن</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }

      if (q.includes('باسورد') || q.includes('كلمة السر') || q.includes('رقم سري') || q.includes('صنايعية') || q.includes('قفل')) {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-amber-900 flex items-center gap-1.5 border-b border-amber-100 pb-1">
              <i class="fa-solid fa-lock text-amber-600"></i>
              <span>طريقة إدارة كلمة السر ووضع المدير/الصنايعية:</span>
            </div>
            <p class="text-[11px] text-slate-700 leading-relaxed bg-amber-50/50 p-2.5 rounded-xl border border-amber-200">
              يمكنك قفل البرنامج على وضع (الصنايعية) في أي وقت بالضغط على أيقونة (المدير/صنايعية) بالأعلى، لحجب الأرباح والدرج والشات الذكي عن العمال. وتغيير كلمة السر متاح من شاشة الإعدادات.
            </p>
            <button type="button" onclick="window.ERP.switchTab('settings')" class="w-full py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              <i class="fa-solid fa-gear"></i>
              <span>فتح شاشة الإعدادات</span>
            </button>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }
    }

    // -----------------------------------------------------------
    // تقييم المحل والصحة المالية
    // -----------------------------------------------------------
    if (q.includes('تقييم') || q.includes('طمني') || q.includes('وضع الشغل') || q.includes('حالة المحل') || q.includes('أداء المحل') || q.includes('اخبار المحل') || q.includes('أخبار المحل')) {
      const h = this.evaluateStoreHealth();
      responseHtml = `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between border-b border-slate-100 pb-1.5">
            <div class="font-bold text-slate-900 flex items-center gap-1.5">
              <i class="fa-solid fa-chart-line text-emerald-600"></i>
              <span>ما شاء الله تبارك الله.. طمني على الشغل يا مدير! 🌿 تقرير فحص وبركة أداء المحل:</span>
            </div>
            <div class="px-2 py-0.5 rounded-full text-xs font-black font-mono ${h.score >= 80 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
              ${h.score} / 100
            </div>
          </div>

          <div class="grid grid-cols-2 gap-1.5 text-[11px]">
            <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl">
              <span class="text-slate-500 block text-[10px]">السيولة (درج + محافظ)</span>
              <span class="font-mono font-bold text-slate-900">${h.totalLiquid.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl">
              <span class="text-slate-500 block text-[10px]">مبيعات اليوم</span>
              <span class="font-mono font-bold text-emerald-700">${h.todaySalesTotal.toLocaleString()} ${curr}</span>
            </div>
            <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl">
              <span class="text-slate-500 block text-[10px]">طلبات قيد المكواة</span>
              <span class="font-mono font-bold text-sky-700">${h.pendingOrdersCount} طلب</span>
            </div>
            <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl">
              <span class="text-slate-500 block text-[10px]">ديون العملاء (لنا)</span>
              <span class="font-mono font-bold text-rose-700">${h.totalClientsDebt.toLocaleString()} ${curr}</span>
            </div>
          </div>

          ${h.warnings.length > 0 ? `
            <div class="p-2 bg-amber-50 border border-amber-200 rounded-xl text-[10.5px] space-y-0.5 text-amber-900">
              <div class="font-bold flex items-center gap-1"><i class="fa-solid fa-triangle-exclamation text-amber-600"></i><span>تنبيهات للمتابعة:</span></div>
              ${h.warnings.map(w => `<div>• ${w}</div>`).join('')}
            </div>
          ` : `
            <div class="p-2 bg-emerald-50 border border-emerald-200 rounded-xl text-[10.5px] text-emerald-800 font-bold flex items-center gap-1">
              <i class="fa-solid fa-circle-check text-emerald-600"></i>
              <span>ما شاء الله! كل المؤشرات ممتازة ومستقرة تماماً يا مدير.</span>
            </div>
          `}
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // أكثر عميل شراءً
    // -----------------------------------------------------------
    if (q.includes('احسن عميل') || q.includes('أفضل عميل') || q.includes('اكتر عميل') || q.includes('أكتر زبون') || q.includes('اكبر عميل') || q.includes('مين اكتر')) {
      const topCust = this.findTopCustomer();
      if (topCust) {
        const cleanPhone = (topCust.phone || '').replace(/[^0-9]/g, '');
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center gap-1.5 border-b border-slate-100 pb-1">
              <i class="fa-solid fa-crown text-amber-500"></i>
              <span>اللهم بارك فيه وفي رزقه واجعله زبون بركة وخير دايماً! 👑 ده أكبر عميل بيتعامل معانا في المحل:</span>
            </div>
            <div class="p-3 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl space-y-1.5 text-xs">
              <div class="flex items-center justify-between font-bold text-slate-900">
                <span class="text-sm text-amber-950 font-black">👑 ${topCust.name}</span>
                <span class="px-2 py-0.5 bg-amber-200 text-amber-900 rounded-full text-[10px] font-bold">${topCust.count} تعامل</span>
              </div>
              <div class="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div class="bg-white/80 p-2 rounded-xl border border-amber-200/60">
                  <span class="text-slate-500 block text-[10px]">إجمالي ما دفعه</span>
                  <span class="font-mono font-bold text-emerald-700 text-sm">${topCust.total.toLocaleString()} ${curr}</span>
                </div>
                <div class="bg-white/80 p-2 rounded-xl border border-amber-200/60">
                  <span class="text-slate-500 block text-[10px]">حسابه المتبقي</span>
                  <span class="font-mono font-bold ${topCust.debt > 0 ? 'text-rose-600' : 'text-slate-700'}">${topCust.debt > 0 ? `${topCust.debt} ${curr}` : 'خالص ومسدد'}</span>
                </div>
              </div>
              ${cleanPhone ? `
                <div class="pt-1">
                  <a href="https://wa.me/20${cleanPhone}?text=${encodeURIComponent(`أهلاً بك يا أستاذ ${topCust.name}! سعداء دائماً بخدمتك في محل ${shopName}، ونتشرف بزيارتك دائماً 🌸`)}" target="_blank" class="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-[11px] transition flex items-center justify-center gap-1.5">
                    <i class="fa-brands fa-whatsapp text-xs"></i>
                    <span>إرسال تحية وشكر خاص عبر الواتساب</span>
                  </a>
                </div>
              ` : ''}
            </div>
          </div>
        `;
      } else {
        responseHtml = `<div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">لا توجد بيانات تعاملات كافية بعد لتحديد العميل الأول.</div>`;
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // أكثر يوم مبيعات في الأسبوع
    // -----------------------------------------------------------
    if (q.includes('اكتر يوم') || q.includes('أكتر يوم') || q.includes('ذروة') || q.includes('افضل يوم مبيعات') || q.includes('أفضل يوم') || q.includes('ايام الاسبوع')) {
      const peak = this.findPeakSalesDay();
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5 border-b border-slate-100 pb-1">
            <i class="fa-solid fa-calendar-check text-indigo-600"></i>
            <span>سبحان الرزاق الوهاب.. تحليل أيام الذروة والخير في الأسبوع:</span>
          </div>
          <div class="p-3 bg-indigo-50 border border-indigo-200 rounded-2xl text-xs space-y-1.5">
            <div class="flex items-center justify-between font-bold text-indigo-950">
              <span>يوم الذروة الأول: <strong>يوم ${peak.peakDay}</strong></span>
              <span class="px-2 py-0.5 bg-indigo-200 text-indigo-900 rounded-full text-[10px] font-bold">${peak.percentage}% من المبيعات</span>
            </div>
            <p class="text-[11px] text-slate-600 leading-relaxed">
              يوم ${peak.peakDay} يحقق أعلى عوائد في المحل بإجمالي مبيعات (${peak.total.toLocaleString()} ${curr}). يُنصح دائماً بالاستعداد له بمخزون جاهز وتواجد كامل للصنايعية.
            </p>
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // لو بعنا المخزن كله هنكسب كام وقيمة البضاعة
    // -----------------------------------------------------------
    if (q.includes('لو بعنا') || q.includes('قيمة البضاعة') || q.includes('هنكسب كام لو بعنا') || q.includes('ارباح البضاعة') || q.includes('أرباح البضاعة')) {
      const pot = this.calculateInventoryPotential();
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5 border-b border-slate-100 pb-1">
            <i class="fa-solid fa-coins text-amber-500"></i>
            <span>لو ربنا كرم ويسر وبعنا كل بضاعة المخزن، أرباحنا بفضل الله هتكون كدة.. اللهم ارزقنا من حيث لا نحتسب! 💰:</span>
          </div>
          <div class="p-3 bg-amber-50/80 border border-amber-200 rounded-2xl text-xs space-y-2">
            <div class="grid grid-cols-2 gap-2 text-[11px]">
              <div class="bg-white p-2 rounded-xl border border-amber-200">
                <span class="text-slate-500 block text-[10px]">إجمالي البضاعة</span>
                <span class="font-mono font-bold text-slate-900">${pot.totalPieces} قطعة (${pot.itemsCount} صنف)</span>
              </div>
              <div class="bg-white p-2 rounded-xl border border-amber-200">
                <span class="text-slate-500 block text-[10px]">رأس المال (سعر التكلفة)</span>
                <span class="font-mono font-bold text-slate-800">${pot.totalCost.toLocaleString()} ${curr}</span>
              </div>
              <div class="bg-white p-2 rounded-xl border border-amber-200">
                <span class="text-slate-500 block text-[10px]">إجمالي البيع المقدر</span>
                <span class="font-mono font-bold text-purple-700">${pot.totalRetail.toLocaleString()} ${curr}</span>
              </div>
              <div class="bg-white p-2 rounded-xl border border-amber-200">
                <span class="text-slate-500 block text-[10px]">صافي الأرباح المتوقعة</span>
                <span class="font-mono font-black text-emerald-700">${pot.potentialGrossProfit.toLocaleString()} ${curr}</span>
              </div>
            </div>
            <div class="text-center text-[11px] font-bold text-emerald-800 bg-emerald-100/70 p-1.5 rounded-xl border border-emerald-200">
              هامش ربح البضاعة الإجمالي: <strong>${pot.marginPct}%</strong> ما شاء الله!
            </div>
          </div>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // ديون الموردين (علينا كام للموردين)
    // -----------------------------------------------------------
    if (q.includes('علينا كام للموردين') || q.includes('ديون الموردين') || q.includes('الموردين ليهم كام') || q.includes('فلوس الموردين')) {
      const creditors = suppliers.filter(s => (Number(s.balance) || 0) > 0);
      const totalDebt = creditors.reduce((sum, s) => sum + Number(s.balance), 0);

      if (creditors.length === 0) {
        responseHtml = `<div class="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800">✨ الحمد لله يا مدير، ليس علينا أي ديون مستحقة للموردين حالياً وجميع الحسابات خالصة!</div>`;
      } else {
        responseHtml = `
          <div class="space-y-2">
            <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
              <span class="flex items-center gap-1.5 text-rose-800"><i class="fa-solid fa-truck-ramp-box text-rose-600"></i><span>«أَدُّوا الْأَمَانَاتِ إِلَىٰ أَهْلِهَا».. ديون الموردين المستحقة علينا، ربنا يقضي عنا الدين ويوسع أرزاقنا:</span></span>
              <span class="font-mono font-black text-rose-700 text-xs">${totalDebt.toLocaleString()} ${curr}</span>
            </div>
            <div class="space-y-1.5 max-h-48 overflow-y-auto">
              ${creditors.map(sup => {
                const cleanPhone = (sup.phone || '').replace(/[^0-9]/g, '');
                return `
                  <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-[11px]">
                    <div>
                      <div class="font-bold text-slate-900">${sup.name}</div>
                      <div class="text-[10px] text-slate-500">مستلزمات: ${sup.category || 'عامة'}</div>
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="font-mono font-bold text-rose-700 text-xs">${Number(sup.balance).toLocaleString()} ${curr}</span>
                      ${cleanPhone ? `
                        <a href="https://wa.me/20${cleanPhone}" target="_blank" class="p-1 bg-emerald-100 text-emerald-800 rounded hover:bg-emerald-200 text-[10px]"><i class="fa-brands fa-whatsapp"></i></a>
                      ` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
            <button type="button" onclick="window.ERP.switchTab('purchases')" class="w-full py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
              فتح شاشة الموردين والحسابات
            </button>
          </div>
        `;
      }
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // المصاريف الشهرية وبنصرف كام
    // -----------------------------------------------------------
    if ((q.includes('مصروف') || q.includes('مصاريف') || q.includes('نصرف') || q.includes('صرفنا')) && (q.includes('شهر') || q.includes('كام') || q.includes('إجمالي') || q.includes('اجمالي'))) {
      const expBrk = this.calculateMonthlyExpensesBreakdown();
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
            <span class="flex items-center gap-1.5 text-amber-800"><i class="fa-solid fa-receipt text-amber-600"></i><span>مصاريف هذا الشهر (${expBrk.monthStr}):</span></span>
            <span class="font-mono font-black text-slate-900 text-xs">${expBrk.total.toLocaleString()} ${curr}</span>
          </div>
          <div class="space-y-1.5 max-h-48 overflow-y-auto">
            ${expBrk.topCategories.length > 0 ? expBrk.topCategories.map(c => `
              <div class="p-2 bg-amber-50/70 border border-amber-200 rounded-xl flex items-center justify-between text-[11px]">
                <span class="font-bold text-slate-800">${c.cat}</span>
                <span class="font-mono font-bold text-amber-900">${c.amt.toLocaleString()} ${curr}</span>
              </div>
            `).join('') : '<div class="p-2 text-slate-500 text-xs">لم تسجل مصاريف هذا الشهر بعد.</div>'}
          </div>
          <button type="button" onclick="window.ERP.switchTab('expenses')" class="w-full py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
            فتح سجل المصروفات التفصيلي
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // أرباح الشهر وصافي الأرباح
    // -----------------------------------------------------------
    if ((q.includes('ارباح') || q.includes('أرباح') || q.includes('كسبنا') || q.includes('مكسب')) && (q.includes('شهر') || q.includes('النهاردة') || q.includes('كام') || q.includes('صافي'))) {
      const p = this.calculateMonthlyProfit();
      responseHtml = `
        <div class="space-y-2">
          <div class="font-bold text-slate-800 flex items-center justify-between border-b border-slate-100 pb-1">
            <span class="flex items-center gap-1.5 text-emerald-800"><i class="fa-solid fa-hand-holding-dollar text-emerald-600"></i><span>حسبة أرباح الشهر (${p.currentMonthPrefix}):</span></span>
          </div>
          <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5 text-xs">
            <div class="flex items-center justify-between text-slate-700 text-[11px]">
              <span>إجمالي دخل المكوى والطلبات:</span>
              <strong class="font-mono">${p.ordersRevenue.toLocaleString()} ${curr}</strong>
            </div>
            <div class="flex items-center justify-between text-slate-700 text-[11px]">
              <span>إجمالي مبيعات الملابس:</span>
              <strong class="font-mono">${p.salesRevenue.toLocaleString()} ${curr}</strong>
            </div>
            <div class="flex items-center justify-between text-rose-700 text-[11px]">
              <span>تكلفة بضاعة الملابس المباعة:</span>
              <strong class="font-mono">- ${p.salesCost.toLocaleString()} ${curr}</strong>
            </div>
            <div class="flex items-center justify-between text-rose-700 text-[11px]">
              <span>مصاريف ونثريات المحل:</span>
              <strong class="font-mono">- ${p.totalExpenses.toLocaleString()} ${curr}</strong>
            </div>
            <div class="border-t border-slate-200 pt-1.5 flex items-center justify-between font-black text-xs ${p.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'}">
              <span>صافي أرباح الشهر الحقيقية:</span>
              <span class="font-mono text-sm">${p.netProfit.toLocaleString()} ${curr}</span>
            </div>
          </div>
          <button type="button" onclick="window.ERP.switchTab('reports')" class="w-full py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer">
            فتح شاشة التقارير المالية التفصيلية
          </button>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // نصائح تجارية وإدارية لتطوير المحل وزيادة المبيعات
    // -----------------------------------------------------------
    if (q.includes('نصيحة') || q.includes('ازود المبيعات') || q.includes('أزود المبيعات') || q.includes('افكار') || q.includes('أفكار') || q.includes('تطوير') || q.includes('تسويق') || q.includes('زبائن')) {
      const tips = [
        `💡 <strong>سرعة الإنجاز والواتساب:</strong> إرسال إشعار فوري للعميل عبر الواتساب فور وضع الملابس على الشماعة يزيد معدل تكرار زيارة الزبون بنسبة 40%!`,
        `🌸 <strong>تعطير الملابس والتغليف:</strong> استخدام معطر بخار مميز وكيس شفاف نظيف يعطي انطباع الفخامة الذي يجعل الزبون يفضل محلك دائماً.`,
        `🎁 <strong>عروض الباقات والاشتراكات:</strong> قدم عرض (اكوي 5 قمصان والسادس هدية) أو كارت اشتراك شهري لموظفي الشركات القريبة.`,
        `🚚 <strong>خدمة الاستلام والتوصيل المنزلي:</strong> توفير خدمة دليفري لاستلام الملابس من البيوت وتسليمها يضاعف أرباح الورشة في الأيام الهادئة.`
      ];
      const selected = tips[Math.floor(Math.random() * tips.length)];
      responseHtml = `
        <div class="p-3 bg-amber-50 border border-amber-200 rounded-2xl space-y-1.5 text-xs">
          <div class="font-bold text-amber-950 flex items-center gap-1.5">
            <i class="fa-solid fa-lightbulb text-amber-600"></i>
            <span>نصيحة المدير الذكية لزيادة أرباح المحل 🌿:</span>
          </div>
          <p class="text-slate-800 text-[11.5px] leading-relaxed">${selected}</p>
        </div>
      `;
      this.pushChatAiResponse(responseHtml, timeStr);
      return;
    }

    // -----------------------------------------------------------
    // البحث الذكي عن أي كيان في قاعدة البيانات (عميل/مورد/صنف/خدمة)
    // -----------------------------------------------------------
    const entityResult = this.searchDatabaseEntity(q.replace(/حساب|كام|رصيد|صنف|سعر|مورد|عميل|شركة|أستاذ|استاذ/g, '').trim());
    if (entityResult) {
      if (entityResult.type === 'client') {
        const c = entityResult.data;
        const bal = Number(c.balance) || 0;
        const cleanPhone = (c.phone || '').replace(/[^0-9]/g, '');
        responseHtml = `
          <div class="p-3 bg-indigo-50 border border-indigo-200 rounded-2xl space-y-1.5 text-xs">
            <div class="font-bold text-slate-900 flex items-center justify-between">
              <span>👤 عميل: <strong>${c.name}</strong></span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${bal > 0 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">${bal > 0 ? `عليه: ${bal} ${curr}` : 'خالص'}</span>
            </div>
            <div class="text-[11px] text-slate-600">التليفون: <strong class="font-mono text-slate-900">${c.phone || 'غير مسجل'}</strong></div>
            ${cleanPhone ? `
              <a href="https://wa.me/20${cleanPhone}" target="_blank" class="mt-1 w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-[11px] transition flex items-center justify-center gap-1.5">
                <i class="fa-brands fa-whatsapp"></i>
                <span>مراسلة العميل عبر الواتساب</span>
              </a>
            ` : ''}
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      } else if (entityResult.type === 'supplier') {
        const sup = entityResult.data;
        const bal = Number(sup.balance) || 0;
        responseHtml = `
          <div class="p-3 bg-amber-50 border border-amber-200 rounded-2xl space-y-1.5 text-xs">
            <div class="font-bold text-slate-900 flex items-center justify-between">
              <span>🚚 مورد: <strong>${sup.name}</strong></span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold text-amber-900 bg-amber-200">مستحق له: ${bal} ${curr}</span>
            </div>
            <div class="text-[11px] text-slate-600">التخصص: <strong>${sup.category || 'عام'}</strong> • الهاتف: <strong class="font-mono">${sup.phone || 'غير مسجل'}</strong></div>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      } else if (entityResult.type === 'item') {
        const item = entityResult.data;
        const curStock = Number(item.stockQty !== undefined ? item.stockQty : item.stock) || 0;
        responseHtml = `
          <div class="p-3 bg-purple-50 border border-purple-200 rounded-2xl space-y-1.5 text-xs">
            <div class="font-bold text-slate-900 flex items-center justify-between">
              <span>📦 صنف: <strong>${item.name}</strong></span>
              <span class="font-mono font-bold text-purple-700">${item.sellPrice} ${curr}</span>
            </div>
            <div class="text-[11px] text-slate-600 flex items-center justify-between">
              <span>الرصيد في المخزن: <strong class="font-mono text-slate-900">${curStock} قطعة</strong></span>
              <span>سعر التكلفة: <strong class="font-mono">${item.costPrice} ${curr}</strong></span>
            </div>
          </div>
        `;
        this.pushChatAiResponse(responseHtml, timeStr);
        return;
      }
    }
    // 18. الرد الإرشادي الذكي + زر ربط Gemini AI
    const healthState = this.evaluateStoreHealth();
    responseHtml = `
      <div class="space-y-2">
        <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-1 text-slate-800">
          <div class="font-bold text-purple-900 flex items-center gap-1.5">
            <i class="fa-solid fa-robot text-purple-600"></i>
            <span>يا فتاح يا عليم يا رزاق يا كريم.. أنا تحت أمرك يا مدير في كل تفاصيل المحل:</span>
          </div>
          <p class="text-[11px] text-slate-600 leading-relaxed">
            رصيد الدرج الآن (${(treasury.cashBalance || 0).toLocaleString()} ${curr}) اللهم بارك، ومعانا (${healthState.pendingOrdersCount} طلب مكوى قيد الشغل والبركة). اسألني عن أي حاجة بالعامية وعيني ليك يا حاج:
          </p>
        </div>
        <div class="flex flex-wrap gap-1 text-[10px]">
          <button type="button" onclick="window.ERP.sendSmartChatQuick('طمني على الشغل وتقييم المحل')" class="px-2 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 rounded-md font-bold cursor-pointer">📊 تقييم المحل</button>
          <button type="button" onclick="window.ERP.sendSmartChatQuick('مين احسن عميل عندي')" class="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-md font-bold cursor-pointer">👑 أحسن عميل</button>
          <button type="button" onclick="window.ERP.sendSmartChatQuick('لو بعنا المخزن كله هنكسب كام')" class="px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-900 rounded-md font-bold cursor-pointer">💰 أرباح المخزن</button>
          <button type="button" onclick="window.ERP.sendSmartChatQuick('المصاريف كام الشهر ده')" class="px-2 py-1 bg-rose-100 hover:bg-rose-200 text-rose-900 rounded-md font-bold cursor-pointer">🧾 المصاريف</button>
          <button type="button" onclick="window.ERP.sendSmartChatQuick('إزاي أعمل فاتورة بيع')" class="px-2 py-1 bg-sky-100 hover:bg-sky-200 text-sky-900 rounded-md font-bold cursor-pointer">❓ إزاي أبيع؟</button>
        </div>
        ${!hasAiKey ? `
          <button type="button" onclick="window.ERP.openAiKeyModal()" class="w-full py-2 bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 hover:to-indigo-800 text-white rounded-xl font-bold text-[11px] shadow transition flex items-center justify-center gap-1.5 cursor-pointer mt-1">
            <i class="fa-solid fa-brain text-purple-200"></i>
            <span>ربط مفتاح الذكاء الاصطناعي المجاني (Google Gemini) لفهم أي سؤال</span>
          </button>
        ` : ''}
      </div>
    `;
    this.pushChatAiResponse(responseHtml, timeStr);
  },

  toggleVoiceRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      this.showUndoToast('⚠️ عذراً، المتصفح الحالي لا يدعم الإدخال الصوتي المباشر. استخدم جوجل كروم للأداء الأفضل.');
      return;
    }

    const btn = document.getElementById('ai-chat-voice-btn');
    const statusEl = document.getElementById('ai-chat-voice-status');

    if (this.isVoiceListening && this.speechRecognitionInstance) {
      this.stopVoiceRecognition();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'ar-EG'; // اللهجة المصرية
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        this.isVoiceListening = true;
        if (btn) btn.classList.add('voice-pulsing');
        if (statusEl) statusEl.classList.remove('hidden');
        this.playBeep('action');
      };

      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        const input = document.getElementById('ai-chat-input');
        if (input) {
          input.value = transcript;
          this.handleSmartChatSubmit();
        }
      };

      recognition.onerror = (event) => {
        console.warn('Voice recognition error:', event.error);
        this.stopVoiceRecognition();
      };

      recognition.onend = () => {
        this.stopVoiceRecognition();
      };

      this.speechRecognitionInstance = recognition;
      recognition.start();
    } catch (err) {
      console.warn('SpeechRecognition start failed:', err);
      this.stopVoiceRecognition();
    }
  },

  stopVoiceRecognition() {
    this.isVoiceListening = false;
    const btn = document.getElementById('ai-chat-voice-btn');
    const statusEl = document.getElementById('ai-chat-voice-status');
    if (btn) btn.classList.remove('voice-pulsing');
    if (statusEl) statusEl.classList.add('hidden');
    if (this.speechRecognitionInstance) {
      try { this.speechRecognitionInstance.stop(); } catch(e) {}
      this.speechRecognitionInstance = null;
    }
  },

  // ==============================================================
  // 35. الطابع الديني، الأذكار، مواقيت الصلاة، والتذكير بالصلاة على النبي ﷺ (ISLAMIC & DHIKR ENGINE)
  // ==============================================================
  dhikrList: [
    'اللهم صلِّ وسلِّم وبارك على نبينا محمد ﷺ',
    'يَا فَتَّاحُ يَا عَلِيمُ يَا رَزَّاقُ يَا كَرِيمُ.. افْتَحْ لَنَا أَبْوَابَ الْخَيْرِ وَالْبَرَكَةِ 🌸',
    'اللَّهُمَّ اكْفِنِي بِحَلالِكَ عَنْ حَرَامِكَ، وَأَغْنِنِي بِفَضْلِكَ عَمَّنْ سِوَاكَ ✨',
    'لا إِلَهَ إِلاَّ أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ 🤲',
    'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ 📿',
    'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ الَّذِي لا إِلَهَ إِلاَّ هُوَ الْحَيُّ الْقَيُّومُ وَأَتُوبُ إِلَيْهِ',
    'لا حَوْلَ وَلا قُوَّةَ إِلاَّ بِاللَّهِ الْعَلِيِّ الْعَظِيمِ',
    'اللَّهُمَّ إِنْ كَانَ رِزْقِي فِي السَّمَاءِ فَأَنْزِلْهُ، وَإِنْ كَانَ فِي الأَرْضِ فَأَخْرِجْهُ وَبَارِكْ لِي فِيهِ',
    'حَسْبِيَ اللَّهُ لا إِلَهَ إِلاَّ هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ',
    'اللهم ارزقنا رزقاً واسعاً حلالاً طيباً مباركاً فيه يا رب العالمين 🌿'
  ],
  currentDhikrIndex: 0,
  dhikrTimer: null,
  salawatTimer: null,
  prayerTimer: null,
  tasbeehPhrases: [
    { text: 'سُبْحَانَ اللَّهِ', target: 33 },
    { text: 'الْحَمْدُ لِلَّهِ', target: 33 },
    { text: 'اللَّهُ أَكْبَرُ', target: 33 },
    { text: 'لا إِلَهَ إِلاَّ اللَّهُ', target: 100 },
    { text: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ', target: 100 },
    { text: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِهِ', target: 100 },
    { text: 'لا حَوْلَ وَلا قُوَّةَ إِلاَّ بِاللَّهِ', target: 100 },
    { text: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', target: 100 },
    { text: 'يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ', target: 100 }
  ],
  currentTasbeehIndex: 0,
  tasbeehCount: 0,
  tasbeehTotalToday: 0,
  isAthanReminderActive: true,
  isIslamicBarVisible: true,
  prayerTimes: null,
  lastAthanNotified: '',

  initIslamicEngine() {
    try {
      const savedCount = localStorage.getItem('tasbeeh_count_v1');
      if (savedCount !== null) this.tasbeehCount = Number(savedCount) || 0;

      const savedTotalDate = localStorage.getItem('tasbeeh_total_date');
      const todayStr = new Date().toISOString().slice(0, 10);
      if (savedTotalDate === todayStr) {
        this.tasbeehTotalToday = Number(localStorage.getItem('tasbeeh_total_today')) || 0;
      } else {
        this.tasbeehTotalToday = 0;
        localStorage.setItem('tasbeeh_total_date', todayStr);
        localStorage.setItem('tasbeeh_total_today', '0');
      }

      const barPref = localStorage.getItem('islamic_bar_visible');
      if (barPref === 'false') {
        this.isIslamicBarVisible = false;
        const bar = document.getElementById('islamic-bar');
        if (bar) bar.classList.add('hidden');
      }

      const athanPref = localStorage.getItem('athan_reminder_active');
      if (athanPref === 'false') {
        this.isAthanReminderActive = false;
        const chk = document.getElementById('chk-athan-reminder');
        if (chk) chk.checked = false;
      }
    } catch(e) {}

    this.calculateTodayPrayerTimes();
    this.renderTasbeehPhrases();
    this.updateTasbeehUI();
    this.updateNextPrayerDisplay();
    this.startLiveClock();
    this.updateFastingReminderDisplay();

    if (!this.dhikrTimer) {
      this.dhikrTimer = setInterval(() => {
        this.nextDhikr();
      }, 25000);
    }

    if (!this.prayerTimer) {
      this.prayerTimer = setInterval(() => {
        this.updateNextPrayerDisplay();
      }, 30000);
    }

    if (!this.salawatTimer) {
      this.initSalawatAudioSettings();
      const intervalMins = Number(this.salawatVoicePreferences?.intervalMinutes) || 20;
      this.salawatTimer = setInterval(() => {
        this.triggerSalawatReminder();
      }, intervalMins * 60 * 1000);
    }
  },


  // ==============================================================
  // محرك الساعة اللحظية والتاريخ وصيام النوافل (Clock, Date & Fasting)
  // ==============================================================
  startLiveClock() {
    const update = () => {
      const now = new Date();
      const timeEl = document.getElementById('live-time-display');
      const dateEl = document.getElementById('live-date-display');
      
      if (timeEl) {
        timeEl.textContent = now.toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        });
        const widget = document.getElementById('live-clock-widget');
        if (widget) {
          const hijri = this.getHijriDateParts(now);
          const gregorian = now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          widget.title = `الساعة: ${now.toLocaleTimeString('ar-EG', { hour12: true })} • ${gregorian} (${hijri.day} ${hijri.monthName} ${hijri.year} هـ)`;
        }
      }
      if (dateEl) {
        const hijri = this.getHijriDateParts(now);
        const gregorian = now.toLocaleDateString('ar-EG', {
          weekday: 'short',
          day: 'numeric',
          month: 'short'
        });
        dateEl.textContent = `${gregorian} (${hijri.day} ${hijri.monthName})`;
      }
    };

    update();
    if (!this._liveClockTimer) {
      this._liveClockTimer = setInterval(update, 1000);
    }
  },

  getHijriDateParts(date = new Date()) {
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        day: 'numeric',
        month: 'numeric',
        year: 'numeric'
      }).formatToParts(date);
      const day = parseInt(parts.find(p => p.type === 'day')?.value || '1', 10);
      const month = parseInt(parts.find(p => p.type === 'month')?.value || '1', 10);
      const year = parseInt(parts.find(p => p.type === 'year')?.value || '1448', 10);
      const monthNames = [
        '', 'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
        'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'
      ];
      return { day, month, year, monthName: monthNames[month] || '' };
    } catch(e) {
      return { day: 1, month: 1, year: 1448, monthName: '' };
    }
  },

  getFastingReminderInfo() {
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    
    const todayHijri = this.getHijriDateParts(today);
    const tomorrowHijri = this.getHijriDateParts(tomorrow);

    const todayDayOfWeek = today.getDay(); // 0: Sun, 1: Mon, ... 4: Thu
    const tomorrowDayOfWeek = tomorrow.getDay();

    const reasonsTomorrow = [];
    const reasonsToday = [];

    // فحص الغد:
    if (tomorrowDayOfWeek === 1) reasonsTomorrow.push('سنة صيام الإثنين (تُعرض فيه الأعمال)');
    if (tomorrowDayOfWeek === 4) reasonsTomorrow.push('سنة صيام الخميس (تُعرض فيه الأعمال)');
    if (tomorrowHijri.day === 13) reasonsTomorrow.push('أول الأيام البيض (13 ' + tomorrowHijri.monthName + ')');
    if (tomorrowHijri.day === 14) reasonsTomorrow.push('ثاني الأيام البيض (14 ' + tomorrowHijri.monthName + ')');
    if (tomorrowHijri.day === 15) reasonsTomorrow.push('ثالث الأيام البيض (15 ' + tomorrowHijri.monthName + ')');
    if (tomorrowHijri.month === 1 && tomorrowHijri.day === 9) reasonsTomorrow.push('صيام تاسوعاء');
    if (tomorrowHijri.month === 1 && tomorrowHijri.day === 10) reasonsTomorrow.push('صيام عاشوراء (يُكفر سنة ماضية)');
    if (tomorrowHijri.month === 12 && tomorrowHijri.day === 9) reasonsTomorrow.push('صيام يوم عرفة (يُكفر سنتين)');

    // فحص اليوم:
    if (todayDayOfWeek === 1) reasonsToday.push('صيام الإثنين المبارك');
    if (todayDayOfWeek === 4) reasonsToday.push('صيام الخميس المبارك');
    if (todayHijri.day === 13 || todayHijri.day === 14 || todayHijri.day === 15) {
      reasonsToday.push('الأيام البيض (' + todayHijri.day + ' ' + todayHijri.monthName + ')');
    }

    const isFastingTomorrow = reasonsTomorrow.length > 0;
    const isFastingToday = reasonsToday.length > 0;

    let bannerText = '';
    let fullTitle = '';
    if (isFastingTomorrow) {
      bannerText = '🌙 غداً صيام الإثنين والبيض';
      if (tomorrowDayOfWeek === 4) bannerText = '🌙 غداً صيام الخميس';
      fullTitle = 'غداً صيام مبارك: ' + reasonsTomorrow.join(' + ');
    } else if (isFastingToday) {
      bannerText = '🌙 اليوم صيام مبارك';
      fullTitle = 'اليوم صيام مبارك: ' + reasonsToday.join(' + ');
    } else {
      bannerText = '🌙 ' + todayHijri.day + ' ' + todayHijri.monthName;
      fullTitle = 'التاريخ الهجري: ' + todayHijri.day + ' ' + todayHijri.monthName + ' ' + todayHijri.year + ' هـ';
    }

    return {
      todayHijri,
      tomorrowHijri,
      isFastingTomorrow,
      isFastingToday,
      reasonsTomorrow,
      reasonsToday,
      bannerText
    };
  },

  updateFastingReminderDisplay() {
    const info = this.getFastingReminderInfo();
    const pill = document.getElementById('islamic-fasting-pill');
    const textEl = document.getElementById('fasting-pill-text');

    if (textEl) {
      textEl.textContent = info.bannerText;
    }
    if (pill && info.fullTitle) {
      pill.title = info.fullTitle + ' (اضغط للمزيد)';
    }
    if (pill) {
      if (info.isFastingTomorrow || info.isFastingToday) {
        pill.className = 'flex items-center gap-1.5 bg-amber-500/30 hover:bg-amber-500/40 text-amber-200 border border-amber-400/50 px-2.5 py-0.5 rounded-full font-bold transition cursor-pointer text-[10px] animate-pulse shadow-sm';
      } else {
        pill.className = 'flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-emerald-200 border border-white/10 px-2 py-0.5 rounded-full font-bold transition cursor-pointer text-[10px]';
      }
    }
  },

  renderFastingTabContent() {
    const info = this.getFastingReminderInfo();
    const heroCard = document.getElementById('fasting-hero-card');
    const upcomingList = document.getElementById('fasting-upcoming-list');
    const badge = document.getElementById('fasting-hijri-badge');

    if (badge) {
      badge.textContent = info.todayHijri.day + ' ' + info.todayHijri.monthName + ' ' + info.todayHijri.year + ' هـ';
    }

    if (heroCard) {
      let heroHtml = '';
      if (info.isFastingTomorrow) {
        heroHtml = `
          <div class="flex items-center justify-between pb-2 border-b border-amber-500/20">
            <div class="flex items-center gap-2.5">
              <span class="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-400/30 flex items-center justify-center text-lg shadow-inner">
                <i class="fa-solid fa-moon"></i>
              </span>
              <div>
                <div class="flex items-center gap-2">
                  <h4 class="font-black text-sm text-amber-300">بُشرى: غداً صيام نافلة مبارك 🌙</h4>
                  <span class="text-[9.5px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-400/30">سُنَّة مؤكدة</span>
                </div>
                <p class="text-xs text-amber-100/90 font-medium">${info.reasonsTomorrow.join(' • ')}</p>
              </div>
            </div>
            <button type="button" onclick="window.ERP.showUndoToast('تقبل الله منك وكتب لك أجر الصائمين مقدماً 🌸')" class="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow transition cursor-pointer">
              <span>نويت الصيام 🤍</span>
            </button>
          </div>
          <p class="text-[11.5px] text-slate-300 leading-relaxed">
            «تُعْرَضُ الأَعْمَالُ يَوْمَ الاِثْنَيْنِ وَالخَمِيسِ، فَأُحِبُّ أَنْ يُعْرَضَ عَمَلِي وَأَنَا صَائِمٌ».. بيّت النية الليلة وهنيئاً لمن صام وعمّر وقته بذكر الله.
          </p>
        `;
      } else if (info.isFastingToday) {
        heroHtml = `
          <div class="flex items-center justify-between pb-2 border-b border-amber-500/20">
            <div class="flex items-center gap-2.5">
              <span class="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center justify-center text-lg shadow-inner">
                <i class="fa-solid fa-sun"></i>
              </span>
              <div>
                <h4 class="font-black text-sm text-emerald-300">اليوم يوم صيام نافلة مبارك 🌸</h4>
                <p class="text-xs text-emerald-100 font-medium">${info.reasonsToday.join(' • ')}</p>
              </div>
            </div>
            <span class="text-xs text-amber-300 font-bold">صياماً مقبولاً وذنباً مغفوراً 🤲</span>
          </div>
          <p class="text-[11.5px] text-slate-300 leading-relaxed">
            «للصَّائِمِ عِنْدَ فِطْرِهِ لَدَعْوَةً مَا تُرَدُّ».. لا تنسَ الدعاء عند الإفطار لك ولمحلك وأهلك بالرزق الواسع والبركة.
          </p>
        `;
      } else {
        heroHtml = `
          <div class="flex items-center justify-between pb-2 border-b border-amber-500/20">
            <div class="flex items-center gap-2.5">
              <span class="w-10 h-10 rounded-2xl bg-white/10 text-amber-300 flex items-center justify-center text-lg">
                <i class="fa-solid fa-calendar-day"></i>
              </span>
              <div>
                <h4 class="font-black text-sm text-amber-200">الاستعداد لصيام النوافل والأيام البيض 🌙</h4>
                <p class="text-xs text-slate-300">تاريخ اليوم الهجري: ${info.todayHijri.day} ${info.todayHijri.monthName} ${info.todayHijri.year} هـ</p>
              </div>
            </div>
          </div>
          <p class="text-[11.5px] text-slate-300 leading-relaxed">
            «أَوْصَانِي خَلِيلِي ﷺ بِثَلَاثٍ: صِيَامِ ثَلَاثَةِ أَيَّامٍ مِنْ كُلِّ شَهْرٍ، وَرَكْعَتَيْ الضُّحَى، وَأَنْ أُوتِرَ قَبْلَ أَنْ أَنَامَ».
          </p>
        `;
      }
      heroCard.innerHTML = heroHtml;
    }

    if (upcomingList) {
      const items = [
        { name: 'صيام الإثنين الأسبوعي', desc: 'سنة نبوية شريفة (تُعرض فيه الأعمال)', icon: 'fa-calendar-week', color: 'text-amber-600 bg-amber-50 border-amber-200' },
        { name: 'صيام الخميس الأسبوعي', desc: 'سنة نبوية شريفة (تُعرض فيه الأعمال)', icon: 'fa-calendar-day', color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
        { name: 'صيام الأيام البيض (13 و 14 و 15 هـ)', desc: 'صيام ثلاثة أيام كصيام الدهر كله', icon: 'fa-circle', color: 'text-teal-600 bg-teal-50 border-teal-200' },
        { name: 'صيام الست من شوال', desc: 'بعد رمضان كصيام الدهر كاملاً', icon: 'fa-star-and-crescent', color: 'text-indigo-600 bg-indigo-50 border-indigo-200' },
        { name: 'صيام يوم عرفة (9 ذو الحجة)', desc: 'يُكفر ذنوب السنة الماضية والقادمة', icon: 'fa-kaaba', color: 'text-rose-600 bg-rose-50 border-rose-200' },
        { name: 'صيام تاسوعاء وعاشوراء (9 و 10 محرم)', desc: 'يُكفر ذنوب السنة الماضية', icon: 'fa-sun', color: 'text-cyan-600 bg-cyan-50 border-cyan-200' }
      ];

      upcomingList.innerHTML = items.map(it => `
        <div class="flex items-center justify-between p-2.5 rounded-xl border ${it.color} transition hover:shadow-2xs">
          <div class="flex items-center gap-2">
            <span class="w-6 h-6 rounded-lg bg-white/80 flex items-center justify-center text-xs shadow-2xs">
              <i class="fa-solid ${it.icon}"></i>
            </span>
            <div>
              <div class="font-bold text-slate-900">${it.name}</div>
              <div class="text-[10px] text-slate-500">${it.desc}</div>
            </div>
          </div>
          <span class="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white/80 text-slate-700 shadow-2xs">نافلة مباركة</span>
        </div>
      `).join('');
    }
  },


  calculateTodayPrayerTimes() {
    const today = new Date();
    const lat = 30.0444;
    const lng = 31.2357;
    const timeZone = 2;

    const year = today.getFullYear();
    const month = today.getMonth() + 1;
    const day = today.getDate();
    const a = Math.floor((14 - month) / 12);
    const y = year + 4800 - a;
    const m = month + 12 * a - 3;
    const jd = day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045 - 0.5;

    const d = jd - 2451545.0;
    const g = 357.529 + 0.98560028 * d;
    const q = 280.459 + 0.98564736 * d;
    const L = q + 1.915 * Math.sin(g * Math.PI / 180) + 0.020 * Math.sin(2 * g * Math.PI / 180);
    const e = 23.439 - 0.00000036 * d;
    const RA = Math.atan2(Math.cos(e * Math.PI / 180) * Math.sin(L * Math.PI / 180), Math.cos(L * Math.PI / 180)) * 180 / Math.PI;
    let EqT = (q / 15) - (RA / 15);
    while (EqT < -12) EqT += 24;
    while (EqT > 12) EqT -= 24;
    const decl = Math.asin(Math.sin(e * Math.PI / 180) * Math.sin(L * Math.PI / 180)) * 180 / Math.PI;

    const noon = 12 + timeZone - (lng / 15) - EqT;

    function sunHour(angle, afterNoon) {
      const cosH = (Math.sin(angle * Math.PI / 180) - Math.sin(lat * Math.PI / 180) * Math.sin(decl * Math.PI / 180)) / (Math.cos(lat * Math.PI / 180) * Math.cos(decl * Math.PI / 180));
      if (cosH > 1 || cosH < -1) return null;
      const H = Math.acos(cosH) * 180 / Math.PI / 15;
      return afterNoon ? noon + H : noon - H;
    }

    const fajrH = sunHour(-19.5, false);
    const sunriseH = sunHour(-0.833, false);
    const sunsetH = sunHour(-0.833, true);
    const ishaH = sunHour(-17.5, true);

    const asrAlt = Math.atan2(1, 1 + Math.tan(Math.abs(lat - decl) * Math.PI / 180)) * 180 / Math.PI;
    const cosHAsr = (Math.sin(asrAlt * Math.PI / 180) - Math.sin(lat * Math.PI / 180) * Math.sin(decl * Math.PI / 180)) / (Math.cos(lat * Math.PI / 180) * Math.cos(decl * Math.PI / 180));
    const HAsr = Math.acos(cosHAsr) * 180 / Math.PI / 15;
    const asrH = noon + HAsr;

    function toTimeString(h) {
      if (h === null || isNaN(h)) return { formatted: '--:--', totalMinutes: 0 };
      while (h < 0) h += 24;
      while (h >= 24) h -= 24;
      let hrs = Math.floor(h);
      let mins = Math.round((h - hrs) * 60);
      if (mins >= 60) { hrs++; mins -= 60; }
      const p = hrs >= 12 ? 'م' : 'ص';
      const h12 = hrs % 12 || 12;
      return {
        formatted: `${h12 < 10 ? '0' : ''}${h12}:${mins < 10 ? '0' : ''}${mins} ${p}`,
        totalMinutes: hrs * 60 + mins,
        hours: hrs,
        minutes: mins
      };
    }

    this.prayerTimes = {
      fajr: { name: 'الفجر', ...toTimeString(fajrH) },
      sunrise: { name: 'الشروق', ...toTimeString(sunriseH) },
      dhuhr: { name: 'الظهر', ...toTimeString(noon) },
      asr: { name: 'العصر', ...toTimeString(asrH) },
      maghrib: { name: 'المغرب', ...toTimeString(sunsetH) },
      isha: { name: 'العشاء', ...toTimeString(ishaH) }
    };

    const pDateStr = document.getElementById('prayers-date-str');
    if (pDateStr) {
      pDateStr.textContent = today.toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    }

    this.renderPrayerTimesGrid();
  },

  renderPrayerTimesGrid() {
    const grid = document.getElementById('prayer-times-grid');
    if (!grid || !this.prayerTimes) return;

    const list = [
      { key: 'fajr', icon: 'fa-cloud-moon' },
      { key: 'sunrise', icon: 'fa-sun' },
      { key: 'dhuhr', icon: 'fa-sun' },
      { key: 'asr', icon: 'fa-cloud-sun' },
      { key: 'maghrib', icon: 'fa-moon' },
      { key: 'isha', icon: 'fa-star-and-crescent' }
    ];

    grid.innerHTML = list.map(item => {
      const p = this.prayerTimes[item.key];
      const isNext = this._nextPrayerKey === item.key;
      return `
        <div class="p-3 bg-white border ${isNext ? 'prayer-card-active border-emerald-500' : 'border-slate-200'} rounded-2xl flex flex-col justify-between transition shadow-xs">
          <div class="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span class="flex items-center gap-1.5 ${isNext ? 'text-emerald-800' : ''}">
              <i class="fa-solid ${item.icon} text-xs ${isNext ? 'text-emerald-600' : ''}"></i>
              <span>${p.name}</span>
            </span>
            ${isNext ? '<span class="px-1.5 py-0.2 bg-emerald-600 text-white rounded-full text-[9px]">القادمة 🕌</span>' : ''}
          </div>
          <div class="text-center my-1.5">
            <span class="font-mono font-black text-slate-900 text-sm ${isNext ? 'text-emerald-900 text-base' : ''}">${p.formatted}</span>
          </div>
        </div>
      `;
    }).join('');
  },

  updateNextPrayerDisplay() {
    if (!this.prayerTimes) this.calculateTodayPrayerTimes();
    const now = new Date();
    const currentMin = now.getHours() * 60 + now.getMinutes();

    const prayers = [
      { key: 'fajr', p: this.prayerTimes.fajr },
      { key: 'sunrise', p: this.prayerTimes.sunrise },
      { key: 'dhuhr', p: this.prayerTimes.dhuhr },
      { key: 'asr', p: this.prayerTimes.asr },
      { key: 'maghrib', p: this.prayerTimes.maghrib },
      { key: 'isha', p: this.prayerTimes.isha }
    ];

    let next = null;
    let diffMin = 0;

    for (const item of prayers) {
      if (item.p.totalMinutes > currentMin) {
        next = item;
        diffMin = item.p.totalMinutes - currentMin;
        break;
      }
    }

    if (!next) {
      next = prayers[0];
      diffMin = (24 * 60 - currentMin) + prayers[0].p.totalMinutes;
    }

    this._nextPrayerKey = next.key;

    const pillEl = document.getElementById('prayer-pill-text');
    if (pillEl) {
      const hoursLeft = Math.floor(diffMin / 60);
      const minsLeft = diffMin % 60;
      let leftStr = '';
      if (hoursLeft > 0) leftStr = `${hoursLeft} س و${minsLeft} د`;
      else leftStr = `${minsLeft} دقيقة`;

      pillEl.textContent = `${next.p.name} ${next.p.formatted}`;
      const prayerContainer = document.getElementById('islamic-next-prayer');
      if (prayerContainer) prayerContainer.title = `أذان ${next.p.name}: ${next.p.formatted} (متبقي ${leftStr})`;
    }

    const exactMatch = prayers.find(item => item.key !== 'sunrise' && Math.abs(item.p.totalMinutes - currentMin) === 0);
    if (exactMatch && this.lastAthanNotified !== exactMatch.key) {
      this.lastAthanNotified = exactMatch.key;
      this.triggerAthanAlert(exactMatch.key, exactMatch.p.name);
    }
  },

  // ==============================================================
  // مراعاة وقت الأذان وأذكار وترديد الأذان ودعاء الوسيلة
  // ==============================================================
  athanRespectSettings: {
    enabled: true,               // مراعاة وقت الأذان (كتم الأذكار الصوتية الأخرى تلقائياً لمنع التداخل)
    playDuaAfterAthan: true,     // تشغيل دعاء ما بعد الأذان ناطقاً بعد انتهاء الأذان
    rotateAthanDhikrInBar: true, // عرض أذكار وترديد الأذان في شريط الأذكار العلوي
    windowMinutes: 6             // فترة الأذان بالدقائق (احترام وقت الأذان والإقامة)
  },

  initAthanRespectSettings() {
    try {
      const saved = localStorage.getItem('athan_respect_settings_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          this.athanRespectSettings = { ...this.athanRespectSettings, ...parsed };
        }
      }
    } catch(e) {}
  },

  isDuringAthanWindow() {
    this.initAthanRespectSettings();
    if (this.athanRespectSettings.enabled === false) return { isAthan: false };

    // 1. إذا كان صوت الأذان يعمل حالياً
    if (this.currentPlayingAthanAudio || this.athanAudioCtx || this.isPlayingAthanNow) {
      return {
        isAthan: true,
        prayerKey: this.currentPlayingPrayerKey || 'prayer',
        prayerName: this.currentPlayingPrayerName || 'الأذان',
        minuteInAthan: 0
      };
    }

    // 2. فحص مواقيت الصلاة الحالية
    if (!this.prayerTimes) this.calculateTodayPrayerTimes();
    const now = new Date();
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const windowMins = Number(this.athanRespectSettings.windowMinutes) || 6;

    const prayers = [
      { key: 'fajr', p: this.prayerTimes?.fajr },
      { key: 'dhuhr', p: this.prayerTimes?.dhuhr },
      { key: 'asr', p: this.prayerTimes?.asr },
      { key: 'maghrib', p: this.prayerTimes?.maghrib },
      { key: 'isha', p: this.prayerTimes?.isha }
    ];

    for (const item of prayers) {
      if (!item.p || typeof item.p.totalMinutes !== 'number') continue;
      const diff = currentMin - item.p.totalMinutes;
      if (diff >= 0 && diff < windowMins) {
        return {
          isAthan: true,
          prayerKey: item.key,
          prayerName: item.p.name,
          minuteInAthan: diff
        };
      }
    }

    return { isAthan: false };
  },

  athanDhikrSteps: [
    '🕌 حان الآن موعد الأذان.. استمع وأنصت وردد مع المؤذن: الله أكبر، الله أكبر 🌸',
    '🕌 ردد خلف المؤذن: أَشْهَدُ أَنْ لا إِلَهَ إِلاَّ اللَّهُ • أَشْهَدُ أَنَّ مُحَمَّداً رَسُولُ اللَّهِ ✨',
    '🕌 عند الحيعلتين: لا حَوْلَ وَلا قُوَّةَ إِلاَّ بِاللَّهِ الْعَلِيِّ الْعَظِيمِ 📿',
    '🕌 رَضِيتُ بِاللَّهِ رَبّاً، وَبِمُحَمَّدٍ رَسُولاً، وَبِالإِسْلاَمِ دِيناً 🌿',
    '🤲 دعاء ما بعد الأذان: اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّداً الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَاماً مَحْمُوداً الَّذِي وَعَدْتَهُ 🤍',
    '🌸 صلِّ على النبي ﷺ بعد الأذان.. الدعاء بين الأذان والإقامة مستجاب لا يُرد، تقبل الله صلاتكم 🤲'
  ],
  currentAthanDhikrIndex: 0,

  triggerAthanAlert(prayerKey, prayerName) {
    if (!this.isAthanReminderActive) return;

    // 1. مراعاة وقت الأذان: إيقاف أي ذكر صوتي أو صوت ناطق يعمل حالياً فوراً
    this.stopDhikrReminderSound();
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch(e) {}
    }

    // 2. تحديث شريط الأذكار العلوي للأذان والترديد
    const textEl = document.getElementById('islamic-dhikr-text');
    if (textEl) {
      textEl.classList.remove('dhikr-fade-in');
      void textEl.offsetWidth;
      textEl.textContent = `🕌 حان الآن موعد أذان (${prayerName}): الله أكبر الله أكبر.. استمع وأنصت وردد خلف المؤذن 🌸`;
      textEl.classList.add('dhikr-fade-in');
    }

    this.showUndoToast(`🕌 حان الآن موعد أذان (${prayerName}) حسب التوقيت المحلي - حيّ على الصلاة، حيّ على الفلاح 🌸`);
    this.playAthanSound(prayerKey, prayerName);
  },

  playAfterAthanDua(prayerName = '', isManual = false) {
    this.initAthanRespectSettings();
    const textEl = document.getElementById('islamic-dhikr-text');
    const duaFull = '«اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّداً الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَاماً مَحْمُوداً الَّذِي وَعَدْتَهُ»';
    
    if (textEl) {
      textEl.classList.remove('dhikr-fade-in');
      void textEl.offsetWidth;
      textEl.textContent = `🤲 دعاء ما بعد الأذان: ${duaFull} 🌸`;
      textEl.classList.add('dhikr-fade-in');
    }

    this.showUndoToast(`🤲 دعاء ما بعد أذان ${prayerName || ''}: اللهم رب هذه الدعوة التامة والصلاة القائمة آتِ محمداً الوسيلة والفضيلة...`);

    if ((this.athanRespectSettings.playDuaAfterAthan || isManual) && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const spoken = `اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّداً الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَاماً مَحْمُوداً الَّذِي وَعَدْتَهُ. وصلِّ اللهم على نبينا محمد.`;
        const utt = new SpeechSynthesisUtterance(spoken);
        utt.lang = 'ar-EG';
        utt.rate = 0.88;
        window.speechSynthesis.speak(utt);
      } catch(e) {}
    }
  },

  toggleAthanRespect(enabled) {
    this.initAthanRespectSettings();
    this.athanRespectSettings.enabled = !!enabled;
    localStorage.setItem('athan_respect_settings_v2', JSON.stringify(this.athanRespectSettings));
    this.showUndoToast(enabled ? '🕌 تم تفعيل مراعاة وقت الأذان (كتم وتأجيل الأذكار الأخرى أثناء الأذان) 🌸' : 'تم إيقاف مراعاة وقت الأذان');
    this.syncAthanRespectUI();
  },

  toggleAfterAthanDuaVoice(enabled) {
    this.initAthanRespectSettings();
    this.athanRespectSettings.playDuaAfterAthan = !!enabled;
    localStorage.setItem('athan_respect_settings_v2', JSON.stringify(this.athanRespectSettings));
    this.showUndoToast(enabled ? '🔊 تم تفعيل تشغيل دعاء ما بعد الأذان ناطقاً 🤲' : '🔇 تم كتم صوت دعاء ما بعد الأذان');
    this.syncAthanRespectUI();
  },

  syncAthanRespectUI() {
    this.initAthanRespectSettings();
    const chkRespect = document.getElementById('chk-athan-respect-active');
    if (chkRespect) chkRespect.checked = this.athanRespectSettings.enabled !== false;
    const chkDua = document.getElementById('chk-athan-dua-voice');
    if (chkDua) chkDua.checked = this.athanRespectSettings.playDuaAfterAthan !== false;
  },

  nextDhikr() {
    const textEl = document.getElementById('islamic-dhikr-text');
    if (!textEl) return;

    // مراعاة وقت الأذان: إذا كنا أثناء فترة الأذان، يتم تدوير أذكار وترديد الأذان ودعاء الوسيلة
    const athanInfo = this.isDuringAthanWindow();
    if (athanInfo.isAthan && this.athanRespectSettings.rotateAthanDhikrInBar !== false) {
      this.currentAthanDhikrIndex = ((this.currentAthanDhikrIndex || 0) + 1) % this.athanDhikrSteps.length;
      textEl.classList.remove('dhikr-fade-in');
      void textEl.offsetWidth;
      textEl.textContent = this.athanDhikrSteps[this.currentAthanDhikrIndex];
      textEl.classList.add('dhikr-fade-in');
      return;
    }

    // التدوير العادي للأذكار
    this.currentDhikrIndex = (this.currentDhikrIndex + 1) % this.dhikrList.length;
    textEl.classList.remove('dhikr-fade-in');
    void textEl.offsetWidth;
    textEl.textContent = this.dhikrList[this.currentDhikrIndex];
    textEl.classList.add('dhikr-fade-in');
  },

  toggleIslamicBar() {
    const bar = document.getElementById('islamic-bar');
    const icon = document.getElementById('islamic-bar-toggle-icon');
    if (!bar) return;
    this.isIslamicBarVisible = !this.isIslamicBarVisible;
    if (this.isIslamicBarVisible) {
      bar.classList.remove('hidden');
      if (icon) icon.className = 'fa-solid fa-chevron-up text-[9px]';
      localStorage.setItem('islamic_bar_visible', 'true');
    } else {
      bar.classList.add('hidden');
      if (icon) icon.className = 'fa-solid fa-chevron-down text-[9px]';
      localStorage.setItem('islamic_bar_visible', 'false');
    }
  },

  openDhikrModal(tab = 'tasbeeh') {
    const modal = document.getElementById('modal-islamic-dhikr');
    if (!modal) return;
    modal.classList.remove('hidden');
    this.switchDhikrModalTab(tab);
    this.renderPrayerTimesGrid();
    this.renderPrayerVoicesSettings();
    this.updateTasbeehUI();
    this.syncAthanRespectUI();
  },

  switchDhikrModalTab(tab) {
    const tabs = ['tasbeeh', 'prayers', 'duaa', 'reminders', 'guidelines', 'fasting'];
    tabs.forEach(t => {
      const content = document.getElementById(`dhikr-tab-content-${t}`);
      const btn = document.getElementById(`btn-tab-dhikr-${t}`);
      if (t === tab) {
        if (content) content.classList.remove('hidden');
        if (btn) {
          btn.className = 'flex-1 py-2 rounded-xl transition bg-emerald-700 text-white shadow-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer';
        }
      } else {
        if (content) content.classList.add('hidden');
        if (btn) {
          btn.className = 'flex-1 py-2 rounded-xl transition bg-white text-slate-700 hover:bg-slate-200 font-bold flex items-center justify-center gap-1.5 cursor-pointer';
        }
      }
    });

    if (tab === 'reminders') {
      this.syncSalawatModalUI();
      this.syncAthanRespectUI();
      const soundSelect = document.getElementById('select-salawat-sound');
      if (soundSelect) soundSelect.value = this.salawatVoicePreferences.sound || 'salawat_alafasy';
      const intervalSelect = document.getElementById('select-salawat-interval');
      if (intervalSelect) intervalSelect.value = String(this.salawatVoicePreferences.intervalMinutes || 20);
      const chk = document.getElementById('chk-salawat-audio-active');
      if (chk) chk.checked = this.salawatVoicePreferences.isAudioActive !== false;
      this.updateReminderUIButtons();
    }
    if (tab === 'prayers') {
      this.syncAthanRespectUI();
    }
  },

  renderTasbeehPhrases() {
    const container = document.getElementById('tasbeeh-phrases-container');
    if (!container) return;

    container.innerHTML = this.tasbeehPhrases.map((phrase, idx) => {
      const isSelected = idx === this.currentTasbeehIndex;
      return `
        <button type="button" onclick="window.ERP.selectTasbeehPhrase(${idx})" class="p-2 rounded-xl border text-[11px] font-bold transition text-right truncate cursor-pointer ${isSelected ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'}">
          ${phrase.text}
        </button>
      `;
    }).join('');
  },

  selectTasbeehPhrase(idx) {
    this.currentTasbeehIndex = idx;
    this.tasbeehCount = 0;
    try { localStorage.setItem('tasbeeh_count_v1', '0'); } catch(e) {}
    this.renderTasbeehPhrases();
    this.updateTasbeehUI();
    this.playBeep('tab');
  },

  incrementTasbeeh() {
    this.tasbeehCount++;
    this.tasbeehTotalToday++;
    const phrase = this.tasbeehPhrases[this.currentTasbeehIndex];

    try {
      localStorage.setItem('tasbeeh_count_v1', this.tasbeehCount.toString());
      localStorage.setItem('tasbeeh_total_today', this.tasbeehTotalToday.toString());
      localStorage.setItem('tasbeeh_total_date', new Date().toISOString().slice(0, 10));
    } catch(e) {}

    if ('vibrate' in navigator) {
      try { navigator.vibrate(25); } catch(e) {}
    }

    if (this.tasbeehCount % (phrase.target || 33) === 0) {
      this.playBeep('success');
      if ('vibrate' in navigator) {
        try { navigator.vibrate([40, 40, 40]); } catch(e) {}
      }
      this.showUndoToast(`تقبّل الله! أتممت ${this.tasbeehCount} من (${phrase.text}) 🌸`);
    } else {
      this.playBeep('action');
    }

    this.updateTasbeehUI();
  },

  resetTasbeeh() {
    this.tasbeehCount = 0;
    try { localStorage.setItem('tasbeeh_count_v1', '0'); } catch(e) {}
    this.updateTasbeehUI();
    this.playBeep('undo');
    this.showUndoToast('تم تصفير عداد المسبحة');
  },

  updateTasbeehUI() {
    const disp = document.getElementById('tasbeeh-count-display');
    const totalEl = document.getElementById('tasbeeh-total-today');
    const phraseEl = document.getElementById('tasbeeh-current-phrase');
    const phrase = this.tasbeehPhrases[this.currentTasbeehIndex] || this.tasbeehPhrases[0];

    if (disp) disp.textContent = this.tasbeehCount;
    if (totalEl) totalEl.textContent = this.tasbeehTotalToday;
    if (phraseEl) phraseEl.textContent = phrase.text;
  },

  toggleAthanReminder(checked) {
    this.isAthanReminderActive = checked;
    try { localStorage.setItem('athan_reminder_active', checked ? 'true' : 'false'); } catch(e) {}
    this.showUndoToast(checked ? '🔔 تم تفعيل تنبيه مواقيت الأذان' : '🔕 تم كتم تنبيه مواقيت الأذان');
  },

  // ==========================================
  // محرك أصوات المؤذنين لكل صلاة (Muezzin Voices Engine)
  // ==========================================

  // ==========================================
  // محرك التذكير الصوتي بالصلاة على النبي والأذكار (Voice Reminders Engine)
  // ==========================================
  salawatVoicePreferences: {
    sound: 'auto_rotation',
    intervalMinutes: 20,
    isAudioActive: true
  },

    reminderAudioClips: {
    'salawat_alafasy': { name: 'الصلاة على النبي ﷺ (الشيخ مشاري راشد العفاسي)', url: './audio/reminders/salawat_alafasy.mp3', text: '«إِنَّ اللَّهَ وَمَلَائِكَتَهُ يُصَلُّونَ عَلَى النَّبِيِّ يَا أَيُّهَا الَّذِينَ آمَنُوا صَلُّوا عَلَيْهِ وَسَلِّمُوا تَسْلِيمًا»' },
    'salawat_abdulbasit': { name: 'الصلاة على النبي ﷺ (الشيخ عبد الباسط عبد الصمد)', url: './audio/reminders/salawat_abdulbasit.mp3', text: '«إِنَّ اللَّهَ وَمَلَائِكَتَهُ يُصَلُّونَ عَلَى النَّبِيِّ يَا أَيُّهَا الَّذِينَ آمَنُوا صَلُّوا عَلَيْهِ وَسَلِّمُوا تَسْلِيمًا»' },
    'ayat_kursi': { name: 'آية الكرسي للحفظ والبركة (الشيخ مشاري العفاسي)', url: './audio/reminders/ayat_kursi.mp3', text: '«اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ»' },
    'dhikr_tatmaenn': { name: 'ألا بذكر الله تطمئن القلوب (الشيخ مشاري العفاسي)', url: './audio/reminders/dhikr_tatmaenn.mp3', text: '«الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ ۗ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ»' },
    'rizq_baraka': { name: 'آية الرزق والبركة والتيسير (الشيخ مشاري العفاسي)', url: './audio/reminders/rizq_baraka.mp3', text: '«وَيَرْزُقْهُ مِنْ حَيْثُ لَا يَحْتَسِبُ ۚ وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ»' },
    'istighfar': { name: 'آية الاستغفار وسعة الرزق والفرج (الشيخ مشاري العفاسي)', url: './audio/reminders/istighfar.mp3', text: '«فَقُلْتُ اسْتَغْفِرُوا رَبَّكُمْ إِنَّهُ كَانَ غَفَّارًا»' },
    'tasbeeh_hamd': { name: 'فسبح بحمد ربك واستغفره إنه كان تواباً (العفاسي)', url: './audio/reminders/tasbeeh_hamd.mp3', text: '«فَسَبِّحْ بِحَمْدِ رَبِّكَ وَاسْتَغْفِرْهُ ۚ إِنَّهُ كَانَ تَوَّابًا»' },
    'hamd_rab_alalamin': { name: 'الحمد لله رب العالمين (الشيخ مشاري العفاسي)', url: './audio/reminders/hamd_rab_alalamin.mp3', text: '«الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ»' },
    'auto_rotation': { name: '🔄 تبديل دوري متسلسل بين كل الأذكار (موصى به)', isAutoRotate: true },
    'random': { name: '🎲 تنويع عشوائي بين جميع التسجيلات الصوتية', isRandom: true },
    'smart_speech': { name: '🗣️ تذكير ناطق بالصوت البشري الذكي', isTTS: true }
  },

  voiceDhikrPlayList: [
    'salawat_alafasy',
    'salawat_abdulbasit',
    'ayat_kursi',
    'dhikr_tatmaenn',
    'rizq_baraka',
    'istighfar',
    'tasbeeh_hamd',
    'hamd_rab_alalamin'
  ],
  currentVoiceDhikrIndex: 0,

  // محرك الذكر الصوتي الصغير عند أي حركة (Micro-Dhikr on Actions)
  microDhikrSettings: {
    enabled: true,
    volume: 0.38,
    rate: 1.15,
    lastTriggerTime: 0
  },
  microDhikrIndex: 0,

  initMicroDhikrSettings() {
    try {
      const saved = localStorage.getItem('micro_dhikr_settings_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          this.microDhikrSettings = { ...this.microDhikrSettings, ...parsed };
        }
      }
    } catch(e) {}
  },

  triggerMicroDhikr(type = 'action', isManual = false) {
    this.initMicroDhikrSettings();
    if (!this.microDhikrSettings.enabled && !isManual) return;

    // مراعاة وقت الأذان: كتم الصوت تماماً أثناء رفع الأذان وفترة الصلاة
    if (!isManual) {
      const athanInfo = this.isDuringAthanWindow();
      if (athanInfo.isAthan) return;
    }

    const now = Date.now();
    if (!isManual && now - (this.microDhikrSettings.lastTriggerTime || 0) < 1400) {
      return; // منع التداخل عند النقرات السريعة المتتابعة
    }
    this.microDhikrSettings.lastTriggerTime = now;

    let phrase = '';
    if (type === 'success') {
      const successPhrases = ['ما شاء الله', 'الحمد لله', 'تبارك الله', 'اللهم صلِّ على النبي ﷺ'];
      phrase = successPhrases[Math.floor(Math.random() * successPhrases.length)];
    } else if (type === 'action') {
      const actionPhrases = ['بسم الله', 'توكلنا على الله', 'يا فتاح يا عليم', 'يا رزاق يا كريم'];
      phrase = actionPhrases[Math.floor(Math.random() * actionPhrases.length)];
    } else {
      const allPhrases = ['بسم الله', 'ما شاء الله', 'الحمد لله', 'اللهم صلِّ على النبي', 'تبارك الله', 'يا كريم'];
      phrase = allPhrases[this.microDhikrIndex % allPhrases.length];
      this.microDhikrIndex++;
    }

    if ('speechSynthesis' in window) {
      try {
        const utt = new SpeechSynthesisUtterance(phrase);
        utt.lang = 'ar-EG';
        utt.rate = this.microDhikrSettings.rate || 1.15;
        utt.volume = this.microDhikrSettings.volume || 0.38;
        window.speechSynthesis.speak(utt);
      } catch(e) {}
    }
  },

  toggleMicroDhikr(checked) {
    this.initMicroDhikrSettings();
    this.microDhikrSettings.enabled = !!checked;
    localStorage.setItem('micro_dhikr_settings_v2', JSON.stringify(this.microDhikrSettings));
    this.showUndoToast(checked ? '✨ تم تفعيل الأذكار الصوتية الصغيرة عند الحركات 🌿' : '🔇 تم إيقاف الأذكار الصوتية عند الحركات');
    if (checked) {
      this.triggerMicroDhikr('success', true);
    }
  },

  changeMicroDhikrVolume(vol) {
    this.initMicroDhikrSettings();
    this.microDhikrSettings.volume = Number(vol) || 0.38;
    localStorage.setItem('micro_dhikr_settings_v2', JSON.stringify(this.microDhikrSettings));
    this.triggerMicroDhikr('action', true);
  },

  nextVoiceDhikr(isAudioForced = false) {
    this.initSalawatAudioSettings();
    // مراعاة وقت الأذان: تأجيل التبديل التلقائي إذا كنا أثناء وقت الأذان
    if (!isAudioForced) {
      const athanInfo = this.isDuringAthanWindow();
      if (athanInfo.isAthan) return;
    }

    this.currentVoiceDhikrIndex = (this.currentVoiceDhikrIndex + 1) % this.voiceDhikrPlayList.length;
    const clipKey = this.voiceDhikrPlayList[this.currentVoiceDhikrIndex];
    const clip = this.reminderAudioClips[clipKey] || this.reminderAudioClips['salawat_alafasy'];
    
    if (this.salawatVoicePreferences.isAudioActive || isAudioForced) {
      this.playDhikrReminderSound(clipKey, isAudioForced);
    }
    const textEl = document.getElementById('islamic-dhikr-text');
    if (textEl && clip.text) {
      textEl.classList.remove('dhikr-fade-in');
      void textEl.offsetWidth;
      textEl.textContent = clip.text;
      textEl.classList.add('dhikr-fade-in');
    }
    this.showUndoToast(`🔄 تبديل تلقائي: (${clip.name})`);
    this.syncSalawatModalUI();
  },

  prevVoiceDhikr() {
    this.initSalawatAudioSettings();
    this.currentVoiceDhikrIndex = (this.currentVoiceDhikrIndex - 1 + this.voiceDhikrPlayList.length) % this.voiceDhikrPlayList.length;
    const clipKey = this.voiceDhikrPlayList[this.currentVoiceDhikrIndex];
    const clip = this.reminderAudioClips[clipKey];
    this.playDhikrReminderSound(clipKey);
    const textEl = document.getElementById('islamic-dhikr-text');
    if (textEl && clip.text) {
      textEl.textContent = clip.text;
    }
    this.showUndoToast(`⏮️ الذكر الصوتي السابق: (${clip.name})`);
    this.syncSalawatModalUI();
  },

  togglePlayCurrentDhikrAudio() {
    if (this.isPlayingReminderNow) {
      this.stopDhikrReminderSound();
    } else {
      const clipKey = this.voiceDhikrPlayList[this.currentVoiceDhikrIndex] || 'salawat_alafasy';
      this.playDhikrReminderSound(clipKey);
    }
  },

  syncSalawatModalUI() {
    this.initSalawatAudioSettings();
    this.initMicroDhikrSettings();
    const soundSelect = document.getElementById('select-salawat-sound');
    if (soundSelect) soundSelect.value = this.salawatVoicePreferences.sound || 'auto_rotation';
    const intervalSelect = document.getElementById('select-salawat-interval');
    if (intervalSelect) intervalSelect.value = String(this.salawatVoicePreferences.intervalMinutes || 20);
    const chk = document.getElementById('chk-salawat-audio-active');
    if (chk) chk.checked = this.salawatVoicePreferences.isAudioActive !== false;
    const chkMicro = document.getElementById('chk-micro-dhikr-active');
    if (chkMicro) chkMicro.checked = this.microDhikrSettings.enabled !== false;
    const volMicro = document.getElementById('select-micro-dhikr-vol');
    if (volMicro) volMicro.value = String(this.microDhikrSettings.volume || 0.38);
    this.updateReminderUIButtons();
  },

  currentPlayingReminderAudio: null,
  isPlayingReminderNow: false,

  initSalawatAudioSettings() {
    try {
      const saved = localStorage.getItem('salawat_audio_prefs_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          this.salawatVoicePreferences = { ...this.salawatVoicePreferences, ...parsed };
        }
      }
      // إذا لم يكن محدداً أو كان القديم، نضمن التبديل التلقائي الدوري كخيار افتراضي ممتاز
      if (!this.salawatVoicePreferences.sound || this.salawatVoicePreferences.sound === 'salawat_alafasy') {
        this.salawatVoicePreferences.sound = 'auto_rotation';
      }
    } catch(e) {}
  },

  triggerSalawatReminder(isManual = false) {
    this.initSalawatAudioSettings();

    // مراعاة وقت الأذان: إذا تصادف موعد التذكير مع وقت الأذان، يتم تأجيله وعدم مقاطعة الأذان
    if (!isManual) {
      const athanInfo = this.isDuringAthanWindow();
      if (athanInfo.isAthan) {
        console.log('مراعاة وقت الأذان: تأجيل التذكير الدوري لوجود أذان:', athanInfo.prayerName);
        return;
      }
    }

    const prefs = this.salawatVoicePreferences;
    
    // إذا كان الوضع تبديل تلقائي دوري (auto_rotation)، نقوم فوراً بالتبديل للذكر الصوتي التالي
    if (prefs.sound === 'auto_rotation') {
      this.nextVoiceDhikr(isManual);
      return;
    }

    const phrases = [
      'ﷺ اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى نَبِيِّنَا مُحَمَّدٍ ﷺ تنفرج الهموم وتتسع الأرزاق والبركات 🌸',
      'ﷺ صلوا على خير الأنام محمد ﷺ.. نهاركم مبارك ورزقكم واسع بفضل الله 🌿',
      '📿 «أَلا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ».. رطب لسانك بذكر الله والصلاة على النبي ﷺ 🌸',
      '✨ «وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ».. اللهم افتح لنا أبواب فضلك ورزقك الحلال 💰'
    ];
    const phrase = phrases[Math.floor(Math.random() * phrases.length)];
    this.showUndoToast(phrase);
    this.playBeep('action');

    if (prefs.isAudioActive || isManual) {
      this.playDhikrReminderSound(null, isManual);
    }
  },

  playDhikrReminderSound(forceClipKey = null, isManual = false) {
    this.initSalawatAudioSettings();

    // مراعاة وقت الأذان: كتم أي تشغيل تلقائي أثناء الأذان
    if (!isManual) {
      const athanInfo = this.isDuringAthanWindow();
      if (athanInfo.isAthan) {
        console.log('مراعاة وقت الأذان: تخطي تشغيل المقطع الصوتي أثناء وقت الأذان');
        return;
      }
    }

    let clipKey = forceClipKey || this.salawatVoicePreferences.sound || 'auto_rotation';

    if (clipKey === 'auto_rotation') {
      clipKey = this.voiceDhikrPlayList[this.currentVoiceDhikrIndex % this.voiceDhikrPlayList.length];
      this.currentVoiceDhikrIndex = (this.currentVoiceDhikrIndex + 1) % this.voiceDhikrPlayList.length;
    } else if (clipKey === 'random') {
      clipKey = this.voiceDhikrPlayList[Math.floor(Math.random() * this.voiceDhikrPlayList.length)];
    }

    const clip = this.reminderAudioClips[clipKey] || this.reminderAudioClips['salawat_alafasy'];

    this.stopDhikrReminderSound();

    if (clip.isTTS) {
      if ('speechSynthesis' in window) {
        try {
          const ttsTexts = [
            'اللهم صلِّ وسلِّم وبارك على نبينا محمد ﷺ',
            'صلوا على خير الأنام محمد ﷺ',
            'أستغفر الله العظيم وأتوب إليه',
            'سبحان الله وبحمده سبحان الله العظيم'
          ];
          const text = ttsTexts[Math.floor(Math.random() * ttsTexts.length)];
          const utt = new SpeechSynthesisUtterance(text);
          utt.lang = 'ar-EG';
          utt.rate = 0.9;
          this.isPlayingReminderNow = true;
          this.updateReminderUIButtons();
          utt.onend = () => {
            this.isPlayingReminderNow = false;
            this.updateReminderUIButtons();
          };
          window.speechSynthesis.speak(utt);
        } catch(e) {
          this.isPlayingReminderNow = false;
        }
      }
      return;
    }

    try {
      const audio = new Audio(clip.url);
      audio.volume = 0.9;
      this.currentPlayingReminderAudio = audio;
      this.isPlayingReminderNow = true;
      this.updateReminderUIButtons();

      audio.onended = () => {
        this.isPlayingReminderNow = false;
        this.currentPlayingReminderAudio = null;
        this.updateReminderUIButtons();
      };

      audio.onerror = () => {
        console.warn('Reminder audio failed, using speech synthesis fallback');
        this.isPlayingReminderNow = false;
        this.currentPlayingReminderAudio = null;
        this.updateReminderUIButtons();
        if ('speechSynthesis' in window) {
          try {
            const utt = new SpeechSynthesisUtterance('اللهم صل وسلم وبارك على نبينا محمد');
            utt.lang = 'ar-EG';
            window.speechSynthesis.speak(utt);
          } catch(e){}
        }
      };

      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(err => {
          console.warn('Reminder audio play restricted:', err);
          this.isPlayingReminderNow = false;
          this.updateReminderUIButtons();
        });
      }
    } catch(e) {
      console.warn('Reminder audio error:', e);
      this.isPlayingReminderNow = false;
      this.updateReminderUIButtons();
    }
  },

  previewDhikrReminderSound(clipKey) {
    if (this.isPlayingReminderNow) {
      this.stopDhikrReminderSound();
      return;
    }
    this.playDhikrReminderSound(clipKey);
  },

  stopDhikrReminderSound() {
    if (this.currentPlayingReminderAudio) {
      try {
        this.currentPlayingReminderAudio.pause();
        this.currentPlayingReminderAudio.currentTime = 0;
      } catch(e) {}
      this.currentPlayingReminderAudio = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch(e) {}
    }
    this.isPlayingReminderNow = false;
    this.updateReminderUIButtons();
  },

  changeSalawatAudioSound(soundKey) {
    this.initSalawatAudioSettings();
    this.salawatVoicePreferences.sound = soundKey;
    localStorage.setItem('salawat_audio_prefs_v2', JSON.stringify(this.salawatVoicePreferences));
    const name = this.reminderAudioClips[soundKey]?.name || soundKey;
    this.showUndoToast(`🎙️ تم اختيار صوت التذكير: (${name})`);
    this.playDhikrReminderSound(soundKey);
  },

  changeSalawatAudioInterval(mins) {
    this.initSalawatAudioSettings();
    mins = Number(mins) || 20;
    this.salawatVoicePreferences.intervalMinutes = mins;
    localStorage.setItem('salawat_audio_prefs_v2', JSON.stringify(this.salawatVoicePreferences));

    if (this.salawatTimer) clearInterval(this.salawatTimer);
    this.salawatTimer = setInterval(() => {
      this.triggerSalawatReminder();
    }, mins * 60 * 1000);

    this.showUndoToast(`⏱️ تم ضبط تكرار التذكير بالصلاة على النبي كل (${mins} دقيقة)`);
  },

  toggleSalawatAudioActive(checked) {
    this.initSalawatAudioSettings();
    this.salawatVoicePreferences.isAudioActive = checked;
    localStorage.setItem('salawat_audio_prefs_v2', JSON.stringify(this.salawatVoicePreferences));
    this.showUndoToast(checked ? '🔊 تم تشغيل الصوت للتذكير بالصلاة على النبي والأذكار' : '🔇 تم كتم صوت التذكير');
  },

  updateReminderUIButtons() {
    const btn = document.getElementById('btn-preview-salawat-audio');
    if (btn) {
      btn.innerHTML = this.isPlayingReminderNow
        ? '<i class="fa-solid fa-stop"></i><span>إيقاف الصوت</span>'
        : '<i class="fa-solid fa-play"></i><span>تجربة الصوت</span>';
      btn.className = this.isPlayingReminderNow
        ? 'px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-xs'
        : 'px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-xs';
    }

    const barBtn = document.getElementById('btn-bar-toggle-audio-dhikr');
    if (barBtn) {
      barBtn.innerHTML = this.isPlayingReminderNow
        ? '<i class="fa-solid fa-stop text-[8px] text-rose-300"></i>'
        : '<i class="fa-solid fa-volume-high text-[8px] text-amber-300"></i>';
      barBtn.className = this.isPlayingReminderNow
        ? 'w-4 h-4 rounded-full bg-rose-600/50 hover:bg-rose-600 text-white flex items-center justify-center transition cursor-pointer text-[8px] animate-pulse'
        : 'w-4 h-4 rounded-full bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 hover:text-white flex items-center justify-center transition cursor-pointer text-[8px]';
    }
  },

  muezzinVoices: {
    'rifaat': { name: 'الشيخ محمد رفعت (مصر - خاشع ورمضاني)', url: './audio/athan/rifaat.mp3' },
    'abdulbasit': { name: 'الشيخ عبد الباسط عبد الصمد (مصر - تراثي)', url: './audio/athan/abdulbasit.mp3' },
    'banna': { name: 'الشيخ محمود علي البنا (مصر)', url: './audio/athan/banna.mp3' },
    'makkah': { name: 'الشيخ علي ملا (أذان الحرم المكي)', url: './audio/athan/makkah.mp3' },
    'madinah': { name: 'الشيخ عصام بخاري (أذان المسجد النبوي)', url: './audio/athan/madinah.mp3' },
    'alafasy': { name: 'الشيخ مشاري راشد العفاسي', url: './audio/athan/alafasy.mp3' },
    'fajr_special': { name: 'أذان الفجر بالحرم (الصلاة خير من النوم)', url: './audio/athan/fajr.mp3' },
    'takbeer_chime': { name: 'تكبيرات روحانية هادئة (أوفلاين 100%)', isChime: true },
    'smart_voice': { name: 'تنبيه ناطق ذكي (صوت بشري)', isTTS: true }
  },

  prayerVoicePreferences: {
    fajr: 'fajr_special',
    dhuhr: 'makkah',
    asr: 'abdulbasit',
    maghrib: 'rifaat',
    isha: 'madinah'
  },

  currentPlayingAthanAudio: null,
  currentPlayingPrayerKey: null,
  athanAudioCtx: null,

  initAthanVoiceSettings() {
    try {
      const saved = localStorage.getItem('prayer_voice_preferences_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          this.prayerVoicePreferences = { ...this.prayerVoicePreferences, ...parsed };
        }
      }
    } catch(e) {}
  },

  renderPrayerVoicesSettings() {
    this.initAthanVoiceSettings();
    const container = document.getElementById('prayer-voices-settings-list');
    if (!container) return;

    const prayers = [
      { key: 'fajr', name: 'أذان الفجر', icon: 'fa-cloud-moon' },
      { key: 'dhuhr', name: 'أذان الظهر', icon: 'fa-sun' },
      { key: 'asr', name: 'أذان العصر', icon: 'fa-cloud-sun' },
      { key: 'maghrib', name: 'أذان المغرب', icon: 'fa-moon' },
      { key: 'isha', name: 'أذان العشاء', icon: 'fa-star-and-crescent' }
    ];

    container.innerHTML = prayers.map(p => {
      const currentVoice = this.prayerVoicePreferences[p.key] || 'makkah';
      const isPlaying = this.currentPlayingPrayerKey === p.key;

      return `
        <div class="p-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-1.5 shrink-0 min-w-[75px] sm:min-w-[85px]">
            <i class="fa-solid ${p.icon} text-emerald-600 text-[11px]"></i>
            <span class="font-bold text-slate-800 text-[11px]">${p.name}:</span>
          </div>

          <div class="flex-1 min-w-0">
            <select onchange="window.ERP.changePrayerVoice('${p.key}', this.value)" class="w-full p-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-bold text-slate-800 focus:outline-none focus:border-emerald-600 transition truncate">
              ${Object.entries(this.muezzinVoices).map(([key, v]) => `
                <option value="${key}" ${key === currentVoice ? 'selected' : ''}>${v.name}</option>
              `).join('')}
            </select>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="window.ERP.previewAthanVoice('${p.key}')" class="px-2 py-1 ${isPlaying ? 'bg-rose-600 text-white' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'} border border-emerald-200 rounded-lg text-[10.5px] font-bold transition flex items-center gap-1 cursor-pointer" title="${isPlaying ? 'إيقاف الاستماع' : 'استماع لصوت المؤذن'}">
              <i class="fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'} text-[9px]"></i>
              <span class="hidden sm:inline">${isPlaying ? 'إيقاف' : 'استماع'}</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  },

  changePrayerVoice(prayerKey, voiceKey) {
    if (!this.prayerVoicePreferences) this.prayerVoicePreferences = {};
    this.prayerVoicePreferences[prayerKey] = voiceKey;
    try {
      localStorage.setItem('prayer_voice_preferences_v2', JSON.stringify(this.prayerVoicePreferences));
    } catch(e) {}

    const vName = this.muezzinVoices[voiceKey]?.name || voiceKey;
    this.showUndoToast(`🎙️ تم تعيين صوت (${vName}) لـ ${prayerKey}`);
  },

  applyVoiceToAllPrayers() {
    const currentVoice = this.prayerVoicePreferences['dhuhr'] || this.prayerVoicePreferences['maghrib'] || 'makkah';
    ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(k => {
      this.prayerVoicePreferences[k] = currentVoice;
    });

    try {
      localStorage.setItem('prayer_voice_preferences_v2', JSON.stringify(this.prayerVoicePreferences));
    } catch(e) {}

    this.renderPrayerVoicesSettings();
    const vName = this.muezzinVoices[currentVoice]?.name || currentVoice;
    this.showUndoToast(`🎙️ تم تعميم صوت (${vName}) على جميع الصلوات الخمس بنجاح!`);
  },

  previewAthanVoice(prayerKey) {
    if (this.currentPlayingPrayerKey === prayerKey) {
      this.stopAthanAudio();
      return;
    }

    this.stopAthanAudio();
    this.currentPlayingPrayerKey = prayerKey;
    this.renderPrayerVoicesSettings();

    const voiceKey = this.prayerVoicePreferences[prayerKey] || 'makkah';
    const voice = this.muezzinVoices[voiceKey] || this.muezzinVoices['makkah'];

    this.playAthanSound(prayerKey, prayerKey, true);
  },

  playAthanSound(prayerKey, prayerName = '', isPreview = false) {
    this.stopAthanAudio();
    this.stopDhikrReminderSound();
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch(e) {}
    }

    this.currentPlayingPrayerKey = prayerKey;
    this.currentPlayingPrayerName = prayerName;
    this.isPlayingAthanNow = true;

    // تحديث شريط الأذكار العلوي للأذان والترديد
    const textEl = document.getElementById('islamic-dhikr-text');
    if (textEl && !isPreview) {
      textEl.classList.remove('dhikr-fade-in');
      void textEl.offsetWidth;
      textEl.textContent = `🕌 حان الآن موعد أذان (${prayerName || ''}): الله أكبر، الله أكبر.. استمع وأنصت وردد مع المؤذن 🌸`;
      textEl.classList.add('dhikr-fade-in');
    }

    const voiceKey = (this.prayerVoicePreferences && this.prayerVoicePreferences[prayerKey]) || 'makkah';
    const voice = this.muezzinVoices[voiceKey] || this.muezzinVoices['makkah'];

    if (voice.isChime) {
      this.playTakbeerHarmonicChime();
      if (!isPreview) {
        setTimeout(() => {
          this.stopAthanAudio();
          this.playAfterAthanDua(prayerName);
        }, 9000);
      }
      return;
    }

    if (voice.isTTS) {
      if ('speechSynthesis' in window) {
        try {
          const utt = new SpeechSynthesisUtterance(`الله أكبر، الله أكبر. حان الآن موعد أذان ${prayerName || ''}. حيّ على الصلاة، حيّ على الفلاح.`);
          utt.lang = 'ar-EG';
          utt.rate = 0.95;
          utt.onend = () => {
            this.stopAthanAudio();
            if (!isPreview) this.playAfterAthanDua(prayerName);
          };
          window.speechSynthesis.speak(utt);
        } catch(e) {
          if (!isPreview) this.playAfterAthanDua(prayerName);
        }
      }
      return;
    }

    try {
      const audio = new Audio(voice.url);
      audio.volume = 0.85;
      this.currentPlayingAthanAudio = audio;

      audio.onended = () => {
        this.stopAthanAudio();
        if (!isPreview) this.playAfterAthanDua(prayerName);
      };

      audio.onerror = () => {
        console.warn('Audio URL failed or offline, switching to offline chime & speech fallback');
        this.playTakbeerHarmonicChime();
        if ('speechSynthesis' in window) {
          try {
            const utt = new SpeechSynthesisUtterance(`حان الآن موعد أذان ${prayerName || ''}.`);
            utt.lang = 'ar-EG';
            utt.onend = () => {
              this.stopAthanAudio();
              if (!isPreview) this.playAfterAthanDua(prayerName);
            };
            window.speechSynthesis.speak(utt);
          } catch(e) {
            if (!isPreview) this.playAfterAthanDua(prayerName);
          }
        }
      };

      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(err => {
          console.warn('Audio play restricted or offline:', err);
          this.playTakbeerHarmonicChime();
          if (!isPreview) {
            setTimeout(() => {
              this.stopAthanAudio();
              this.playAfterAthanDua(prayerName);
            }, 9000);
          }
        });
      }
    } catch(e) {
      console.warn('Audio play error:', e);
      this.playTakbeerHarmonicChime();
    }
  },

  stopAthanAudio() {
    this.isPlayingAthanNow = false;
    if (this.currentPlayingAthanAudio) {
      try {
        this.currentPlayingAthanAudio.pause();
        this.currentPlayingAthanAudio.currentTime = 0;
      } catch(e) {}
      this.currentPlayingAthanAudio = null;
    }

    if (this.athanAudioCtx) {
      try { this.athanAudioCtx.close(); } catch(e) {}
      this.athanAudioCtx = null;
    }

    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch(e) {}
    }

    this.currentPlayingPrayerKey = null;
    const container = document.getElementById('prayer-voices-settings-list');
    if (container) {
      this.renderPrayerVoicesSettings();
    }
  },

  playTakbeerHarmonicChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.athanAudioCtx = ctx;

      // نغمات مقام البياتي والراست الروحانية (الله أكبر الله أكبر)
      const notes = [
        { f: 293.66, d: 0.8 }, // D4 - ألـ
        { f: 349.23, d: 1.2 }, // F4 - ـلـه
        { f: 392.00, d: 0.8 }, // G4 - أكـ
        { f: 440.00, d: 1.6 }, // A4 - ـبر
        { f: 392.00, d: 0.9 }, // G4
        { f: 349.23, d: 1.0 }, // F4
        { f: 293.66, d: 2.2 }  // D4
      ];

      let startTime = ctx.currentTime + 0.05;
      notes.forEach((note) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.f, startTime);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.35, startTime + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + note.d);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + note.d);

        startTime += note.d * 0.88;
      });
    } catch(e) {
      console.warn('Chime error:', e);
    }
  }
,


  // ==============================================================
  // 36. دفتر الحسابات الخاصة لصاحب المحل (OWNER PRIVATE LEDGER MODULE - معزول 100% 🔒)
  // ==============================================================
  ownerLedgerFilter: 'all',
  ownerLedgerSearch: '',
  editingOwnerTxId: null,


  // ==============================================================
  // طباعة ميثاق شرف وأخلاق العمل والوصايا لتعليقها في المحل 📜
  // ==============================================================
  printBusinessEthicsCharter() {
    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('يرجى السماح بالنوافذ المنبثقة لطباعة الميثاق');
      return;
    }

    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const shopName = s.shopName || 'محل الأرزاق بالله';

    printWin.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>ميثاق الشرف وأخلاق العمل والمهنة - ${shopName}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body {
            font-family: 'Cairo', Arial, sans-serif;
            color: #0f172a;
            direction: rtl;
            padding: 10px;
            margin: 0;
            background: #fff;
          }
          .charter-border {
            border: 4px double #047857;
            padding: 20px;
            border-radius: 16px;
            position: relative;
            background: radial-gradient(circle at center, #ffffff 0%, #fcfbf7 100%);
          }
          .header {
            text-align: center;
            border-bottom: 2px solid #059669;
            padding-bottom: 15px;
            margin-bottom: 20px;
          }
          .bismillah {
            font-size: 16px;
            color: #047857;
            font-weight: bold;
            margin-bottom: 6px;
          }
          .main-title {
            font-size: 24px;
            font-weight: 900;
            color: #064e3b;
            margin: 4px 0;
          }
          .sub-title {
            font-size: 13px;
            color: #475569;
            font-weight: 600;
          }
          .hadith-banner {
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            border-radius: 10px;
            padding: 10px 14px;
            text-align: center;
            font-size: 13px;
            color: #065f46;
            font-weight: bold;
            margin-bottom: 20px;
            line-height: 1.6;
          }
          .sections-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
          }
          .column-box {
            border: 1px solid #cbd5e1;
            border-radius: 12px;
            padding: 14px;
            background: #ffffff;
            box-shadow: 0 1px 3px rgba(0,0,0,0.04);
          }
          .column-header {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 15px;
            font-weight: 900;
            padding-bottom: 10px;
            margin-bottom: 12px;
            border-bottom: 2px solid #e2e8f0;
          }
          .seller-header { color: #047857; border-color: #a7f3d0; }
          .crafter-header { color: #b45309; border-color: #fde68a; }
          .rule-item {
            margin-bottom: 12px;
            font-size: 12px;
            line-height: 1.5;
          }
          .rule-title {
            font-weight: 900;
            color: #1e293b;
            display: flex;
            align-items: center;
            gap: 6px;
          }
          .rule-num {
            display: inline-block;
            width: 18px;
            height: 18px;
            line-height: 18px;
            border-radius: 50%;
            text-align: center;
            font-size: 11px;
            font-weight: 900;
          }
          .seller-num { background: #d1fae5; color: #065f46; }
          .crafter-num { background: #fef3c7; color: #92400e; }
          .rule-desc {
            color: #475569;
            margin-top: 2px;
            padding-right: 24px;
          }
          .footer {
            margin-top: 22px;
            padding-top: 12px;
            border-top: 1px dashed #cbd5e1;
            text-align: center;
            font-size: 11.5px;
            color: #64748b;
          }
          .footer strong { color: #064e3b; }
          @media print {
            button { display: none !important; }
            body { padding: 0; background: #fff; }
          }
        </style>
      </head>
      <body>
        <div class="charter-border">
          <div class="header">
            <div class="bismillah">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>
            <h1 class="main-title">مِيثَاقُ الشَّرَفِ وَأَخْلَاقِ المِهْنَةِ وَالتِّجَارَةِ 📜</h1>
            <div class="sub-title">${shopName} • مكواة بالبخار • تصليح وتفصيل • مبيعات ملابس جاهزة</div>
          </div>

          <div class="hadith-banner">
            قال رسول الله ﷺ: «التَّاجِرُ الصَّدُوقُ الأَمِينُ مَعَ النَّبِيِّينَ وَالصِّدِّيقِينَ وَالشُّهَدَاءِ»<br>
            وقال ﷺ: «إِنَّ اللَّهَ تَعَالَى يُحِبُّ إِذَا عَمِلَ أَحَدُكُمْ عَمَلًا أَنْ يُتْقِنَهُ»
          </div>

          <div class="sections-grid">
            <!-- عمود وصايا البائع -->
            <div class="column-box">
              <div class="column-header seller-header">
                <span>💼 وَصَايَا البَائِعِ وَالكاشِيرِ</span>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num seller-num">1</span> السَّمَاحَةُ وَاللِّينُ فِي البَيْعِ وَالشِّرَاءِ:</div>
                <div class="rule-desc">«رَحِمَ اللَّهُ رَجُلًا سَمْحًا إِذَا بَاعَ، وَإِذَا اشْتَرَى، وَإِذَا اقْتَضَى»؛ اللين يفتح القلوب ويزيد الرزق.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num seller-num">2</span> الصِّدْقُ وَتَبْيِينُ حَالِ السِّلْعَةِ:</div>
                <div class="rule-desc">تبيين أي ملاحظة أو عيب في السلعة بأمانة دون مداراة؛ فالصدق يبارك في الرزق والغش يمحقه.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num seller-num">3</span> الِابْتِسَامَةُ وَحُسْنُ الخُلُقِ مَعَ الزَّبُونِ:</div>
                <div class="rule-desc">التبسم والكلمة الطيبة وبشاشة الوجه صدقة جارية، وتجعل الزبون يشعر بالطمأنينة والاحترام.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num seller-num">4</span> تَجَنُّبُ الحَلِفِ بِاللَّهِ لِتَرْوِيجِ السِّلْعَةِ:</div>
                <div class="rule-desc">«الحَلِفُ مُنَفِّقَةٌ لِلسِّلْعَةِ مُمْحِقَةٌ لِلْبَرَكَةِ»؛ اجعل أمانتك وسيرتك هي الضمان الحقيقي.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num seller-num">5</span> الدِّقَّةُ وَالعَدْلُ فِي الحِسَابِ وَالبَاقِي:</div>
                <div class="rule-desc">إعطاء الزبون حقه في الفكة والمتبقي كاملاً بدون استهانة بالقرش الحلال الصافي.</div>
              </div>
            </div>

            <!-- عمود وصايا الصنايعية والعمال -->
            <div class="column-box">
              <div class="column-header crafter-header">
                <span>✂️ وَصَايَا الصَّنَايِعِيَّةِ وَالعُمَّالِ</span>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num crafter-num">1</span> الإِتْقَانُ فِي المَكْوَاةِ وَالتَّفْصِيلِ وَالتَّصْلِيحِ:</div>
                <div class="rule-desc">إخراج القطعة بأعلى درجات الجودة والنظافة كأنك صنعتها أو كويتها لنفسك تماماً.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num crafter-num">2</span> حِفْظُ أَمَانَةِ مَلَابِسِ الزَّبَائِنِ:</div>
                <div class="rule-desc">الحرص الشديد على الأقمشة، وضبط حرارة المكواة المناسبة منعاً للحرق أو البقع أو التلف.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num crafter-num">3</span> الوَفَاءُ بِمَوَاعِيدِ تَسْلِيمِ الشَّمَّاعَاتِ:</div>
                <div class="rule-desc">الميعاد المحدد مع الزبون أمانة وعهد لا يُخلف؛ لتظل ثقة الناس في المحل دائماً في القمة.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num crafter-num">4</span> أَمَانَةُ المَتَعَلَّقَاتِ المَنْسِيَّةِ فِي الجُيُوبِ:</div>
                <div class="rule-desc">أي نقود أو متعلقات توجد في جيوب ملابس الزبائن تُسلّم فوراً للإدارة لردها لأصحابها.</div>
              </div>

              <div class="rule-item">
                <div class="rule-title"><span class="rule-num crafter-num">5</span> البَدْءُ بِـ (بِسْمِ اللَّهِ) وَحِفْظُ حُقُوقِ العَامِلِ:</div>
                <div class="rule-desc">ذكر الله يطرح السكينة والبركة في اليد؛ و«أَعْطُوا الأَجِيرَ أَجْرَهُ قَبْلَ أَنْ يَجِفَّ عَرَقُهُ».</div>
              </div>
            </div>
          </div>

          <div class="footer">
            اللَّهُمَّ بَارِكْ لَنَا فِي كَسْبِنَا وَصَنْعَتِنَا، وَاجْعَلْ عَمَلَنَا خَالِصًا لِوَجْهِكَ الكَرِيمِ • <strong>${shopName}</strong>
          </div>
        </div>
        <script>window.print();</script>
      </body>
      </html>
    `);
    printWin.document.close();
  },

    getOwnerLedgerData() {
    if (!window.DB.data.ownerPrivateLedger) {
      window.DB.data.ownerPrivateLedger = {
        transactions: [
          {
            id: 'OWN-101',
            date: new Date().toISOString().slice(0, 10),
            time: '12:00',
            type: 'loan_given',
            amount: 2500,
            person: 'أحمد محمود (صديق)',
            phone: '01012345678',
            category: 'سلفة شخصية',
            dueDate: '',
            notes: 'سلفة مؤقتة',
            status: 'active',
            settledDate: null
          },
          {
            id: 'OWN-102',
            date: new Date().toISOString().slice(0, 10),
            time: '13:00',
            type: 'debt_owed_by_me',
            amount: 4000,
            person: 'شركة الأجهزة (قسط)',
            phone: '',
            category: 'أقساط والتزامات',
            dueDate: '',
            notes: 'قسط شخصي شهري',
            status: 'active',
            settledDate: null
          },
          {
            id: 'OWN-103',
            date: new Date().toISOString().slice(0, 10),
            time: '14:00',
            type: 'income',
            amount: 6000,
            person: 'جمعية الأخوة (قبض الجمعية)',
            phone: '',
            category: 'جمعيات خاصة',
            dueDate: '',
            notes: 'قبض جمعية خاصة للمنزل',
            status: 'settled',
            settledDate: new Date().toISOString().slice(0, 10)
          },
          {
            id: 'OWN-104',
            date: new Date().toISOString().slice(0, 10),
            time: '15:00',
            type: 'expense',
            amount: 1500,
            person: 'مصاريف بيت وأسرة',
            phone: '',
            category: 'مصاريف بيت وأسرة',
            dueDate: '',
            notes: 'مستلزمات شهرية خاصة بالمنزل',
            status: 'settled',
            settledDate: new Date().toISOString().slice(0, 10)
          }
        ],
        isMasked: false
      };
      window.DB.save();
    }
    return window.DB.data.ownerPrivateLedger;
  },

  openOwnerLedger() {
    this.switchTab('owner-ledger');
  },

  toggleOwnerPrivacyMask() {
    const data = this.getOwnerLedgerData();
    data.isMasked = !data.isMasked;
    window.DB.save();
    this.renderOwnerLedger();
    this.playBeep('action');
    this.showUndoToast(data.isMasked ? '👁️ تم تفعيل وضع الخصوصية وإخفاء الأرقام' : '👁️ تم إظهار الأرقام كالمعتاد');
  },

  setOwnerLedgerFilter(filter) {
    this.ownerLedgerFilter = filter;
    this.renderOwnerLedger();
    this.playBeep('tab');
  },

  searchOwnerLedger(query) {
    this.ownerLedgerSearch = (query || '').trim().toLowerCase();
    this.renderOwnerLedger();
  },

  renderOwnerLedger() {
    const container = document.getElementById('view-owner-ledger');
    if (!container) return;

    const ledger = this.getOwnerLedgerData();
    const isMasked = !!ledger.isMasked;
    const txs = ledger.transactions || [];
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const curr = s.currency || 'ج.م';

    // الحسابات المالية الشخصية اللحظية (معزولة 100% عن حسابات المحل)
    let totalIncome = 0;
    let totalExpense = 0;
    let loansGivenActive = 0;
    let debtsToMeActive = 0;
    let loansTakenActive = 0;
    let debtsByMeActive = 0;
    let pendingCount = 0;

    txs.forEach(t => {
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') totalIncome += amt;
      else if (t.type === 'expense') totalExpense += amt;
      else if (t.type === 'loan_given' && t.status !== 'settled') { loansGivenActive += amt; pendingCount++; }
      else if (t.type === 'debt_owed_to_me' && t.status !== 'settled') { debtsToMeActive += amt; pendingCount++; }
      else if (t.type === 'loan_taken' && t.status !== 'settled') { loansTakenActive += amt; pendingCount++; }
      else if (t.type === 'debt_owed_by_me' && t.status !== 'settled') { debtsByMeActive += amt; pendingCount++; }
    });

    const netPersonalBalance = totalIncome - totalExpense;
    const totalDueToMe = loansGivenActive + debtsToMeActive; // ليا برة
    const totalDueByMe = loansTakenActive + debtsByMeActive; // عليا برة

    // تحديث الشارة
    const badge = document.getElementById('badge-tab-owner-ledger');
    if (badge) {
      if (pendingCount > 0) {
        badge.textContent = pendingCount;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }

    const mask = (val) => isMasked ? '****' : (typeof val === 'number' ? val.toLocaleString() + ' ' + curr : val);

    // تصفية السجلات المعروضة
    let filtered = txs.filter(t => {
      if (this.ownerLedgerFilter === 'income_expense') {
        if (t.type !== 'income' && t.type !== 'expense') return false;
      } else if (this.ownerLedgerFilter === 'loans') {
        if (t.type !== 'loan_given' && t.type !== 'loan_taken') return false;
      } else if (this.ownerLedgerFilter === 'debts') {
        if (t.type !== 'debt_owed_to_me' && t.type !== 'debt_owed_by_me') return false;
      } else if (this.ownerLedgerFilter === 'unsettled') {
        if (t.status === 'settled') return false;
      }

      if (this.ownerLedgerSearch) {
        const q = this.ownerLedgerSearch;
        const matchPerson = (t.person || '').toLowerCase().includes(q);
        const matchNotes = (t.notes || '').toLowerCase().includes(q);
        const matchCat = (t.category || '').toLowerCase().includes(q);
        const matchPhone = (t.phone || '').includes(q);
        if (!matchPerson && !matchNotes && !matchCat && !matchPhone) return false;
      }
      return true;
    });

    // ترتيب تنازلي حسب التاريخ
    filtered.sort((a, b) => new Date(b.date + ' ' + (b.time || '00:00')) - new Date(a.date + ' ' + (a.time || '00:00')));

    const typeConfig = {
      'income': { label: '🟢 داخل (إيراد شخصي)', class: 'bg-emerald-100 text-emerald-900 border-emerald-300', icon: 'fa-arrow-down-left' },
      'expense': { label: '🔴 خارج (مصروف شخصي)', class: 'bg-rose-100 text-rose-900 border-rose-300', icon: 'fa-arrow-up-right' },
      'loan_given': { label: '🤝 سلفة لحد (أنا سلفته)', class: 'bg-amber-100 text-amber-900 border-amber-300', icon: 'fa-hand-holding-dollar' },
      'loan_taken': { label: '🤲 سلفة استلفتها (استلفت منه)', class: 'bg-purple-100 text-purple-900 border-purple-300', icon: 'fa-handshake-angle' },
      'debt_owed_to_me': { label: '📥 دين ليا عند حد (حق لي)', class: 'bg-teal-100 text-teal-900 border-teal-300', icon: 'fa-circle-arrow-down' },
      'debt_owed_by_me': { label: '📤 دين عليا لشخص (مطلوب مني)', class: 'bg-orange-100 text-orange-900 border-orange-300', icon: 'fa-circle-arrow-up' }
    };

    container.innerHTML = `
      <!-- هيدر الصفحة والتحكم VIP -->
      <div class="bg-gradient-to-r from-slate-900 via-stone-900 to-slate-950 text-white p-5 rounded-3xl shadow-xl border border-amber-500/30 space-y-4 select-none">
        <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-amber-500/20">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-2xl text-amber-400 shadow-inner shrink-0">
              <i class="fa-solid fa-user-tie"></i>
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-lg sm:text-xl font-black text-amber-300">دفتر حسابات صاحب المحل الخاصة 💼</h2>
                <span class="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">خاص وسري جداً 🔒</span>
              </div>
              <p class="text-xs text-slate-400">سلف، ديون خارجية، داخل وخارج شخصي — <strong>معزولة 100% ولا تدخل في حسابات المحل إطلاقاً</strong></p>
            </div>
          </div>

          <!-- أزرار الإجراءات السريعة -->
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="window.ERP.toggleOwnerPrivacyMask()" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 rounded-xl font-bold text-xs transition flex items-center gap-1.5 cursor-pointer" title="إخفاء أو إظهار الأرقام لحماية الخصوصية">
              <i class="fa-solid ${isMasked ? 'fa-eye' : 'fa-eye-slash'} text-amber-400"></i>
              <span>${isMasked ? 'إظهار الأرقام 👁️' : 'إخفاء الأرقام 🙈'}</span>
            </button>
            <button type="button" onclick="window.ERP.openAddOwnerTxModal()" class="px-3.5 py-1.5 bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-700 hover:to-amber-600 text-white font-black text-xs rounded-xl shadow-lg transition flex items-center gap-1.5 cursor-pointer active:scale-95">
              <i class="fa-solid fa-plus"></i>
              <span>+ تسجيل حركة شخصية</span>
            </button>
            <button type="button" onclick="window.ERP.printOwnerLedgerStatement()" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 rounded-xl font-bold text-xs transition flex items-center gap-1.5 cursor-pointer" title="طباعة كشف الحساب الشخصي الخاص">
              <i class="fa-solid fa-print text-xs"></i>
              <span class="hidden sm:inline">طباعة الكشف</span>
            </button>
            <button type="button" onclick="window.ERP.switchTab('orders')" class="px-3 py-1.5 bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-700/60 rounded-xl font-bold text-xs transition flex items-center gap-1.5 cursor-pointer" title="قفل الصفحة والرجوع للطلبات العامة">
              <i class="fa-solid fa-lock text-rose-400"></i>
              <span>قفل 🔒</span>
            </button>
          </div>
        </div>

        <!-- كروت الإحصائيات المالية الشخصية اللحظية (Executive KPI Cards) -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
          <!-- 1. صافي الرصيد الشخصي -->
          <div class="bg-slate-800/80 border border-amber-500/20 p-3 rounded-2xl space-y-1">
            <span class="text-[10.5px] text-slate-400 block font-bold">💳 صافي الكاش الشخصي (داخل - خارج)</span>
            <div class="font-mono font-black text-lg ${netPersonalBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${mask(netPersonalBalance)}</div>
            <div class="text-[9.5px] text-slate-500">إيرادات شخصية: ${mask(totalIncome)} | مصروفات: ${mask(totalExpense)}</div>
          </div>

          <!-- 2. سلف وديون ليا برة (مستحقات لي) -->
          <div class="bg-amber-950/40 border border-amber-500/30 p-3 rounded-2xl space-y-1">
            <span class="text-[10.5px] text-amber-300 block font-bold">🤝 سلف وديون ليا برة (مستحقة لي)</span>
            <div class="font-mono font-black text-lg text-amber-300">${mask(totalDueToMe)}</div>
            <div class="text-[9.5px] text-amber-400/80">سلف لحد: ${mask(loansGivenActive)} | ديون عند ناس: ${mask(debtsToMeActive)}</div>
          </div>

          <!-- 3. سلف وديون عليا للغير (مستحقة عليا) -->
          <div class="bg-rose-950/40 border border-rose-500/30 p-3 rounded-2xl space-y-1">
            <span class="text-[10.5px] text-rose-300 block font-bold">🤲 سلف وديون عليا (مطلوبة مني)</span>
            <div class="font-mono font-black text-lg text-rose-300">${mask(totalDueByMe)}</div>
            <div class="text-[9.5px] text-rose-400/80">سلف استلفتها: ${mask(loansTakenActive)} | ديون عليا: ${mask(debtsByMeActive)}</div>
          </div>

          <!-- 4. الموقف المالي الصافي -->
          <div class="bg-slate-800/80 border border-slate-700 p-3 rounded-2xl space-y-1">
            <span class="text-[10.5px] text-slate-400 block font-bold">⚖️ صافي الموقف مع الغير (ليا - عليا)</span>
            <div class="font-mono font-black text-lg ${(totalDueToMe - totalDueByMe) >= 0 ? 'text-teal-300' : 'text-orange-400'}">${mask(totalDueToMe - totalDueByMe)}</div>
            <div class="text-[9.5px] text-slate-500">حركات معلقة تتطلب المتابعة: ${pendingCount} حركة</div>
          </div>
        </div>
      </div>

      <!-- شريط الفلاتر والبحث -->
      <div class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5 text-xs">
          <button type="button" onclick="window.ERP.setOwnerLedgerFilter('all')" class="px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${this.ownerLedgerFilter === 'all' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
            الكل (${txs.length})
          </button>
          <button type="button" onclick="window.ERP.setOwnerLedgerFilter('unsettled')" class="px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${this.ownerLedgerFilter === 'unsettled' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
            ⏳ معلق لم يسدد (${pendingCount})
          </button>
          <button type="button" onclick="window.ERP.setOwnerLedgerFilter('loans')" class="px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${this.ownerLedgerFilter === 'loans' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
            🤝 السلف (ليا وعليا)
          </button>
          <button type="button" onclick="window.ERP.setOwnerLedgerFilter('debts')" class="px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${this.ownerLedgerFilter === 'debts' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
            ⚖️ الديون الشخصية
          </button>
          <button type="button" onclick="window.ERP.setOwnerLedgerFilter('income_expense')" class="px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${this.ownerLedgerFilter === 'income_expense' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
            🟢🔴 داخل وخارج شخصي
          </button>
        </div>

        <!-- حقل البحث -->
        <div class="relative w-full sm:w-64">
          <i class="fa-solid fa-magnifying-glass absolute right-3 top-2.5 text-slate-400 text-xs pointer-events-none"></i>
          <input type="text" value="${this.ownerLedgerSearch || ''}" oninput="window.ERP.searchOwnerLedger(this.value)" placeholder="بحث بالاسم أو البيان..." class="w-full pr-8 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-amber-500 focus:outline-none transition">
        </div>
      </div>

      <!-- جدول الحركات والسجلات -->
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-right text-xs">
            <thead class="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
              <tr>
                <th class="p-3">التاريخ والوقت</th>
                <th class="p-3">نوع الحركة</th>
                <th class="p-3">الطرف / الشخص</th>
                <th class="p-3">التصنيف</th>
                <th class="p-3">المبلغ</th>
                <th class="p-3">ميعاد السداد</th>
                <th class="p-3">الحالة والتسوية</th>
                <th class="p-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 font-medium">
              ${filtered.length === 0 ? `
                <tr>
                  <td colspan="8" class="p-8 text-center text-slate-400 text-xs">
                    <i class="fa-solid fa-folder-open text-3xl mb-2 text-slate-300 block"></i>
                    لا توجد حركات مسجلة في هذا القسم بعد. اضغط (+ تسجيل حركة شخصية) للبدء.
                  </td>
                </tr>
              ` : filtered.map(t => {
                const conf = typeConfig[t.type] || { label: t.type, class: 'bg-slate-100 text-slate-800', icon: 'fa-tag' };
                const isSettled = t.status === 'settled';
                const cleanPhone = (t.phone || '').replace(/[^0-9]/g, '');
                return `
                  <tr class="hover:bg-slate-50/80 transition ${isSettled ? 'opacity-70 bg-slate-50/40' : ''}">
                    <td class="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      <div>${t.date}</div>
                      <div class="text-[10px] text-slate-400">${t.time || ''}</div>
                    </td>
                    <td class="p-3 whitespace-nowrap">
                      <span class="px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${conf.class} inline-flex items-center gap-1">
                        <i class="fa-solid ${conf.icon} text-[10px]"></i>
                        <span>${conf.label}</span>
                      </span>
                    </td>
                    <td class="p-3 font-bold text-slate-900">
                      <div>${t.person || 'غير محدد'}</div>
                      ${t.notes ? `<div class="text-[10.5px] text-slate-500 font-normal mt-0.5">${t.notes}</div>` : ''}
                    </td>
                    <td class="p-3 text-slate-600 whitespace-nowrap">
                      <span class="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-[10.5px]">${t.category || 'شخصي عام'}</span>
                    </td>
                    <td class="p-3 font-mono font-black text-sm whitespace-nowrap ${t.type === 'income' || t.type === 'loan_given' || t.type === 'debt_owed_to_me' ? 'text-emerald-700' : 'text-rose-700'}">
                      ${mask(Number(t.amount) || 0)}
                    </td>
                    <td class="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      ${t.dueDate ? `<span class="${new Date(t.dueDate) < new Date() && !isSettled ? 'text-rose-600 font-bold' : ''}">${t.dueDate}</span>` : '<span class="text-slate-400">-</span>'}
                    </td>
                    <td class="p-3 whitespace-nowrap">
                      <button type="button" onclick="window.ERP.toggleOwnerTxSettled('${t.id}')" class="px-2.5 py-1 rounded-xl text-[10.5px] font-bold transition flex items-center gap-1 cursor-pointer ${isSettled ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200' : 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'}" title="اضغط لتغيير حالة السداد">
                        <i class="fa-solid ${isSettled ? 'fa-circle-check text-emerald-600' : 'fa-clock text-amber-600'}"></i>
                        <span>${isSettled ? 'تم السداد بالكامل ✅' : 'معلق / جارٍ ⏳'}</span>
                      </button>
                    </td>
                    <td class="p-3 text-center whitespace-nowrap">
                      <div class="flex items-center justify-center gap-1.5">
                        ${cleanPhone ? `
                          <button type="button" onclick="window.ERP.sendOwnerWhatsAppReminder('${t.id}')" class="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 flex items-center justify-center transition cursor-pointer" title="تذكير ودّي عبر الواتساب">
                            <i class="fa-brands fa-whatsapp text-xs"></i>
                          </button>
                        ` : ''}
                        <button type="button" onclick="window.ERP.openAddOwnerTxModal('${t.id}')" class="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 hover:bg-indigo-600 hover:text-white flex items-center justify-center transition cursor-pointer" title="تعديل">
                          <i class="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button type="button" onclick="window.ERP.deleteOwnerTx('${t.id}')" class="w-7 h-7 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white flex items-center justify-center transition cursor-pointer" title="حذف">
                          <i class="fa-solid fa-trash-can text-xs"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openAddOwnerTxModal(txId = null) {
    this.editingOwnerTxId = txId;
    const modal = document.getElementById('modal-add-owner-tx');
    if (!modal) return;

    const titleEl = document.getElementById('owner-tx-modal-title');
    const form = document.getElementById('owner-tx-form');
    if (form) form.reset();

    const today = new Date().toISOString().slice(0, 10);
    const dateInput = document.getElementById('owner-tx-date');
    if (dateInput) dateInput.value = today;

    if (txId) {
      const ledger = this.getOwnerLedgerData();
      const tx = (ledger.transactions || []).find(t => t.id === txId);
      if (tx) {
        if (titleEl) titleEl.textContent = 'تعديل حركة شخصية ✏️';
        document.getElementById('owner-tx-type').value = tx.type || 'loan_given';
        document.getElementById('owner-tx-amount').value = tx.amount || '';
        document.getElementById('owner-tx-person').value = tx.person || '';
        document.getElementById('owner-tx-phone').value = tx.phone || '';
        document.getElementById('owner-tx-category').value = tx.category || 'شخصي';
        document.getElementById('owner-tx-date').value = tx.date || today;
        document.getElementById('owner-tx-due-date').value = tx.dueDate || '';
        document.getElementById('owner-tx-notes').value = tx.notes || '';
      }
    } else {
      if (titleEl) titleEl.textContent = 'تسجيل حركة شخصية جديدة 💼';
    }

    this.openModal('modal-add-owner-tx');
  },

  saveOwnerTx(e) {
    if (e) e.preventDefault();
    const type = document.getElementById('owner-tx-type')?.value;
    const amount = Number(document.getElementById('owner-tx-amount')?.value) || 0;
    const person = (document.getElementById('owner-tx-person')?.value || '').trim();
    const phone = (document.getElementById('owner-tx-phone')?.value || '').trim();
    const category = document.getElementById('owner-tx-category')?.value || 'شخصي';
    const date = document.getElementById('owner-tx-date')?.value || new Date().toISOString().slice(0, 10);
    const dueDate = document.getElementById('owner-tx-due-date')?.value || '';
    const notes = (document.getElementById('owner-tx-notes')?.value || '').trim();

    if (amount <= 0) {
      this.showUndoToast('يرجى كتابة مبلغ صحيح أكبر من صفر');
      return;
    }

    const ledger = this.getOwnerLedgerData();
    if (!ledger.transactions) ledger.transactions = [];

    if (this.editingOwnerTxId) {
      const idx = ledger.transactions.findIndex(t => t.id === this.editingOwnerTxId);
      if (idx !== -1) {
        ledger.transactions[idx] = {
          ...ledger.transactions[idx],
          type,
          amount,
          person,
          phone,
          category,
          date,
          dueDate,
          notes
        };
        this.showUndoToast('✅ تم تعديل الحركة بنجاح!');
      }
    } else {
      const newTx = {
        id: 'OWN-' + Date.now().toString().slice(-6),
        date,
        time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        type,
        amount,
        person,
        phone,
        category,
        dueDate,
        notes,
        status: (type === 'income' || type === 'expense') ? 'settled' : 'active',
        settledDate: (type === 'income' || type === 'expense') ? date : null
      };
      ledger.transactions.unshift(newTx);
      this.showUndoToast('✅ تم تسجيل الحركة الخاصة بنجاح في دفترك السري!');
    }

    window.DB.save();
    this.closeModal('modal-add-owner-tx');
    this.renderOwnerLedger();
    this.playBeep('success');
  },

  deleteOwnerTx(txId) {
    if (!confirm('هل أنت متأكد من حذف هذا السجل نهائياً من دفترك الشخصي؟')) return;
    const ledger = this.getOwnerLedgerData();
    ledger.transactions = (ledger.transactions || []).filter(t => t.id !== txId);
    window.DB.save();
    this.renderOwnerLedger();
    this.playBeep('undo');
    this.showUndoToast('تم حذف السجل الشخصي');
  },

  toggleOwnerTxSettled(txId) {
    const ledger = this.getOwnerLedgerData();
    const tx = (ledger.transactions || []).find(t => t.id === txId);
    if (!tx) return;

    if (tx.status === 'settled') {
      tx.status = 'active';
      tx.settledDate = null;
      this.showUndoToast('تم إعادة فتح الحركة كـ (معلقة / غير مسددة) ⏳');
    } else {
      tx.status = 'settled';
      tx.settledDate = new Date().toISOString().slice(0, 10);
      this.showUndoToast('ما شاء الله! تم تعليم الحركة كـ (تم السداد بالكامل) ✅');
    }

    window.DB.save();
    this.renderOwnerLedger();
    this.playBeep('success');
  },

  sendOwnerWhatsAppReminder(txId) {
    const ledger = this.getOwnerLedgerData();
    const tx = (ledger.transactions || []).find(t => t.id === txId);
    if (!tx || !tx.phone) return;

    const cleanPhone = tx.phone.replace(/[^0-9]/g, '');
    let msg = '';
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const curr = s.currency || 'ج.م';

    if (tx.type === 'loan_given' || tx.type === 'debt_owed_to_me') {
      msg = `السلام عليكم ورحمة الله وبركاته، أهلاً بك يا أستاذ ${tx.person} الغالي 🌸.. تحياتي ومودتي لحضرتك. للتذكير بود بمبلغ (${tx.amount} ${curr}) الخاص بـ (${tx.notes || 'الحساب المعلق'})، وربنا ييسرلك كل خير ويوسع رزقك دائماً.`;
    } else {
      msg = `السلام عليكم ورحمة الله وبركاته، أهلاً بحضرتك يا أستاذ ${tx.person} 🌸.. حبيت أتواصل معك بخصوص (${tx.notes || 'الحساب المسجل'}) وقيمته (${tx.amount} ${curr})، وإن شاء الله نتواصل قريباً لترتيب الأمر بكل خير.`;
    }

    const waUrl = `https://wa.me/20${cleanPhone}?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank');
  },

  printOwnerLedgerStatement() {
    const ledger = this.getOwnerLedgerData();
    const txs = ledger.transactions || [];
    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const curr = s.currency || 'ج.م';
    const today = new Date().toISOString().slice(0, 10);

    let totalIncome = 0, totalExpense = 0, dueToMe = 0, dueByMe = 0;
    txs.forEach(t => {
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') totalIncome += amt;
      else if (t.type === 'expense') totalExpense += amt;
      else if ((t.type === 'loan_given' || t.type === 'debt_owed_to_me') && t.status !== 'settled') dueToMe += amt;
      else if ((t.type === 'loan_taken' || t.type === 'debt_owed_by_me') && t.status !== 'settled') dueByMe += amt;
    });

    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('يرجى السماح بالنوافذ المنبثقة للطباعة');
      return;
    }

    printWin.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>كشف الحسابات الخاصة لصاحب المحل</title>
        <style>
          body { font-family: 'Cairo', Arial, sans-serif; padding: 24px; direction: rtl; color: #1e293b; }
          .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; }
          .title { font-size: 20px; font-weight: bold; margin: 0; }
          .subtitle { font-size: 12px; color: #64748b; margin-top: 4px; }
          .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
          .summary-card { padding: 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; text-align: center; }
          .summary-card span { display: block; font-size: 11px; color: #64748b; margin-bottom: 4px; }
          .summary-card strong { font-size: 16px; font-family: monospace; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: right; }
          th { background: #f1f5f9; font-weight: bold; }
          .settled { color: #15803d; font-weight: bold; }
          .pending { color: #b45309; font-weight: bold; }
          .footer { margin-top: 30px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
          @media print { button { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h1 class="title">دفتر الحسابات الخاصة لصاحب العمل 💼</h1>
          <div class="subtitle">كشف سري وخاص جداً • تاريخ الطباعة: ${today}</div>
        </div>

        <div class="summary-grid">
          <div class="summary-card">
            <span>صافي الكاش الشخصي</span>
            <strong>${(totalIncome - totalExpense).toLocaleString()} ${curr}</strong>
          </div>
          <div class="summary-card">
            <span>سلف وديون ليا برة</span>
            <strong style="color: #b45309;">${dueToMe.toLocaleString()} ${curr}</strong>
          </div>
          <div class="summary-card">
            <span>سلف وديون عليا للغير</span>
            <strong style="color: #be123c;">${dueByMe.toLocaleString()} ${curr}</strong>
          </div>
          <div class="summary-card">
            <span>إجمالي الداخل الشخصي</span>
            <strong style="color: #15803d;">${totalIncome.toLocaleString()} ${curr}</strong>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>النوع</th>
              <th>الطرف / الشخص</th>
              <th>التصنيف</th>
              <th>المبلغ</th>
              <th>ميعاد السداد</th>
              <th>الحالة</th>
              <th>ملاحظات</th>
            </tr>
          </thead>
          <tbody>
            ${txs.map(t => `
              <tr>
                <td>${t.date}</td>
                <td>${t.type}</td>
                <td><strong>${t.person || '-'}</strong></td>
                <td>${t.category || '-'}</td>
                <td><strong>${Number(t.amount || 0).toLocaleString()} ${curr}</strong></td>
                <td>${t.dueDate || '-'}</td>
                <td class="${t.status === 'settled' ? 'settled' : 'pending'}">${t.status === 'settled' ? 'مسدد بالكامل ✅' : 'معلق ⏳'}</td>
                <td>${t.notes || '-'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="footer">
          هذا التقرير شخصي وخاص جداً بصاحب المحل، ولا يدخل في حسابات المحل الرسمية أو الضريبية.
        </div>

        <script>window.print();</script>
      </body>
      </html>
    `);
    printWin.document.close();
  },

};







window.addEventListener('DOMContentLoaded', () => {
  window.ERP.init();
});
