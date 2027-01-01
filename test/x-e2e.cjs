// Live test on x.com (logged out, new web app): the download button must sit right
// after Bookmark in the action bar and save the post's best MP4.
// Usage: node test/x-e2e.cjs <browser.exe> <post url> <download dir> (needs playwright)

const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const [executablePath, postUrl, downloadDir] = process.argv.slice(2);
const extDir = path.resolve(__dirname, '..');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

(async () => {
  fs.mkdirSync(downloadDir, { recursive: true });
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'osd-x-')), {
    executablePath,
    headless: false,
    userAgent: UA,
    locale: 'en-US',
    viewport: { width: 1280, height: 900 },
    args: ['--headless=new', '--disable-features=DisableLoadExtensionCommandLineSwitch', `--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  const results = [];
  const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
  const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');

  async function runOn(page, label, shot) {
    const video = page.locator('video').first();
    await video.waitFor({ timeout: 20000 });
    // Keep the player clear of the logged-out banner at the bottom.
    await video.evaluate((v) => v.scrollIntoView({ block: 'center' }));
    const button = page.locator('[data-osd-x]').first();
    try {
      await button.waitFor({ state: 'attached', timeout: 15000 });
    } catch {
      const seen = await page.evaluate(() => ({ oldBookmark: document.querySelectorAll('[data-testid="bookmark"]').length, newBookmark: document.querySelectorAll('[data-engagement-action="bookmark"]').length, videos: document.querySelectorAll('video').length }));
      await page.screenshot({ path: path.join(downloadDir, `${label.replace(/\W+/g, '-')}-fail.png`) });
      return check(`${label}: button appears`, false, JSON.stringify(seen));
    }
    await button.evaluate((b) => b.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(500);
    const layout = await button.evaluate((b) => {
      const size = (el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
      const share = b.nextElementSibling;
      return {
        afterBookmark: !!b.previousElementSibling?.querySelector('[data-engagement-action="bookmark"]'),
        beforeShare: !!share?.matches('[data-engagement-action="share"]'),
        label: b.getAttribute('aria-label'),
        size: size(b),
        shareSize: share && size(share),
        perPost: Math.max(...[...document.querySelectorAll('article')].map((a) => a.querySelectorAll('[data-osd-x]').length)),
      };
    });
    check(`${label}: button sits between Bookmark and Share`, layout.afterBookmark && layout.beforeShare, JSON.stringify(layout));
    check(`${label}: same size as X's Share button`, layout.size === layout.shareSize, layout.size);
    check(`${label}: one button per post`, layout.perPost === 1);
    const b = await button.boundingBox();
    if (shot) {
      const bar = await button.evaluate((b) => { const r = b.closest('[role="group"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
      await page.screenshot({ path: shot, clip: { x: Math.max(0, bar.x - 8), y: Math.max(0, bar.y - 16), width: bar.width + 16, height: bar.height + 32 } });
    }
    const known = new Set((await sw.evaluate(() => chrome.downloads.search({}))).map((d) => d.id));
    const urlBefore = page.url();
    const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-osd-x]'), [b.x + b.width / 2, b.y + b.height / 2]);
    check(`${label}: button is on top and clickable`, hit);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(500);
    check(`${label}: click stays on the page`, page.url() === urlBefore, page.url());
    let done = null;
    for (let i = 0; i < 120 && !done; i++) {
      await page.waitForTimeout(500);
      done = (await sw.evaluate(() => chrome.downloads.search({}))).find((d) => !known.has(d.id) && d.state !== 'in_progress') ?? null;
    }
    const toast = await page.evaluate(() => document.querySelector('[data-osd-toast]')?.shadowRoot.querySelector('.label').textContent);
    if (!done || done.state !== 'complete') return check(`${label}: download completed`, false, `toast="${toast}" ${JSON.stringify(done)}`);
    const target = path.join(downloadDir, `${label.replace(/[^a-z0-9]+/gi, '-')}.mp4`);
    fs.copyFileSync(done.filename, target);
    check(`${label}: download completed`, done.fileSize > 100000 && /video\.twimg\.com\/.+\.mp4/.test(done.url), `${done.fileSize} bytes ${path.basename(done.filename)}`);
    check(`${label}: toast reports quality`, /\d+×\d+/.test(toast || ''), toast);
    return target;
  }

  const page = await context.newPage();
  await page.goto(postUrl, { waitUntil: 'domcontentloaded' });
  const file = await runOn(page, 'post page', path.join(downloadDir, 'x-action-bar.png'));

  if (file) {
    const player = await context.newPage();
    await player.goto(require('node:url').pathToFileURL(file).href);
    const info = await player.evaluate(async () => {
      const v = document.querySelector('video');
      v.muted = true;
      await v.play();
      await new Promise((r) => setTimeout(r, 1500));
      return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, audio: v.webkitAudioDecodedByteCount };
    });
    check('saved file plays with sound', info.w > 0 && info.duration > 1 && info.audio > 0, JSON.stringify(info));
    await player.close();
  }

  // Timeline: smaller buttons, and the post id isn't in the address bar.
  const handle = new URL(postUrl).pathname.split('/')[1];
  const timeline = await context.newPage();
  await timeline.goto(`https://x.com/${handle}`, { waitUntil: 'domcontentloaded' });
  await runOn(timeline, 'profile timeline');

  await context.close();
  const failed = results.filter((r) => !r).length;
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
