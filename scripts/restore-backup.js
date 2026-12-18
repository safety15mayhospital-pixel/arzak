'use strict';

// Offline, operator-driven restore. This script never exposes backups over HTTP.
// Default mode is dry-run. A real restore requires BOTH --apply and --confirm=<storeCode>.
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(process.env.ARZAQ_DATA_ROOT || path.join(__dirname, '..'));
const DATA_DIR = path.join(ROOT_DIR, 'data');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const MAIN_DB = path.join(DATA_DIR, 'arzaq-db.json');

function fail(message) {
  process.stderr.write(message + '\n');
  process.exitCode = 1;
}

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (token === '--apply') args.apply = true;
    else if (token.startsWith('--store=')) args.store = token.slice(8);
    else if (token.startsWith('--backup=')) args.backup = token.slice(9);
    else if (token.startsWith('--confirm=')) args.confirm = token.slice(10);
    else throw new Error('Unknown argument: ' + token);
  }
  return args;
}

function safeStoreCode(value) {
  if (typeof value !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(value)) {
    throw new Error('Invalid store code. Use 1-32 lowercase letters, numbers, "_" or "-".');
  }
  return value;
}

function resolvePaths(storeCode, backupName) {
  const code = safeStoreCode(storeCode);
  if (typeof backupName !== 'string' || backupName !== path.basename(backupName) ||
      !/^(?:pre-restore-)?\d{4}-\d{2}-\d{2}T[0-9Z-]+-\d+\.json$/.test(backupName)) {
    throw new Error('Invalid backup filename. Select an exact filename from the store backup folder.');
  }
  const databasePath = code === 'main' || code === 'default'
    ? MAIN_DB
    : path.join(DATA_DIR, 'tenants', code + '.json');
  const backupDir = path.join(BACKUPS_DIR, code);
  const backupPath = path.join(backupDir, backupName);
  if (path.dirname(backupPath) !== backupDir) throw new Error('Backup path is outside the selected store.');
  return { code, databasePath, backupDir, backupPath };
}

function validateDatabase(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Backup is not a JSON database object.');
  }
  const expectedArrays = ['inventory', 'orders', 'sales', 'clients'];
  const present = expectedArrays.filter(key => Array.isArray(value[key]));
  if (present.length < 2) {
    throw new Error('Backup structure is not recognized; at least two core data lists are required.');
  }
  return value;
}

function atomicWrite(filePath, bytes) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = filePath + '.restore-' + process.pid + '-' + Date.now() + '.tmp';
  try {
    fs.writeFileSync(tempPath, bytes, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch (_) {}
    throw error;
  }
}

function run(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.store || !args.backup) {
    throw new Error('Usage: node scripts/restore-backup.js --store=main --backup=<filename> [--apply --confirm=main]');
  }
  const paths = resolvePaths(args.store, args.backup);
  if (!fs.existsSync(paths.databasePath)) throw new Error('Current database does not exist; refusing to create or replace it.');
  if (!fs.existsSync(paths.backupPath)) throw new Error('Selected backup does not exist.');
  const backupStat = fs.lstatSync(paths.backupPath);
  if (!backupStat.isFile() || backupStat.isSymbolicLink()) throw new Error('Backup must be a regular file.');
  const backupReal = fs.realpathSync(paths.backupPath);
  const backupDirReal = fs.realpathSync(paths.backupDir);
  const backupRootReal = fs.realpathSync(BACKUPS_DIR);
  const relativeBackupDir = path.relative(backupRootReal, backupDirReal);
  if (relativeBackupDir !== paths.code || path.dirname(backupReal) !== backupDirReal) {
    throw new Error('Backup resolves outside the selected store backup folder.');
  }

  const currentStat = fs.lstatSync(paths.databasePath);
  if (!currentStat.isFile() || currentStat.isSymbolicLink()) {
    throw new Error('Current database must be a regular file; refusing to follow links.');
  }

  const backupBytes = fs.readFileSync(paths.backupPath);
  if (backupBytes.length === 0 || backupBytes.length > 100 * 1024 * 1024) {
    throw new Error('Backup size is invalid (empty or larger than 100 MB).');
  }
  validateDatabase(JSON.parse(backupBytes.toString('utf8')));
  const currentBytes = fs.readFileSync(paths.databasePath);
  validateDatabase(JSON.parse(currentBytes.toString('utf8')));

  if (!args.apply) {
    process.stdout.write('DRY RUN OK: backup is readable and its database structure is recognized. No files changed.\n');
    process.stdout.write('Store: ' + paths.code + '\nBackup: ' + args.backup + '\n');
    process.stdout.write('To restore, rerun with --apply --confirm=' + paths.code + '.\n');
    return;
  }
  if (args.confirm !== paths.code) {
    throw new Error('Confirmation mismatch. --confirm must exactly match --store.');
  }

  const beforeDir = path.join(BACKUPS_DIR, paths.code);
  fs.mkdirSync(beforeDir, { recursive: true, mode: 0o700 });
  const beforeName = 'pre-restore-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid + '.json';
  const beforePath = path.join(beforeDir, beforeName);
  const beforeTemp = beforePath + '.tmp';
  fs.writeFileSync(beforeTemp, currentBytes, { flag: 'wx', mode: 0o600 });
  fs.renameSync(beforeTemp, beforePath);

  // Re-parse the exact bytes immediately before the atomic replacement.
  validateDatabase(JSON.parse(backupBytes.toString('utf8')));
  atomicWrite(paths.databasePath, backupBytes);
  process.stdout.write('RESTORE COMPLETE. Previous database preserved as: ' + beforeName + '\n');
}

if (require.main === module) {
  try { run(); } catch (error) { fail('Restore refused: ' + error.message); }
}

module.exports = { parseArgs, safeStoreCode, resolvePaths, validateDatabase, atomicWrite, run };
