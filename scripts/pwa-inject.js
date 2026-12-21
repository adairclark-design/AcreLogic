#!/usr/bin/env node
/**
 * pwa-inject.js
 * Run after `expo export -p web` to inject PWA support into dist/.
 * Usage: node scripts/pwa-inject.js
 */
const fs = require('fs');
const path = require('path');

const DIST = path.join(__dirname, '..', 'dist');
const SRC = path.join(__dirname, '..', 'pwa');

// ─── 1. Copy PWA static files into dist/ ────────────────────────────────────
const filesToCopy = ['manifest.json', 'sw.js', 'icon-192.png', 'icon-512.png'];
for (const file of filesToCopy) {
  const src = path.join(SRC, file);
  const dest = path.join(DIST, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`✓ Copied ${file}`);
  } else {
    console.warn(`⚠  Missing ${src} — skipping`);
  }
}

// ─── 1b. Inject built AppEntry JS + self-hosted fonts into dist/sw.js ───────
const distSwPath = path.join(DIST, 'sw.js');
if (fs.existsSync(distSwPath)) {
  const extraAssets = [];
  let buildHash = '0';
  const jsDir = path.join(DIST, '_expo', 'static', 'js', 'web');
  if (fs.existsSync(jsDir)) {
    for (const f of fs.readdirSync(jsDir)) {
      if (f.startsWith('AppEntry-') && f.endsWith('.js')) {
        extraAssets.push(`/_expo/static/js/web/${f}`);
        const m = f.match(/AppEntry-([a-f0-9]{8})/);
        if (m) buildHash = m[1];
      }
    }
  }
  const fontDir = path.join(DIST, 'assets', 'assets', 'fonts');
  if (fs.existsSync(fontDir)) {
    for (const f of fs.readdirSync(fontDir)) {
      if (f.endsWith('.ttf')) extraAssets.push(`/assets/assets/fonts/${f}`);
    }
  }
  if (extraAssets.length > 0) {
    let swCode = fs.readFileSync(distSwPath, 'utf8');
    swCode = swCode.replace(
      "const CACHE_NAME = 'acrelogic-v6';",
      `const CACHE_NAME = 'acrelogic-v6-${buildHash}';`
    );
    const fullShell = [
      '/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png',
      ...extraAssets.sort(),
    ];
    swCode = swCode.replace(
      /const SHELL_ASSETS = \[[^\]]*\];/,
      `const SHELL_ASSETS = ${JSON.stringify(fullShell)};`
    );
    fs.writeFileSync(distSwPath, swCode, 'utf8');
    console.log(`✓ Injected ${extraAssets.length} precached JS/font assets into dist/sw.js (cache: acrelogic-v6-${buildHash})`);
  }
}

// ─── 2. Inject PWA tags into dist/index.html ────────────────────────────────
const indexPath = path.join(DIST, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

const PWA_HEAD = `
    <!-- PWA / Install -->
    <link rel="manifest" href="/manifest.json" />
    <meta name="theme-color" content="#2D4F1E" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="AcreLogic" />
    <link rel="apple-touch-icon" href="/icon-192.png" />

    <!-- Print styles -->
    <style media="print">
      /* Hide interactive chrome when printing */
      [data-noprintid], .fab-container, button, input, textarea { display: none !important; }
      html, body, #root { overflow: visible !important; height: auto !important; max-height: none !important; }
      body { background: white !important; color: black !important; font-size: 11pt !important; }
      * { box-shadow: none !important; border-radius: 0 !important; }
      .scrollContent, [data-printscroll] { overflow: visible !important; height: auto !important; max-height: none !important; }
    </style>

    <!-- AcreLogic Web Baseline -->
    <style>
      html, body {
        background-color: #F6F3EB;
        overscroll-behavior-y: contain;
        -webkit-tap-highlight-color: transparent;
      }
      button, [role="button"], a { touch-action: manipulation; }
      @media (pointer: coarse) {
        input, textarea, select { font-size: 16px !important; }
      }
      :focus-visible { outline: 2px solid #2D4F1E; outline-offset: 2px; border-radius: 4px; }
      input:focus, input:focus-visible, textarea:focus, textarea:focus-visible {
        outline: none !important;
        box-shadow: none !important;
      }
      div:focus-within:has(> input:focus-visible), div:focus-within:has(> textarea:focus-visible) {
        box-shadow: 0 0 0 2px rgba(45,79,30,0.28);
      }
      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after {
          animation-duration: 0.01ms !important;
          transition-duration: 0.01ms !important;
          scroll-behavior: auto !important;
        }
      }
    </style>

    <!-- Service Worker -->
    <script>
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
          navigator.serviceWorker.register('/sw.js')
            .then(r => console.log('[PWA] SW registered:', r.scope))
            .catch(e => console.warn('[PWA] SW failed:', e));
        });
      }
    </script>`;

if (html.includes('<!-- PWA / Install -->')) {
  console.log('ℹ  PWA tags already present — skipping injection');
} else {
  html = html.replace('</head>', PWA_HEAD + '\n  </head>');
  fs.writeFileSync(indexPath, html, 'utf8');
  console.log('✓ PWA tags injected into index.html');
}

// ─── 3. Patch viewport meta to include viewport-fit=cover ────────────────────
// Required for env(safe-area-inset-bottom) to work on iOS Safari, so the
// sticky footer CTA is never hidden behind the home indicator / browser chrome.
if (html.includes('viewport-fit=cover')) {
  console.log('ℹ  viewport-fit=cover already present — skipping');
} else {
  html = fs.readFileSync(indexPath, 'utf8'); // re-read in case PWA tags were just written
  const viewportRx = /(<meta\s+name="viewport"\s+content="[^"]*?)"/i;
  if (viewportRx.test(html)) {
    html = html.replace(viewportRx, '$1, viewport-fit=cover"');
    fs.writeFileSync(indexPath, html, 'utf8');
    console.log('✓ viewport-fit=cover added to viewport meta');
  } else {
    console.warn('⚠  Could not find viewport meta tag — skipping viewport-fit patch');
  }
}

console.log('\n🚀 PWA inject complete!');
