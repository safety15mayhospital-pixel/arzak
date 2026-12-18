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

  process.stdout.write('ARZAK offline restore checks passed.\n');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
