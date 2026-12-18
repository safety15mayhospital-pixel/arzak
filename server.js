const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec, execSync } = require('child_process');

const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;

// ================================================================
// 🔒 نظام الحماية من النسخ وقفل العتاد (HARDWARE COPY PROTECTION)
// ================================================================
function getMachineFingerprint() {
  let raw = '';
  try {
    const out = execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid', { encoding: 'utf8', timeout: 2000 });
    const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    if (match && match[1]) raw += match[1].trim();
  } catch(e) {}

  try {
    const out = execSync('powershell -Command "(Get-CimInstance Win32_ComputerSystemProduct).UUID"', { encoding: 'utf8', timeout: 3000 });
    if (out && out.trim()) raw += '_' + out.trim();
  } catch(e) {}

  if (!raw) {
    try {
      const cpus = os.cpus();
      if (cpus && cpus.length > 0) raw += '_' + cpus[0].model;
      const ifaces = os.networkInterfaces();
      for (const name in ifaces) {
        for (const net of ifaces[name]) {
          if (net.mac && net.mac !== '00:00:00:00:00:00') {
            raw += '_' + net.mac;
            break;
          }
        }
      }
    } catch(e) {}
  }

  if (!raw) raw = os.hostname() + '_' + os.platform() + '_' + os.arch();

  const hash = crypto.createHash('sha256').update(raw).digest('hex').toUpperCase();
  return `ARZAQ-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}`;
}

// Legacy verifier is retained only so already-issued LIC- keys keep working.
// New licenses use a server-only secret and the versioned LIC2- format.
const LEGACY_LICENSE_SALT = 'ARZAQ_BELLAH_PROTECTION_KEY_SALT_2026_MASTER_SECRET';

function generateLegacyLicenseKey(machineId) {
  if (!machineId) return '';
  const hash = crypto.createHmac('sha256', LEGACY_LICENSE_SALT).update(machineId.trim().toUpperCase()).digest('hex').toUpperCase();
  return `LIC-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}`;
}

function generateLicenseKey(machineId) {
  const signingSecret = process.env.ARZAQ_LICENSE_SIGNING_SECRET || '';
  if (!machineId || signingSecret.length < 32) return '';
  const hash = crypto.createHmac('sha256', signingSecret).update(machineId.trim().toUpperCase()).digest('hex').toUpperCase();
  const groups = hash.match(/.{1,8}/g) || [];
  return 'LIC2-' + groups.join('-');
}

function verifyLicense(machineId, licenseKey) {
  if (!licenseKey || typeof licenseKey !== 'string') return false;
  const supplied = licenseKey.trim().toUpperCase();
  if (supplied.startsWith('LIC2-')) {
    const expected = generateLicenseKey(machineId);
    return !!expected && supplied === expected;
  }
  // Backward compatibility for licenses already issued before this update.
  return supplied === generateLegacyLicenseKey(machineId);
}

const LICENSE_FILE = path.join(ROOT_DIR, 'data', 'license.json');
const currentMachineId = getMachineFingerprint();

function getLicenseStatus() {
  if (!fs.existsSync(LICENSE_FILE)) {
    return {
      isLicensed: false,
      machineId: currentMachineId,
      storedMachineId: 'جهاز جديد غير مفعل (مطلوب التفعيل الإلزامي 🔒)',
      licenseKey: '',
      status: 'UNLICENSED'
    };
  }

  try {
    const raw = fs.readFileSync(LICENSE_FILE, 'utf8');
    const data = JSON.parse(raw);
    const isValid = (data.machineId === currentMachineId) && verifyLicense(currentMachineId, data.licenseKey);
    return {
      isLicensed: isValid,
      machineId: currentMachineId,
      storedMachineId: data.machineId,
      licenseKey: data.licenseKey,
      licensedTo: data.licensedTo || 'محل الأرزاق بالله',
      licensedAt: data.licensedAt,
      status: isValid ? 'ACTIVE' : 'MACHINE_MISMATCH'
    };
  } catch(e) {
    return { isLicensed: false, machineId: currentMachineId, error: e.message };
  }
}

// تشغيل الفحص المبدئي عند بدء السيرفر
const initialLicenseCheck = getLicenseStatus();

// ================================================================
// 🏢 نظام المتاجر السحابية المتعددة وقواعد البيانات المعزولة (MULTI-TENANCY)
// ================================================================
const TENANTS_DIR = path.join(ROOT_DIR, 'data', 'tenants');
const TENANTS_REG_FILE = path.join(ROOT_DIR, 'data', 'tenants_registry.json');

function ensureTenantsDir() {
  if (!fs.existsSync(TENANTS_DIR)) {
    fs.mkdirSync(TENANTS_DIR, { recursive: true });
  }
}

function getTenantsRegistry() {
  ensureTenantsDir();
  if (!fs.existsSync(TENANTS_REG_FILE)) {
    const initial = {
      tenants: [
        {
          id: 'main',
          storeCode: 'main',
          storeName: 'محل الأرزاق بالله (المتجر الرئيسي)',
          ownerName: 'الإدارة العامة',
          phone: '',
          pin: '',
          createdAt: new Date().toISOString(),
          status: 'ACTIVE',
          plan: 'master',
          notes: 'المتجر الأساسي للمالك الأصلي'
        }
      ]
    };
    try {
      fs.writeFileSync(TENANTS_REG_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    } catch (e) {
      return initial;
    }
  }
  try {
    return JSON.parse(fs.readFileSync(TENANTS_REG_FILE, 'utf8'));
  } catch (e) {
    return { tenants: [] };
  }
}

function saveTenantsRegistry(data) {
  ensureTenantsDir();
  fs.writeFileSync(TENANTS_REG_FILE, JSON.stringify(data, null, 2), 'utf8');
}

const TENANT_PIN_SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 };

function hashTenantPin(pin) {
  const value = String(pin || '');
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(value, salt, TENANT_PIN_SCRYPT.keyLength, {
    N: TENANT_PIN_SCRYPT.N,
    r: TENANT_PIN_SCRYPT.r,
    p: TENANT_PIN_SCRYPT.p,
    maxmem: 64 * 1024 * 1024
  });
  return [
    'scrypt',
    TENANT_PIN_SCRYPT.N,
    TENANT_PIN_SCRYPT.r,
    TENANT_PIN_SCRYPT.p,
    salt.toString('base64url'),
    derived.toString('base64url')
  ].join('$');
}

function verifyTenantPin(pin, encodedHash) {
  if (typeof encodedHash !== 'string') return false;
  const parts = encodedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (N !== TENANT_PIN_SCRYPT.N || r !== TENANT_PIN_SCRYPT.r || p !== TENANT_PIN_SCRYPT.p) return false;
  try {
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (salt.length !== 16 || expected.length !== TENANT_PIN_SCRYPT.keyLength) return false;
    const actual = crypto.scryptSync(String(pin || ''), salt, expected.length, {
      N, r, p, maxmem: 64 * 1024 * 1024
    });
    return crypto.timingSafeEqual(expected, actual);
  } catch (e) {
    return false;
  }
}

// Remove PIN-like settings from data exchanged with browsers and stored by the sync API.
// This is a copy-only operation; it never edits an existing database file during reads.
const SENSITIVE_PIN_KEYS = new Set([
  'pin', 'adminpin', 'partnerpin', 'salariespin', 'newyearpin', 'resetzeropin'
]);

function stripSensitivePinFields(value) {
  if (Array.isArray(value)) return value.map(stripSensitivePinFields);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, child] of Object.entries(value)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (SENSITIVE_PIN_KEYS.has(normalized)) continue;
    clean[key] = stripSensitivePinFields(child);
  }
  return clean;
}

function sanitizeStoreCode(code) {
  if (!code || typeof code !== 'string') return '';
  return code.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
}

function getTenantDbPath(storeCode) {
  const safe = sanitizeStoreCode(storeCode);
  if (safe === 'main' || safe === 'default') {
    return path.join(ROOT_DIR, 'data', 'arzaq-db.json');
  }
  ensureTenantsDir();
  return path.join(TENANTS_DIR, `${safe}.json`);
}

const SERVER_BACKUP_RETENTION = 30;

function createTenantDatabaseBackup(databasePath, storeCode) {
  if (!fs.existsSync(databasePath)) return null;
  const safeCode = sanitizeStoreCode(storeCode) || 'main';
  const backupDir = path.join(ROOT_DIR, 'data', 'backups', safeCode);
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, timestamp + '-' + process.pid + '.json');
  const tempPath = backupPath + '.tmp';
  const currentContents = fs.readFileSync(databasePath);
  try {
    fs.writeFileSync(tempPath, currentContents, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tempPath, backupPath);
  } catch (error) {
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch (_) {}
    throw error;
  }
  const backups = fs.readdirSync(backupDir).filter(name => name.endsWith('.json')).sort().reverse();
  for (const oldName of backups.slice(SERVER_BACKUP_RETENTION)) {
    try { fs.unlinkSync(path.join(backupDir, oldName)); } catch (_) {}
  }
  return backupPath;
}

function getSeedDataForTenant(tenant) {
  const storeName = tenant.storeName || 'مؤسسة التجارة والخدمات';
  const ownerName = tenant.ownerName || 'الإدارة';
  const phone = tenant.phone || '';

  return {
    version: 2,
    settings: {
      companyName: storeName,
      companySubtitle: 'إدارة المبيعات • الخدمات • المصاريف • العملاء والموردين',
      phone: phone,
      address: '',
      currency: 'ج.م',
      commercialRegister: '',
      taxCard: '',
      vatNumber: '',
      vatRate: 0,
      enableVat: false,
      invoiceFooter: 'شكراً لتعاملكم معنا ونسعد دائماً بخدمتكم 🙏',
      trackingBaseUrl: '',
      partnerName: 'الشريك',
      partnerPhone: '',
      partnerSharePercent: 50,
      quotationTerms: '1. الاستلام بأصل الإيصال أو رقم التليفون المسجل.\n2. نضمن أعلى درجات العناية بالخدمة والجودة.'
    },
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
    quickServices: [
      { id: 'QS-01', name: 'خدمة سريعة 1', category: 'خدمات', price: 20, icon: '⚡' },
      { id: 'QS-02', name: 'خدمة سريعة 2', category: 'خدمات', price: 35, icon: '✂️' },
      { id: 'QS-03', name: 'خدمة ممتازة', category: 'خدمات', price: 50, icon: '⭐' }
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
    garmentSuggestions: [
      { id: 'GS-01', text: 'صنف 1', icon: '📦' },
      { id: 'GS-02', text: 'صنف 2', icon: '👕' }
    ],
    noteSuggestions: [
      { id: 'NS-01', text: 'مستعجل اليوم ⚡', short: '⚡ مستعجل', color: 'rose' },
      { id: 'NS-02', text: 'عادي', short: 'عادي', color: 'slate' }
    ],
    shopExpensePresets: [
      'كهرباء وغاز ومرافق',
      'إيجار المكان',
      'مستلزمات تشغيل ونثريات',
      'صيانة دورية',
      'ضيافة وشاي'
    ],
    homeExpensePresets: [
      'مسحوبات شخصية',
      'مصاريف عائلية'
    ]
  };
}

const TENANT_LOGIN_LIMIT = 12;
const TENANT_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const tenantLoginAttempts = new Map();

function isTenantLoginRateLimited(req) {
  const ip = String(req.socket.remoteAddress || 'unknown');
  const now = Date.now();
  let entry = tenantLoginAttempts.get(ip);
  if (!entry || now - entry.windowStartedAt >= TENANT_LOGIN_WINDOW_MS) {
    entry = { count: 0, windowStartedAt: now };
  }
  entry.count += 1;
  tenantLoginAttempts.set(ip, entry);
  if (tenantLoginAttempts.size > 5000) {
    for (const [key, value] of tenantLoginAttempts) {
      if (now - value.windowStartedAt >= TENANT_LOGIN_WINDOW_MS) tenantLoginAttempts.delete(key);
    }
  }
  return entry.count > TENANT_LOGIN_LIMIT;
}

const TENANT_SESSION_TTL_SECONDS = 12 * 60 * 60;

function verifyServerSecret(suppliedValue, envName) {
  const configured = process.env[envName] || '';
  const supplied = typeof suppliedValue === 'string' ? suppliedValue : '';
  const expectedBuffer = Buffer.from(configured);
  const suppliedBuffer = Buffer.from(supplied);
  return configured.length >= 32 &&
    expectedBuffer.length === suppliedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
}

function getTenantSessionSecret() {
  return process.env.ARZAQ_SESSION_SECRET || '';
}

function signTenantSession(storeCode) {
  const secret = getTenantSessionSecret();
  if (!secret || secret.length < 32) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: storeCode,
    iat: now,
    exp: now + TENANT_SESSION_TTL_SECONDS
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return payload + '.' + signature;
}

function verifyTenantSession(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer ([A-Za-z0-9_.-]+)$/);
  if (!match) return null;
  const parts = match[1].split('.');
  if (parts.length !== 2) return null;
  const secret = getTenantSessionSecret();
  if (!secret || secret.length < 32) return null;
  const expected = crypto.createHmac('sha256', secret).update(parts[0]).digest();
  let supplied;
  try { supplied = Buffer.from(parts[1], 'base64url'); } catch (e) { return null; }
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !Number.isFinite(payload.exp) || payload.exp <= now || payload.iat > now + 60) return null;
    return { storeCode: sanitizeStoreCode(payload.sub), expiresAt: payload.exp };
  } catch (e) {
    return null;
  }
}

function resolveTenant(req) {
  const session = verifyTenantSession(req);
  if (!session || !session.storeCode) {
    return { error: 'AUTH_REQUIRED', message: 'انتهت جلسة الدخول أو لم يتم تسجيل الدخول. يرجى تسجيل الدخول مرة أخرى.' };
  }

  const requestedCode = sanitizeStoreCode(req.headers['x-tenant-id'] || req.headers['x-store-code'] || session.storeCode);
  if (!requestedCode || requestedCode !== session.storeCode) {
    return { error: 'TENANT_SESSION_MISMATCH', message: 'جلسة الدخول لا تخص هذا المتجر.' };
  }

  const reg = getTenantsRegistry();
  const tenant = reg.tenants.find(t => t.storeCode === session.storeCode);
  if (!tenant) {
    return { error: 'TENANT_NOT_FOUND', message: 'المتجر المرتبط بجلسة الدخول غير موجود.' };
  }
  if (tenant.status === 'SUSPENDED') {
    return { error: 'ACCOUNT_SUSPENDED', message: 'هذا المتجر موقوف مؤقتاً. يرجى التواصل مع إدارة النظام.' };
  }
  return tenant;
}

// MIME Types
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject'
};

// Get local IPv4 address
function getLocalIp() {
  const ifaces = os.networkInterfaces();
  for (const name in ifaces) {
    for (const net of ifaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

const localIp = getLocalIp();

const server = http.createServer((req, res) => {
  // Parse clean URL path
  let reqUrl = req.url.split('?')[0];

  // Health check endpoint for Cloud / Railway / Docker

  // Legacy global storage endpoint is intentionally disabled.
  // It exposed a shared JSON database without tenant authentication.
  if (reqUrl === '/api/erp-state') {
    res.writeHead(410, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    return res.end(JSON.stringify({
      ok: false,
      error: 'LEGACY_ENDPOINT_DISABLED',
      message: 'تم إيقاف مسار التخزين القديم لحماية بيانات المتاجر. استخدم واجهة المزامنة المعتمدة بعد تسجيل الدخول.'
    }));
  }

  if (reqUrl === '/api/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    return res.end(JSON.stringify({ ok: true, status: 'healthy', timestamp: new Date().toISOString() }));
  }

  // 🔒 License Status & Hardware Protection Endpoints
  if (reqUrl === '/api/license') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    const lic = getLicenseStatus();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: true, ...lic }));
  }

  if (reqUrl === '/api/license/activate') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const { licenseKey, adminSecret, licensedTo } = JSON.parse(body || '{}');
        if (!verifyServerSecret(adminSecret, 'ARZAQ_ADMIN_SECRET')) {
          res.writeHead(process.env.ARZAQ_ADMIN_SECRET ? 401 : 503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify({
            ok: false,
            error: process.env.ARZAQ_ADMIN_SECRET ? 'UNAUTHORIZED' : 'ADMIN_SECRET_NOT_CONFIGURED',
            message: 'يلزم إعداد سر الإدارة على السيرفر وإرساله بشكل آمن.'
          }));
        }
        if (!verifyLicense(currentMachineId, licenseKey)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'مفتاح الترخيص غير مطابق لهذا الجهاز!' }));
        }

        const newLic = {
          machineId: currentMachineId,
          licenseKey: licenseKey.trim().toUpperCase(),
          licensedTo: licensedTo || 'محل الأرزاق بالله (جهاز معتمد)',
          licensedAt: new Date().toISOString(),
          status: 'ACTIVE'
        };
        const dir = path.dirname(LICENSE_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(LICENSE_FILE, JSON.stringify(newLic, null, 2), 'utf8');

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: true, message: 'تم تفعيل وترخيص الجهاز بنجاح 🔒', license: newLic }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  if (reqUrl === '/api/license/generate') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const { targetMachineId, adminSecret } = JSON.parse(body || '{}');
        const configuredSecret = process.env.ARZAQ_LICENSE_ADMIN_SECRET || '';
        const suppliedSecret = typeof adminSecret === 'string' ? adminSecret : '';
        const expected = Buffer.from(configuredSecret);
        const supplied = Buffer.from(suppliedSecret);
        const secretIsValid = expected.length > 0 &&
          expected.length === supplied.length &&
          crypto.timingSafeEqual(expected, supplied);
        if (!secretIsValid) {
          res.writeHead(configuredSecret ? 401 : 503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify({
            ok: false,
            error: configuredSecret ? 'UNAUTHORIZED' : 'LICENSE_ADMIN_SECRET_NOT_CONFIGURED',
            message: configuredSecret
              ? 'بيانات اعتماد الإدارة غير صحيحة.'
              : 'يجب ضبط ARZAQ_LICENSE_ADMIN_SECRET في بيئة السيرفر قبل توليد التراخيص.'
          }));
        }
        if (!targetMachineId) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'يرجى إدخال كود الجهاز المطلوب ترخيصه!' }));
        }
        const key = generateLicenseKey(targetMachineId);
        if (!key) {
          res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify({
            ok: false,
            error: 'LICENSE_SIGNING_SECRET_NOT_CONFIGURED',
            message: 'يجب ضبط ARZAQ_LICENSE_SIGNING_SECRET على السيرفر قبل إصدار تراخيص جديدة.'
          }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: true, targetMachineId: targetMachineId.trim().toUpperCase(), licenseKey: key }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  // ================================================================
  // 🏢 MULTI-TENANT CLOUD API ENDPOINTS
  // ================================================================
  if (reqUrl === '/api/tenants/info') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Tenant-Id, x-store-code');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    const tenant = resolveTenant(req);
    if (tenant.error) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: false, error: tenant.error, message: tenant.message }));
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({
      ok: true,
      storeCode: tenant.storeCode,
      storeName: tenant.storeName,
      ownerName: tenant.ownerName,
      status: tenant.status
    }));
  }

  if (reqUrl === '/api/tenants/login') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    if (isTenantLoginRateLimited(req)) {
      res.writeHead(429, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': String(Math.ceil(TENANT_LOGIN_WINDOW_MS / 1000))
      });
      return res.end(JSON.stringify({
        ok: false,
        error: 'LOGIN_RATE_LIMITED',
        message: 'محاولات تسجيل الدخول كثيرة. انتظر قليلاً ثم حاول مرة أخرى.'
      }));
    }

    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 16 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const { storeCode, pin } = JSON.parse(body || '{}');
        const safe = sanitizeStoreCode(storeCode);
        const reg = getTenantsRegistry();
        const tenant = reg.tenants.find(t => t.storeCode === safe || t.id === safe);

        if (!tenant) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'كود المتجر غير مسجل! يرجى التأكد من الكود.' }));
        }

        if (tenant.status === 'SUSPENDED') {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'هذا المتجر موقوف مؤقتاً من قبل الإدارة.' }));
        }

        const suppliedPin = String(pin || '').trim();
        const isMainStore = tenant.storeCode === 'main';
        const hasStoredHash = typeof tenant.pinHash === 'string' && tenant.pinHash.length > 0;
        const hasLegacyPin = !hasStoredHash && typeof tenant.pin === 'string' && tenant.pin.length > 0;
        const configuredMainPin = isMainStore ? (process.env.ARZAQ_MAIN_STORE_PIN || '') : '';
        if ((isMainStore && !configuredMainPin) || (!isMainStore && !hasStoredHash && !hasLegacyPin)) {
          res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify({
            ok: false,
            error: 'TENANT_PIN_NOT_CONFIGURED',
            message: tenant.storeCode === 'main'
              ? 'يجب ضبط ARZAQ_MAIN_STORE_PIN في إعدادات السيرفر قبل تسجيل الدخول للمتجر الرئيسي.'
              : 'لا يوجد رمز دخول مضبوط لهذا المتجر. تواصل مع الإدارة.'
          }));
        }
        const pinMatches = isMainStore
          ? (() => {
              const expectedPin = Buffer.from(configuredMainPin);
              const actualPin = Buffer.from(suppliedPin);
              return expectedPin.length === actualPin.length &&
                crypto.timingSafeEqual(expectedPin, actualPin);
            })()
          : (hasStoredHash
              ? verifyTenantPin(suppliedPin, tenant.pinHash)
              : (() => {
                  const expectedPin = Buffer.from(tenant.pin);
                  const actualPin = Buffer.from(suppliedPin);
                  return expectedPin.length === actualPin.length &&
                    crypto.timingSafeEqual(expectedPin, actualPin);
                })());
        if (!pinMatches) {
          res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify({ ok: false, error: 'رمز المرور PIN غير صحيح لهذا المتجر!' }));
        }

        // Upgrade legacy plaintext PINs only after a successful login.
        // The user's existing PIN remains unchanged.
        if (!isMainStore && hasLegacyPin) {
          tenant.pinHash = hashTenantPin(suppliedPin);
          delete tenant.pin;
          saveTenantsRegistry(reg);
        }

        const sessionToken = signTenantSession(tenant.storeCode);
        if (!sessionToken) {
          res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify({
            ok: false,
            error: 'SESSION_SECRET_NOT_CONFIGURED',
            message: 'يجب ضبط ARZAQ_SESSION_SECRET بطول 32 حرفاً على الأقل في إعدادات السيرفر.'
          }));
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({
          ok: true,
          token: sessionToken,
          tokenType: 'Bearer',
          expiresIn: TENANT_SESSION_TTL_SECONDS,
          storeCode: tenant.storeCode,
          storeName: tenant.storeName,
          ownerName: tenant.ownerName,
          status: tenant.status
        }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  if (reqUrl === '/api/tenants/register') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Secret');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    // Public tenant creation would allow arbitrary account and disk-usage creation.
    // Require the server-side admin secret before accepting any registration payload.
    const registrationAdminSecret = req.headers['x-admin-secret'] || '';
    if (!verifyServerSecret(registrationAdminSecret, 'ARZAQ_ADMIN_SECRET')) {
      res.writeHead(process.env.ARZAQ_ADMIN_SECRET ? 401 : 503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      return res.end(JSON.stringify({
        ok: false,
        error: process.env.ARZAQ_ADMIN_SECRET ? 'ADMIN_UNAUTHORIZED' : 'ADMIN_SECRET_NOT_CONFIGURED',
        message: 'إنشاء متجر جديد متاح للإدارة فقط.'
      }));
    }

    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body, 'utf8') > 16 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const { storeName, ownerName, phone, storeCode, pin } = JSON.parse(body || '{}');
        if (!storeName || !ownerName || !storeCode || !pin) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'جميع الحقول مطلوبة (اسم المتجر، اسم المالك، كود المتجر، رقم PIN)!' }));
        }

        const safe = sanitizeStoreCode(storeCode);
        if (safe.length < 3) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'كود المتجر يجب أن يكون 3 أحرف أو أرقام إنجليزية على الأقل!' }));
        }

        const reg = getTenantsRegistry();
        if (reg.tenants.some(t => t.storeCode === safe)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'كود المتجر هذا محجوز مسبقاً! يرجى اختيار كود آخر.' }));
        }

        const newTenant = {
          id: 'tenant_' + Date.now().toString(36),
          storeCode: safe,
          storeName: storeName.trim(),
          ownerName: ownerName.trim(),
          phone: (phone || '').trim(),
          pinHash: hashTenantPin(String(pin).trim()),
          createdAt: new Date().toISOString(),
          status: 'ACTIVE',
          plan: 'standard',
          notes: 'تسجيل سحابي جديد'
        };

        // تجهيز قاعدة البيانات النظيفة المستقلة فوراً
        const dbPath = getTenantDbPath(safe);
        const seedData = getSeedDataForTenant(newTenant);
        const dir = path.dirname(dbPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(dbPath, JSON.stringify(seedData, null, 2), 'utf8');

        // تسجيل في سجل المتاجر
        reg.tenants.push(newTenant);
        saveTenantsRegistry(reg);

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({
          ok: true,
          message: 'تم تجهيز وإنشاء متجرك السحابي المستقل بنجاح! 🚀',
          tenant: {
            storeCode: newTenant.storeCode,
            storeName: newTenant.storeName,
            ownerName: newTenant.ownerName
          }
        }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  if (reqUrl === '/api/tenants/list') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Secret');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    const adminSecret = req.headers['x-admin-secret'] || '';
    if (!verifyServerSecret(adminSecret, 'ARZAQ_ADMIN_SECRET')) {
      res.writeHead(process.env.ARZAQ_ADMIN_SECRET ? 401 : 503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      return res.end(JSON.stringify({ ok: false, error: 'ADMIN_UNAUTHORIZED_OR_NOT_CONFIGURED' }));
    }

    const reg = getTenantsRegistry();
    const listWithStats = reg.tenants.map(t => {
      const dbPath = getTenantDbPath(t.storeCode);
      let sizeKb = 0;
      let lastModified = null;
      let ordersCount = 0;
      let salesCount = 0;
      if (fs.existsSync(dbPath)) {
        try {
          const stats = fs.statSync(dbPath);
          sizeKb = Math.round(stats.size / 1024);
          lastModified = stats.mtime;
          const raw = fs.readFileSync(dbPath, 'utf8');
          const parsed = JSON.parse(raw);
          ordersCount = (parsed.orders || []).length;
          salesCount = (parsed.sales || []).length;
        } catch(e) {}
      }
      const { pin, pinHash, ...publicTenant } = t;
      return {
        ...publicTenant,
        sizeKb,
        lastModified,
        ordersCount,
        salesCount
      };
    });

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: true, tenants: listWithStats }));
  }

  if (reqUrl === '/api/tenants/toggle-status') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const { storeCode, adminSecret } = JSON.parse(body || '{}');
        if (!verifyServerSecret(adminSecret, 'ARZAQ_ADMIN_SECRET')) {
          res.writeHead(process.env.ARZAQ_ADMIN_SECRET ? 401 : 503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify({ ok: false, error: 'ADMIN_UNAUTHORIZED_OR_NOT_CONFIGURED' }));
        }
        const reg = getTenantsRegistry();
        const t = reg.tenants.find(x => x.storeCode === storeCode);
        if (!t) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'المتجر غير موجود' }));
        }
        if (t.storeCode === 'main') {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'لا يمكن إيقاف المتجر الرئيسي للمالك!' }));
        }
        t.status = t.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
        saveTenantsRegistry(reg);

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: true, storeCode: t.storeCode, newStatus: t.status }));
      } catch(e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  // Central Database Persistence & Scoped Multi-Tenant Sync Endpoint
  if (reqUrl === '/api/data') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Tenant-Id, x-store-code, If-Match');
    res.setHeader('Access-Control-Expose-Headers', 'ETag, X-Tenant-Id');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const lic = getLicenseStatus();
    if (!lic.isLicensed) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        ok: false,
        error: 'UNLICENSED_MACHINE',
        message: 'نسخة غير مصرح بها! يلزم تفعيل ترخيص السيرفر.'
      }));
    }

    const tenant = resolveTenant(req);
    if (tenant.error) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: tenant.error, message: tenant.message }));
    }

    const tenantDbPath = getTenantDbPath(tenant.storeCode);
    const calculateEtag = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
    const sendJson = (status, payload, extraHeaders = {}) => {
      res.writeHead(status, Object.assign({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Tenant-Id': tenant.storeCode
      }, extraHeaders));
      return res.end(JSON.stringify(payload));
    };

    if (req.method === 'GET') {
      try {
        if (!fs.existsSync(tenantDbPath)) {
          const initialData = getSeedDataForTenant(tenant);
          const initialText = JSON.stringify(initialData, null, 2);
          const dir = path.dirname(tenantDbPath);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          const tempPath = tenantDbPath + '.init-' + process.pid + '-' + Date.now();
          fs.writeFileSync(tempPath, initialText, { encoding: 'utf8', flag: 'wx' });
          try { fs.renameSync(tempPath, tenantDbPath); }
          catch (e) {
            try { fs.unlinkSync(tempPath); } catch (_) {}
            if (!fs.existsSync(tenantDbPath)) throw e;
          }
        }
        const raw = fs.readFileSync(tenantDbPath, 'utf8');
        const parsed = JSON.parse(raw);
        const safeSnapshot = Buffer.from(JSON.stringify(stripSensitivePinFields(parsed), null, 2), 'utf8');
        const etag = '"' + calculateEtag(safeSnapshot) + '"';
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Tenant-Id': tenant.storeCode,
          'ETag': etag
        });
        return res.end(safeSnapshot);
      } catch (e) {
        return sendJson(500, { ok: false, error: 'DATABASE_READ_FAILED', message: 'تعذر قراءة قاعدة بيانات المتجر.' });
      }
    }

    if (req.method === 'POST') {
      let body = '';
      let tooLarge = false;
      req.on('data', chunk => {
        body += chunk;
        if (Buffer.byteLength(body, 'utf8') > 25 * 1024 * 1024) {
          tooLarge = true;
          req.destroy();
        }
      });
      req.on('end', () => {
        if (tooLarge) return sendJson(413, { ok: false, error: 'PAYLOAD_TOO_LARGE' });
        try {
          const ifMatch = String(req.headers['if-match'] || '').trim();
          if (!ifMatch) {
            return sendJson(428, {
              ok: false,
              error: 'PRECONDITION_REQUIRED',
              message: 'يلزم قراءة أحدث نسخة قبل الحفظ لتجنب الكتابة فوق تغييرات جهاز آخر.'
            });
          }
          if (!fs.existsSync(tenantDbPath)) {
            return sendJson(409, {
              ok: false,
              error: 'SYNC_CONFLICT',
              message: 'قاعدة البيانات تغيرت. اسحب أحدث نسخة ثم أعد المحاولة.'
            });
          }
          const currentRaw = fs.readFileSync(tenantDbPath, 'utf8');
          const currentParsed = JSON.parse(currentRaw);
          const currentSafeSnapshot = Buffer.from(JSON.stringify(stripSensitivePinFields(currentParsed), null, 2), 'utf8');
          const currentEtag = '"' + calculateEtag(currentSafeSnapshot) + '"';
          if (ifMatch !== currentEtag) {
            return sendJson(409, {
              ok: false,
              error: 'SYNC_CONFLICT',
              message: 'تم تعديل بيانات المتجر من جهاز آخر. لم يتم حفظ نسختك حتى لا تضيع التغييرات.',
              currentEtag
            }, { 'ETag': currentEtag });
          }

          const parsed = JSON.parse(body);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.inventory)) {
            return sendJson(400, { ok: false, error: 'INVALID_DATABASE_PAYLOAD' });
          }
          const safeParsed = stripSensitivePinFields(parsed);
          const dataDir = path.dirname(tenantDbPath);
          if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
          const output = JSON.stringify(safeParsed, null, 2);
          try {
            createTenantDatabaseBackup(tenantDbPath, tenant.storeCode);
          } catch (backupError) {
            return sendJson(503, {
              ok: false,
              error: 'DATABASE_BACKUP_FAILED',
              message: 'تعذر إنشاء نسخة احتياطية آمنة؛ لم يتم تعديل قاعدة البيانات.'
            });
          }
          const tempPath = tenantDbPath + '.tmp-' + process.pid + '-' + Date.now();
          fs.writeFileSync(tempPath, output, { encoding: 'utf8', flag: 'wx' });
          try { fs.renameSync(tempPath, tenantDbPath); }
          catch (writeError) {
            try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch (_) {}
            throw writeError;
          }
          const newEtag = '"' + calculateEtag(Buffer.from(output, 'utf8')) + '"';
          return sendJson(200, {
            ok: true,
            storeCode: tenant.storeCode,
            savedAt: new Date().toISOString()
          }, { 'ETag': newEtag });
        } catch (e) {
          return sendJson(400, { ok: false, error: 'INVALID_DATABASE_PAYLOAD', message: e.message });
        }
      });
      return;
    }

    return sendJson(405, { ok: false, error: 'METHOD_NOT_ALLOWED' }, { 'Allow': 'GET, POST, OPTIONS' });
  }

  if (reqUrl === '/' || reqUrl === '') {
    reqUrl = '/index.html';
  }

  let decodedRequestPath;
  try {
    decodedRequestPath = decodeURIComponent(String(reqUrl).split('?')[0]).split(String.fromCharCode(92)).join('/');
  } catch (decodeError) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('400 Bad Request');
  }

  const normalizedRequestPath = path.posix.normalize('/' + decodedRequestPath.split('/').filter(Boolean).join('/'));
  // Never serve tenant databases, registry files, licenses, or server-side backups as static assets.
  if (normalizedRequestPath === '/data' || normalizedRequestPath.startsWith('/data/')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('403 Forbidden');
  }

  const filePath = path.resolve(ROOT_DIR, '.' + normalizedRequestPath);
  const relativeFilePath = path.relative(ROOT_DIR, filePath);

  // Security: Prevent traversal outside the application directory.
  if (relativeFilePath === '..' || relativeFilePath.startsWith('..' + path.sep) || path.isAbsolute(relativeFilePath)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('403 Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      // Fallback to index.html for SPA routes if needed
      const indexPath = path.join(ROOT_DIR, 'index.html');
      fs.readFile(indexPath, (err2, content) => {
        if (err2) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('404 Not Found');
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // Add CORS headers so webhooks and local devices can communicate
    res.writeHead(200, {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    });

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('================================================================');
  console.log('  🚀 برنامج محل الأرزاق بالله (ERP & Cloud Tracking)');
  console.log('================================================================');
  console.log(`  🖥️  الرابط على هذا الجهاز (الكمبيوتر):`);
  console.log(`      http://localhost:${PORT}`);
  console.log(`\n  📱 رابط الهواتف والتتبع على شبكة الواي فاي (لجميع أجهزة المحل):`);
  console.log(`      http://${localIp}:${PORT}`);
  console.log('----------------------------------------------------------------');
  console.log(`  🔒 حماية النسخ وبصمة العتاد (Hardware Copy Protection):`);
  console.log(`      كود الجهاز (Machine ID): ${currentMachineId}`);
  console.log(`      حالة الترخيص: ${initialLicenseCheck.isLicensed ? '✅ مرخص ومقفل على هذا الجهاز فقط' : '❌ غير مرخص لهذا الجهاز (مقفول)'}`);
  console.log('================================================================');
  console.log('  اضغط Ctrl+C لإيقاف السيرفر.\n');

  // Open default browser on Windows only if not in production container
  if (process.env.NODE_ENV !== 'production' && !process.env.RAILWAY_ENVIRONMENT) {
    const openCmd = process.platform === 'win32' ? `start http://localhost:${PORT}` : `xdg-open http://localhost:${PORT}`;
    exec(openCmd, () => {});
  }
});
