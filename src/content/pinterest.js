// Pinterest: adds "Download video" to a video pin's "…" menu, next to Pinterest's own
// "Download image". The toolbar icon and right-click menu also save image pins.
(() => {
  if (window.__osdPinterestReady?.()) return;
  const { alive, t, createDownloader, cleanClone } = globalThis.__osd;
  window.__osdPinterestReady = alive;

  const { collect, pinIdFromHref, VIDEO_URL } = globalThis.__osdPinterest;
  const downloader = createDownloader('pinterest');

  const cache = new Map();

  function remember(pins) {
    for (const p of pins) {
      const prev = cache.get(p.id);
      if (!prev) {
        cache.set(p.id, p);
        continue;
      }
      const known = new Set(prev.blocks.map((b) => b[0]?.url));
      for (const b of p.blocks) if (!known.has(b[0]?.url)) prev.blocks.push(b);
      for (const url of p.images) if (!prev.images.includes(url)) prev.images.push(url);
      prev.title ||= p.title;
      prev.external ||= p.external;
    }
    if (cache.size > 3000) {
      for (const key of [...cache.keys()].slice(0, 1000)) cache.delete(key);
    }
  }

  // JSON forwarded by page-hook.js, parsed later so the page never waits.
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.__osd !== 'json' || typeof e.data.text !== 'string') return;
    const { text } = e.data;
    setTimeout(() => {
      try {
        remember(collect(JSON.parse(text)));
      } catch {
        // Not JSON or an unknown shape.
      }
    }, 0);
  });

  const INLINE_DATA = 'script[type="application/json"], script#__PWS_DATA__, script#__PWS_INITIAL_PROPS__';

  function scanInlineData(id) {
    for (const s of document.querySelectorAll(INLINE_DATA)) {
      const text = s.textContent;
      if (!text || (id && !text.includes(id))) continue;
      try {
        remember(collect(JSON.parse(text)));
      } catch {
        // ignore
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => scanInlineData(), { once: true });
  else scanInlineData();

  async function fetchPinFromApi(id) {
    for (const fieldSet of ['detailed', 'unauth_react_main_pin']) {
      const params = new URLSearchParams({
        source_url: `/pin/${id}/`,
        data: JSON.stringify({ options: { id, field_set_key: fieldSet }, context: {} }),
        _: String(Date.now()),
      });
      try {
        const res = await fetch(`/resource/PinResource/get/?${params}`, {
          credentials: 'include',
          headers: {
            Accept: 'application/json, text/javascript, */*; q=0.01',
            'X-Requested-With': 'XMLHttpRequest',
            'X-Pinterest-AppState': 'active',
            'X-Pinterest-Source-Url': `/pin/${id}/`,
            'X-Pinterest-PWS-Handler': 'www/pin/[id].js',
          },
        });
        if (!res.ok) continue;
        const json = await res.json();
        remember(collect(json?.resource_response?.data ?? json));
        const hit = cache.get(id);
        if (hit?.blocks.length || hit?.images.length) return hit;
      } catch {
        // Try the next field set.
      }
    }
    return null;
  }

  // Last resort: what the open pin shows on screen.
  function pinFromDom(id, scope) {
    const root = scope ?? document;
    const urls = new Set();
    for (const v of root.querySelectorAll('video, video source')) {
      for (const u of [v.getAttribute('src'), v.currentSrc]) {
        if (u && VIDEO_URL.test(u)) urls.add(u);
      }
    }
    if (urls.size) {
      return { id, title: '', blocks: [[...urls].map((url) => ({ key: 'dom', url, width: 0, height: 0, duration: 0 }))], images: [], external: false };
    }
    if (root.querySelector('video')) return null;
    const img = root.querySelector('[data-test-id="closeup-image"] img, [data-test-id="pin-closeup-image"] img, [data-test-id="closeup-visual-container"] img');
    const src = img?.currentSrc || img?.src;
    if (!src || !/pinimg\.com\//.test(src)) return null;
    // Sized copies live under /236x/, /736x/... and the full image under /originals/.
    return { id, title: img.alt || '', blocks: [], images: [src.replace(/\/\d+x(\d+)?\//, '/originals/')], external: false };
  }

  async function getPin(id, scope) {
    const cached = cache.get(id);
    if (cached?.blocks.length) return cached;
    const fresh = await fetchPinFromApi(id);
    if (fresh) return fresh;
    scanInlineData(id);
    const inline = cache.get(id);
    if (inline?.blocks.length || inline?.images.length) return inline;
    return pinFromDom(id, scope) ?? cached ?? null;
  }

  function download(id, scope) {
    downloader.run(id, async () => {
      const pin = await getPin(id, scope);
      if (pin?.blocks.length) return { item: { id: pin.id, title: pin.title, blocks: pin.blocks } };
      if (pin?.images.length) return { item: { id: pin.id, title: pin.title, images: pin.images } };
      return { error: pin?.external ? 'external' : 'noMedia' };
    });
  }

  const pinIdFromUrl = () => pinIdFromHref(location.pathname);

  const GRID_ITEM = '[data-grid-item], [data-test-id="pin"], [data-test-id="pinWrapper"], [role="listitem"]';

  function linkIds(el) {
    const ids = new Set();
    const own = el.matches?.('a[href*="/pin/"]') ? [el] : [];
    for (const a of [...own, ...el.querySelectorAll('a[href*="/pin/"]')]) {
      const id = pinIdFromHref(a.getAttribute('href'));
      if (id) ids.add(id);
      if (ids.size > 1) break;
    }
    return ids;
  }

  // Which pin a click belongs to: a grid tile, or the open pin.
  function resolvePin(el) {
    if (!el?.closest) return null;
    const tagged = el.closest('[data-test-pin-id]');
    if (tagged) return { id: tagged.getAttribute('data-test-pin-id'), scope: tagged };
    const item = el.closest(GRID_ITEM);
    if (item) {
      const ids = linkIds(item);
      if (ids.size === 1) return { id: [...ids][0], scope: item };
    }
    const urlId = pinIdFromUrl();
    if (urlId && !item) return { id: urlId, scope: null };
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const ids = linkIds(n);
      if (ids.size === 1) return { id: [...ids][0], scope: n };
      if (ids.size > 1) break;
    }
    return urlId ? { id: urlId, scope: null } : null;
  }

  // Toolbar icon and right-click menu.
  let lastContext = null;
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'trigger') return;
    const fromContext = msg.source === 'context' && lastContext && Date.now() - lastContext.time < 30_000;
    const target = fromContext ? lastContext.target : { id: pinIdFromUrl(), scope: null };
    download(target?.id, target?.scope);
    sendResponse({ ok: true });
  });
  document.addEventListener('contextmenu', (e) => {
    lastContext = { target: resolvePin(e.target), time: Date.now() };
  }, true);

  // "Download video" in the pin's "…" menu.

  // Words from Pinterest's own pin menu, used to recognise it.
  const PIN_MENU_WORDS = /download|hide|report|embed|see (more|less)|t[ée]l[ée]charger|masquer|signaler|int[ée]grer|herunterladen|ausblenden|melden|einbetten|descargar|ocultar|denunciar|insertar|scarica|nascondi|segnala|incorpora|baixar|transferir|incorporar/i;
  const DOWNLOAD_WORDS = /download|t[ée]l[ée]charger|herunterladen|descargar|scarica|baixar|transferir/i;
  const MENU = '[role="menu"], [role="listbox"], [data-test-id*="dropdown" i], [data-test-id*="popover" i]';
  const ITEM = '[role="menuitem"], [role="option"], [data-test-id^="pin-action-dropdown"]';

  let lastPress = null;
  function onPress(e) {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target?.closest?.('button, [role="button"], a, [tabindex]');
    if (!el || el.closest('[data-osd-pin]')) return;
    lastPress = { trigger: el, target: resolvePin(el), time: Date.now() };
  }
  document.addEventListener('pointerdown', onPress, true);
  document.addEventListener('keydown', onPress, true);

  function menuItems(menu) {
    let items = [...menu.querySelectorAll(ITEM)];
    if (items.length < 2) items = [...menu.querySelectorAll('button, a[href], [role="button"]')].filter((b) => b.textContent.trim());
    return items.filter((i) => !i.closest('[data-osd-pin]'));
  }

  function isPinMenu(items, trigger) {
    if (items.some((i) => (i.getAttribute('data-test-id') || '').startsWith('pin-action'))) return true;
    if (items.some((i) => PIN_MENU_WORDS.test(i.textContent))) return true;
    // Icon-only "…" button that opens a popup.
    return !trigger.textContent.trim() && (trigger.hasAttribute('aria-haspopup') || trigger.hasAttribute('aria-expanded'));
  }

  const pending = new WeakSet();
  function considerMenu(menu) {
    if (!lastPress || Date.now() - lastPress.time > 4000) return;
    if (pending.has(menu) || menu.querySelector('[data-osd-pin]') || menu.closest('[data-osd-pin]')) return;
    const { trigger, target } = lastPress;
    if (!target?.id || menu.contains(trigger)) return;
    const items = menuItems(menu);
    if (items.length < 2 || !isPinMenu(items, trigger)) return;
    pending.add(menu);
    if (cache.get(target.id)?.blocks.length || (target.scope ?? document).querySelector('video')) {
      addItem(menu, items, target, trigger);
      return;
    }
    // Unknown pin: look it up while the menu is open. Image pins keep Pinterest's own item only.
    getPin(target.id, target.scope).then((pin) => {
      if (pin?.blocks.length && menu.isConnected) addItem(menu, menuItems(menu), target, trigger);
    });
  }

  // Outermost wrapper that holds only this item.
  function rowOf(item, menu) {
    let row = item;
    while (row.parentElement && row.parentElement !== menu && row.parentElement.children.length === 1) row = row.parentElement;
    return row;
  }

  function setLabel(root, label) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) if (walker.currentNode.nodeValue.trim()) texts.push(walker.currentNode);
    if (!texts.length) {
      root.append(label);
      return;
    }
    const main = texts.reduce((a, b) => (b.nodeValue.trim().length > a.nodeValue.trim().length ? b : a));
    main.nodeValue = label;
    for (const n of texts) if (n !== main) n.remove();
  }

  function ensureFocusStyle() {
    if (document.getElementById('osd-focus-style')) return;
    const style = document.createElement('style');
    style.id = 'osd-focus-style';
    style.textContent = '[data-osd-pin] [role="menuitem"]:focus-visible, [data-osd-pin][role="menuitem"]:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }';
    (document.head || document.documentElement).append(style);
  }

  function closeMenu(menu, trigger) {
    const esc = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', esc));
    document.dispatchEvent(new KeyboardEvent('keydown', esc));
    setTimeout(() => {
      if (menu.isConnected && trigger?.isConnected && trigger.getAttribute('aria-expanded') === 'true') trigger.click();
    }, 150);
  }

  function addItem(menu, items, target, trigger) {
    if (!items.length || menu.querySelector('[data-osd-pin]')) return;
    ensureFocusStyle();
    // Copy an item that isn't hovered or focused, so the copy starts in its resting style.
    const calm = items.filter((i) => i !== document.activeElement && !i.contains(document.activeElement) && !i.matches(':hover'));
    const pool = calm.length ? calm : items;
    const template = pool.find((i) => DOWNLOAD_WORDS.test(i.textContent)) ?? pool[0];
    const anchor = rowOf(items.find((i) => DOWNLOAD_WORDS.test(i.textContent)) ?? items[0], menu);

    const row = cleanClone(rowOf(template, menu));
    row.setAttribute('data-osd-pin', '');
    const clickable = row.matches(ITEM) ? row : row.querySelector(ITEM) ?? row.querySelector('button, a, [role="button"]') ?? row;
    clickable.setAttribute('role', 'menuitem');
    clickable.setAttribute('tabindex', '0');
    clickable.setAttribute('data-test-id', 'osd-download');
    if (clickable.tagName === 'A') clickable.setAttribute('href', '#');
    if (clickable.tagName === 'BUTTON') clickable.type = 'button';
    setLabel(clickable, t('downloadVideo'));

    const activate = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(menu, trigger);
      download(target.id, target.scope);
    };
    // Keep Pinterest's handlers from seeing a click on the copied item.
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) row.addEventListener(type, (e) => e.stopPropagation());
    row.addEventListener('click', activate);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') activate(e);
    });
    // Right after Pinterest's "Download image", or first.
    anchor.parentElement.insertBefore(row, DOWNLOAD_WORDS.test(anchor.textContent) ? anchor.nextSibling : anchor);
  }

  const observer = new MutationObserver((records) => {
    if (!lastPress || Date.now() - lastPress.time > 4000) return;
    if (!alive()) {
      observer.disconnect();
      return;
    }
    for (const r of records) {
      for (const node of r.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(MENU)) considerMenu(node);
        for (const m of node.querySelectorAll(MENU)) considerMenu(m);
        // Menu without a known role.
        if (node.querySelectorAll(ITEM).length >= 2) considerMenu(node.closest(MENU) ?? node);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
