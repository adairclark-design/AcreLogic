// Run against local Expo PWA exports using Playwright Core and a local Chromium executable.
// CHROME_PATH=... node scripts/release-smoke.cjs [previous-dist]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const current = path.resolve(__dirname, '../dist');
let root = process.argv[2] ? path.resolve(process.argv[2]) : current;
const mime = { '.js':'application/javascript', '.html':'text/html', '.json':'application/json',
    '.ttf':'font/ttf', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.ico':'image/x-icon' };
const server = http.createServer((req,res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/index.html') {
        res.writeHead(308, { 'Location': '/', 'Cache-Control': 'no-store' }).end();
        return;
    }
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile()) {
        res.writeHead(404).end();
        return;
    }
    res.writeHead(200, { 'Content-Type':mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store' });
    fs.createReadStream(file).pipe(res);
});

async function main() {
    for (const dir of [root,current]) assert.ok(fs.existsSync(path.join(dir,'sw.js')), 'Build the PWA first');
    const shell = fs.readFileSync(path.join(current,'sw.js'),'utf8');
    const cacheName = shell.match(/const CACHE_NAME = '([^']+)'/)[1];
    const assets = JSON.parse(shell.match(/const SHELL_ASSETS = (\[.*?\]);/)[1]);
    assert.ok(assets.every(file => !file.includes('node_modules') && fs.existsSync(path.join(current,file))));
    assert.ok(assets.some(file => file.includes('Feather.') && file.endsWith('.ttf')));
    assert.ok(assets.filter(file => file.endsWith('.ttf')).length >= 6);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port + '/';
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
    const errors = [];
    async function page(sw) {
        const p = await browser.newPage({serviceWorkers:sw, reducedMotion:'reduce', viewport:{width:1440,height:900}});
        p.on('pageerror',err => errors.push(err.message));
        p.setDefaultTimeout(12000);
        await p.route('**/*', r => r.request().url().startsWith(origin) ? r.continue() : r.abort());
        await p.goto(origin);
        return p;
    }
    try {
        const p = await page('allow');
        await p.waitForFunction(() => !!navigator.serviceWorker.controller);
        const prior = await p.evaluate(() => caches.keys());
        await p.evaluate(async () => {
            await caches.open('other-app');
            localStorage.setItem('acrelogic_farm_plans',JSON.stringify([{id:'a',name:'East'},{id:'b',name:'West'}]));
            localStorage.setItem('acrelogic_family_planner_selectedIds','["leek_giant_musselburgh","shallots_ambition"]');
        });
        if (root !== current) {
            assert.ok(!prior.includes(cacheName),'Supply a previous export with a distinct cache name');
            root = current;
            await p.evaluate(async () => { const reg = await navigator.serviceWorker.ready; await reg.update(); });
        }
        // Cache creation begins before installation completes. Wait for the new
        // controller, then verify the actual entries and cleanup independently.
        await p.evaluate(async key => {
            const deadline = Date.now() + 15000;
            while (Date.now() < deadline) {
                const keys = await caches.keys();
                const reg = await navigator.serviceWorker.getRegistration();
                if (reg?.active?.state === 'activated' && !reg.installing && !reg.waiting &&
                    keys.includes(key) && !keys.some(k => k.startsWith('acrelogic-') && k !== key)) return;
                await new Promise(r => setTimeout(r, 100));
            }
            throw Error('Update did not activate. Caches: ' + (await caches.keys()).join(', '));
        },cacheName);
        const cached = await p.evaluate(async key => (await (await caches.open(key)).keys()).map(r => new URL(r.url).pathname),cacheName);
        for (const item of assets) assert.ok(cached.includes(item), 'Missing cache entry ' + item);
        assert.ok(await p.evaluate(() => caches.has('other-app')));
        await p.context().setOffline(true);
        await p.reload({ waitUntil:'domcontentloaded' });
        await p.getByText(/Saved plans are available/).waitFor();
        await p.getByText('Start a new plan',{exact:true}).first().waitFor();
        assert.equal(await p.locator('meta[name=theme-color]').getAttribute('content'),'#0A211D');
        const restored = await p.evaluate(() => [JSON.parse(localStorage.acrelogic_farm_plans),JSON.parse(localStorage.acrelogic_family_planner_selectedIds)]);
        assert.deepEqual(restored[0].map(item=>item.id),['a','b']);
        assert.deepEqual(restored[1],['leek_giant_musselburgh','shallots_ambition']);
        console.log('Offline reload passed', prior, cacheName, assets.length, 'cached files');
        await p.close();

        const q = await page('block');
        const ROUTE_PATHS = { Hero: '', Success: 'success', Pricing: 'pricing', RevenuePlanner: 'revenue' };
        const route = async (name,params = {}) => {
            const pathSeg = ROUTE_PATHS[name] ?? '';
            const qs = new URLSearchParams();
            for (const [k, v] of Object.entries(params)) {
                if (k === 'farmProfile' && v) {
                    await q.evaluate((profile) => {
                        localStorage.setItem('acrelogic_shared_location', JSON.stringify(profile));
                    }, v);
                    continue;
                }
                if (v != null && typeof v !== 'object') qs.set(k, String(v));
            }
            const suffix = qs.toString() ? `?${qs.toString()}` : '';
            await q.goto(`${origin}${pathSeg}${suffix}`);
        };
        const click = label => q.getByText(label,{exact:true}).first().click();
        await q.evaluate(() => { localStorage.acrelogic_pending_tier = 'premium'; localStorage.acrelogic_active_tier = 'free'; });
        await route('Success',{tier:'premium'});
        await q.getByText('Beta access is active').waitFor();
        assert.deepEqual(await q.evaluate(() => [localStorage.getItem('acrelogic_pending_tier'),localStorage.acrelogic_active_tier]),[null,'free']);
        await click('Review plans');
        await click('Season pass');
        await q.getByText('$49.99',{exact:true}).waitFor();
        assert.match(await q.locator('body').innerText(), /Checkout is disabled/);
        await click('Monthly');
        await q.getByText('$9.99',{exact:true}).waitFor();
        await route('Success');
        await click('Continue to quick start');
        await q.getByText('Feed My Family',{exact:true}).first().waitFor();
        console.log('Beta access, price preview and return passed');

        const farmProfile = {address:'Portland, OR', zip:'97219',last_frost_date:'2027-04-11',first_frost_date:'2027-11-09',frost_free_days:212,usda_zone:'8b'};
        await route('RevenuePlanner',{farmProfile,planId:'test'});
        const field = q.getByLabel('Gross revenue target in dollars');
        await field.fill('42800');
        await field.blur();
        for(let i=0;i<4;i++) await q.getByRole('checkbox').nth(i).click();
        await click('Generate plan');
        const labels = ['Crop','Total Plants','Plant Spacing','Row Spacing','Planting Dates/Waves'];
        await q.getByText(labels[4],{exact:true}).first().waitFor();
        for (const width of [1440,904,900,768,390,320]) {
            await q.setViewportSize({width,height:width===320?568:900});
            const expected = Array(width >= 904 ? 1 : 4).fill(labels).flat();
            await q.waitForFunction(({labels,expected}) => {
                const found = document.body.innerText.split('\n').map(t=>t.trim()).filter(t=>labels.includes(t));
                return JSON.stringify(found) === JSON.stringify(expected);
            },{labels,expected});
            assert.doesNotMatch(await q.locator('body').innerText(),/Allocated|starts\/cloves|Estimated gross sales|row ft|42,800|Unlock all/);
        }
        console.log('Five revenue fields in order at six widths');
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
}

main().catch(err => { console.error(err); process.exitCode=1; }).finally(() => server.close());
