<div align="center">

<img src="extension/icons/icon128.png" width="96" height="96" alt="WhatsApp Web Tools icon">

# WhatsApp Web Tools

**Privacy tools, privacy blur, exports and smarter forwarding — right inside WhatsApp Web.**

[![Release](https://img.shields.io/github/v/release/soumyasubham-ssr/whatsapp-web-tools?color=21c063)](https://github.com/soumyasubham-ssr/whatsapp-web-tools/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](extension/manifest.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![No tracking](https://img.shields.io/badge/data-stays%20in%20your%20browser-21c063)

<img src="docs/screenshots/panel.png" alt="The WhatsApp Web Tools panel inside WhatsApp Web" width="100%">

<sub>All screenshots use a demo page with made-up names and messages.</sub>

</div>

---

## Why

WhatsApp Web is great for typing, but it leaves out things many people want: control over what others can see about you, a quick way to hide your screen, exporting your data, and forwarding to more than five chats. **WhatsApp Web Tools** adds them with a settings panel that lives in WhatsApp's own sidebar. There's no pop-up and no account, and nothing leaves your browser.

## Features

### 🔒 Privacy
| Feature | What it does |
|---|---|
| **Hold read receipts** | Read messages, play voice notes and view statuses without sending blue ticks. A **Mark as read** button (double tick with a count, in the chat header) sends them when you choose. Optional confirmation, and a marker on chats with held receipts. |
| **Auto-send on reply** | Replying in a chat sends that chat's held receipts, since a reply means you've read it. |
| **Hide "online"** | WhatsApp stops announcing you as online. |
| **Hide "typing…"** | Contacts don't see "typing…" or "recording audio…". |

### 💬 Messages & chats
| Feature | What it does |
|---|---|
| **Restore deleted messages** | Messages deleted for everyone stay readable, marked in red, **including photos, videos, voice notes and documents**. |
| **Keep view-once media** | View-once photos, videos and voice notes can be opened again and saved. |
| **Device of each message** | A small label shows whether a message came from Android, iPhone or Web/Desktop. |
| **Status download** | A download button in the status viewer. |
| **Group badge** | A small group icon on every group's photo, so groups stand out. |
| **New side bar** | Chats · Archive · Communities · Calls · Status · Channels, then Meta AI and Editor. |
| **Archive with search** | An Archive button in the side bar (with an unread count) opens your archived chats with their own search bar. |
| **Meta AI side panel** | Meta AI opens on the right as its own chat, while the chat you have open stays open. |
| **Statistics** | A Statistics button under the tools button opens a full-width page of counts, tables and charts about your chats, contacts, groups, messages and activity (with an hour × weekday heatmap), filtered by time. A **Full scan** loads older messages in the background while you keep using WhatsApp. |
| **Resizable chat list** | Drag the edge of the chat list to make it wider or narrower. |

### 📨 Forwarding
| Feature | What it does |
|---|---|
| **Forward to more chats** | Pick up to 50 chats instead of 5. Messages go out **5 chats at a time with a short pause**, with progress and Cancel. |
| **Your Lists in one click** | Your WhatsApp Lists appear under the search box. One click ticks every chat in a list. The chat you're forwarding from is skipped. |

<img src="docs/screenshots/forward.png" alt="List chips in the forward dialog" width="100%">

### ✍️ Editor
| Feature | What it does |
|---|---|
| **Text styles** | Bold, italic, strikethrough, monospace, code and quotes in **WhatsApp's own formatting** (default), or Unicode Sans / Serif styles, plus 20+ Unicode fonts (Script, Fraktur, Double-struck, Bubble, Small caps…). |
| **Lists, symbols, emoji** | 20+ list styles and emoji lists, a symbol / emoji / currency / kaomoji picker, and "type `:` for emoji". |
| **Smart Paste** | Keeps bold, italic and lists when pasting from Google Docs, Word, Notion or Markdown. |
| **Drafts** | Save drafts with folders, tags and a Ready status; search and filter them. |
| **Previews** | See the text as a WhatsApp message, a LinkedIn post (with the “…more” cut and a hook check), or on X, Threads and Facebook. |
| **Send** | Put the text in the open chat's message box, or send it to chosen chats **one at a time, 1–4 seconds apart**, with progress and Cancel. |
| **LinkedIn** | On linkedin.com: a styles toolbar, a live feed preview, a comment preview, saving posts, and insights on your own posts. Saved posts and insights show in the Editor's Library. |

### 🙈 Privacy blur
| Feature | What it does |
|---|---|
| **Blur on screen** | Blurs messages, chat previews, media, profile photos and names until you point at them. Each item has its own strength. |
| **Blur when idle** | Blurs the whole window after a set time without activity. |
| **Alt + X** | Turns privacy blur on or off instantly. |

<img src="docs/screenshots/blur.png" alt="Privacy blur on the chat list and messages" width="100%">

### 📤 Export
| Feature | What it does |
|---|---|
| **Contacts / chat list** | Excel (`.xlsx`), CSV or vCard, with filters: business accounts, unread, country, label, unsaved numbers. |
| **Group members** | Members of the groups you pick: all, or unsaved numbers only, with or without admins. |
| **Chat history** | One chat as a readable HTML transcript (with optional media), Excel or CSV, for any date range. |

<table>
<tr>
<td><img src="docs/screenshots/chats.png" alt="Chats tab with the Forward settings and the forwarding progress line"></td>
<td><img src="docs/screenshots/export.png" alt="Export tab"></td>
</tr>
</table>

## Install

1. Download **`whatsapp-web-tools-v1.2.1.zip`** from the [latest release](https://github.com/soumyasubham-ssr/whatsapp-web-tools/releases/latest) and unzip it.
2. Open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped `whatsapp-web-tools` folder.
4. Open (or reload) [web.whatsapp.com](https://web.whatsapp.com).
5. Click the **sliders icon** in WhatsApp's left icon bar to open the panel.

> **About the `.crx` file:** the release also includes a signed `.crx` package. Chrome only installs `.crx` files from the Chrome Web Store, or through your organisation's policies, so for everyone else the ZIP above is the way to install.

**Updating:** download the new ZIP, replace the folder, and click ↻ on the extension's card in `chrome://extensions`.

Works in Chrome 111+ and other Chromium browsers (Edge, Brave, Opera).

## Privacy

- **Everything stays in your browser.** No servers, no analytics, no accounts. The extension makes no network requests of its own.
- **One permission:** `storage`, to remember your settings. It runs only on `web.whatsapp.com` and, for the Editor's LinkedIn features, `www.linkedin.com` (Chrome asks you to allow that when you update).
- LinkedIn saved posts and post numbers are kept in your browser only, with **Clear** buttons in the Editor tab.
- Kept deleted messages and media are stored in your browser only (capped, with a **Clear** button), and so are exported files.
- Statistics are worked out on your computer. A full scan saves only totals per day (no message text), in your browser, with a **Clear** button.
- Every feature is a switch, and the more invasive ones are **off by default**.

## Good to know

- WhatsApp Web Tools is an independent project. It is **not affiliated with, endorsed by or connected to WhatsApp or Meta**. "WhatsApp" is a trademark of its owner.
- Some features change how the WhatsApp client behaves (receipts, presence, deleted and view-once messages, forwarding limits). That may be against **WhatsApp's Terms of Service** and could put your account at risk. Forwarding to more chats and sending Editor text to many chats are paced on purpose, but **use them responsibly and at your own risk**.
- WhatsApp changes its web app often. When it does, a feature that can't find what it needs **turns itself off and shows "Not available"** in the panel, and WhatsApp keeps working normally.

## How it works

Plain JavaScript and CSS, Manifest V3, **no build step and no dependencies**.

```
extension/
├── manifest.json
├── settings.js / .css        settings panel (the single owner of your settings)
├── resizer.js, blur.js, …    page-layout features (Chrome's isolated world)
├── page/                     features that work inside WhatsApp's own code (MAIN world)
│   ├── bridge.js             settings and actions bridge
│   ├── wa.js                 one access layer to WhatsApp's internals; every hook fails open
│   └── read-receipts.js, deleted.js, forward.js, export-*.js, stats*.js, …
└── icons/
```

The design notes, decisions and what each feature hooks are in [`docs/`](docs/):
- [PROJECT.md](docs/PROJECT.md) — architecture and decisions
- [REQUIREMENTS.md](docs/REQUIREMENTS.md) — features and status
- [WA_INTERNALS.md](docs/WA_INTERNALS.md) — the WhatsApp internals each feature uses
- [CHANGELOG.md](docs/CHANGELOG.md) — every change

## Contributing

Issues and pull requests are welcome. To work on the code, load the `extension/` folder unpacked. After changing a file, click ↻ on the extension's card and reload WhatsApp. Please keep the project's rules:
- no class names from WhatsApp (use `data-testid`, `aria-label`, `role`);
- every hook fails open;
- everything we add to the page is prefixed with `wab-`.

## License

[MIT](LICENSE) © soumyasubham-ssr
