#!/usr/bin/env node
/**
 * pwa-inject.js
 * Run after `expo export -p web` to inject PWA support into dist/.
 * Usage: node scripts/pwa-inject.js
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Colors } = require('../src/theme/planColors.js');

const DIST = path.join(__dirname, '..', 'dist');
const SRC = path.join(__dirname, '..', 'pwa');

// ─── 1. Copy PWA static files into dist/ ────────────────────────────────────
const filesToCopy = ['manifest.json', 'sw.js', 'icon-192.png', 'icon-512.png', 'maskable-192.png', 'maskable-512.png'];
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

// ─── 1b. Inject built JS chunks + self-hosted fonts into dist/sw.js ───────
const distSwPath = path.join(DIST, 'sw.js');
if (fs.existsSync(distSwPath)) {
  const extraAssets = [];
  const entryHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  let buildHash = '0';
  const jsDir = path.join(DIST, '_expo', 'static', 'js', 'web');
  if (fs.existsSync(jsDir)) {
    for (const f of fs.readdirSync(jsDir)) {
      if (f.endsWith('.js')) {
        const m = f.match(/AppEntry-([a-f0-9]{8})/);
        if (m) buildHash = m[1];
        // Dynamic imports (including optional image codecs) are cached on request.
        if (f.startsWith('xlsx-') || !entryHtml.includes('/_expo/static/js/web/' + f)) continue;
        if (fs.statSync(path.join(jsDir, f)).size === 0) continue;
        extraAssets.push(`/_expo/static/js/web/${f}`);
      }
    }
  }
  if (fs.existsSync(path.join(DIST, 'favicon.ico'))) extraAssets.push('/favicon.ico');
  const artDir = path.join(DIST, 'assets', 'assets');
  if (fs.existsSync(artDir)) {
    for (const f of fs.readdirSync(artDir)) {
      if (/^acrelogic-mark[.][a-f0-9]+[.]png$/.test(f)) extraAssets.push(`/assets/assets/${f}`);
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
    const swHash = crypto.createHash('sha256').update(swCode).digest('hex').slice(0, 6);
    const cacheVersion = `acrelogic-v7-${buildHash}-${swHash}`;
    swCode = swCode.replace(
      "const CACHE_NAME = 'acrelogic-v7';",
      `const CACHE_NAME = '${cacheVersion}';`
    );
    const fullShell = [
      '/', '/manifest.json', '/icon-192.png', '/icon-512.png', '/maskable-192.png', '/maskable-512.png',
      ...extraAssets.sort(),
    ];
    swCode = swCode.replace(
      /const SHELL_ASSETS = \[[^\]]*\];/,
      `const SHELL_ASSETS = ${JSON.stringify(fullShell)};`
    );
    fs.writeFileSync(distSwPath, swCode, 'utf8');
    console.log(`✓ Injected ${extraAssets.length} precached app assets into dist/sw.js (cache: ${cacheVersion})`);
  }
}

// ─── 2. Inject PWA tags into dist/index.html ────────────────────────────────
const indexPath = path.join(DIST, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

const PWA_HEAD = `
    <!-- PWA / Install -->
    <link rel="manifest" href="/manifest.json" />
    <meta name="theme-color" content="${Colors.canvas}" />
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
      [data-printscroll], [data-printscroll] * {
        color: black !important; background-color: white !important;
        border-color: currentColor !important;
      }
      /* Let the entire agenda flow through navigation and scroll containers. */
      #root div:has([data-printscroll]), [data-printscroll] {
        position: static !important; transform: none !important; flex: none !important;
        overflow: visible !important; height: auto !important; max-height: none !important;
      }
      [data-printscroll] div { transform: none !important; }
      [data-printheading], [data-printscroll] div:has(> [data-printheading]) {
        position: static !important; break-after: avoid;
      }
      [data-printscroll] [data-printrow] { break-inside: avoid; }
      .scrollContent, [data-printscroll] { overflow: visible !important; height: auto !important; max-height: none !important; }
    </style>

    <!-- AcreLogic Web Baseline -->
    <style>
      html, body {
        background-color: ${Colors.canvas};
        color-scheme: dark;
        overscroll-behavior-y: contain;
        -webkit-tap-highlight-color: transparent;
      }
      button, [role="button"], a { touch-action: manipulation; }
      @media (pointer: coarse) {
        input, textarea, select { font-size: 16px !important; }
      }
      .mapboxgl-ctrl-scale, .mapboxgl-ctrl-attrib, .mapboxgl-ctrl-attrib a {
        color: ${Colors.hudInk} !important;
        background-color: ${Colors.hudSurface} !important;
        border-color: ${Colors.hudBorder} !important;
      }
      .mapboxgl-ctrl-group button { min-width: 48px !important; min-height: 48px !important; }
      .mapboxgl-ctrl-group button .mapboxgl-ctrl-icon { background-size: 20px 20px; }
      :focus-visible {
        outline: 2px solid ${Colors.focus} !important;
        outline-offset: 2px;
        box-shadow: 0 0 0 2px ${Colors.surface};
      }
      input:focus, input:focus-visible, textarea:focus, textarea:focus-visible {
        outline: none !important;
      }
      input:focus-visible, textarea:focus-visible {
        box-shadow: 0 0 0 2px ${Colors.focus} !important;
      }
      @supports selector(div:has(> input)) {
        div[data-input-frame]:focus-within:has(> input:focus-visible),
        div[data-input-frame]:focus-within:has(> textarea:focus-visible) {
          box-shadow: 0 0 0 2px ${Colors.focus} !important;
        }
        div[data-input-frame] > :is(input, textarea):focus,
        div[data-input-frame] > :is(input, textarea):focus-visible {
          box-shadow: none !important;
        }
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
