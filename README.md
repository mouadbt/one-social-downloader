# One Social Downloader

![Version](https://img.shields.io/badge/version-2.1-red)
![Chrome](https://img.shields.io/badge/Chrome-supported-brightgreen?logo=googlechrome)
![Manifest](https://img.shields.io/badge/manifest-v3-green)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-yellow.svg)](LICENSE)
![No Tracking](https://img.shields.io/badge/tracking-none-lightgrey)

A simple Chrome extension to download from Pinterest and X. It adds "Download video" to the "…" menu of Pinterest video pins, and a download button to the action bar of X video posts, right after Bookmark. Both use the site's own look. Videos are saved as MP4 with sound in the highest quality available. Works on Chrome, Brave, Edge and other Chromium browsers.

Free and open-source under AGPL-3.0.

## Table of Contents
- [Screenshots](#screenshots)
- [Features](#features)
- [Installation](#installation)
- [Usage](#usage)
- [How It Works](#how-it-works)
- [Tech Stack](#tech-stack)
- [Permissions](#permissions)
- [Privacy](#privacy)
- [License](#license)

## Screenshots

**X**: the download button sits right after Bookmark.

<img src="screenshots/x-download-button.png" alt="Download button after Bookmark under an X post with a video" width="600">

**Pinterest**: "Download video" in the pin's "…" menu.

<img src="screenshots/pinterest-download-video.png" alt="Download video item in the Pinterest pin menu" width="600">

## Features

- **Pinterest**: "Download video" sits in the pin's "…" menu, on an open pin or in the grid. Image pins already have Pinterest's own "Download image" there.
- **X**: On every post with a video or GIF, a download button sits in the action bar right after Bookmark and saves the best MP4 of each video in the post.
- **Native Look**: The menu item and the button are copied from the site's own, so they have the same size, colors, hover and dark mode.
- **Highest Quality**: Always picks the biggest resolution the site has.
- **Video + Sound in One File**: Pinterest stores picture and sound separately, the extension joins them into a normal MP4 (no re-encoding, no quality loss).
- **Fallbacks**: If the best source fails, it tries the next one instead of giving up.
- **Other Ways to Download**: Toolbar icon on a pin or post page, or right-click.
- **Works in 6 Languages**: English, French, Spanish, German, Italian and Portuguese, following the site's language.

## Installation

### Chrome / Chromium

#### From Releases (Recommended)
1. Download the latest `.zip` from the [Releases](https://github.com/mouadbt/one-social-downloader/releases/latest) page.
2. Extract the `.zip` file to a folder.
3. Open `chrome://extensions/`.
4. Enable "Developer mode" (top right toggle).
5. Click "Load unpacked" and select the extracted folder.

#### From Source
1. Clone or download this repository.
2. Open `chrome://extensions/` and enable "Developer mode".
3. Click "Load unpacked" and select the repository folder.

> Works on any Chromium browser (Chrome, Brave, Edge, Helium...). Firefox isn't supported for now.

## Usage

**Pinterest**
1. Open a pin.
2. Click "…", then "Download video".

**X**
1. Hover a video in a post or in your timeline.
2. Click the download button under the post, right after Bookmark.

## How It Works

Most Pinterest videos are HLS streams where the picture and the sound are two separate files. The extension reads the pin's video formats, takes the highest resolution, downloads both parts and joins them into one MP4 inside the browser. If the pin also has a plain MP4 that's as good, it's downloaded directly. Image pins are saved from Pinterest's original file.

X already lists plain MP4 files for each video. The extension reads them from the page data X loads anyway and saves the biggest one. If the page didn't carry the post, it asks X's public embed service for it.

## Tech Stack

- JavaScript (Vanilla, no dependencies)
- Chrome Extension Manifest V3
- Offscreen document to build the final MP4

## Permissions

- **downloads**: save the file.
- **offscreen**: join video and sound into one file.
- **contextMenus**: the right-click download option.
- **scripting**: make the button work in tabs that were already open when you installed it.
- **Pinterest, pinimg.com, x.com and twimg.com access**: read the pin or post data and fetch the files.

## Privacy

No tracking, no analytics, no server. The extension only talks to Pinterest, X and their file servers. See [PRIVACY.md](PRIVACY.md).

## License

This project is licensed under the AGPL-3.0 License. See the [LICENSE](LICENSE) file for details.
