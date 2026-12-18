/**
 * db-core.js - المحرك المركزي لقاعدة البيانات
 * محل الأرزاق بالله - مكواة • تصليح • مبيعات • مشتريات • مخزون • مصاريف • مرتبات وأجور
 */

const DB_KEY = 'EL_ARZAQ_BELLAH_ERP_SIMPLIFIED_V5';

// 🏢 إدارة هوية المتجر السحابي وعزل التخزين المحلي (Multi-Tenant Local Storage Isolation)
function getActiveTenantId() {
  try {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const storeParam = urlParams.get('store') || urlParams.get('tenant');
      if (storeParam) {
        const clean = storeParam.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        if (clean) {
          localStorage.setItem('ARZAQ_CURRENT_TENANT', clean);
          return clean;
        }
      }
      const saved = localStorage.getItem('ARZAQ_CURRENT_TENANT');
      if (saved) return saved.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    }
  } catch (e) {}
  return 'main';
}

function setActiveTenantId(storeCode) {
  try {
    const clean = (storeCode || 'main').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    localStorage.setItem('ARZAQ_CURRENT_TENANT', clean);
    return clean;
  } catch (e) {
    return 'main';
  }
}

const TENANT_SESSION_PREFIX = 'ARZAQ_SESSION_TOKEN_';

function getTenantSessionToken(storeCode) {
  try { return localStorage.getItem(TENANT_SESSION_PREFIX + (storeCode || getActiveTenantId())); }
  catch (e) { return ''; }
}

function getTenantStorageKey() {
  const t = getActiveTenantId();
  return t === 'main' ? DB_KEY : `ARZAQ_STORE_${t}_V1`;
}

const defaultSettings = {
  companyName: 'محل الأرزاق بالله',
  companySubtitle: 'مكواة بالبخار • تصليح وتفصيل ملابس • مبيعات ملابس جاهزة',
  phone: '01012345678 / 01198765432',
  address: 'شارع التجاري الرئيسي - بجوار المسجد الكبير',
  currency: 'ج.م',
  commercialRegister: '102948',
  taxCard: '839-201-942',
  vatNumber: '',
  vatRate: 0,
  enableVat: false,
  invoiceFooter: 'شكراً لتعاملكم معنا ونسعد دائماً بخدمتكم 🙏',
  trackingBaseUrl: 'https://arzaq-track.vercel.app',
  adminPin: '1234',
  partnerPin: '1234',
  salariesPin: '1234',
  partnerName: 'الشريك',
  partnerPhone: '',
  partnerSharePercent: 50,
  newYearPin: '5555',
  resetZeroPin: '9999',
  quotationTerms: '1. الاستلام بأصل الإيصال أو رقم التليفون أو رقم الشماعة المسجل.\n2. يتم تعليق وتجهيز الملابس على الشماعة بمجرد الانتهاء من المكواة والتصليح.\n3. المحل غير مسؤول عن الملابس المتروكة لأكثر من 30 يوماً من تاريخ موعد التسليم.\n4. نضمن أعلى درجات العناية بالكي بالبخار والحفاظ على الأنسجة والأزرار والسوست.'
};

const defaultSeedData = {
  settings: defaultSettings,
  treasury: {
    openingCashBalance: 0,
    openingBalances: {
      cashBalance: 0,
      vodafoneCash: 0,
      instaPay: 0,
      inPocket: 0,
      atHome: 0,
      otherPlace: 0
    },
    cashBalance: 0,
    vodafoneCash: 0,
    instaPay: 0,
    inPocket: 0,
    atHome: 0,
    otherPlace: 0,
    bankBalance: 0
  },
  treasuryTransfers: [],
  // خدمات المكوة والتصليح الأكثر طلباً
  quickServices: [
    { id: 'QS-01', name: 'بنطلون مكواة', category: 'مكوة', price: 15, icon: '👖' },
    { id: 'QS-02', name: 'قميص / بلوزة مكواة', category: 'مكوة', price: 15, icon: '👔' },
    { id: 'QS-03', name: 'تيشيرت مكواة', category: 'مكوة', price: 15, icon: '👕' },
    { id: 'QS-04', name: 'جلابية / عباية مكواة', category: 'مكوة', price: 20, icon: '👘' },
    { id: 'QS-05', name: 'بدلة رجالي كاملة مكواة', category: 'مكوة', price: 45, icon: '🤵' },
    { id: 'QS-06', name: 'فستان سواريه مكواة بخار', category: 'مكوة', price: 70, icon: '👗' },
    { id: 'QS-07', name: 'بليزر / جاكيت مكواة', category: 'مكوة', price: 30, icon: '🧥' },
    { id: 'QS-08', name: 'تقصير بنطلون', category: 'تصليح', price: 40, icon: '✂️' },
    { id: 'QS-09', name: 'تضييق بنطلون (وسط ورجل)', category: 'تصليح', price: 65, icon: '🪡' },
    { id: 'QS-10', name: 'تغيير سوستة بنطلون', category: 'تصليح', price: 30, icon: '🤐' },
    { id: 'QS-11', name: 'تغيير سوستة جاكيت', category: 'تصليح', price: 70, icon: '🧥' },
    { id: 'QS-12', name: 'تجسيم بدلة كاملة', category: 'تصليح', price: 180, icon: '👔' },
    { id: 'QS-13', name: 'تعديل فستان سواريه', category: 'تصليح', price: 150, icon: '👗' },
    { id: 'QS-14', name: 'رفا وترقيع فني دقيق', category: 'تصليح', price: 40, icon: '🧵' }
  ],
  inventory: [],
  orders: [],
  sales: [],
  suppliers: [],
  salesReturns: [],
  purchaseReturns: [],
  supplierPayments: [],
  partnerWithdrawals: [],
  partners: [],
  employees: [],
  purchases: [],
  expenses: [],
  salaries: [],
  clients: [],
  activityLogs: [],
  dailyLedger: [], // سجل الحركات الشامل والرقابة المحاسبية
  // الاقتراحات القابلة للتخصيص الكامل والإضافة والحذف
  garmentSuggestions: [
    { id: 'GS-01', text: 'بنطلون', icon: '👖' },
    { id: 'GS-02', text: 'قميص', icon: '👔' },
    { id: 'GS-03', text: 'بدلة كاملة', icon: '🧥' },
    { id: 'GS-04', text: 'جلابية رجالي', icon: '🥻' },
    { id: 'GS-05', text: 'فستان سهرة', icon: '👗' },
    { id: 'GS-06', text: 'جاكت شتوي', icon: '🧥' },
    { id: 'GS-07', text: 'تيشيرت / بلوفر', icon: '👕' },
    { id: 'GS-08', text: 'عباية حريمي', icon: '🧣' },
    { id: 'GS-09', text: 'بطانية / لحاف', icon: '🛏️' }
  ],
  noteSuggestions: [
    { id: 'NS-01', text: 'مستعجل اليوم ⚡', short: '⚡ مستعجل', color: 'rose' },
    { id: 'NS-02', text: 'كسر بنطلون مسمار', short: 'كسر مسمار', color: 'slate' },
    { id: 'NS-03', text: 'بدون كسر (مفرود)', short: 'بدون كسر', color: 'slate' },
    { id: 'NS-04', text: 'نشا خفيف', short: 'نشا خفيف', color: 'slate' },
    { id: 'NS-05', text: 'سفنجة كتاف', short: 'سفنجة كتاف', color: 'slate' },
    { id: 'NS-06', text: 'تنظيف بقع ياقة وأساور', short: 'بقع ياقة', color: 'slate' }
  ],
  shopExpensePresets: [
    'كهرباء وغاز مكواة',
    'مياه ومرافق المحل',
    'إيجار المحل',
    'مستلزمات تشغيل (شماعات وتغليف)',
    'خيوط وسوست ومستلزمات تفصيل',
    'صيانة مكواة ومكبس',
    'شاي وضيافة عمال',
    'أدوات نظافة ونثريات'
  ],
  homeExpensePresets: [
    'طلبات ومصاريف البيت',
    'مصاريف مدارس الأولاد',
    'مسحوبات شخصية نقدية',
    'صيدلية وعلاج',
    'بنزين ومواصلات خاصة',
    'فواتير منزل'
  ],
  // خريطة الاختصارات القابلة للتعديل والتخصيص بالكامل
  customShortcuts: {
    shortcutsGuide: 'F1',
    newOrder: 'F2',
    quickSearch: 'F3',
    posRetail: 'F4',
    addExpense: 'F5',
    addInventory: 'F6',
    addPurchase: 'F7',
    bulkPrices: 'F8',
    stockAlerts: 'F9',
    barcodeScanner: 'F10'
  }
};

window.DB = {
  data: null,
  getActiveTenantId,
  setActiveTenantId,
  getTenantStorageKey,

  switchTenant(storeCode) {
    setActiveTenantId(storeCode);
    window.location.href = window.location.pathname + (storeCode === 'main' ? '' : '?store=' + encodeURIComponent(storeCode));
  },

  init() {
    try {
      let stored = localStorage.getItem(getTenantStorageKey());
      if (!stored && getActiveTenantId() === 'main') {
        const oldKeys = ['EL_ARZAQ_BELLAH_ERP_SIMPLIFIED_V4', 'EL_ARZAQ_BELLAH_ERP_DATA', 'company_erp_db_v1'];
        for (const k of oldKeys) {
          const oldData = localStorage.getItem(k);
          if (oldData) {
            stored = oldData;
            break;
          }
        }
      }

      if (stored) {
        this.data = JSON.parse(stored);
        if (!this.data.settings) this.data.settings = { ...defaultSettings };
        if (!this.data.settings.adminPin) this.data.settings.adminPin = '1234';
        if (!this.data.settings.partnerPin) this.data.settings.partnerPin = this.data.settings.adminPin || '1234';
        if (!this.data.settings.salariesPin) this.data.settings.salariesPin = '1234';
        if (this.data.settings.commercialRegister === undefined) this.data.settings.commercialRegister = '102948';
        if (this.data.settings.taxCard === undefined) this.data.settings.taxCard = '839-201-942';
        if (this.data.settings.vatNumber === undefined) this.data.settings.vatNumber = '';
        if (this.data.settings.vatRate === undefined) this.data.settings.vatRate = 0;
        if (this.data.settings.enableVat === undefined) this.data.settings.enableVat = false;
        if (!this.data.settings.invoiceFooter) this.data.settings.invoiceFooter = 'شكراً لتعاملكم معنا ونسعد دائماً بخدمتكم 🙏';
        if (!this.data.treasury) this.data.treasury = { ...defaultSeedData.treasury };
        
        // ترقية وضمان وجود كل خزائن وجيوب النقدية
        if (this.data.treasury.vodafoneCash === undefined) {
          const bank = Number(this.data.treasury.bankBalance) || 0;
          this.data.treasury.vodafoneCash = Math.round(bank / 2);
          this.data.treasury.instaPay = bank - this.data.treasury.vodafoneCash;
        }
        if (this.data.treasury.inPocket === undefined) this.data.treasury.inPocket = 1200;
        if (this.data.treasury.atHome === undefined) this.data.treasury.atHome = 10000;
        if (this.data.treasury.otherPlace === undefined) this.data.treasury.otherPlace = 0;
        if (!this.data.treasuryTransfers) this.data.treasuryTransfers = [];

        if (!this.data.quickServices) this.data.quickServices = [...defaultSeedData.quickServices];
        if (!this.data.inventory) this.data.inventory = [];
        if (!this.data.dailyLedger) this.data.dailyLedger = [];
        if (!this.data.orders) this.data.orders = [];
        if (!this.data.sales) this.data.sales = [];
        if (!this.data.purchases) this.data.purchases = [];
        if (!this.data.expenses) this.data.expenses = [];
        if (!this.data.salaries) this.data.salaries = [];
        // إزالة أي سجلات مرتبات وهمية سابقة تخص العمال التجريبيين
        if (Array.isArray(this.data.salaries)) {
          this.data.salaries = this.data.salaries.filter(s =>
            !['SAL-W-01', 'SAL-W-02', 'SAL-W-03'].includes(s?.id) &&
            !s?.workerName?.includes('الأسطى خالد') &&
            !s?.workerName?.includes('الأسطى سعيد') &&
            !s?.workerName?.includes('حسن (مساعد مكواة)')
          );
        }
        if (!this.data.employees) this.data.employees = [];
        // حذف العمال الوهميين التجريبيين تماماً وضمان عدم إعادة توليدهم
        this.data.employees = (this.data.employees || []).filter(e =>
          !['EMP-01', 'EMP-02', 'EMP-03'].includes(e?.id) &&
          !['الأسطى خالد', 'الأسطى سعيد', 'حسن'].includes(e?.name?.trim())
        );
        if (!this.data.clients) this.data.clients = [];
        if (!this.data.suppliers) this.data.suppliers = [];
        if (!this.data.salesReturns) this.data.salesReturns = [];
        if (!this.data.purchaseReturns) this.data.purchaseReturns = [];
        if (!this.data.supplierPayments) this.data.supplierPayments = [];
        if (!this.data.partnerWithdrawals) this.data.partnerWithdrawals = [];
        if (!this.data.activityLogs) this.data.activityLogs = [];
        if (!this.data.partners || !Array.isArray(this.data.partners) || this.data.partners.length === 0) {
          const pName = (this.data.settings && this.data.settings.partnerName) || 'شريك البضاعة';
          const pPercent = Number((this.data.settings && this.data.settings.partnerSharePercent) !== undefined ? this.data.settings.partnerSharePercent : 50);
          const pPhone = (this.data.settings && this.data.settings.partnerPhone) || '';
          this.data.partners = [
            {
              id: 'PRT-01',
              name: pName,
              phone: pPhone,
              sharePercent: pPercent,
              partnerType: 'goods_profit',
              notes: 'ربح البضاعة فقط بدون خصم أي مصاريف إطلاقاً'
            }
          ];
        }
        if (this.data.partnerWithdrawals && this.data.partnerWithdrawals.length > 0) {
          const defaultPId = this.data.partners[0]?.id || 'PRT-01';
          const defaultPName = this.data.partners[0]?.name || 'شريك البضاعة';
          this.data.partnerWithdrawals.forEach(w => {
            if (!w.partnerId) w.partnerId = defaultPId;
            if (!w.partnerName) w.partnerName = defaultPName;
          });
        }
        if (!this.data.settings.partnerName) this.data.settings.partnerName = this.data.partners[0]?.name || 'شريك البضاعة';
        if (this.data.settings.partnerSharePercent === undefined) this.data.settings.partnerSharePercent = this.data.partners[0]?.sharePercent || 50;

        // ترقية وضمان وجود مصفوفات الاقتراحات والاختصارات القابلة للتخصيص
        if (!this.data.garmentSuggestions || this.data.garmentSuggestions.length === 0) {
          this.data.garmentSuggestions = JSON.parse(JSON.stringify(defaultSeedData.garmentSuggestions));
        }
        if (!this.data.noteSuggestions || this.data.noteSuggestions.length === 0) {
          this.data.noteSuggestions = JSON.parse(JSON.stringify(defaultSeedData.noteSuggestions));
        }
        if (!this.data.shopExpensePresets || this.data.shopExpensePresets.length === 0) {
          this.data.shopExpensePresets = JSON.parse(JSON.stringify(defaultSeedData.shopExpensePresets));
        }
        if (!this.data.homeExpensePresets || this.data.homeExpensePresets.length === 0) {
          this.data.homeExpensePresets = JSON.parse(JSON.stringify(defaultSeedData.homeExpensePresets));
        }
        if (!this.data.customShortcuts) {
          this.data.customShortcuts = { ...defaultSeedData.customShortcuts };
        }

        // تنظيف وحذف فواتير وأصناف وموردي مانوليزا التجريبية فوراً ونهائياً من قاعدة البيانات الحالية
        if (this.data.purchases && Array.isArray(this.data.purchases)) {
          this.data.purchases = this.data.purchases.filter(p =>
            p &&
            !['PUR-MN-M', 'PUR-MN-L', 'PUR-MN-XL', 'PUR-MN-XXL', 'PUR-MN-3XL', 'PUR-MN-01'].includes(p.id) &&
            !(p.itemName && p.itemName.includes('مانوليزا')) &&
            !(p.supplierName && p.supplierName.includes('مانوليزا')) &&
            !(p.notes && p.notes.includes('مانوليزا'))
          );
        }
        if (this.data.inventory && Array.isArray(this.data.inventory)) {
          this.data.inventory = this.data.inventory.filter(i =>
            i &&
            !['ITM-MANO-M', 'ITM-MANO-L', 'ITM-MANO-XL', 'ITM-MANO-XXL', 'ITM-MANO-3XL'].includes(i.id) &&
            !(i.name && i.name.includes('مانوليزا'))
          );
        }
        if (this.data.suppliers && Array.isArray(this.data.suppliers)) {
          this.data.suppliers = this.data.suppliers.filter(s =>
            s &&
            !['SUP-MANO', 'SUP-05'].includes(s.id) &&
            !(s.name && s.name.includes('مانوليزا'))
          );
        }
        this.data._manolizaIndividualMigrated = true;
        this.save();

        if (this.data.purchases && Array.isArray(this.data.purchases)) {
          this.data.purchases.forEach(p => {
            if (p.items && Array.isArray(p.items)) {
              p.items.forEach(it => {
                if (!it.itemName && it.name) it.itemName = it.name;
                if (it.enteredInInventory === undefined) it.enteredInInventory = true;
              });
            }
          });
        }

        this.data.orders.forEach(o => {
          if (o.paidAmount === undefined) {
            o.paidAmount = (o.status === 'تم التسليم للعميل ✅') ? (Number(o.totalCost) || 0) : (Number(o.deposit) || 0);
          }
        });

        // التأكد من تصنيف المصاريف القديمة (محل أو منزلي)
        this.data.expenses.forEach(e => {
          if (!e.type) {
            // تصنيف تلقائي بناء على الكلمات الدلالية
            const cat = (e.category || '').toLowerCase();
            if (cat.includes('بيت') || cat.includes('منزل') || cat.includes('أسرة') || cat.includes('أولاد') || cat.includes('شخصي')) {
              e.type = 'home';
            } else {
              e.type = 'shop';
            }
          }
        });

        // ترقية وضبط توازي الدرج والموردين (v34) لمرة واحدة
        if (!this.data._auditFixV34) {
          if (this.data.treasury && Number(this.data.treasury.cashBalance) === 8500) {
            // ضبط الدرج ليتطابق بدقة مع المحصل الحقيقي للنشاط
            this.data.treasury.cashBalance = 1075;
          }
          if (this.data.purchases && Array.isArray(this.data.purchases)) {
            this.data.purchases.forEach(p => {
              if (p.supplierName === 'مورد الشماعات والبلاستيك') p.supplierName = 'الشركة المصرية للشماعات والبلاستيك';
              if (p.supplierName === 'محل الفوز للخيوط والسوست') p.supplierName = 'مؤسسة النور للسوست والخيوط';
            });
          }
          if (!this.data.suppliers) this.data.suppliers = [];
          this.data._auditFixV34 = true;
          this.save();
        }

        // تطهير وحذف كافة البيانات التجريبية نهائياً لضمان بداية عمل حقيقية ونظيفة 100%
        if (!this.data._cleanedDemoV100) {
          // 1. مسح الطلبات التجريبية
          if (Array.isArray(this.data.orders)) {
            this.data.orders = this.data.orders.filter(o => 
              !['TKT-101', 'TKT-102'].includes(o.ticketNumber) &&
              !['ORD-101', 'ORD-102'].includes(o.id) &&
              !['أحمد محمود', 'د. كريم فهمي'].includes(o.clientName)
            );
          }
          // 2. مسح مبيعات البضاعة التجريبية
          if (Array.isArray(this.data.sales)) {
            this.data.sales = this.data.sales.filter(s =>
              !['SAL-01', 'SAL-02'].includes(s.id) &&
              !['عميل صالة', 'محمد سمير'].includes(s.clientName)
            );
          }
          // 3. مسح المشتريات التجريبية
          if (Array.isArray(this.data.purchases)) {
            this.data.purchases = this.data.purchases.filter(p => !['PUR-01', 'PUR-02'].includes(p.id));
          }
          // 4. مسح المصاريف التجريبية
          if (Array.isArray(this.data.expenses)) {
            this.data.expenses = this.data.expenses.filter(e => !['EXP-01', 'EXP-02', 'EXP-03', 'EXP-04', 'EXP-05'].includes(e.id));
          }
          // 5. مسح أصناف المخزن التجريبية
          if (Array.isArray(this.data.inventory)) {
            this.data.inventory = this.data.inventory.filter(i => !(i.id && i.id.startsWith('ITM-')) && !['CL-01', 'CL-02', 'CL-03', 'CL-04', 'CL-05', 'CL-06', 'SUP-01', 'SUP-02', 'SUP-03', 'SUP-04'].includes(i.code));
          }
          // 6. مسح الموردين التجريبيين
          if (Array.isArray(this.data.suppliers)) {
            this.data.suppliers = this.data.suppliers.filter(s => !(s.id && s.id.startsWith('SUP-')));
          }
          // 7. تصفير الخزائن والأرصدة الافتراضية التجريبية
          if (this.data.treasury) {
            if (this.data.treasury.openingCashBalance === 14420) this.data.treasury.openingCashBalance = 0;
            if (this.data.treasury.openingBalances && this.data.treasury.openingBalances.cashBalance === 14420) {
              this.data.treasury.openingBalances = {
                cashBalance: 0, vodafoneCash: 0, instaPay: 0, inPocket: 0, atHome: 0, otherPlace: 0
              };
            }
            if (this.data.treasury.cashBalance === 1075 || this.data.treasury.cashBalance === 8500) this.data.treasury.cashBalance = 0;
            if (this.data.treasury.vodafoneCash === 7500) this.data.treasury.vodafoneCash = 0;
            if (this.data.treasury.instaPay === 7500) this.data.treasury.instaPay = 0;
            if (this.data.treasury.inPocket === 1200) this.data.treasury.inPocket = 0;
            if (this.data.treasury.atHome === 10000) this.data.treasury.atHome = 0;
            if (this.data.treasury.bankBalance === 15000) this.data.treasury.bankBalance = 0;
          }
          this.data._cleanedDemoV100 = true;
          this.save();
        }

        this.recalculateAllAccounting();
      } else {
        this.data = JSON.parse(JSON.stringify(defaultSeedData));
        this.recalculateAllAccounting();
        this.save();
      }

      // المزامنة المركزية مع السيرفر
      this.syncWithServer();
    } catch (e) {
      console.error('خطأ في تحميل قاعدة البيانات:', e);
      this.data = JSON.parse(JSON.stringify(defaultSeedData));
      this.recalculateAllAccounting();
      this.save();
    }
  },

  // المحرك المحاسبي الشامل لمطابقة الخزائن والديون من واقع السجلات الفعلية (Ledger-Driven Engine)
  recalculateAllAccounting() {
    if (!this.data) return;
    if (!this.data.treasury) this.data.treasury = {};
    const tr = this.data.treasury;

    // تهيئة أرصدة أول المدة للخزائن الـ 6
    if (!tr.openingBalances) {
      tr.openingBalances = {
        cashBalance: Number(tr.openingCashBalance !== undefined ? tr.openingCashBalance : (tr.cashBalance !== undefined ? tr.cashBalance : 0)),
        vodafoneCash: Number(tr.vodafoneCash || 0),
        instaPay: Number(tr.instaPay !== undefined ? tr.instaPay : (tr.bankBalance || 0)),
        inPocket: Number(tr.inPocket || 0),
        atHome: Number(tr.atHome || 0),
        otherPlace: Number(tr.otherPlace || 0)
      };
      if (tr.openingCashBalance === undefined) {
        tr.openingCashBalance = tr.openingBalances.cashBalance;
      }
    }

    // دالة توحيد وتوجيه الخزائن والجيوب
    const mapPocket = (val) => {
      if (!val) return 'cashBalance';
      const s = String(val).trim().toLowerCase();
      if (s === 'vodafonecash' || s.includes('فودافون')) return 'vodafoneCash';
      if (s === 'instapay' || s.includes('انستاباي') || s.includes('إنستاباي') || s === 'bankbalance' || s.includes('البنك')) return 'instaPay';
      if (s === 'inpocket' || s.includes('جيبي') || s.includes('الجيب')) return 'inPocket';
      if (s === 'athome' || s.includes('البيت') || s.includes('منزل')) return 'atHome';
      if (s === 'otherplace' || s.includes('مكان آخر') || s.includes('عهدة')) return 'otherPlace';
      if (s.includes('آجل') || s.includes('اجل')) return 'credit';
      return 'cashBalance';
    };

    // أرصدة البداية لكل خزينة وجيب
    const open = tr.openingBalances || {};
    const pockets = {
      cashBalance: Number(tr.openingCashBalance !== undefined ? tr.openingCashBalance : (open.cashBalance || 0)),
      vodafoneCash: Number(open.vodafoneCash || 0),
      instaPay: Number(open.instaPay || 0),
      inPocket: Number(open.inPocket || 0),
      atHome: Number(open.atHome || 0),
      otherPlace: Number(open.otherPlace || 0)
    };

    // 1. المقبوضات الفعلية (Inflows)
    // أ) طلبات المكواة والتفصيل (orders)
    (this.data.orders || []).forEach(o => {
      if (o.status === 'cancelled' || o.status?.includes('ملغي')) return;
      // العربون / الدفعة الأولى
      const depAmt = Number(o.deposit !== undefined ? o.deposit : o.paidAmount) || 0;
      if (depAmt > 0) {
        const depMethod = o.depositPayPocket || o.payMethod || 'الدرج';
        if (depMethod === 'نقدي وتحويل') {
          const c = Number(o.depositCash !== undefined ? o.depositCash : o.cashPaid) || 0;
          const t = Number(o.depositTransfer !== undefined ? o.depositTransfer : o.transferPaid) || 0;
          const ch = mapPocket(o.depositTransferChannel || o.transferChannel || 'instaPay');
          pockets.cashBalance += c;
          if (pockets[ch] !== undefined) pockets[ch] += t;
        } else {
          const p = mapPocket(depMethod);
          if (pockets[p] !== undefined) pockets[p] += depAmt;
        }
      }

      // المحصل عند التسليم
      const isDelivered = o.status === 'تم التسليم للعميل ✅';
      const totalCost = Number(o.totalCost) || 0;
      let delAmt = 0;
      if (o.collectedOnDelivery !== undefined) {
        delAmt = Number(o.collectedOnDelivery) || 0;
      } else if (isDelivered) {
        delAmt = Math.max(0, totalCost - depAmt);
      }
      if (delAmt > 0) {
        const delMethod = o.deliveryPayMethod || 'الدرج';
        if (delMethod === 'نقدي وتحويل') {
          const c = Number(o.deliveryCashPaid) || 0;
          const t = Number(o.deliveryTransferPaid) || 0;
          const ch = mapPocket(o.deliveryTransferChannel || 'instaPay');
          pockets.cashBalance += c;
          if (pockets[ch] !== undefined) pockets[ch] += t;
        } else {
          const p = mapPocket(delMethod);
          if (pockets[p] !== undefined) pockets[p] += delAmt;
        }
      }
    });

    // ب) فواتير مبيعات الملابس الجاهزة (sales)
    (this.data.sales || []).forEach(s => {
      const method = s.payMethod || 'كاش';
      if (method === 'آجل' && !s.paidAmount) return;

      if (method === 'نقدي وتحويل') {
        const c = Number(s.cashPaid || s.cashAmount) || 0;
        const t = Number(s.transferPaid || s.transferAmount) || 0;
        const ch = mapPocket(s.transferChannel || 'instaPay');
        pockets.cashBalance += c;
        if (pockets[ch] !== undefined) pockets[ch] += t;
      } else {
        const paid = Number(s.paidAmount !== undefined ? s.paidAmount : (method === 'آجل' ? 0 : s.total)) || 0;
        const p = mapPocket(method);
        if (pockets[p] !== undefined) pockets[p] += paid;
      }
    });

    // ج) مرتجعات المشتريات النقدية المستردة (purchaseReturns)
    (this.data.purchaseReturns || []).forEach(pr => {
      const amt = Number(pr.refundAmount) || 0;
      if (amt <= 0) return;
      const dest = pr.refundDest || 'الدرج';
      if (dest === 'supplierCredit' || dest === 'خصم_حساب' || dest.includes('حساب المورد')) return;
      const p = mapPocket(dest);
      if (pockets[p] !== undefined) pockets[p] += amt;
    });

    // د) تسديدات سلف العمال (salaries نوع تسديد سلفة)
    (this.data.salaries || []).forEach(sal => {
      const type = String(sal.type || '').trim();
      if (type === 'تسديد سلفة' || type.includes('تسديد')) {
        const amt = Number(sal.amount) || 0;
        const p = mapPocket(sal.treasury || sal.source || sal.paySource || 'الدرج');
        if (pockets[p] !== undefined) pockets[p] += amt;
      }
    });

    // 2. المدفوعات الفعلية (Outflows)
    // أ) فواتير مشتريات البضاعة والمستلزمات (purchases)
    (this.data.purchases || []).forEach(p => {
      const isCredit = p.paymentType === 'آجل' || p.payMethod === 'آجل';
      if (isCredit && !p.paidAmount && !p.paid) return;

      const method = p.payMethod || 'كاش';
      if (method === 'نقدي وتحويل') {
        const c = Number(p.cashPaid || p.cashAmount) || 0;
        const t = Number(p.transferPaid || p.transferAmount) || 0;
        const ch = mapPocket(p.transferChannel || 'instaPay');
        pockets.cashBalance -= c;
        if (pockets[ch] !== undefined) pockets[ch] += t;
      } else {
        const paid = Number(p.paidAmount !== undefined ? p.paidAmount : (p.paid !== undefined ? p.paid : (isCredit ? 0 : p.total))) || 0;
        const pocket = mapPocket(method);
        if (pockets[pocket] !== undefined) pockets[pocket] -= paid;
      }
    });

    // ب) سندات سداد دفعات الموردين (supplierPayments)
    (this.data.supplierPayments || []).forEach(sp => {
      const method = sp.method || sp.source || 'الدرج';
      if (method === 'نقدي وتحويل') {
        const c = Number(sp.cashPaid || sp.cashAmount) || 0;
        const t = Number(sp.transferPaid || sp.transferAmount) || 0;
        const ch = mapPocket(sp.transferChannel || 'instaPay');
        pockets.cashBalance -= c;
        if (pockets[ch] !== undefined) pockets[ch] -= t;
      } else {
        const amt = Number(sp.amount) || 0;
        const p = mapPocket(method);
        if (pockets[p] !== undefined) pockets[p] -= amt;
      }
    });

    // ج) مرتجعات المبيعات للعملاء (salesReturns)
    (this.data.salesReturns || []).forEach(sr => {
      const amt = Number(sr.refundAmount) || 0;
      const p = mapPocket(sr.refundMethod || 'الدرج');
      if (pockets[p] !== undefined) pockets[p] -= amt;
    });

    // د) المصاريف اليومية (expenses)
    (this.data.expenses || []).forEach(e => {
      const method = e.source || e.paySource || e.payMethod || 'الدرج';
      if (method === 'نقدي وتحويل') {
        const c = Number(e.cashPaid || e.cashAmount) || 0;
        const t = Number(e.transferPaid || e.transferAmount) || 0;
        const ch = mapPocket(e.transferChannel || 'instaPay');
        pockets.cashBalance -= c;
        if (pockets[ch] !== undefined) pockets[ch] -= t;
      } else {
        const amt = Number(e.amount) || 0;
        const p = mapPocket(method);
        if (pockets[p] !== undefined) pockets[p] -= amt;
      }
    });

    // هـ) الأجور والسلف المنصرفة للعمال (salaries ما عدا تسديد السلفة)
    (this.data.salaries || []).forEach(sal => {
      const type = String(sal.type || '').trim();
      if (type === 'تسديد سلفة' || type.includes('تسديد')) return;
      const amt = Number(sal.amount) || 0;
      const p = mapPocket(sal.treasury || sal.source || sal.paySource || 'الدرج');
      if (pockets[p] !== undefined) pockets[p] -= amt;
    });

    // و) مسحوبات الشركاء (partnerWithdrawals)
    (this.data.partnerWithdrawals || []).forEach(pw => {
      const amt = Number(pw.amount) || 0;
      const p = mapPocket(pw.source || pw.payMethod || 'الدرج');
      if (pockets[p] !== undefined) pockets[p] -= amt;
    });

    // 3. التحويلات والمناقلات الداخلية بين الخزائن (treasuryTransfers)
    const listA = tr.treasuryTransfers || [];
    const listB = this.data.treasuryTransfers || [];
    const seenTrIds = new Set();
    [...listA, ...listB].forEach(t => {
      if (!t) return;
      if (t.id && seenTrIds.has(t.id)) return;
      if (t.id) seenTrIds.add(t.id);

      const amt = Number(t.amount) || 0;
      const fromPocket = mapPocket(t.from);
      const toPocket = mapPocket(t.to);

      if (pockets[fromPocket] !== undefined) pockets[fromPocket] -= amt;
      if (pockets[toPocket] !== undefined) pockets[toPocket] += amt;
    });

    // تطبيق الأرصدة المتطابقة محاسبياً بنسبة 100%
    tr.cashBalance = pockets.cashBalance;
    tr.vodafoneCash = pockets.vodafoneCash;
    tr.instaPay = pockets.instaPay;
    tr.inPocket = pockets.inPocket;
    tr.atHome = pockets.atHome;
    tr.otherPlace = pockets.otherPlace;
    tr.bankBalance = pockets.vodafoneCash + pockets.instaPay;

    // 4. مطابقة أرصدة الموردين تلقائياً (supplier.balance)
    (this.data.suppliers || []).forEach(sup => {
      const supName = (sup.name || '').trim().toLowerCase();
      const supId = sup.id;
      const openBal = Number(sup.openingBalance ?? sup.initialBalance ?? 0);

      let purRemaining = 0;
      (this.data.purchases || []).forEach(p => {
        const pSupName = (p.supplierName || '').trim().toLowerCase();
        const pSupId = p.supplierId;
        if ((pSupId && pSupId === supId) || (pSupName && pSupName === supName)) {
          const isCredit = p.paymentType === 'آجل' || p.payMethod === 'آجل';
          const rem = Number(p.remaining !== undefined ? p.remaining : (isCredit ? (Number(p.total || 0) - Number(p.paidAmount || p.paid || 0)) : 0)) || 0;
          purRemaining += Math.max(0, rem);
        }
      });

      let payments = 0;
      (this.data.supplierPayments || []).forEach(sp => {
        const spSupName = (sp.supplierName || '').trim().toLowerCase();
        const spSupId = sp.supplierId;
        if ((spSupId && spSupId === supId) || (spSupName && spSupName === supName)) {
          payments += Number(sp.amount || 0);
        }
      });

      let creditedReturns = 0;
      (this.data.purchaseReturns || []).forEach(pr => {
        const prSupName = (pr.supplierName || '').trim().toLowerCase();
        const prSupId = pr.supplierId;
        if ((prSupId && prSupId === supId) || (prSupName && prSupName === supName)) {
          const dest = pr.refundDest || '';
          if (dest === 'supplierCredit' || dest === 'خصم_حساب' || dest.includes('حساب المورد')) {
            creditedReturns += Number(pr.refundAmount || 0);
          }
        }
      });

      sup.balance = Math.max(0, openBal + purRemaining - payments - creditedReturns);
    });

    // 5. مطابقة سلف العمال القائمة تلقائياً (employee.currentLoan)
    (this.data.employees || []).forEach(emp => {
      const empName = (emp.name || '').trim().toLowerCase();
      const empId = emp.id;
      const initialLoan = Number(emp.initialLoan ?? emp.openingLoan ?? 0);
      let loansTaken = 0;
      let loansRepaid = 0;

      (this.data.salaries || []).forEach(sal => {
        const sName = (sal.employeeName || '').trim().toLowerCase();
        const sId = sal.employeeId;
        if ((sId && sId === empId) || (sName && sName === empName)) {
          const type = String(sal.type || '').trim();
          const amt = Number(sal.amount) || 0;
          if (type === 'تسديد سلفة' || type.includes('تسديد')) {
            loansRepaid += amt;
          } else if (type === 'سلفة' || type.includes('سلفة')) {
            loansTaken += amt;
          }
        }
      });

      emp.currentLoan = Math.max(0, initialLoan + loansTaken - loansRepaid);
    });
  },

  // الدالة المركزية لتسجيل الحركات والرقابة المحاسبية (Activity & Audit Log)
  logActivity(entry = {}) {
    if (!this.data) return null;
    if (!this.data.activityLogs) this.data.activityLogs = [];
    if (typeof this.recalculateAllAccounting === 'function') {
      this.recalculateAllAccounting();
    }

    const now = new Date();
    const dateStr = entry.date || now.toISOString().slice(0, 10);
    const timeStr = entry.time || now.toTimeString().slice(0, 8);
    const id = entry.id || `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const actor = entry.actor || (window.ERP && window.ERP.isAdminUnlocked ? 'المدير 🌿' : 'الكاشير / الصنايعي ☀️');

    const tr = this.data.treasury || {};
    const cashAfter = entry.cashAfter !== undefined ? Number(entry.cashAfter) : (Number(tr.cashBalance) || 0);
    const bankAfter = entry.bankAfter !== undefined ? Number(entry.bankAfter) : ((Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0));

    const logEntry = {
      id,
      date: dateStr,
      time: timeStr,
      actor,
      module: entry.module || 'النظام والإعدادات',
      actionType: entry.actionType || 'add',
      title: entry.title || 'إجراء في النظام',
      details: entry.details || '',
      beforeValue: entry.beforeValue !== undefined ? entry.beforeValue : '',
      afterValue: entry.afterValue !== undefined ? entry.afterValue : '',
      amountIn: Number(entry.amountIn) || 0,
      amountOut: Number(entry.amountOut) || 0,
      pocket: entry.pocket || (Number(entry.amountIn || entry.amountOut) > 0 ? 'الدرج' : 'بدون أثر نقدي'),
      cashAfter,
      bankAfter
    };

    this.data.activityLogs.unshift(logEntry);

    // الحفاظ على أحدث 3000 حركة
    if (this.data.activityLogs.length > 3000) {
      this.data.activityLogs = this.data.activityLogs.slice(0, 3000);
    }

    if (window.ERP && typeof window.ERP.renderActivityLog === 'function' && window.ERP.currentTab === 'activity-log') {
      window.ERP.renderActivityLog();
    }

    return logEntry;
  },

  save() {
    try {
      this.recalculateAllAccounting();
      const dataStr = JSON.stringify(this.data);
      localStorage.setItem(getTenantStorageKey(), dataStr);

      // نسخ ومزامنة سحابية فورية عند كل عملية (Cloud Sync on every mutation)
      this.syncToCloud(dataStr);
      this.pushToServer();
    } catch (e) {
      console.error('خطأ أثناء حفظ البيانات:', e);
      if (window.ERP && window.ERP.showUndoToast) {
        window.ERP.showUndoToast('⚠️ تحذير: تعذر الحفظ في الذاكرة المحلية للمتصفح');
      }
    }
  },

  syncToCloud(dataStr) {
    // 1. أخذ لقطة سحابية محلية مؤرخة فورية
    try {
      const today = new Date().toISOString().slice(0, 10);
      const tenant = getActiveTenantId();
      localStorage.setItem(`ARZAQ_CLOUD_BACKUP_${tenant}_LATEST`, dataStr);
      localStorage.setItem(`ARZAQ_CLOUD_BACKUP_${tenant}_` + today, dataStr);
    } catch (e) {}

    // 2. إرسال النسخة السحابية لنقطة الـ Cloud Webhook / API إذا تم إعدادها
    const webhookUrl = this.data?.settings?.cloudBackupWebhook;
    if (webhookUrl && typeof fetch === 'function') {
      try {
        fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': getActiveTenantId() },
          body: dataStr,
          mode: 'no-cors'
        }).catch(() => {});
      } catch (e) {}
    }
  },

  async login(storeCode, pin) {
    const safeCode = (storeCode || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    if (!safeCode || !pin) throw new Error('يرجى إدخال كود المتجر ورمز المرور.');
    const response = await fetch('/api/tenants/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ storeCode: safeCode, pin: String(pin) })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok || !result.token) {
      throw new Error(result.message || result.error || 'تعذر تسجيل الدخول.');
    }
    setActiveTenantId(result.storeCode);
    try { localStorage.setItem(TENANT_SESSION_PREFIX + result.storeCode, result.token); }
    catch (e) { throw new Error('تعذر حفظ جلسة الدخول على هذا الجهاز.'); }
    this.syncWithServer();
    return result;
  },

  logout(storeCode) {
    const code = storeCode || getActiveTenantId();
    try { localStorage.removeItem(TENANT_SESSION_PREFIX + code); } catch (e) {}
    return true;
  },

  syncWithServer() {
    if (typeof fetch !== 'function') return;
    const tenantId = getActiveTenantId();
    const sessionToken = getTenantSessionToken(tenantId);
    if (!sessionToken) {
      window.dispatchEvent(new CustomEvent('arzaq-tenant-auth-required', {
        detail: { error: 'AUTH_REQUIRED', message: 'يرجى تسجيل الدخول إلى المتجر لمزامنة البيانات.' }
      }));
      return;
    }
    fetch('/api/data', {
      headers: {
        'X-Tenant-Id': tenantId,
        'Authorization': 'Bearer ' + sessionToken
      },
      cache: 'no-store'
    })
      .then(res => {
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            res.json().then(errData => {
              window.dispatchEvent(new CustomEvent('arzaq-tenant-auth-required', { detail: errData }));
            }).catch(() => {});
          }
          return null;
        }
        const etag = res.headers.get('ETag');
        if (etag) {
          try { localStorage.setItem('ARZAQ_SERVER_ETAG_' + tenantId, etag); } catch (e) {}
        }
        return res.json();
      })
      .then(serverData => {
        if (serverData && serverData.settings && serverData.exists !== false) {
          // Preserve the current local snapshot before replacing it with the server copy.
          try {
            const localRaw = localStorage.getItem(getTenantStorageKey());
            if (localRaw && localRaw !== JSON.stringify(serverData)) {
              const backupKey = 'ARZAQ_PRE_SYNC_BACKUP_' + tenantId + '_' + Date.now();
              localStorage.setItem(backupKey, localRaw);
              window.dispatchEvent(new CustomEvent('arzaq-local-backup-created', { detail: { tenantId, backupKey } }));
            }
          } catch (e) {}
          this.data = serverData;
          this.recalculateAllAccounting();
          try {
            localStorage.setItem(getTenantStorageKey(), JSON.stringify(this.data));
          } catch (e) {}
          if (window.ERP && typeof window.ERP.renderCurrentView === 'function') {
            window.ERP.renderCurrentView();
          }
          if (window.ERP && typeof window.ERP.updateHeaderSummary === 'function') {
            window.ERP.updateHeaderSummary();
          }
          window.dispatchEvent(new CustomEvent('arzaq-tenant-synced', { detail: { tenantId } }));
        } else if (this.data) {
          this.pushToServer();
        }
      })
      .catch(() => {});
  },

  pushToServer() {
    if (typeof fetch !== 'function' || !this.data) return;
    if (this._pushTimeout) clearTimeout(this._pushTimeout);
    this._pushTimeout = setTimeout(() => {
      try {
        const tenantId = getActiveTenantId();
        const sessionToken = getTenantSessionToken(tenantId);
        if (!sessionToken) {
          window.dispatchEvent(new CustomEvent('arzaq-tenant-auth-required', {
            detail: { error: 'AUTH_REQUIRED', message: 'لم يتم حفظ البيانات على السيرفر لعدم وجود جلسة دخول.' }
          }));
          return;
        }
        fetch('/api/data', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-Id': tenantId,
            'Authorization': 'Bearer ' + sessionToken,
            'If-Match': localStorage.getItem('ARZAQ_SERVER_ETAG_' + tenantId) || ''
          },
          cache: 'no-store',
          body: JSON.stringify(this.data)
        }).then(async response => {
          if (response.status === 401 || response.status === 403) {
            const errData = await response.json().catch(() => ({}));
            window.dispatchEvent(new CustomEvent('arzaq-tenant-auth-required', { detail: errData }));
            return;
          }
          if (response.status === 409 || response.status === 428) {
            const errData = await response.json().catch(() => ({}));
            window.dispatchEvent(new CustomEvent('arzaq-sync-conflict', {
              detail: Object.assign({ status: response.status }, errData)
            }));
            return;
          }
          if (response.ok) {
            const etag = response.headers.get('ETag');
            if (etag) {
              try { localStorage.setItem('ARZAQ_SERVER_ETAG_' + tenantId, etag); } catch (e) {}
            }
          }
        }).catch(() => {});
      } catch (e) {}
    }, 400);
  },

  zeroReset(options = {}) {
    // 1. تصدير نسخة احتياطية تلقائياً قبل التصفير لحماية بيانات المستخدم
    if (options.downloadBackup !== false) {
      try {
        this.exportBackup();
      } catch (e) {
        console.warn('Backup before zero reset failed or skipped:', e);
      }
    }

    // 2. تفريغ وتصفير 100% من جميع السجلات والبيانات بلا استثناء
    this.data.orders = [];
    this.data.sales = [];
    this.data.salesReturns = [];
    this.data.purchases = [];
    this.data.purchaseReturns = [];
    this.data.supplierPayments = [];
    this.data.expenses = [];
    this.data.salaries = [];
    this.data.employees = [];           // مسح الموظفين والعمال وسلفهم بالكامل
    this.data.clients = [];             // مسح العملاء بالكامل
    this.data.suppliers = [];           // مسح الموردين بالكامل
    this.data.inventory = [];           // مسح أصناف المخزن ومستلزمات التشغيل بالكامل
    this.data.treasuryTransfers = [];   // مسح تحويلات الخزائن بالكامل
    this.data.partnerWithdrawals = [];  // مسح مسحوبات الشركاء بالكامل

    if (options.clearQuickServices) {
      this.data.quickServices = [];
    }

    // 3. تصفير الخزائن الـ 6 ورصيد أول المدة لـ (0 ج.م) تماماً
    this.data.treasury = {
      openingCashBalance: 0,
      openingBalances: {
        cashBalance: 0,
        vodafoneCash: 0,
        instaPay: 0,
        inPocket: 0,
        atHome: 0,
        otherPlace: 0
      },
      cashBalance: 0,
      vodafoneCash: 0,
      instaPay: 0,
      inPocket: 0,
      atHome: 0,
      otherPlace: 0,
      bankBalance: 0
    };

    // 4. تثبيت أعلام الترقية لمنع استعادة أي بيانات هجرة تلقائية تجريبية عند الإقلاع
    this.data._manolizaIndividualMigrated = true;
    this.data._auditFixV34 = true;
    this.data._zeroResetApplied = true;

    // 5. تصفير مكدس التراجع بالكامل
    if (this.undoStack) this.undoStack = [];

    // 6. تفريغ سجل الحركات الشامل بالكامل
    this.data.activityLogs = [];

    // 7. حفظ قاعدة البيانات المصفّرة في الذاكرة المحلية
    this.recalculateAllAccounting();
    const dataStr = JSON.stringify(this.data);
    localStorage.setItem(getTenantStorageKey(), dataStr);

    try {
      localStorage.removeItem('EL_ARZAQ_BELLAH_ERP_SIMPLIFIED_V4');
      localStorage.removeItem('EL_ARZAQ_BELLAH_ERP_DATA');
      localStorage.removeItem('company_erp_db_v1');
      localStorage.removeItem('EL_ARZAQ_CLOUD_BACKUP_LATEST');
    } catch (e) {}

    return true;
  },

  resetToDefault() {
    if (window.ERP && window.ERP.showSmartConfirm) {
      window.ERP.showSmartConfirm({
        title: 'استعادة البيانات الافتراضية',
        message: 'هل أنت متأكد من استعادة بيانات محل الأرزاق بالله الافتراضية؟ سيتم مسح أي تعديلات غير محفوظة.',
        icon: 'fa-rotate-left',
        variant: 'danger',
        confirmText: 'نعم، استعادة الافتراضي',
        onConfirm: () => {
          this.data = JSON.parse(JSON.stringify(defaultSeedData));
          this.save();
          window.location.reload();
        }
      });
    }
  },

  exportBackup() {
    const jsonStr = JSON.stringify(this.data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `نسخة_محل_الأرزاق_بالله_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  importBackup(file, callback) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        if (imported && imported.settings) {
          this.data = imported;
          this.save();
          if (callback) callback(true);
        } else {
          if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('⚠️ ملف النسخة الاحتياطية غير صالح');
          if (callback) callback(false);
        }
      } catch (err) {
        if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('⚠️ حدث خطأ أثناء قراءة الملف: ' + err.message);
        if (callback) callback(false);
      }
    };
    reader.readAsText(file);
  },

  // فحص بضاعة المخزون وتحديد الرواقد (التي لم تُبع أو مرت عليها فترة طويلة بدون حركة)
  getStagnantItems(daysThreshold = 30) {
    const inventory = this.data.inventory || [];
    const sales = this.data.sales || [];
    const now = new Date();

    return inventory.filter(item => {
      // فقط الأصناف التي لديها رصيد متوفر
      if ((Number(item.stock) || 0) <= 0) return false;

      // البحث عن مبيعات هذا الصنف
      const itemSales = sales.filter(s => s.itemName === item.name || s.itemId === item.id);
      if (itemSales.length === 0) {
        // لم يتم بيع أي قطعة منه على الإطلاق = راكد
        return true;
      }

      // حساب تاريخ آخر بيع
      const latestSale = itemSales.reduce((latest, s) => {
        const d = new Date(s.date);
        return d > latest ? d : latest;
      }, new Date(0));

      const diffDays = Math.floor((now - latestSale) / (1000 * 60 * 60 * 24));
      return diffDays >= daysThreshold;
    });
  },

  // ملخص الدرج والأرباح والمخزون
  getFinancialSummary() {
    this.recalculateAllAccounting();
    const cash = Number(this.data.treasury.cashBalance) || 0;
    const bank = Number(this.data.treasury.bankBalance) || 0;

    // 1. دخل المكوة والتصليح (المحصل الفعلي الدقيق)
    let totalServicesCollected = 0;
    this.data.orders.forEach(o => {
      const paid = (o.paidAmount !== undefined) ? Number(o.paidAmount) : ((o.status === 'تم التسليم للعميل ✅') ? (Number(o.totalCost) || 0) : (Number(o.deposit) || 0));
      totalServicesCollected += paid;
    });

    // 2. دخل مبيعات الملابس الجاهزة (صافي بعد الخصم وبعد طرح المرتجعات)
    const salesReturns = this.data.salesReturns || [];
    let totalSales = 0;
    (this.data.sales || []).forEach(s => {
      let saleNet = Number(s.total) || 0;
      if (!s.returnedQty || Number(s.returnedQty) === 0) {
        const retRefund = salesReturns
          .filter(sr => sr.saleId === s.id)
          .reduce((sum, sr) => sum + (Number(sr.refundAmount) || 0), 0);
        saleNet = Math.max(0, saleNet - retRefund);
      }
      totalSales += saleNet;
    });
    const totalIncome = totalServicesCollected + totalSales;

    // 3. المشتريات
    const totalPurchases = this.data.purchases.reduce((sum, p) => sum + (Number(p.total) || 0), 0);

    // 4. إحصائيات المخزون وتكلفة البضاعة المباعة (COGS) بعد استبعاد المرتجعات بدقة
    const inventory = this.data.inventory || [];
    let totalCogs = 0;
    (this.data.sales || []).forEach(s => {
      const sReturns = salesReturns.filter(sr => sr.saleId === s.id);
      if (s.items && Array.isArray(s.items) && s.items.length > 0) {
        s.items.forEach(it => {
          let itemCost = Number(it.costPrice);
          if (!itemCost) {
            const invIt = inventory.find(i => i.id === it.inventoryItemId || i.name === it.name);
            itemCost = invIt && invIt.costPrice ? Number(invIt.costPrice) : 0;
          }
          const itName = it.name || it.itemName;
          const retQtyFromList = sReturns
            .filter(sr => (sr.inventoryItemId && sr.inventoryItemId === it.inventoryItemId) || sr.itemName === itName)
            .reduce((sum, sr) => sum + (Number(sr.qty) || 0), 0);
          const totalRetQty = Math.max(Number(it.returnedQty) || 0, retQtyFromList);
          const netQty = Math.max(0, (Number(it.qty) || 1) - totalRetQty);
          totalCogs += itemCost * netQty;
        });
      } else {
        const invIt = inventory.find(i => i.name === s.itemName || i.id === s.inventoryItemId);
        let itemCost = invIt && invIt.costPrice ? Number(invIt.costPrice) : (Number(s.costPrice) || 0);
        const retQtyFromList = sReturns.reduce((sum, sr) => sum + (Number(sr.qty) || 0), 0);
        const totalRetQty = Math.max(Number(s.returnedQty) || 0, retQtyFromList);
        const netQty = Math.max(0, (Number(s.qty) || 1) - totalRetQty);
        totalCogs += itemCost * netQty;
      }
    });

    // 5. المصاريف: تفصيل مصاريف المحل والمصاريف المنزلية
    let shopExpenses = 0;
    let homeExpenses = 0;
    (this.data.expenses || []).forEach(e => {
      const amt = Number(e.amount) || 0;
      if (e.type === 'home') {
        homeExpenses += amt;
      } else {
        shopExpenses += amt;
      }
    });
    const totalExpenses = shopExpenses + homeExpenses;

    // 6. أجور ومرتبات ويوميات العمال (الأجور فقط؛ استبعاد السلف وتسديد السلف لأن السلفة أصل مسترد وليست مصروفاً)
    let totalSalaries = 0;
    (this.data.salaries || []).forEach(w => {
      const type = String(w.type || '').trim();
      if (type.includes('سلفة') || type.includes('سلف')) {
        return; // لا تجمع السلف ولا تسديد السلف
      }
      totalSalaries += Number(w.amount) || 0;
    });
    totalSalaries = Math.max(0, totalSalaries);

    // مجمل الربح التجاري للمبيعات والخدمات (Gross Profit)
    const grossProfit = totalIncome - totalCogs;

    // مصاريف التشغيل الفعلية للمحل (المصاريف + المرتبات)
    const operatingExpenses = shopExpenses + totalSalaries;

    // صافي ربح النشاط التجاري الحقيقي المحاسبي (Accrual Operating Profit)
    const operatingProfit = grossProfit - operatingExpenses;

    // صافي الفائض بعد مسحوبات ومصاريف البيت
    const netProfit = operatingProfit - homeExpenses;

    // التدفق النقدي الشامل للدرج والخزينة (Cash Flow Basis)
    const operatingOutflow = totalPurchases + shopExpenses + totalSalaries;
    const totalOutflow = operatingOutflow + homeExpenses;
    const netCashFlow = totalIncome - totalOutflow;

    // كاش وردية اليوم (Today's Shift Cash Movement)
    const todayStr = new Date().toISOString().slice(0, 10);
    let todaySalesCash = 0;
    let todayOrdersCash = 0;
    let todayExpensesCash = 0;

    (this.data.sales || []).forEach(s => {
      if (s.date && s.date.startsWith(todayStr)) {
        if (s.payMethod === 'الدرج' || s.payMethod === 'كاش' || s.payMethod === 'نقدي' || !s.payMethod) {
          todaySalesCash += Number(s.paidAmount !== undefined ? s.paidAmount : s.total) || 0;
        } else if (s.payMethod === 'نقدي وتحويل') {
          todaySalesCash += Number(s.cashPaid || s.cashAmount) || 0;
        }
      }
    });

    (this.data.orders || []).forEach(o => {
      const oDate = o.dateReceived || o.date;
      if (oDate && oDate.startsWith(todayStr)) {
        const depPocket = o.depositPayPocket || o.payMethod || 'الدرج';
        if (depPocket === 'نقدي وتحويل') {
          todayOrdersCash += Number(o.depositCash || o.cashPaid) || 0;
        } else if (depPocket === 'الدرج' || depPocket === 'كاش' || depPocket === 'نقدي' || !depPocket) {
          todayOrdersCash += Number(o.deposit !== undefined ? o.deposit : o.paidAmount) || 0;
        }
      }
      if (o.status === 'تم التسليم للعميل ✅') {
        const delDate = o.dateDelivered || (o.dateReceived && o.dateReceived.startsWith(todayStr) ? o.dateReceived : '');
        if (delDate && delDate.startsWith(todayStr)) {
          const delPocket = o.deliveryPayMethod || 'الدرج';
          if (delPocket === 'نقدي وتحويل') {
            todayOrdersCash += Number(o.deliveryCashPaid) || 0;
          } else if (delPocket === 'الدرج' || delPocket === 'كاش' || delPocket === 'نقدي' || !delPocket) {
            const collected = Number(o.collectedOnDelivery !== undefined ? o.collectedOnDelivery : (Number(o.totalCost || 0) - Number(o.deposit || 0))) || 0;
            todayOrdersCash += collected;
          }
        }
      }
    });

    (this.data.expenses || []).forEach(e => {
      if (e.date && e.date.startsWith(todayStr)) {
        const source = e.paySource || e.source || e.paymentSource || 'الدرج';
        if (source === 'نقدي وتحويل') {
          todayExpensesCash += Number(e.cashPaid) || 0;
        } else if (source.includes('الدرج') || source.includes('كاش') || source === 'shop') {
          todayExpensesCash += Number(e.amount) || 0;
        }
      }
    });
    (this.data.salaries || []).forEach(w => {
      if (w.date && w.date.startsWith(todayStr)) {
        const type = String(w.type || '');
        const source = w.paySource || w.source || 'الدرج';
        const isRepay = type.includes('تسديد');
        if (source === 'نقدي وتحويل') {
          const c = Number(w.cashPaid) || 0;
          if (isRepay) todayExpensesCash -= c;
          else todayExpensesCash += c;
        } else if (source.includes('الدرج') || source.includes('كاش')) {
          const a = Number(w.amount) || 0;
          if (isRepay) todayExpensesCash -= a;
          else todayExpensesCash += a;
        }
      }
    });

    const todayCashIn = todaySalesCash + todayOrdersCash;
    const todayShiftNetCash = todayCashIn - todayExpensesCash;

    // ديون العملاء الشاملة: المتبقي من طلبات المكواة غير المسلمة + المتبقي من مبيعات الملابس الآجلة
    const pendingOrdersDebt = this.data.orders
      .filter(o => o.status !== 'تم التسليم للعميل ✅')
      .reduce((sum, o) => sum + (Number(o.remaining !== undefined ? o.remaining : (Number(o.totalCost || 0) - Number(o.deposit || o.paidAmount || 0))) || 0), 0);
    const pendingSalesDebt = (this.data.sales || [])
      .reduce((sum, s) => {
        const rem = Number(s.remaining !== undefined ? s.remaining : (s.payMethod === 'آجل' ? (Number(s.total || 0) - Number(s.paidAmount || 0)) : 0)) || 0;
        return sum + Math.max(0, rem);
      }, 0);
    const pendingClientDebt = pendingOrdersDebt + pendingSalesDebt;

    // عدد القطع الجاهزة على الشماعة للاستلام
    const readyHangersCount = this.data.orders.filter(o => o.status === 'جاهز على الشماعة للاستلام ✨').length;

    // عدد القطع التي تحت الشغل بالمكوة أو التصليح
    const inProcessCount = this.data.orders.filter(o => o.status !== 'جاهز على الشماعة للاستلام ✨' && o.status !== 'تم التسليم للعميل ✅').length;

    // إحصائيات المخزون والبضاعة
    const totalStockCost = inventory.reduce((sum, item) => sum + ((Number(item.costPrice) || 0) * (Number(item.stock) || 0)), 0);
    const totalStockSellValue = inventory
      .filter(item => item.category === 'ملابس جاهزة')
      .reduce((sum, item) => sum + ((Number(item.sellPrice) || 0) * (Number(item.stock) || 0)), 0);
    const lowStockCount = inventory.filter(item => (Number(item.stock) || 0) <= (Number(item.minStock) || 0)).length;

    // الرواقد
    const stagnantItems = this.getStagnantItems(30);
    const stagnantCount = stagnantItems.length;
    const stagnantValue = stagnantItems.reduce((sum, it) => sum + ((Number(it.costPrice) || 0) * (Number(it.stock) || 0)), 0);

    // تفصيل خزائن وجيوب النقدية
    const vCash = Number(this.data.treasury.vodafoneCash) || 0;
    const iPay = (this.data.treasury.instaPay !== undefined && this.data.treasury.instaPay !== null)
      ? (Number(this.data.treasury.instaPay) || 0)
      : (this.data.treasury.bankBalance !== undefined ? Math.max(0, (Number(this.data.treasury.bankBalance) || 0) - vCash) : 0);
    const calculatedBank = vCash + iPay;
    this.data.treasury.bankBalance = calculatedBank;
    const inPocket = Number(this.data.treasury.inPocket) || 0;
    const atHome = Number(this.data.treasury.atHome) || 0;
    const otherPlace = Number(this.data.treasury.otherPlace) || 0;
    const totalLiquid = cash + vCash + iPay + inPocket + atHome + otherPlace;

    // سلف العمال القائمة (جمع أرصدة السلف الحالية الفعلية للعمال)
    let workerLoans = (this.data.employees || []).reduce((sum, emp) => sum + (Number(emp.currentLoan) || 0), 0);
    if (!workerLoans || workerLoans === 0) {
      let loansGiven = 0;
      let loansRepaid = 0;
      (this.data.salaries || []).forEach(w => {
        const type = String(w.type || '');
        const amt = Number(w.amount) || 0;
        if (type.includes('تسديد')) loansRepaid += amt;
        else if (type.includes('سلفة')) loansGiven += amt;
      });
      workerLoans = Math.max(0, loansGiven - loansRepaid);
    }

    return {
      cashBalance: cash,
      vodafoneCash: vCash,
      instaPay: iPay,
      inPocket: inPocket,
      atHome: atHome,
      otherPlace: otherPlace,
      bankBalance: calculatedBank,
      totalTreasury: cash + calculatedBank,
      totalLiquid: totalLiquid,
      workerLoans: workerLoans,
      totalIncome,
      totalServicesCollected,
      totalSales,
      totalPurchases,
      totalCogs,
      grossProfit,
      totalExpenses,
      shopExpenses,
      homeExpenses,
      totalSalaries,
      operatingExpenses,
      operatingOutflow,
      operatingProfit,
      totalOutflow,
      netProfit,
      netCashFlow,
      todaySalesCash,
      todayOrdersCash,
      todayExpensesCash,
      todayCashIn,
      todayShiftNetCash,
      pendingClientDebt,
      readyHangersCount,
      inProcessCount,
      totalStockCost,
      totalStockSellValue,
      lowStockCount,
      stagnantCount,
      stagnantValue,
      totalInventoryItems: inventory.length
    };
  },

  // ==============================================================
  // سجل وعمليات التراجع (UNDO ENGINE)
  // ==============================================================
  undoStack: [],

  pushUndo(action) {
    if (!action || !action.undoFn) return;
    this.undoStack.push(action);
    if (this.undoStack.length > 30) this.undoStack.shift();
    if (window.ERP && window.ERP.showUndoToast) {
      window.ERP.showUndoToast(action.description || 'تم إجراء تعديل');
    }
  },

  canUndo() {
    return this.undoStack.length > 0;
  },

  undo() {
    if (this.undoStack.length === 0) {
      if (window.ERP && window.ERP.showUndoToast) {
        window.ERP.showUndoToast('لا توجد عمليات سابقة للتراجع عنها حالياً');
      }
      return false;
    }

    const action = this.undoStack.pop();
    try {
      action.undoFn();
      this.logActivity({
        module: 'النظام والإعدادات',
        actionType: 'undo',
        title: 'تراجع عن حركة ↩️',
        details: action.description || 'تراجع عن حركة سابقة'
      });
      this.save();
      if (window.ERP) {
        if (window.ERP.updateHeaderSummary) window.ERP.updateHeaderSummary();
        if (window.ERP.renderCurrentView) window.ERP.renderCurrentView();
        if (window.ERP.playBeep) window.ERP.playBeep('undo');
        if (window.ERP.showUndoToast) window.ERP.showUndoToast(`تم التراجع بنجاح ↩️: ${action.description || ''}`);
      }
      return action;
    } catch (err) {
      console.error('خطأ أثناء تنفيذ التراجع:', err);
      if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('⚠️ تعذر التراجع: ' + err.message);
      return false;
    }
  }
};

window.DB.init();
