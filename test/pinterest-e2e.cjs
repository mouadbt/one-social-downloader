// Loads the extension on a fake pinterest.com pin page (same test ids and menu roles
// as the real one), opens "…", clicks "Download video" and checks the saved file.
// Usage: node test/pinterest-e2e.cjs <browser.exe> <pinimg .m3u8> <pinimg original image> <download dir> (needs playwright)

const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const [executablePath, hlsUrl, imageUrl, downloadDir] = process.argv.slice(2);
const extDir = path.resolve(__dirname, '..');
const smallImage = imageUrl.replace('/originals/', '/736x/');

const icon = '<svg class="icon" height="20" width="20" viewBox="0 0 24 24" aria-hidden="true" role="img"><circle cx="12" cy="12" r="8"/></svg>';
const PAGE = (id, media) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mock pin</title>
<style>
  body { font: 16px system-ui; margin: 24px; }
  .closeup { display: flex; gap: 24px; }
  .visual img, .visual video { width: 320px; height: 420px; background: #ccc; border-radius: 16px; display: block; }
  .bar { display: flex; justify-content: space-between; align-items: center; width: 400px; }
  .items { display: flex; align-items: center; gap: 4px; }
  .ib { width: 48px; height: 48px; border-radius: 50%; border: 0; background: transparent; color: #111; display: grid; place-items: center; cursor: pointer; }
  .ib:hover { background: #e9e9e9; }
  .icon { fill: currentColor; }
  .save { background: #e60023; color: #fff; border: 0; border-radius: 24px; padding: 12px 16px; }
  .menu { position: absolute; background: #fff; border-radius: 16px; box-shadow: 0 0 8px rgba(0,0,0,.2); padding: 8px; width: 220px; }
  .menu [role=menuitem] { padding: 8px; border-radius: 8px; cursor: pointer; }
  .menu [role=menuitem]:hover { background: #eee; }
</style></head>
<body><div data-test-id="pdp-container"><div class="closeup">
  <div data-test-id="closeup-visual-container" class="visual">${media}</div>
  <div data-test-id="closeupActionBar" class="bar">
    <div data-test-id="closeup-action-items" class="items">
      <div class="item"><button class="ib" aria-label="React">${icon}</button><span>12</span></div>
      <div class="item"><button class="ib" aria-label="Comment">${icon}</button></div>
      <div class="item" data-test-id="closeup-share-button"><div><button class="ib" aria-label="Send" aria-haspopup="true">${icon}</button></div></div>
      <div class="item" data-test-id="closeup-more-options"><button class="ib" aria-label="More options" aria-haspopup="true" aria-expanded="false">${icon}</button></div>
    </div>
    <button class="save">Save</button>
  </div>
</div></div>
<script>
  // Like the real site, the feed arrives through a fetch JSON response.
  fetch('/resource/UserHomefeedResource/get/').then(r => r.json());
  // Like Pinterest: the menu is added to the page a moment after "…" is clicked.
  // Image pins carry Pinterest's own "Download image", video pins don't.
  let open = null;
  const more = document.querySelector('[aria-label="More options"]');
  const close = () => { open?.remove(); open = null; more.setAttribute('aria-expanded', 'false'); };
  more.addEventListener('click', () => {
    if (open) return close();
    more.setAttribute('aria-expanded', 'true');
    const r = more.getBoundingClientRect();
    open = document.createElement('div');
    open.className = 'menu';
    open.style.left = r.left + 'px';
    open.style.top = (r.bottom + scrollY) + 'px';
    const image = document.querySelector('video') ? '' : '<div><div role="menuitem" class="mi" data-test-id="pin-action-dropdown-download"><span>Download image</span></div></div>';
    open.innerHTML = '<div role="menu">' + image + '<div><div role="menuitem" class="mi"><span>Add to collage</span></div></div><div><div role="menuitem" class="mi"><span>Report Pin</span></div></div></div>';
    setTimeout(() => document.body.append(open), 30);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.__pageClicks = 0;
  document.addEventListener('click', () => window.__pageClicks++);
</script></body></html>`;

const pinJson = (data) => JSON.stringify({ resource_response: { data } });

(async () => {
  fs.mkdirSync(downloadDir, { recursive: true });
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'osd-pin-')), {
    executablePath,
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ['--headless=new', `--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  const results = [];
  const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

  await context.route('https://www.pinterest.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/resource/UserHomefeedResource')) {
      return route.fulfill({ contentType: 'application/json', body: pinJson([
        { id: '111', grid_title: 'Harvested video', images: { orig: { url: imageUrl } }, videos: { video_list: { V_HLSV4: { url: hlsUrl, width: 576, height: 1024 } } } },
      ]) });
    }
    if (url.pathname.startsWith('/resource/PinResource')) {
      const id = JSON.parse(url.searchParams.get('data')).options.id;
      if (id === '222') {
        // Higher-resolution MP4 that does not exist: must fall back to the HLS stream.
        return route.fulfill({ contentType: 'application/json', body: pinJson({ id: '222', title: 'Test pin 222', images: {}, videos: { video_list: {
          V_720P: { url: 'https://v1.pinimg.com/videos/mc/720p/00/00/00/doesnotexist.mp4', width: 1080, height: 1920 },
          V_HLSV4: { url: hlsUrl, width: 576, height: 1024 },
        } } }) });
      }
      if (id === '333') return route.fulfill({ contentType: 'application/json', body: pinJson({ id: '333', title: 'Image pin', images: { orig: { url: imageUrl, width: 1000, height: 1500 } } }) });
      return route.fulfill({ contentType: 'application/json', body: pinJson({ id }) });
    }
    const id = /\/pin\/(\d+)/.exec(url.pathname)?.[1] ?? '111';
    const media = id === '111' || id === '222' ? '<video muted></video>' : `<div data-test-id="closeup-image"><img alt="Shown image" src="${smallImage}"></div>`;
    return route.fulfill({ contentType: 'text/html', body: PAGE(id, media) });
  });

  const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const page = await context.newPage();

  async function waitDownload(known) {
    for (let i = 0; i < 120; i++) {
      await page.waitForTimeout(500);
      const d = (await sw.evaluate(() => chrome.downloads.search({}))).find((x) => !known.has(x.id) && x.state !== 'in_progress');
      if (d) return d;
    }
    return null;
  }

  // A finished download can abort the next page load; try again once.
  async function open(url) {
    try {
      await page.goto(url);
    } catch (e) {
      if (!/ERR_ABORTED/.test(e.message)) throw e;
      await page.waitForTimeout(500);
      await page.goto(url);
    }
  }

  async function runPin(id, label, { kind, useKeyboard = false, navigate = false } = {}) {
    if (navigate) {
      // In-app navigation: same page, new address.
      await page.evaluate((pinId) => history.pushState({}, '', `/pin/${pinId}/`), id);
    } else {
      await open(`https://www.pinterest.com/pin/${id}/`);
    }
    await page.waitForTimeout(300);
    await page.click('[aria-label="More options"]');
    const item = page.locator('[data-test-id="osd-download"]');
    if (kind === 'image') {
      await page.waitForTimeout(1500);
      const menu = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent.trim()));
      check(`${label}: no video item, Pinterest's own stays`, (await item.count()) === 0 && menu[0] === 'Download image', JSON.stringify(menu));
      await page.keyboard.press('Escape');
      return null;
    }
    await item.waitFor({ timeout: 5000 });
    const layout = await page.evaluate(() => {
      const menu = [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent.trim());
      const ours = document.querySelector('[data-test-id="osd-download"]');
      const theirs = document.querySelector('[role="menuitem"]:not([data-test-id="osd-download"])');
      return { menu, count: document.querySelectorAll('[data-osd-pin]').length, role: ours.getAttribute('role'), tab: ours.tabIndex, sameClass: ours.className === theirs.className };
    });
    check(`${label}: "Download video" first in the "…" menu, or right after "Download image"`, layout.count === 1 && layout.menu.indexOf('Download video') === (layout.menu[0] === 'Download image' ? 1 : 0) && layout.role === 'menuitem' && layout.tab === 0 && layout.sameClass, JSON.stringify(layout));

    const known = new Set((await sw.evaluate(() => chrome.downloads.search({}))).map((d) => d.id));
    const clicksBefore = await page.evaluate(() => window.__pageClicks);
    if (useKeyboard) {
      await item.focus();
      await page.keyboard.press('Enter');
    } else {
      await item.click();
    }
    const menuGone = await page.waitForFunction(() => !document.querySelector('[role="menu"]'), null, { timeout: 2000 }).then(() => true, () => false);
    check(`${label}: menu closes after the click`, menuGone);
    const clicksAfter = await page.evaluate(() => window.__pageClicks);
    check(`${label}: click doesn't reach Pinterest's handlers`, clicksAfter === clicksBefore);
    const done = await waitDownload(known);
    const toast = await page.evaluate(() => document.querySelector('[data-osd-toast]')?.shadowRoot.querySelector('.label').textContent);
    if (!done || done.state !== 'complete') return check(`${label}: download completed`, false, `toast="${toast}" ${JSON.stringify(done)}`);
    const target = path.join(downloadDir, `${label.replace(/[^a-z0-9]+/gi, '-')}.mp4`);
    fs.copyFileSync(done.filename, target);
    check(`${label}: video saved`, done.fileSize > 100000 && done.mime === 'video/mp4', `${done.fileSize} bytes -> ${target}`);
    const size = /(\d+)×(\d+)/.exec(toast || '');
    check(`${label}: toast reports quality`, !!size, toast);
    return { file: target, w: Number(size?.[1]), h: Number(size?.[2]) };
  }

  const first = await runPin('111', 'harvested video pin', { kind: 'video' });
  await runPin('222', 'API video pin with dead MP4', { kind: 'video', useKeyboard: true });
  await runPin('333', 'image pin', { kind: 'image' });
  await runPin('444', 'image pin from page only', { kind: 'image' });
  await open('https://www.pinterest.com/pin/333/');
  await runPin('222', 'in-app navigation to video pin', { kind: 'video', navigate: true });

  // The saved file must play in the browser with both picture and sound.
  if (first) {
    const player = await context.newPage();
    await player.goto(require('node:url').pathToFileURL(first.file).href);
    const info = await player.evaluate(async () => {
      const v = document.querySelector('video');
      v.muted = true;
      await v.play();
      await new Promise((r) => setTimeout(r, 2000));
      return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, audioBytes: v.webkitAudioDecodedByteCount, frames: v.getVideoPlaybackQuality().totalVideoFrames };
    });
    // Same size as the toast said, which is the biggest one in the playlist.
    check('saved file plays with video and audio', info.w === first.w && info.h === first.h && info.duration > 1 && info.audioBytes > 0 && info.frames > 10, JSON.stringify(info));
    await player.close();
  }


  await context.close();
  const failed = results.filter((r) => !r).length;
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
