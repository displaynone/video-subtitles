import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcDir = path.join(root, 'src');
const assetsDir = path.join(root, 'assets');
const distDir = path.join(root, 'dist');
const jassubDistDir = path.join(root, 'node_modules', 'jassub', 'dist');

function copyIndexHtml() {
  const from = path.join(srcDir, 'index.html');
  const to = path.join(distDir, 'index.html');

  fs.mkdirSync(distDir, { recursive: true });
  fs.copyFileSync(from, to);
  console.log('[assets] copied index.html');
}

function copyJassubAssets() {
  const to = path.join(distDir, 'jassub');
  fs.mkdirSync(distDir, { recursive: true });
  fs.cpSync(jassubDistDir, to, { recursive: true, force: true });
  console.log('[assets] copied jassub dist assets');
}

function copyLogo() {
  const from = path.join(assetsDir, 'logo.svg');
  const to = path.join(distDir, 'logo.svg');

  fs.mkdirSync(distDir, { recursive: true });
  fs.copyFileSync(from, to);
  console.log('[assets] copied logo.svg');
}

copyIndexHtml();
copyJassubAssets();
copyLogo();

const full = path.join(srcDir, 'index.html');
fs.watch(full, { persistent: true }, () => {
  try {
    copyIndexHtml();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[assets] failed to copy index.html: ${message}`);
  }
});

const logoFile = path.join(assetsDir, 'logo.svg');
fs.watch(logoFile, { persistent: true }, () => {
  try {
    copyLogo();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[assets] failed to copy logo.svg: ${message}`);
  }
});

console.log('[assets] watching src/index.html');
console.log('[assets] watching assets/logo.svg');
