const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const matches = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)];
let checked = 0;

for (let i = 0; i < matches.length; i += 1) {
  const source = matches[i][1].trim();
  if (!source) continue;
  try {
    // Parse only; do not execute browser code in CI.
    new Function(source);
    checked += 1;
  } catch (error) {
    console.error('Inline script ' + (i + 1) + ' has a syntax error:');
    console.error(error && error.stack ? error.stack : error);
    process.exitCode = 1;
  }
}

if (process.exitCode) process.exit(process.exitCode);
console.log('Parsed ' + checked + ' inline scripts in index.html.');
