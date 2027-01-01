# One Social Downloader

Keep this file current: update it when a rule or decision changes, with one dated line in the log.

## What it is
- Chrome MV3 extension for Pinterest and X, styled by copying the site's own elements:
  - Pinterest: "Download video" item in a video pin's "…" menu (open pin and grid tiles), first or right after Pinterest's own "Download image" (user, 2026-12-07: no room in the action bar). Image pins: Pinterest's native "Download image" only; toolbar icon / right-click still save the full-size image.
  - X: download button in the post action bar, right after Bookmark, on posts with a `<video>` (all videos of the post, one file each). X serves two web apps depending on account/browser, support both: old (`data-testid`, copy of Bookmark) and new (`data-engagement-action`, copy of Share). The Premium "Download video" menu takeover is kept but untested.
- Repo: GitHub `mouadbt/one-social-downloader` (public, was `one-pinterest-downloader`). AGPL-3.0. Local folder: `C:/Custom/One Social Downloader` (was `pinterest-video-downloader`; reload unpacked from the new path).
- Releases follow the user's other repos: tag `vX.Y`, title `One Social Downloader vX.Y - <summary>`, asset `One-Social-Downloader-vX.Y-chrome.zip`. README follows their repo style (badges, TOC, bold feature bullets).

## Commands
- Mux test: `node test/mux-file.mjs out.mp4 video.cmfv audio.cmfa`
- Pinterest E2E (mock pin page with "…" menu): `node test/pinterest-e2e.cjs "<browser>" "<pinimg .m3u8>" "<i.pinimg.com/originals/… image>" "<dl dir>"`
- X E2E (live, logged out): `node test/x-e2e.cjs "<browser>" "https://x.com/<user>/status/<id with video>" "<dl dir>"`
- Both need `playwright` on NODE_PATH and end with `All checks passed`.
- Logged-in live checks (Linux, 2026-12-21): copy Brave Origin `Local State` + `Profile 3` (Social) Cookies/Preferences/Local Storage to scratchpad, run `/opt/brave-origin-bin/brave --user-data-dir=<copy> --profile-directory="Profile 3" --remote-debugging-port=9333 --headless=new --disable-features=DisableLoadExtensionCommandLineSwitch --load-extension=<repo>`, drive it over CDP (no Playwright installed). Set `download.prompt_for_download=false` + `default_directory` in the copy's Preferences, or downloads are cancelled. Delete the copy after.
- Older Windows setup: copy the user's Helium profile (`Local State` + `Default`, no caches) to scratchpad while Helium is closed (cookies are locked when open), load the extension with `--disable-extensions-except`, normal user agent; delete the copy after. Ask the user first.
- Test browser: Helium `C:/Users/pc/AppData/Local/imput/Helium/Application/chrome.exe`. Never Chrome or Edge.
- No build step, no dependencies.

## Rules
1. Ask before committing. Pushing is a separate ask.
2. No telemetry. Network only to Pinterest, `*.pinimg.com`, X, `video.twimg.com`, `cdn.syndication.twimg.com`. Download URLs are checked against `pinimg.com` / `video.twimg.com`.
3. Never re-encode video. The muxer only rewrites MP4 boxes.
4. Docs and comments: short, plain, personal. No marketing tone.
5. Buttons and menu items copy the site's own (classes and all) and swap the icon or label, so they follow the site's design and dark mode.

## How it works
- `page-hook.js` (page world, both sites) forwards JSON holding video data (`video_list` on Pinterest, `video_info` on X) to the content script. It must not load other scripts: Chrome skips a file already injected in the frame, even in another world.
- `common.js`: strings, toast (per-site theme), download call, helpers to clone site buttons.
- Pinterest (`extract.js`, `pinterest.js`): pin data from forwarded JSON, then `/resource/PinResource/get/`, then inline data, then the page (`<video src>` or closeup `<img>` → `/originals/`). Menu item: the last pressed button gives the pin (grid tile or open pin); a new `[role=menu]` with pin words gets a copy of one of its `menuitem`s.
- X (`x-extract.js`, `x.js`): media matched by poster file name (`pbs.twimg.com/media/<key>`). Data from forwarded API JSON, inline page scripts (JSON inside JS strings), then `cdn.syndication.twimg.com/tweet-result` via background. Button: last `article [role=group]` → old app: `[data-testid=bookmark|removeBookmark]` parent, cloned; new app: `[data-engagement-action=share]` cloned, placed after `[data-engagement-action=bookmark]`. New app icons are `<use href>` and post dates are `a[id$="-time"]` with no `<time>`. Settings menu takeover finds `svg[data-icon="icon-settings"]` (new web app only).
- `offscreen.js` ranks sources by size (MP4 wins ties), falls back on failure, joins CMAF video + audio with `lib/mp4.js`.
- Pinterest facts (2026-12-02): most pins only have `V_HLSV4`/`V_HLSV3_MOBILE`, audio in a separate `_audio.cmfa`. Logged-out pin pages redirect to login: test live with the profile copy. Live menu (2026-12-07): open pin "…" = `closeup-action-bar-button` "More actions", grid "…" = `more-actions-button`; video menus have no "Download image".
- X facts (2026-12-04): new X web (TanStack) puts posts inline as `media_entities2[].video_info.variants` with MP4s up to 1080p; logged-out pages work for testing.

## Log
- 2027-01-01: v2.1 released on GitHub (first release since v1.0; v2.0 was never published).
- 2027-01-01: X button missing on the user's Windows PC: the new X web app has no `data-testid`. Both apps supported now; checked live logged out in Helium and Brave, old app on a mock page only.
- 2026-12-21: X fixed for the user: download button in the post action bar (after Bookmark); verified logged in on live X with Brave (1080×1920 MP4 with sound, GIF post too).
- 2026-12-07: Pinterest download back in the "…" menu as "Download video" (user's call); verified logged in on live Pinterest (4K MP4, grid too) and X (button shows). X still broken for the user; pushed as is on request.
- 2026-12-04: v2.0: renamed to One Social Downloader (repo too), X support (player button before PiP), Pinterest button moved from "…" menu to the action bar, image pins download the full-size image. Topics: swapped agpl-3, hls, vanilla-javascript, pinterest-video for x, twitter, twitter-video-downloader, x-video-downloader.
- 2026-12-02: repo made public; description, 20 topics and homepage (latest release) set for GitHub search.
- 2026-12-02: renamed to One Pinterest Downloader (repo + extension), AGPL-3.0, README in the user's repo style, release v1.0.
- 2026-12-02: comments and docs cleaned up; toast moved to a top-layer popover with `ariaNotify`; pushed to GitHub.
- 2026-12-02: v1.0.0 built (menu item, toolbar, right-click, HLS to MP4).
