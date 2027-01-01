// X: a download button in each video post's action bar, plus X's Premium
// "Download video" item in the player settings menu.
(() => {
  if (window.__osdXReady?.()) return;
  const { alive, createDownloader } = globalThis.__osd;
  window.__osdXReady = alive;

  const { collect, parseAll, mediaKey, postIdFromHref } = globalThis.__osdX;
  const downloader = createDownloader('x');

  const byKey = new Map(); // poster file name -> media
  const byPost = new Map(); // post id -> [media]

  function remember(list) {
    for (const m of list) {
      if (m.key) byKey.set(m.key, m);
      if (!m.postId) continue;
      const known = byPost.get(m.postId) ?? [];
      if (!known.some((k) => k.index === m.index)) known.push(m);
      byPost.set(m.postId, known);
    }
    if (byKey.size > 3000) {
      for (const key of [...byKey.keys()].slice(0, 1000)) byKey.delete(key);
    }
    if (byPost.size > 3000) {
      for (const key of [...byPost.keys()].slice(0, 1000)) byPost.delete(key);
    }
  }

  const absorb = (text) => {
    for (const json of parseAll(text)) remember(collect(json));
  };

  // API responses forwarded by page-hook.js, parsed later so the page never waits.
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.__osd !== 'json' || typeof e.data.text !== 'string') return;
    const { text } = e.data;
    setTimeout(() => absorb(text), 0);
  });

  // The first page load carries its posts inside inline scripts.
  const scanned = new WeakSet();
  function scanInlineData() {
    for (const s of document.querySelectorAll('script:not([src])')) {
      if (scanned.has(s)) continue;
      scanned.add(s);
      const text = s.textContent;
      if (text && text.includes('video_info')) absorb(text);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scanInlineData, { once: true });
  else scanInlineData();

  // The player around an element: the closest box that holds a <video>.
  function videoNear(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const v = n.querySelector?.('video');
      if (v) return { video: v, box: n };
    }
    return null;
  }

  // Post and media number from the player's own links, its post, or the address bar.
  function postOfPlayer(box) {
    for (let n = box; n && n !== document.body; n = n.parentElement) {
      const link = n.querySelector?.('a[href*="/status/"][href*="/video/"]');
      if (link) {
        const m = /\/status\/(\d+)\/video\/(\d+)/.exec(link.getAttribute('href'));
        if (m) return { postId: m[1], index: Number(m[2]) };
      }
      if (n.tagName === 'ARTICLE') break;
    }
    const article = box.closest('article');
    // The date link: wraps a <time> in the old web app, has an id ending in "-time" in the new one.
    const timeLink = article?.querySelector('a[href*="/status/"] time')?.closest('a') ?? article?.querySelector('a[id$="-time"][href*="/status/"]');
    const fromArticle = postIdFromHref(timeLink?.getAttribute('href'));
    return { postId: fromArticle ?? postIdFromHref(location.pathname), index: null };
  }

  async function fetchPost(postId) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'x-post', id: postId });
      if (res?.ok && res.text) absorb(res.text);
    } catch {
      // Embed API down: nothing else to try.
    }
  }

  function pick(key, postId, index) {
    if (key && byKey.has(key)) return byKey.get(key);
    const list = postId ? byPost.get(postId) : null;
    if (!list?.length) return null;
    return list.find((m) => m.index === index) ?? (list.length === 1 || index === null ? list[0] : null);
  }

  async function findMedia(key, postId, index) {
    let media = pick(key, postId, index);
    if (media) return media;
    scanInlineData();
    media = pick(key, postId, index);
    if (media || !postId) return media;
    await fetchPost(postId);
    return pick(key, postId, index);
  }

  function download(key, postId, index) {
    downloader.run(key || postId, async () => {
      const media = await findMedia(key, postId, index);
      if (!media) return { error: 'noMedia' };
      const many = (byPost.get(media.postId)?.length ?? 1) > 1;
      const id = media.postId ? `${media.postId}${many ? `-${media.index}` : ''}` : key;
      const title = [media.handle && `@${media.handle}`, media.text].filter(Boolean).join(' ');
      return { item: { id, title, blocks: [media.formats] } };
    });
  }

  function downloadFrom(el) {
    const near = videoNear(el);
    if (!near) {
      download(null, postIdFromHref(location.pathname), null);
      return;
    }
    const { postId, index } = postOfPlayer(near.box);
    download(mediaKey(near.video.getAttribute('poster')), postId, index);
  }

  // Toolbar icon and right-click menu.
  let lastContext = null;
  document.addEventListener('contextmenu', (e) => {
    lastContext = { el: e.target, time: Date.now() };
  }, true);
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'trigger') return;
    const fromContext = msg.source === 'context' && lastContext?.el?.isConnected && Date.now() - lastContext.time < 30_000;
    if (fromContext) downloadFrom(lastContext.el);
    else download(null, postIdFromHref(location.pathname), null);
    sendResponse({ ok: true });
  });

  // Download button in the action bar of each post with a video, right after
  // Bookmark. X serves two web apps depending on the account and browser: the old
  // one marks its buttons with data-testid, the new one with data-engagement-action.

  const { isolate, childOf, cleanClone, watch, t } = globalThis.__osd;
  const ICON = 'M12 16.41l-5.7-5.7 1.41-1.42L11 12.59V3h2v9.59l3.29-3.3 1.41 1.42L12 16.41zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z';
  const HAS_VIDEO = '[data-testid="videoPlayer"], video';

  // All videos of a post, each as one file.
  function downloadPost(article) {
    const { postId } = postOfPlayer(article);
    const keys = [...article.querySelectorAll('video')].map((v) => mediaKey(v.getAttribute('poster')));
    downloader.run(postId || keys[0], async () => {
      const found = [];
      for (const [i, key] of (keys.length ? keys : [null]).entries()) {
        const media = await findMedia(key, postId, keys.length > 1 ? i + 1 : null);
        if (media && !found.includes(media)) found.push(media);
      }
      if (!found.length) return { error: 'noMedia' };
      const first = found[0];
      const title = [first.handle && `@${first.handle}`, first.text].filter(Boolean).join(' ');
      return { item: { id: first.postId || first.key, title, blocks: found.map((m) => m.formats) } };
    });
  }

  function finish(box, article) {
    box.setAttribute('data-osd-x', '');
    const button = box.matches('button') ? box : box.querySelector('button') ?? box;
    button.setAttribute('aria-label', t('downloadVideo'));
    button.title = t('downloadVideo');
    isolate(button, () => downloadPost(article));
    return box;
  }

  function setIcon(svg) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICON);
    svg?.replaceChildren(path);
  }

  // Old web app: a copy of the Bookmark button and its box.
  function addOld(bookmark, article) {
    const box = cleanClone(bookmark.parentElement);
    // Drop the bookmark count shown on the open post.
    for (const n of box.querySelectorAll('span')) n.closest('div:not(:has(svg))')?.remove();
    setIcon(box.querySelector('svg'));
    bookmark.parentElement.after(finish(box, article));
  }

  // New web app: a copy of the Share button next to Bookmark. Same look, but it
  // never carries a count or the "already bookmarked" color.
  function addNew(bookmark, group, article) {
    const share = group.querySelector('button[data-engagement-action="share"]');
    if (!share) return;
    const button = cleanClone(share);
    setIcon(button.querySelector('svg'));
    const row = share.parentElement;
    if (row.contains(bookmark)) childOf(row, bookmark).after(finish(button, article));
    else share.before(finish(button, article));
  }

  function addButtons() {
    for (const article of document.querySelectorAll('article')) {
      if (!article.querySelector(HAS_VIDEO)) continue;
      const groups = article.querySelectorAll('[role="group"]');
      const group = groups[groups.length - 1];
      if (!group || group.querySelector('[data-osd-x]')) continue;
      const old = group.querySelector('[data-testid="bookmark"], [data-testid="removeBookmark"]');
      if (old) {
        addOld(old, article);
        continue;
      }
      const bookmark = group.querySelector('[data-engagement-action="bookmark"]');
      if (bookmark) addNew(bookmark, group, article);
    }
  }

  const style = document.createElement('style');
  style.textContent = `
    [data-osd-x] button:hover > div { color: rgb(29, 155, 240) !important; }
    [data-osd-x] button:hover > div > div > div:first-child { background-color: rgba(29, 155, 240, 0.1); }`;
  (document.head || document.documentElement).append(style);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => watch(addButtons), { once: true });
  else watch(addButtons);

  // X's own "Download video" in the player settings menu (Premium only). We take the
  // click before X sees it, so it downloads instead of opening the Premium offer.

  const DOWNLOAD_WORDS = /download|t[ée]l[ée]charger|herunterladen|descargar|scarica|baixar|transferir/i;
  const SETTINGS = 'svg[data-icon="icon-settings"]';

  // The settings button that opened the menu, so we know which player it belongs to.
  let lastSettings = null;
  function onSettings(e) {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    const button = e.target?.closest?.('button');
    if (button?.querySelector(SETTINGS)) lastSettings = { button, time: Date.now() };
  }
  window.addEventListener('pointerdown', onSettings, true);
  window.addEventListener('keydown', onSettings, true);

  function downloadItem(target) {
    if (!lastSettings?.button.isConnected || Date.now() - lastSettings.time > 120_000) return null;
    const item = target?.closest?.('[role="menuitem"]');
    return item && DOWNLOAD_WORDS.test(item.textContent) ? item : null;
  }

  function closeMenu() {
    const esc = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', esc));
  }

  function take(e) {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (!downloadItem(e.target)) return;
    e.stopImmediatePropagation();
    // Cancelling a press would also cancel the click that follows it.
    if (e.type !== 'click' && e.type !== 'keydown') return;
    e.preventDefault();
    const { button } = lastSettings;
    closeMenu();
    downloadFrom(button);
  }
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(type, take, { capture: true, passive: false });
  }
})();
