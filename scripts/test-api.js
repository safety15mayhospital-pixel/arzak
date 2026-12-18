const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const sourceServer = path.resolve(__dirname, '..', 'server.js');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arzak-api-test-'));
const dataDir = path.join(tempRoot, 'data');
fs.mkdirSync(dataDir, { recursive: true });
fs.copyFileSync(sourceServer, path.join(tempRoot, 'server.js'));

const secrets = {
  ARZAQ_SESSION_SECRET: 'test-session-secret-0123456789abcdef',
  ARZAQ_LICENSE_ADMIN_SECRET: 'test-license-admin-secret-0123456789',
  ARZAQ_LICENSE_SIGNING_SECRET: 'test-license-signing-secret-0123456789',
  ARZAQ_ADMIN_SECRET: 'test-admin-secret-0123456789',
  ARZAQ_MAIN_STORE_PIN: '246810'
};

let child;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function startServer(port) {
  child = spawn(process.execPath, [path.join(tempRoot, 'server.js')], {
    cwd: tempRoot,
    env: { ...process.env, ...secrets, PORT: String(port), NODE_ENV: 'production' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });
  child._testStderr = () => stderr;
}

async function stopServer() {
  if (!child || child.exitCode !== null) return;
  const current = child;
  current.kill('SIGTERM');
  await Promise.race([
    new Promise(resolve => current.once('exit', resolve)),
    new Promise(resolve => setTimeout(resolve, 3000))
  ]);
  if (current.exitCode === null) current.kill('SIGKILL');
  child = null;
}

async function waitForHealth(baseUrl) {
  let lastError;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(baseUrl + '/api/health');
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not become healthy: ' + String(lastError));
}

async function run() {
  const port = await getFreePort();
  const baseUrl = 'http://127.0.0.1:' + port;

  try {
    // First boot only obtains this isolated test process's machine fingerprint.
    startServer(port);
    await waitForHealth(baseUrl);
    const licenseResponse = await fetch(baseUrl + '/api/license');
    assert.equal(licenseResponse.status, 200);
    const licenseInfo = await licenseResponse.json();
    assert.ok(licenseInfo.machineId);
    await stopServer();

    const digest = crypto.createHmac('sha256', secrets.ARZAQ_LICENSE_SIGNING_SECRET)
      .update(licenseInfo.machineId.trim().toUpperCase())
      .digest('hex').toUpperCase();
    const licenseKey = 'LIC2-' + (digest.match(/.{1,8}/g) || []).join('-');
    fs.writeFileSync(path.join(dataDir, 'license.json'), JSON.stringify({
      machineId: licenseInfo.machineId,
      licenseKey,
      licensedTo: 'Isolated automated test',
      licensedAt: new Date().toISOString(),
      status: 'ACTIVE'
    }, null, 2));

    startServer(port);
    await waitForHealth(baseUrl);

    const legacyResponse = await fetch(baseUrl + '/api/erp-state');
    assert.equal(legacyResponse.status, 410);

    const unauthenticated = await fetch(baseUrl + '/api/data');
    assert.equal(unauthenticated.status, 401);

    const loginResponse = await fetch(baseUrl + '/api/tenants/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeCode: 'main', pin: secrets.ARZAQ_MAIN_STORE_PIN })
    });
    assert.equal(loginResponse.status, 200);
    const login = await loginResponse.json();
    assert.ok(login.token);

    const headers = {
      Authorization: 'Bearer ' + login.token,
      'X-Tenant-Id': 'main'
    };
    const initialResponse = await fetch(baseUrl + '/api/data', { headers });
    assert.equal(initialResponse.status, 200);
    const initialEtag = initialResponse.headers.get('ETag');
    assert.ok(initialEtag);
    const initialData = await initialResponse.json();

    const publicDatabase = await fetch(baseUrl + '/data/arzaq-db.json');
    assert.equal(publicDatabase.status, 403);
    const publicRegistry = await fetch(baseUrl + '/data/tenants_registry.json');
    assert.equal(publicRegistry.status, 403);
    const encodedDataPath = await fetch(baseUrl + '/%64ata/arzaq-db.json');
    assert.equal(encodedDataPath.status, 403);


    const noRevision = await fetch(baseUrl + '/api/data', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(initialData)
    });
    assert.equal(noRevision.status, 428);

    const payload = {
      ...initialData,
      inventory: [{ id: 'automated-test-item', name: 'Test item', stock: 1 }],
      settings: {
        ...(initialData.settings || {}),
        adminPin: 'should-not-be-stored',
        nested: { partnerPin: 'also-should-not-be-stored' }
      }
    };
    const saved = await fetch(baseUrl + '/api/data', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': initialEtag },
      body: JSON.stringify(payload)
    });
    assert.equal(saved.status, 200);
    const newEtag = saved.headers.get('ETag');
    assert.ok(newEtag);
    const backupDir = path.join(dataDir, 'backups', 'main');
    const backupFiles = fs.readdirSync(backupDir).filter(name => name.endsWith('.json'));
    assert.equal(backupFiles.length, 1);
    const previousSnapshot = JSON.parse(fs.readFileSync(path.join(backupDir, backupFiles[0]), 'utf8'));
    assert.deepEqual(previousSnapshot.inventory, initialData.inventory);
    const publicBackup = await fetch(baseUrl + '/data/backups/main/' + backupFiles[0]);
    assert.equal(publicBackup.status, 403);

    const staleWrite = await fetch(baseUrl + '/api/data', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': initialEtag },
      body: JSON.stringify(payload)
    });
    assert.equal(staleWrite.status, 409);

    const crossTenant = await fetch(baseUrl + '/api/data', {
      headers: { ...headers, 'X-Tenant-Id': 'another-store' }
    });
    assert.equal(crossTenant.status, 401);

    const latestResponse = await fetch(baseUrl + '/api/data', { headers });
    assert.equal(latestResponse.status, 200);
    const latestData = await latestResponse.json();
    assert.equal(latestData.inventory[0].id, 'automated-test-item');
    assert.equal(Object.hasOwn(latestData.settings, 'adminPin'), false);
    assert.equal(Object.hasOwn(latestData.settings.nested, 'partnerPin'), false);

    const persisted = JSON.parse(fs.readFileSync(path.join(dataDir, 'arzaq-db.json'), 'utf8'));
    assert.equal(Object.hasOwn(persisted.settings, 'adminPin'), false);
    assert.equal(Object.hasOwn(persisted.settings.nested, 'partnerPin'), false);

    process.stdout.write('ARZAK API integration checks passed.\\n');
  } finally {
    await stopServer();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

run().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
