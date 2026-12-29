import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcDir = path.join(root, 'src');
const assetsDir = path.join(root, 'assets');
const distDir = path.join(root, 'dist');
const jassubDistDir = path.join(root, 'node_modules', 'jassub', 'dist');

function copyIndexHtml() {
  fs.mkdirSync(distDir, { recursive: true });
  fs.copyFileSync(path.join(srcDir, 'index.html'), path.join(distDir, 'index.html'));
  console.log('[assets] copied index.html');
}

function copyJassubAssets() {
  const target = path.join(distDir, 'jassub');
  fs.mkdirSync(distDir, { recursive: true });
  fs.cpSync(jassubDistDir, target, { recursive: true, force: true });
  console.log('[assets] copied jassub dist assets');
}

function copyLogo() {
  fs.mkdirSync(distDir, { recursive: true });
  fs.copyFileSync(path.join(assetsDir, 'logo.svg'), path.join(distDir, 'logo.svg'));
  console.log('[assets] copied logo.svg');
}

copyIndexHtml();
copyJassubAssets();
copyLogo();
