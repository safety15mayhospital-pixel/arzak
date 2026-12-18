'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arzak-restore-test-'));
const data = path.join(tempRoot, 'data');
const backupDir = path.join(data, 'backups', 'main');
const scriptsDir = path.join(tempRoot, 'scripts');
fs.mkdirSync(backupDir, { recursive: true });
fs.mkdirSync(scriptsDir, { recursive: true });
const scriptPath = path.join(scriptsDir, 'restore-backup.js');
fs.copyFileSync(path.join(__dirname, 'restore-backup.js'), scriptPath);

const current = { version: 2, inventory: [{ id: 'current' }], orders: [], sales: [], clients: [] };
const previous = { version: 2, inventory: [{ id: 'previous' }], orders: [], sales: [], clients: [] };
const dbPath = path.join(data, 'arzaq-db.json');
const backupName = '2026-12-18T10-00-00-000Z-123.json';
const backupPath = path.join(backupDir, backupName);
fs.writeFileSync(dbPath, JSON.stringify(current));
fs.writeFileSync(backupPath, JSON.stringify(previous));

function invoke(extra) {
  return spawnSync(process.execPath, [scriptPath, '--store=main', '--backup=' + backupName, ...extra], {
    encoding: 'utf8',
    env: { ...process.env, ARZAQ_DATA_ROOT: tempRoot }
  });
}

try {
  const dryRun = invoke([]);
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(dbPath, 'utf8')), current);
  assert.equal(fs.readdirSync(backupDir).length, 1);

  const missingConfirm = invoke(['--apply']);
  assert.notEqual(missingConfirm.status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(dbPath, 'utf8')), current);

  const applied = invoke(['--apply', '--confirm=main']);
  assert.equal(applied.status, 0, applied.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(dbPath, 'utf8')), previous);
  const files = fs.readdirSync(backupDir);
  assert.equal(files.length, 2);
  const safetyCopy = files.find(name => name.startsWith('pre-restore-'));
  assert.ok(safetyCopy);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(backupDir, safetyCopy), 'utf8')), current);

  const badCode = spawnSync(process.execPath, [scriptPath, '--store=../main', '--backup=' + backupName], {
    encoding: 'utf8', env: { ...process.env, ARZAQ_DATA_ROOT: tempRoot }
  });
  assert.notEqual(badCode.status, 0);

  // A store-specific backup folder must not be a symlink to another tenant's folder.
  const shop2Db = path.join(data, 'tenants', 'shop2.json');
  fs.mkdirSync(path.dirname(shop2Db), { recursive: true });
  fs.writeFileSync(shop2Db, JSON.stringify(current));
  fs.symlinkSync(backupDir, path.join(data, 'backups', 'shop2'), 'dir');
  const crossTenant = spawnSync(process.execPath, [scriptPath, '--store=shop2', '--backup=' + backupName], {
    encoding: 'utf8', env: { ...process.env, ARZAQ_DATA_ROOT: tempRoot }
  });
  assert.notEqual(crossTenant.status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(shop2Db, 'utf8')), current);

  // A database symlink must not be followed or used as a restore target.
  const shop3Db = path.join(data, 'tenants', 'shop3.json');
  const shop3BackupDir = path.join(data, 'backups', 'shop3');
  fs.mkdirSync(shop3BackupDir, { recursive: true });
  fs.copyFileSync(backupPath, path.join(shop3BackupDir, backupName));
  fs.symlinkSync(dbPath, shop3Db);
  const linkedDatabase = spawnSync(process.execPath, [scriptPath, '--store=shop3', '--backup=' + backupName], {
    encoding: 'utf8', env: { ...process.env, ARZAQ_DATA_ROOT: tempRoot }
  });
  assert.notEqual(linkedDatabase.status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(dbPath, 'utf8')), previous);

  process.stdout.write('ARZAK offline restore checks passed.\n');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
