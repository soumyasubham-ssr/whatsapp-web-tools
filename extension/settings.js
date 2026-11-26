/* WhatsApp Web Tools — F10: settings panel in WhatsApp's left column (TASK-011)
 * (replaces the F2 popup of TASK-002; the rail button stays)
 *
 * Isolated-world content script. Owns the `wabSettings` object in
 * chrome.storage.local and sends it to MAIN-world page scripts through
 * window.postMessage (see page/bridge.js, docs/tasks/TASK-002 and TASK-011).
 *
 * Later tasks add settings by adding entries to SCHEMA only.
 * The panel body is split into tabs (TASK-022): TABS → SECTIONS (each has a
 * `tab`) → SCHEMA entries (each has a `section`).
 */
(() => {
  'use strict';
  if (window.__wabSettingsLoaded) return;
  window.__wabSettingsLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes its page) ----
  const WA = {
    side: '#side', // chat list; its parent is the chat list column
    main: '#main', // open conversation
    mainTitle: '#main header span[title], #main header [title]',
    navButton: 'button[data-navbar-item]', // buttons in the left nav rail
    navButtonFallback: 'header button[aria-label]',
  };

  // ---- tabs (TASK-022), in display order (a tab with no visible section is hidden) ----
  const TABS = [
    { id: 'privacy', title: 'Privacy',
      icon: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 9.5C8 19.3 5 15.5 5 11V6z"/><path d="M9 12l2 2 4-4"/>' },
    { id: 'blur', title: 'Blur',
      icon: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/>' },
    { id: 'chats', title: 'Chats',
      icon: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>' },
    { id: 'editor', title: 'Editor', // F27–F29 (TASK-026)
      icon: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>' },
    { id: 'export', title: 'Export',
      icon: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>' },
    { id: 'about', title: 'About',
      icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 7.6v.4"/>' },
    { id: 'debug', title: 'Developer',
      icon: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>' },
  ];
  const TAB_KEY = 'wabPanelTab'; // chrome.storage.local: id of the last open tab

  // ---- sections, in display order inside their tab (a section with no entries is hidden) ----
  const SECTIONS = [
    { id: 'privacy', tab: 'privacy', title: 'Privacy' },
    { id: 'blur', tab: 'blur', title: 'Blur' },
    { id: 'chatlist', tab: 'chats', title: 'Chat list' }, // F21/F22 (TASK-023)
    { id: 'messages', tab: 'chats', title: 'Messages' },
    { id: 'forward', tab: 'chats', title: 'Forward' }, // F23 (TASK-024)
    { id: 'status', tab: 'chats', title: 'Status' },
    { id: 'edGeneral', tab: 'editor', title: 'Editor' }, // F27/F28 (TASK-026)
    { id: 'edStyles', tab: 'editor', title: 'Text styles' },
    { id: 'edLinkedIn', tab: 'editor', title: 'LinkedIn' }, // F29
    { id: 'export', tab: 'export', title: 'Export' },
    { id: 'about', tab: 'about', title: 'About', custom: true }, // built by buildAbout(), not from SCHEMA
    { id: 'debug', tab: 'debug', title: 'Developer test' },
  ];

  /* ---- settings schema: the single source for rendering, defaults, merge() ----
   * { key, section, type: 'bool'|'number'|'enum'|'multi'|'date'|'action', default, title, desc,
   *   parent?, min?, max?, step?, unit?, options?: [{ value, label }], button?, confirm? }
   * - confirm (actions): question asked before the action starts.
   * - page scripts can show a live line under any row with __wab.reportInfo(key, text).
   * - bool/number/enum entries are stored in wabSettings[key].
   * - action entries are buttons; their option controls are entries with
   *   parent = the action's key (stored like any other setting) and are sent
   *   as `options` when the action starts. The page script registers the
   *   handler with __wab.onAction(key, handler).
   * - a child of a bool entry is disabled while the parent is off.
   * - multi (TASK-019): searchable checkbox list with "Select all"; value = array of
   *   chosen values; choices come from the page (dynamic, with an optional hint).
   *   single: true → radio list, one value (TASK-020).
   * - date (TASK-020): 'YYYY-MM-DD' or '' (no limit), with a Clear button. */
  const SCHEMA = [
    { key: 'blockReadReceipts', section: 'privacy', type: 'bool', default: true,
      title: "Don't send read confirmations",
      desc: 'Blocked messages will be marked with a button. Also works for stories and audio messages.' },
    { key: 'autoReceiptOnReply', section: 'privacy', type: 'bool', default: true, parent: 'blockReadReceipts',
      title: 'Auto-Send receipts on reply',
      desc: 'Automatically mark messages as read when replying in a chat' },
    { key: 'confirmMarkRead', section: 'privacy', type: 'bool', default: false, parent: 'blockReadReceipts',
      title: 'Ask before marking as read',
      desc: 'Shows a confirmation before "Mark as read" sends the held receipts. Replies never ask.' },
    { key: 'markHeldChats', section: 'privacy', type: 'bool', default: true, parent: 'blockReadReceipts',
      title: 'Mark chats with held receipts',
      desc: 'Shows an icon in the chat list on chats whose senders still see grey ticks' },
    { key: 'hideOnline', section: 'privacy', type: 'bool', default: false,
      title: 'Hide "online" status',
      desc: "Stops sending presence updates. Will prevent you from seeing others' online status." },
    { key: 'hideTyping', section: 'privacy', type: 'bool', default: false,
      title: 'Hide "typing..." status',
      desc: 'Stops sending typing updates.' },
    // F21/F22 chat list extras (TASK-023): page/chatlist.js
    { key: 'groupBadge', section: 'chatlist', type: 'bool', default: true,
      title: 'Group badge on photos',
      desc: "Adds a small group icon to the corner of every group's photo" },
    // F25/F26 (TASK-026): page/rail.js, page/meta-ai.js — replaces F22 'archivedButton'
    { key: 'railReorder', section: 'chatlist', type: 'bool', default: true,
      title: 'Side bar order',
      desc: 'Chats, Archive, Communities, Calls, Status, Channels, then Meta AI and Editor' },
    { key: 'railArchive', section: 'chatlist', type: 'bool', default: true,
      title: 'Archive in the side bar',
      desc: 'Opens your archived chats with a search bar. Hides the Archived row from the chat list.' },
    { key: 'metaAiPanel', section: 'chatlist', type: 'bool', default: true,
      title: 'Meta AI in a side panel',
      desc: 'Meta AI opens on the right as its own chat, next to the chat you have open' },
    // F30 (TASK-027): page/stats-data.js, page/stats.js
    { key: 'statsRail', section: 'chatlist', type: 'bool', default: true,
      title: 'Statistics in the side bar',
      desc: 'Charts and counts about your chats, contacts, groups and messages. Everything is worked out on this computer.' },
    { key: 'statsScanSpeed', section: 'chatlist', type: 'enum', default: 'gentle', parent: 'statsRail',
      options: [{ value: 'gentle', label: 'Gentle' }, { value: 'normal', label: 'Normal' }],
      title: 'Full scan speed', desc: 'Gentle loads older messages more slowly and keeps WhatsApp smoother' },
    { key: 'statsClearScan', section: 'chatlist', type: 'action', button: 'Clear', parent: 'statsRail',
      confirm: 'Delete the saved full-scan results from this browser? Your messages are not touched.',
      title: 'Clear saved scan results', desc: 'Saved totals only, never message text' },
    { key: 'restoreDeleted', section: 'messages', type: 'bool', default: false,
      title: 'Restore deleted messages',
      desc: 'Marks deleted messages in red' },
    { key: 'restoreDeletedMedia', section: 'messages', type: 'bool', default: true, parent: 'restoreDeleted',
      title: 'Also keep deleted media',
      desc: 'Keeps photos, videos, voice messages, stickers and documents that are deleted for everyone, so you can view and download them' },
    // top-level so it stays usable while F6 is off; listed right after F6 so it shows under it
    { key: 'showDevice', section: 'messages', type: 'bool', default: true,
      title: 'Show device of messages',
      desc: 'Shows whether each new message was sent from a phone or a computer' },
    // F11 (TASK-021): page/view-once.js; media shares the F12 store and cap
    { key: 'keepViewOnce', section: 'messages', type: 'bool', default: false,
      title: 'Keep view-once messages',
      desc: 'Lets you open view-once photos, videos and voice messages again and save them. The sender is not told.' },
    // top-level so it stays usable while F6/F11 are off; shared by F6, F12 and F11
    { key: 'clearDeletedStorage', section: 'messages', type: 'action', button: 'Clear kept media',
      confirm: 'Delete all saved deleted messages, deleted media and kept view-once media from this browser? This cannot be undone.',
      title: 'Saved messages and media',
      desc: 'Deleted messages and kept view-once media, in this browser only. Media: at most 200 MB or 300 items, oldest removed first.' },
    // F23 (TASK-024): page/forward.js
    { key: 'forwardBoost', section: 'forward', type: 'bool', default: false,
      title: 'Forward to more chats',
      desc: 'Lets you pick more than 5 chats when forwarding. Sends 5 at a time with a short pause.' },
    { key: 'forwardMax', section: 'forward', type: 'number', default: 20, min: 5, max: 50, step: 5, unit: ' chats',
      parent: 'forwardBoost', title: 'Most chats per forward', desc: '' },
    // F24 (TASK-025): page/forward-lists.js; top-level so it works with WhatsApp's own limit too
    { key: 'forwardListChips', section: 'forward', type: 'bool', default: true,
      title: 'Lists in the forward dialog',
      desc: 'Shows your Lists under the search box. Click one to tick all its chats.' },
    // F14 privacy blur (TASK-015): read by blur.js; each item has a strength slider under it
    { key: 'privacyBlur', section: 'blur', type: 'bool', default: false,
      title: 'Privacy blur',
      desc: 'Blur chosen content until you point at it.' },
    ...[
      ['blurMessages', 'Messages in the open chat', true, 8, 20],
      ['blurPreviews', 'Last-message previews in the chat list', true, 6, 20],
      ['blurMedia', 'Photos, videos and stickers', true, 14, 40],
      ['blurGallery', 'Thumbnails strip in the media viewer', true, 10, 40],
      ['blurAvatars', 'Profile photos', true, 6, 20],
      ['blurNames', 'Contact and group names', false, 6, 20],
    ].flatMap(([key, title, def, px, max]) => [
      { key, section: 'blur', type: 'bool', default: def, parent: 'privacyBlur', title, desc: '' },
      { key: key + 'Px', section: 'blur', type: 'number', default: px, min: 2, max, step: 1, unit: ' px', parent: key,
        title: 'Strength', desc: '' },
    ]),
    { key: 'blurInput', section: 'blur', type: 'bool', default: false, parent: 'privacyBlur',
      title: 'Typing box', desc: 'Makes the text you type faint (not blurred), so typing still works' },
    { key: 'blurNoDelay', section: 'blur', type: 'bool', default: false, parent: 'privacyBlur',
      title: 'Reveal instantly', desc: 'No fade-in delay when you point at blurred content' },
    { key: 'blurUnblurOnAppHover', section: 'blur', type: 'bool', default: false, parent: 'privacyBlur',
      title: 'Show everything while the mouse is over WhatsApp', desc: 'Blur only applies when the pointer leaves the window' },
    // F16 (TASK-017): top-level so it works while privacy blur is off (it turns it on)
    { key: 'blurShortcut', section: 'blur', type: 'bool', default: true,
      title: 'Keyboard shortcut',
      desc: 'Press Alt+X to turn privacy blur on or off.' },
    // F15 blur when idle (TASK-016): independent of the privacy blur switch
    { key: 'blurOnIdle', section: 'blur', type: 'bool', default: false,
      title: 'Blur when idle',
      desc: 'Blur the whole window after a period without mouse or keyboard activity.' },
    { key: 'idleSeconds', section: 'blur', type: 'number', default: 60, min: 10, max: 600, step: 5, unit: ' s',
      parent: 'blurOnIdle', title: 'After', desc: '' },
    { key: 'idleBlurPx', section: 'blur', type: 'number', default: 16, min: 4, max: 40, step: 1, unit: ' px',
      parent: 'blurOnIdle', title: 'Strength', desc: '' },
    // F17 export contacts (TASK-018): handler in page/export-contacts.js
    { key: 'export-contacts', section: 'export', type: 'action', button: 'Export',
      title: 'Export contacts',
      desc: 'Saves a file to this computer. Nothing is sent anywhere.' },
    { key: 'exportContactsSource', section: 'export', type: 'enum', default: 'chats', parent: 'export-contacts',
      options: [{ value: 'chats', label: 'Chat list' }, { value: 'contacts', label: 'All contacts' }],
      title: 'Source', desc: '' },
    { key: 'exportContactsAccount', section: 'export', type: 'enum', default: 'all', parent: 'export-contacts',
      options: [{ value: 'all', label: 'All' }, { value: 'business', label: 'Business only' }],
      title: 'Account type', desc: '' },
    { key: 'exportContactsUnread', section: 'export', type: 'bool', default: false, parent: 'export-contacts',
      title: 'Only chats with unread messages', desc: 'Chat list source only' },
    { key: 'exportContactsCountry', section: 'export', type: 'enum', default: 'all', parent: 'export-contacts',
      options: [{ value: 'all', label: 'All' }], dynamic: true,
      title: 'Country', desc: 'By calling code' },
    { key: 'exportContactsLabel', section: 'export', type: 'enum', default: 'all', parent: 'export-contacts',
      options: [{ value: 'all', label: 'All' }], dynamic: true, hideIfEmpty: true,
      title: 'Label', desc: 'WhatsApp Business labels' },
    { key: 'exportContactsUnsaved', section: 'export', type: 'bool', default: false, parent: 'export-contacts',
      title: 'Only unsaved numbers', desc: '' },
    { key: 'exportContactsFormat', section: 'export', type: 'enum', default: 'xlsx', parent: 'export-contacts',
      options: [{ value: 'xlsx', label: 'Excel (.xlsx)' }, { value: 'csv', label: 'CSV' }, { value: 'vcf', label: 'vCard (.vcf)' }],
      title: 'Format', desc: '' },
    // F18 export group members (TASK-019): handler in page/export-group-members.js
    { key: 'export-group-members', section: 'export', type: 'action', button: 'Export',
      title: 'Export group members',
      desc: 'Saves a file to this computer. Member lists not loaded yet are asked from WhatsApp, one group per second.' },
    { key: 'exportGroupsSelected', section: 'export', type: 'multi', default: [], parent: 'export-group-members',
      dynamic: true, noun: 'group', title: 'Groups', desc: '' },
    { key: 'exportGroupsMembers', section: 'export', type: 'enum', default: 'all', parent: 'export-group-members',
      options: [{ value: 'all', label: 'All' }, { value: 'unsaved', label: 'Unsaved numbers only' }],
      title: 'Members', desc: '' },
    { key: 'exportGroupsNoAdmins', section: 'export', type: 'bool', default: false, parent: 'export-group-members',
      title: 'Exclude admins', desc: '' },
    { key: 'exportGroupsFormat', section: 'export', type: 'enum', default: 'xlsx', parent: 'export-group-members',
      options: [{ value: 'xlsx', label: 'Excel (.xlsx)' }, { value: 'csv', label: 'CSV' }, { value: 'vcf', label: 'vCard (.vcf)' }],
      title: 'Format', desc: '' },
    // F19 export chat history (TASK-020): handler in page/export-chat.js
    { key: 'export-chat', section: 'export', type: 'action', button: 'Export',
      title: 'Export chat history',
      desc: 'Saves a file to this computer. Older messages are loaded from WhatsApp in batches; nothing is sent or marked as read.' },
    { key: 'exportChatId', section: 'export', type: 'multi', single: true, default: ['__open__'], parent: 'export-chat',
      dynamic: true, noun: 'chat', title: 'Chat', desc: '' },
    { key: 'exportChatFrom', section: 'export', type: 'date', default: '', parent: 'export-chat',
      title: 'From', desc: 'Empty = from the first message WhatsApp Web can load' },
    { key: 'exportChatTo', section: 'export', type: 'date', default: '', parent: 'export-chat',
      title: 'To', desc: 'Empty = up to now' },
    { key: 'exportChatFormat', section: 'export', type: 'enum', default: 'html', parent: 'export-chat',
      options: [{ value: 'html', label: 'HTML' }, { value: 'xlsx', label: 'Excel (.xlsx)' }, { value: 'csv', label: 'CSV' }],
      title: 'Format', desc: '' },
    { key: 'exportChatMedia', section: 'export', type: 'bool', default: false, parent: 'export-chat',
      title: 'Include media', desc: 'HTML only. Media up to 1 MB is put inside the file; larger files are saved next to it.' },
    { key: 'exportChatSpeed', section: 'export', type: 'enum', default: 'safe', parent: 'export-chat',
      options: [{ value: 'safe', label: 'Safe (slower)' }, { value: 'fast', label: 'Fast' }],
      title: 'Speed', desc: 'How quickly older messages are loaded' },
    { key: 'statusDownload', section: 'status', type: 'bool', default: true,
      title: 'Allow status downloading',
      desc: 'Adds a button to download statuses' },
    // F27/F28 Editor (TASK-026): editor/editor.js, page/editor-send.js
    { key: 'editorRail', section: 'edGeneral', type: 'bool', default: true,
      title: 'Editor button in the side bar',
      desc: 'Opens the Editor on the right. Sending to many chats uses Chats → Forward → Most chats per forward as its limit, one chat every 1–4 seconds.' },
    { key: 'edSmartPaste', section: 'edGeneral', type: 'bool', default: true,
      title: 'Smart Paste', desc: 'Keeps bold, italic and lists when pasting from Google Docs, Word, Notion and Markdown' },
    { key: 'edMarkdown', section: 'edGeneral', type: 'bool', default: true,
      title: 'Markdown as you type', desc: 'Converts **bold**, __underline__ and ~~strikethrough~~ as you type' },
    { key: 'edColonEmoji', section: 'edGeneral', type: 'bool', default: true,
      title: 'Type : for emoji', desc: 'Type a colon and a word to insert emoji, kaomoji and symbols' },
    { key: 'edFontSize', section: 'edGeneral', type: 'number', default: 14, min: 12, max: 20, step: 1, unit: ' px',
      title: 'Font size', desc: 'Text size in the Editor' },
    ...[
      ['edBold', 'Preferred bold', '*bold*', '𝗯𝗼𝗹𝗱', '𝐛𝐨𝐥𝐝'],
      ['edItalic', 'Preferred italic', '_italic_', '𝘪𝘵𝘢𝘭𝘪𝘤', '𝑖𝑡𝑎𝑙𝑖𝑐'],
      ['edBoldItalic', 'Preferred bold + italic', '*_both_*', '𝙗𝙤𝙩𝙝', '𝒃𝒐𝒕𝒉'],
    ].map(([key, title, wa, sans, serif]) => ({
      key, section: 'edStyles', type: 'enum', default: 'whatsapp', title,
      desc: 'Used by the toolbar button and the keyboard shortcut. WhatsApp formatting stays searchable; on LinkedIn it falls back to Sans.',
      options: [{ value: 'whatsapp', label: 'WhatsApp  ' + wa }, { value: 'sans', label: 'Sans  ' + sans }, { value: 'serif', label: 'Serif  ' + serif }],
    })),
    // F29 LinkedIn (TASK-026): linkedin/li.js runs on linkedin.com and reads these
    { key: 'liToolbar', section: 'edLinkedIn', type: 'bool', default: true,
      title: 'Toolbar on LinkedIn', desc: 'Styles toolbar when you select text in a post or comment' },
    { key: 'liDockedToolbar', section: 'edLinkedIn', type: 'bool', default: false, parent: 'liToolbar',
      title: 'Always show it in the post window', desc: 'Instead of the floating toolbar' },
    { key: 'liPreview', section: 'edLinkedIn', type: 'bool', default: true,
      title: 'Live feed preview', desc: 'A "Feed preview" button next to Post' },
    { key: 'liFold', section: 'edLinkedIn', type: 'bool', default: true,
      title: '“…more” cut in preview', desc: 'In an expanded preview, mark where the feed cuts the post' },
    { key: 'liHook', section: 'edLinkedIn', type: 'bool', default: true,
      title: 'Hook check', desc: 'Grade the first lines of your post under the preview' },
    { key: 'liCommentPreview', section: 'edLinkedIn', type: 'bool', default: true,
      title: 'Comment preview', desc: 'See your comment before you send it' },
    { key: 'liSavePosts', section: 'edLinkedIn', type: 'bool', default: true,
      title: 'Save posts', desc: 'A bookmark on each post. Saved posts are in Editor → Library.' },
    { key: 'liInsights', section: 'edLinkedIn', type: 'bool', default: true,
      title: 'Post insights', desc: 'Reads the numbers LinkedIn shows on your own posts (your activity page). Stored only in this browser.' },
    { key: 'edClearSaved', section: 'edLinkedIn', type: 'action', button: 'Clear', confirm: 'Delete all saved LinkedIn posts from this browser?',
      title: 'Clear saved posts', desc: '' },
    { key: 'edClearInsights', section: 'edLinkedIn', type: 'action', button: 'Clear', confirm: 'Delete all collected post numbers?',
      title: 'Clear post insights', desc: '' },
  ];

  // Test entries proving the slider and the action bridge (TASK-011 acceptance).
  // Shown only when localStorage.wabDebug === '1' on web.whatsapp.com.
  const DEBUG = (() => {
    try {
      return localStorage.getItem('wabDebug') === '1';
    } catch {
      return false;
    }
  })();
  if (DEBUG) {
    SCHEMA.push(
      { key: 'debugLevel', section: 'debug', type: 'number', default: 40, min: 0, max: 100, step: 5, unit: '%',
        title: 'Test slider', desc: 'Stored and sent to page scripts like any setting.' },
      { key: 'debugMode', section: 'debug', type: 'enum', default: 'fast',
        options: [{ value: 'fast', label: 'Fast' }, { value: 'slow', label: 'Slow' }],
        title: 'Test select', desc: 'Speed of the test action.' },
      { key: 'debug-count', section: 'debug', type: 'action', button: 'Run test',
        title: 'Test action', desc: 'Counts up in the page script with progress; can be cancelled.' },
      { key: 'debugSteps', section: 'debug', type: 'number', parent: 'debug-count', default: 10, min: 1, max: 30, step: 1,
        unit: ' steps', title: 'Steps', desc: 'How many steps the test action runs.' }
    );
  }

  const STORE_KEY = 'wabSettings';
  // keys other scripts may change with { type: 'set-setting', key, value } (TASK-017)
  const SETTABLE = new Set(['privacyBlur', 'edColonEmoji']); // edColonEmoji: the Editor's "Turn off" link (TASK-026)
  const BY_KEY = new Map(SCHEMA.map((e) => [e.key, e]));
  const VALUE_ENTRIES = SCHEMA.filter((e) => e.type !== 'action');
  const DEFAULTS = Object.fromEntries(VALUE_ENTRIES.map((e) => [e.key, e.default]));
  const optValues = (e) => (e.options || []).map((o) => (typeof o === 'object' ? o.value : o));
  const optLabel = (o) => (typeof o === 'object' ? o.label || String(o.value) : String(o));

  let settings = { ...DEFAULTS };
  let currentTab = 'privacy'; // replaced by the stored tab in load()
  const status = {}; // key -> { available, reason } reported by page scripts
  const info = {}; // key -> live text reported by page scripts
  const dynOptions = {}; // key -> [{ value, label }] for `dynamic` selects, reported by page scripts

  function clampNum(e, v) {
    let n = v;
    if (typeof e.min === 'number') n = Math.max(e.min, n);
    if (typeof e.max === 'number') n = Math.min(e.max, n);
    return n;
  }
  function merge(stored) {
    const out = { ...DEFAULTS };
    if (!stored || typeof stored !== 'object') return out;
    for (const e of VALUE_ENTRIES) {
      const v = stored[e.key];
      if (e.type === 'bool' && typeof v === 'boolean') out[e.key] = v;
      else if (e.type === 'number' && typeof v === 'number' && Number.isFinite(v)) out[e.key] = clampNum(e, v);
      else if (e.type === 'enum' && optValues(e).includes(v)) out[e.key] = v;
      // dynamic selects get their choices from the page later; keep any short string
      else if (e.type === 'enum' && e.dynamic && typeof v === 'string' && v.length <= 64) out[e.key] = v;
      // multi: a list of chosen values (TASK-019)
      else if (e.type === 'multi' && Array.isArray(v))
        out[e.key] = [...new Set(v.filter((x) => typeof x === 'string' && x.length <= 64))].slice(0, e.single ? 1 : 500);
      // date: 'YYYY-MM-DD' or '' (TASK-020)
      else if (e.type === 'date' && typeof v === 'string' && (v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v))) out[e.key] = v;
    }
    return out;
  }

  // ---- storage (survives "Extension context invalidated") ----
  const alive = () => {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage);
    } catch {
      return false;
    }
  };
  function load() {
    if (!alive()) return Promise.resolve({ ...DEFAULTS });
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([STORE_KEY, TAB_KEY], (r) => {
          if (r && typeof r[TAB_KEY] === 'string') currentTab = r[TAB_KEY].slice(0, 32);
          resolve(merge(r && r[STORE_KEY]));
        });
      } catch {
        resolve({ ...DEFAULTS });
      }
    });
  }
  function saveTab() {
    if (!alive()) return;
    try {
      chrome.storage.local.set({ [TAB_KEY]: currentTab });
    } catch {
      /* keep working for this page */
    }
  }
  function save() {
    if (!alive()) return;
    try {
      chrome.storage.local.set({ [STORE_KEY]: settings });
    } catch {
      /* keep working for this page */
    }
  }
  function version() {
    try {
      return chrome.runtime.getManifest().version;
    } catch {
      return '';
    }
  }
  function setValue(key, value) {
    settings = { ...settings, [key]: value };
    save();
    sendSettings();
    render();
  }

  // ---- bridge to MAIN-world page scripts ----
  const post = (msg) => window.postMessage({ source: 'wab', dir: 'to-page', ...msg }, location.origin);
  function sendSettings(hello = false) {
    post({ type: 'settings', settings: { ...settings }, hello });
  }

  const LOCAL_ACTIONS = { edClearSaved: 'wabLiSaved', edClearInsights: 'wabLiInsights' };
  const actions = new Map(); // action key -> { requestId, running, done, total, text, result, ok }
  const byRequest = new Map(); // requestId -> action key
  let reqSeq = 0;

  function startAction(key) {
    const st = actions.get(key);
    if (st && st.running) return;
    const entry = BY_KEY.get(key);
    if (entry && entry.confirm && !window.confirm(entry.confirm)) return;
    // actions on our own storage run here (TASK-026)
    if (LOCAL_ACTIONS[key]) {
      try {
        chrome.storage.local.remove(LOCAL_ACTIONS[key]);
        actions.set(key, { requestId: '', running: false, done: 0, total: 0, text: '', result: 'Cleared', ok: true });
      } catch {
        actions.set(key, { requestId: '', running: false, done: 0, total: 0, text: '', result: 'Failed', ok: false });
      }
      return render();
    }
    const options = {};
    for (const e of SCHEMA) if (e.parent === key && e.type !== 'action') options[e.key] = settings[e.key];
    const requestId = 'wab-' + Date.now().toString(36) + '-' + ++reqSeq;
    actions.set(key, { requestId, running: true, done: 0, total: 0, text: 'Starting…', result: '', ok: true });
    byRequest.set(requestId, key);
    post({ type: 'action', action: key, requestId, options });
    render();
  }
  function cancelAction(key) {
    const st = actions.get(key);
    if (!st || !st.running) return;
    st.text = 'Cancelling…';
    post({ type: 'action-cancel', requestId: st.requestId });
    render();
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-ext') return;
    if (d.type === 'get-settings') sendSettings();
    else if (d.type === 'stats-local') {
      // F30 Stats (TASK-027): counts of our own stored items, never their contents
      try {
        chrome.storage.local.get(['wabEditorDrafts', 'wabLiSaved'], (r) => {
          const n = (v) => (Array.isArray(v) ? v.length : 0);
          post({ type: 'stats-local', drafts: n(r && r.wabEditorDrafts), liSaved: n(r && r.wabLiSaved) });
        });
      } catch {
        /* extension context gone: the page shows "—" */
      }
    }
    else if (d.type === 'set-setting') {
      // TASK-017: another of our scripts asks to change a value (e.g. Alt+X → privacyBlur).
      // Any script on the page can post this, so only listed keys and valid values are accepted.
      const key = String(d.key || '');
      if (!SETTABLE.has(key) || !BY_KEY.has(key)) return;
      const v = merge({ ...settings, [key]: d.value })[key];
      if (v !== d.value || settings[key] === v) return;
      setValue(key, v); // saves, broadcasts and re-renders the panel
    }
    else if (d.type === 'feature-status' && BY_KEY.has(d.key)) {
      status[d.key] = { available: d.available !== false, reason: String(d.reason || '') };
      render();
    } else if (d.type === 'feature-options' && BY_KEY.has(d.key) && BY_KEY.get(d.key).dynamic) {
      const e = BY_KEY.get(d.key);
      const list = (Array.isArray(d.options) ? d.options : [])
        .filter((o) => o && typeof o.value === 'string' && o.value.length <= 64)
        .map((o) => ({ value: o.value, label: String(o.label || o.value).slice(0, 80), hint: String(o.hint || '').slice(0, 40) }));
      dynOptions[d.key] = list;
      if (e.type === 'multi') {
        // chosen values that no longer exist (e.g. a group you left) are dropped
        const cur = settings[d.key] || [];
        const keep = cur.filter((v) => list.some((o) => o.value === v));
        if (keep.length !== cur.length) setValue(d.key, e.single && !keep.length ? e.default : keep);
        else render();
      }
      // a stored choice that no longer exists falls back to the default
      else if (!optValues(e).includes(settings[d.key]) && !list.some((o) => o.value === settings[d.key])) setValue(d.key, e.default);
      else render();
    } else if (d.type === 'feature-info' && BY_KEY.has(d.key)) {
      info[d.key] = String(d.text || '');
      render();
    } else if (d.type === 'action-progress' || d.type === 'action-result') {
      const key = byRequest.get(d.requestId);
      const st = key && actions.get(key);
      if (!st || st.requestId !== d.requestId || !st.running) return;
      if (d.type === 'action-progress') {
        st.done = Number(d.done) || 0;
        st.total = Number(d.total) || 0;
        st.text = String(d.text || '');
      } else {
        st.running = false;
        st.ok = d.ok !== false;
        st.result = String(d.text || (st.ok ? 'Done' : 'Failed'));
        byRequest.delete(d.requestId);
      }
      render();
    }
  });

  // ---- small DOM helpers ----
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const ICON_TOOLS =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
  const ICON_BACK =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 4l1.4 1.4L7.8 11H20v2H7.8l5.6 5.6L12 20l-8-8z"/></svg>';
  const ICON_WARN =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">' +
    '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>';

  // ---- rail button ----
  let navItem = null;
  let navBtn = null;

  function buildNavItem() {
    navItem = el('div');
    navItem.id = 'wab-nav-item';
    navBtn = el('button');
    navBtn.id = 'wab-nav-btn';
    navBtn.type = 'button';
    navBtn.title = 'WhatsApp Web Tools';
    navBtn.setAttribute('aria-label', 'WhatsApp Web Tools');
    navBtn.setAttribute('aria-controls', 'wab-panel');
    navBtn.setAttribute('aria-expanded', 'false');
    navBtn.setAttribute('aria-pressed', 'false');
    navBtn.innerHTML = ICON_TOOLS;
    navBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      isOpen() ? closePanel() : openFromRail();
    });
    navItem.appendChild(navBtn);
  }

  // ---- panel ----
  let panel = null;
  let body = null; // scrolling area: overview, tab bar, tab panels
  let overview = null;
  let tabBar = null;
  let tabAnchor = null;
  const tabs = []; // { id, title, btn, tp, dot, sections } — only the tabs that are shown
  let about = null; // { update() } for the About tab
  const rows = []; // { entry, update() }
  let uid = 0;

  // A titled card of SCHEMA rows (one SECTIONS entry).
  function buildSection(sec) {
    const s = el('div', 'wab-sec');
    s.setAttribute('role', 'group');
    const st = el('h2', 'wab-sec-title', sec.title);
    st.id = 'wab-sec-' + sec.id;
    s.setAttribute('aria-labelledby', st.id);
    const card = el('div', 'wab-card');
    for (const e of SCHEMA.filter((x) => x.section === sec.id && !x.parent)) {
      const row = buildRow(e, false);
      card.appendChild(row);
      // an action's options go above its button; other sub-options follow the parent row
      const into = row.querySelector('.wab-action-opts') || card;
      const addChildren = (parentKey, depth) => {
        for (const c of SCHEMA.filter((x) => x.parent === parentKey)) {
          into.appendChild(buildRow(c, depth));
          addChildren(c.key, depth + 1); // e.g. a strength slider under a sub-switch (TASK-015)
        }
      };
      addChildren(e.key, 1);
    }
    s.append(st, card);
    return s;
  }

  // About tab (TASK-022): version, shortcuts, privacy note, reset. Not SCHEMA-driven.
  function buildAbout(sec) {
    const s = el('div', 'wab-sec');
    s.setAttribute('role', 'group');
    const st = el('h2', 'wab-sec-title', sec.title);
    st.id = 'wab-sec-' + sec.id;
    s.setAttribute('aria-labelledby', st.id);
    const card = el('div', 'wab-card');
    const infoRow = (title, desc) => {
      const row = el('div', 'wab-row wab-about-row');
      const text = el('div', 'wab-row-text');
      text.append(el('div', 'wab-row-title', title));
      if (desc) text.append(el('div', 'wab-row-desc', desc));
      row.appendChild(text);
      return row;
    };

    card.appendChild(infoRow('WhatsApp Web Tools', version() ? 'Version ' + version() : ''));

    const keys = infoRow('Keyboard shortcuts');
    const list = el('dl', 'wab-keys');
    const altX = el('dd');
    const addKey = (k, dd) => {
      const dt = el('dt');
      for (const part of k) dt.appendChild(el('kbd', null, part));
      list.append(dt, dd);
    };
    addKey(['Alt', 'X'], altX);
    addKey(['Esc'], el('dd', null, 'Close this panel'));
    keys.querySelector('.wab-row-text').appendChild(list);
    card.appendChild(keys);

    card.appendChild(
      infoRow('Privacy', 'Settings are saved in this browser and apply instantly. Nothing is sent anywhere.')
    );

    const reset = infoRow('Reset all settings', 'Puts every setting back to its default. Saved deleted messages and the chat list width are kept.');
    reset.classList.add('wab-t-action');
    const box = el('div', 'wab-action');
    const btn = el('button', 'wab-btn', 'Reset');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Reset all settings');
    btn.addEventListener('click', resetAll);
    const done = el('div', 'wab-result');
    done.setAttribute('role', 'status');
    done.hidden = true;
    box.append(btn, done);
    reset.appendChild(box);
    card.appendChild(reset);

    s.append(st, card);
    about = {
      update() {
        altX.textContent = 'Privacy blur on / off' + (settings.blurShortcut ? '' : ' (shortcut is turned off in Blur)');
      },
      done(text) {
        done.textContent = text;
        done.hidden = !text;
      },
    };
    return s;
  }

  function resetAll() {
    if (!window.confirm('Reset all settings to their defaults? Saved deleted messages and the chat list width are kept.')) return;
    settings = { ...DEFAULTS };
    save();
    sendSettings();
    render();
    if (about) about.done('All settings were reset to their defaults.');
  }

  // Show one tab. focus: move keyboard focus to its tab button; remember: store the choice.
  function selectTab(id, focus = false, remember = true) {
    if (!tabs.length) return;
    const t = tabs.find((x) => x.id === id) || tabs.find((x) => x.id === 'privacy') || tabs[0];
    const changed = t.id !== currentTab;
    currentTab = t.id;
    for (const x of tabs) {
      const on = x === t;
      x.btn.setAttribute('aria-selected', String(on));
      x.btn.tabIndex = on ? 0 : -1;
      x.tp.hidden = !on;
    }
    if (focus) t.btn.focus({ preventScroll: true });
    // if the tab bar is stuck at the top, start the new tab at its top (no jump into the middle)
    if (body && changed) body.scrollTop = 0;
    if (remember && changed) saveTab();
    if (about && t.id === 'about') about.done('');
  }

  function buildPanel() {
    panel = el('section');
    panel.id = 'wab-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'region');
    panel.tabIndex = -1;
    panel.setAttribute('aria-labelledby', 'wab-panel-title');

    const head = el('header', 'wab-p-head');
    const back = el('button', 'wab-p-back');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back to chats');
    back.title = 'Back';
    back.innerHTML = ICON_BACK;
    back.addEventListener('click', () => closePanel(true));
    const h = el('h1', 'wab-p-title', 'WhatsApp Web Tools');
    h.id = 'wab-panel-title';
    const ver = el('span', 'wab-p-ver', version() ? 'v' + version() : '');
    head.append(back, h, ver);

    body = el('div', 'wab-p-body');
    overview = buildOverview();
    body.appendChild(overview.node);

    // ---- tab bar + one tabpanel per tab (TASK-022) ----
    // marks where the tab bar sits when not stuck (a stuck sticky bar's offsetTop moves with the scroll)
    tabAnchor = el('div', 'wab-tabs-anchor');
    tabAnchor.setAttribute('aria-hidden', 'true');
    body.appendChild(tabAnchor);
    tabBar = el('div', 'wab-tabs');
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Settings categories');
    // the tab bar sits between the header and the scrolling body, so the scrollbar starts below it
    tabs.length = 0;
    for (const t of TABS) {
      const secs = SECTIONS.filter(
        (s) => s.tab === t.id && (s.custom || SCHEMA.some((e) => e.section === s.id && !e.parent))
      );
      if (!secs.length) continue; // e.g. Developer without debug mode, Chat list before TASK-023
      const btn = el('button', 'wab-tab');
      btn.type = 'button';
      btn.id = 'wab-tab-' + t.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', 'wab-tp-' + t.id);
      btn.title = t.title;
      btn.innerHTML =
        '<span class="wab-tab-icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
        'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + t.icon + '</svg>' +
        '<span class="wab-tab-dot" hidden></span></span>';
      btn.appendChild(el('span', 'wab-tab-label', t.title));
      btn.addEventListener('click', () => selectTab(t.id));
      tabBar.appendChild(btn);

      const tp = el('div', 'wab-tabpanel');
      tp.id = 'wab-tp-' + t.id;
      tp.setAttribute('role', 'tabpanel');
      tp.setAttribute('aria-labelledby', btn.id);
      for (const sec of secs) tp.appendChild(sec.custom ? buildAbout(sec) : buildSection(sec));
      body.appendChild(tp);
      tabs.push({ id: t.id, title: t.title, btn, tp, dot: btn.querySelector('.wab-tab-dot'), sections: secs.map((s) => s.id) });
    }
    // Left/Right/Home/End move between tabs (WAI-ARIA tabs, automatic activation)
    tabBar.addEventListener('keydown', (e) => {
      const i = tabs.findIndex((t) => t.btn === document.activeElement);
      if (i < 0) return;
      let j = -1;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = tabs.length - 1;
      if (j < 0) return;
      e.preventDefault();
      selectTab(tabs[j].id, true);
    });
    selectTab(currentTab, false, false);

    panel.append(head, tabBar, body);
    // Keep WhatsApp's keyboard shortcuts away while focus is in the panel.
    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePanel(true);
      }
      e.stopPropagation();
    });
    render();
  }

  // Only a warning strip now: the "N of M features active" count and meter were
  // removed at the owner's request (BUG-010). Hidden while every feature is available.
  function buildOverview() {
    const node = el('div', 'wab-ov');
    const warn = el('div', 'wab-ov-warn');
    warn.setAttribute('role', 'status');
    node.append(warn);
    return {
      node,
      update() {
        const avail = (e) => !(status[e.key] && !status[e.key].available);
        const na = SCHEMA.filter((e) => !avail(e));
        node.hidden = !na.length;
        warn.hidden = !na.length;
        warn.innerHTML = '';
        if (na.length) {
          warn.insertAdjacentHTML('beforeend', ICON_WARN);
          warn.appendChild(
            el('span', null, `${na.length === 1 ? '1 feature is' : na.length + ' features are'} not available in this WhatsApp version`)
          );
        }
      },
    };
  }

  function buildRow(entry, depth) {
    const id = 'wab-r' + ++uid;
    const isChild = !!depth;
    const row = el('div', 'wab-row wab-t-' + entry.type + (isChild ? ' wab-child' : '') + (depth > 1 ? ' wab-child-' + depth : ''));
    row.dataset.key = entry.key;
    const text = el('div', 'wab-row-text');
    const titleLine = el('div', 'wab-row-titleline');
    const title = el('span', 'wab-row-title', entry.title);
    title.id = id + '-t';
    const badge = el('span', 'wab-badge', 'Not available');
    badge.id = id + '-b';
    badge.hidden = true;
    titleLine.append(title, badge);
    const desc = el('div', 'wab-row-desc', entry.desc || '');
    desc.id = id + '-d';
    const infoLine = el('div', 'wab-row-info');
    infoLine.id = id + '-i';
    infoLine.hidden = true;
    text.append(titleLine, desc, infoLine);
    row.appendChild(text);
    const describedBy = id + '-d ' + id + '-i ' + id + '-b';

    let update;
    if (entry.type === 'bool') {
      const sw = el('button', 'wab-switch');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-labelledby', title.id);
      sw.setAttribute('aria-describedby', describedBy);
      sw.appendChild(el('span', 'wab-switch-thumb'));
      sw.addEventListener('click', () => setValue(entry.key, !settings[entry.key]));
      row.addEventListener('click', (e) => {
        if (e.target.closest('button, input, select')) return;
        if (!sw.disabled) sw.click();
      });
      row.classList.add('wab-clickable');
      row.appendChild(sw);
      update = (disabled) => {
        sw.setAttribute('aria-checked', String(!!settings[entry.key]));
        sw.disabled = disabled;
      };
    } else if (entry.type === 'number') {
      const wrap = el('div', 'wab-slider');
      const input = el('input');
      input.type = 'range';
      input.min = entry.min ?? 0;
      input.max = entry.max ?? 100;
      input.step = entry.step ?? 1;
      input.setAttribute('aria-labelledby', title.id);
      input.setAttribute('aria-describedby', describedBy);
      const out = el('output', 'wab-slider-val');
      out.setAttribute('aria-hidden', 'true');
      const fmt = (v) => v + (entry.unit || '');
      input.addEventListener('input', () => {
        out.textContent = fmt(input.value);
        input.setAttribute('aria-valuetext', fmt(input.value));
        paintRange(input);
      });
      input.addEventListener('change', () => setValue(entry.key, clampNum(entry, Number(input.value))));
      wrap.append(input, out);
      row.appendChild(wrap);
      update = (disabled) => {
        if (document.activeElement !== input) input.value = settings[entry.key];
        out.textContent = fmt(input.value);
        input.setAttribute('aria-valuetext', fmt(input.value));
        input.disabled = disabled;
        paintRange(input);
      };
    } else if (entry.type === 'enum') {
      const sel = el('select', 'wab-select');
      sel.setAttribute('aria-labelledby', title.id);
      sel.setAttribute('aria-describedby', describedBy);
      // static options first, then (for `dynamic` selects) the ones the page reported
      const allOptions = () => [
        ...(entry.options || []).map((o) => ({ value: typeof o === 'object' ? o.value : o, label: optLabel(o) })),
        ...(entry.dynamic ? dynOptions[entry.key] || [] : []),
      ];
      let shownSig = '';
      const fill = () => {
        const opts = allOptions();
        const sig = JSON.stringify(opts);
        if (sig === shownSig) return;
        shownSig = sig;
        sel.textContent = '';
        for (const o of opts) {
          const opt = el('option', null, o.label);
          opt.value = String(o.value);
          sel.appendChild(opt);
        }
      };
      fill();
      sel.addEventListener('change', () => {
        const o = allOptions().find((x) => String(x.value) === sel.value);
        if (o) setValue(entry.key, o.value);
      });
      row.appendChild(sel);
      update = (disabled) => {
        fill();
        sel.value = String(settings[entry.key]);
        sel.disabled = disabled;
        if (entry.hideIfEmpty) row.hidden = !(dynOptions[entry.key] || []).length;
      };
    } else if (entry.type === 'date') {
      // TASK-020: optional date ('' = no limit), with a Clear button
      const wrap = el('div', 'wab-date');
      const input = el('input', 'wab-date-input');
      input.type = 'date';
      input.setAttribute('aria-labelledby', title.id);
      input.setAttribute('aria-describedby', describedBy);
      const clear = el('button', 'wab-btn wab-btn-small', 'Clear');
      clear.type = 'button';
      clear.setAttribute('aria-label', 'Clear ' + (entry.title || 'date'));
      input.addEventListener('change', () => {
        const v = input.value;
        if (v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v)) setValue(entry.key, v);
      });
      clear.addEventListener('click', () => setValue(entry.key, ''));
      wrap.append(input, clear);
      row.appendChild(wrap);
      update = (disabled) => {
        if (document.activeElement !== input) input.value = settings[entry.key] || '';
        input.disabled = disabled;
        clear.disabled = disabled || !settings[entry.key];
      };
    } else if (entry.type === 'multi') {
      // TASK-019: searchable checkbox list + "Select all" (acts on the items the search shows)
      const noun = entry.noun || 'item';
      const plural = (n) => `${n} ${noun}${n === 1 ? '' : 's'}`;
      const box = el('div', 'wab-multi');
      const tools = el('div', 'wab-multi-tools');
      const search = el('input', 'wab-multi-search');
      search.type = 'search';
      search.placeholder = `Search ${noun}s`;
      search.setAttribute('aria-label', `Search ${noun}s`);
      search.setAttribute('aria-controls', id + '-l');
      const allLbl = el('label', 'wab-multi-all');
      const allBox = el('input');
      allBox.type = 'checkbox';
      allLbl.append(allBox, el('span', null, 'Select all'));
      tools.append(search, allLbl);
      if (entry.single) allLbl.hidden = true; // one choice only (radio list), TASK-020
      const list = el('div', 'wab-multi-list');
      list.id = id + '-l';
      list.setAttribute('role', 'group');
      list.setAttribute('aria-labelledby', title.id);
      const empty = el('div', 'wab-multi-empty');
      const count = el('div', 'wab-multi-count');
      count.setAttribute('aria-live', 'polite');
      box.append(tools, list, empty, count);
      row.appendChild(box);

      const chosen = () => new Set(settings[entry.key] || []);
      const items = () => dynOptions[entry.key] || [];
      const visible = () => {
        const q = search.value.trim().toLowerCase();
        return q ? items().filter((o) => o.label.toLowerCase().includes(q)) : items();
      };
      let shownSig = '';
      const boxes = new Map(); // value -> checkbox
      const fill = () => {
        const vis = visible();
        const sig = search.value + '\n' + JSON.stringify(vis);
        if (sig === shownSig) return;
        shownSig = sig;
        list.textContent = '';
        boxes.clear();
        const frag = document.createDocumentFragment();
        for (const o of vis) {
          const item = el('label', 'wab-multi-item');
          const cb = el('input');
          cb.type = entry.single ? 'radio' : 'checkbox';
          if (entry.single) cb.name = id + '-r';
          cb.value = o.value;
          cb.addEventListener('change', () => {
            if (entry.single) return setValue(entry.key, [o.value]);
            const s = chosen();
            cb.checked ? s.add(o.value) : s.delete(o.value);
            setValue(entry.key, [...s]);
          });
          const name = el('span', 'wab-multi-name', o.label);
          item.append(cb, name);
          if (o.hint) item.appendChild(el('span', 'wab-multi-hint', o.hint));
          frag.appendChild(item);
          boxes.set(o.value, cb);
        }
        list.appendChild(frag);
      };
      search.addEventListener('input', () => {
        fill();
        update(row.classList.contains('wab-off') || row.classList.contains('wab-unavailable'));
      });
      allBox.addEventListener('change', () => {
        const s = chosen();
        for (const o of visible()) allBox.checked ? s.add(o.value) : s.delete(o.value);
        setValue(entry.key, [...s]);
      });
      update = (disabled) => {
        fill();
        const s = chosen();
        const vis = visible();
        let on = 0;
        for (const [v, cb] of boxes) {
          cb.checked = s.has(v);
          cb.disabled = disabled;
          if (cb.checked) on++;
        }
        allBox.checked = vis.length > 0 && on === vis.length;
        allBox.indeterminate = on > 0 && on < vis.length;
        allBox.disabled = disabled || !vis.length;
        search.disabled = disabled || !items().length;
        const total = items().length;
        empty.hidden = !!vis.length;
        empty.textContent = total ? `No ${noun}s match “${search.value.trim()}”` : `No ${noun}s found yet`;
        const picked = items().filter((o) => s.has(o.value)).length;
        if (entry.single) {
          const cur = items().find((o) => s.has(o.value));
          count.textContent = cur ? `Selected: ${cur.label}` : total ? `No ${noun} selected` : '';
        } else count.textContent = total ? `${picked} of ${plural(total)} selected` : '';
      };
    } else if (entry.type === 'action') {
      const box = el('div', 'wab-action');
      const btn = el('button', 'wab-btn wab-btn-primary', entry.button || 'Start');
      btn.type = 'button';
      btn.setAttribute('aria-describedby', title.id + ' ' + describedBy);
      btn.addEventListener('click', () => startAction(entry.key));
      const run = el('div', 'wab-run');
      const bar = el('div', 'wab-progress');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-labelledby', title.id);
      const fill = el('span');
      bar.appendChild(fill);
      const ptext = el('div', 'wab-run-text');
      ptext.setAttribute('aria-live', 'polite');
      const cancel = el('button', 'wab-btn', 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', () => cancelAction(entry.key));
      const runLine = el('div', 'wab-run-line');
      runLine.append(ptext, cancel);
      run.append(bar, runLine);
      const result = el('div', 'wab-result');
      result.setAttribute('role', 'status');
      const opts = el('div', 'wab-action-opts');
      box.append(opts, btn, run, result);
      row.appendChild(box);
      update = (disabled) => {
        const st = actions.get(entry.key);
        const running = !!(st && st.running);
        btn.hidden = running;
        // an action with a multi-choice list (e.g. groups) needs at least one choice
        const multi = SCHEMA.find((x) => x.parent === entry.key && x.type === 'multi');
        btn.disabled = disabled || (!!multi && !(settings[multi.key] || []).length);
        run.hidden = !running;
        if (running) {
          const pct = st.total > 0 ? Math.min(100, (st.done / st.total) * 100) : null;
          bar.classList.toggle('wab-indeterminate', pct == null);
          fill.style.width = pct == null ? '' : pct + '%';
          if (pct == null) bar.removeAttribute('aria-valuenow');
          else bar.setAttribute('aria-valuenow', String(Math.round(pct)));
          bar.setAttribute('aria-valuemin', '0');
          bar.setAttribute('aria-valuemax', '100');
          ptext.textContent = st.text || (st.total ? `${st.done} of ${st.total}` : 'Working…');
        }
        result.hidden = running || !st || !st.result;
        result.textContent = st && !running ? st.result : '';
        result.classList.toggle('wab-result-err', !!(st && !st.ok));
      };
    }

    rows.push({
      entry,
      update() {
        const st = status[entry.key];
        const unavailable = !!(st && !st.available);
        const parent = entry.parent && BY_KEY.get(entry.parent);
        // off when any ancestor switch is off or unavailable (rows can be nested two deep)
        let parentOff = false;
        for (let a = parent; a; a = a.parent && BY_KEY.get(a.parent)) {
          const ast = status[a.key];
          if ((a.type === 'bool' && !settings[a.key]) || (ast && !ast.available)) parentOff = true;
        }
        const parentRunning = !!parent && parent.type === 'action' && !!(actions.get(parent.key) || {}).running;
        const it = info[entry.key] || '';
        infoLine.hidden = !it;
        if (infoLine.textContent !== it) infoLine.textContent = it;
        badge.hidden = !unavailable;
        badge.title = unavailable ? st.reason || 'Not available in this WhatsApp version' : '';
        badge.textContent = 'Not available';
        if (unavailable && st.reason) badge.setAttribute('aria-label', 'Not available: ' + st.reason);
        else badge.removeAttribute('aria-label');
        row.title = unavailable && st.reason ? st.reason : '';
        row.classList.toggle('wab-unavailable', unavailable);
        row.classList.toggle('wab-off', parentOff);
        update(unavailable || parentOff || parentRunning);
      },
    });
    return row;
  }

  function paintRange(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const pct = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--wab-pct', pct + '%');
  }

  function render() {
    if (!panel) return;
    overview.update();
    for (const r of rows) r.update();
    if (about) about.update();
    // warning dot on tabs that hold a feature that is not available (TASK-022)
    for (const t of tabs) {
      const n = SCHEMA.filter((e) => t.sections.includes(e.section) && status[e.key] && !status[e.key].available).length;
      t.dot.hidden = !n;
      t.btn.setAttribute('aria-label', n ? `${t.title}, ${n === 1 ? '1 feature' : n + ' features'} not available` : t.title);
    }
  }

  // ---- placement: cover the chat list column ----
  // Live (2026-11-18): #side's parent is the chat list column, position:relative
  // with z-index 200 (its own stacking context); WhatsApp's drawers open in a
  // layer at z-index 300. Mounting inside the column covers the chat list,
  // follows F1's width, and stays below WhatsApp's drawers and modals.
  function findColumn() {
    const side = document.querySelector(WA.side);
    const col = side && side.parentElement;
    if (!col || col === document.body) return null;
    const r = col.getBoundingClientRect();
    if (r.width < 200 || r.height < 200) return null; // hidden (single-column layout with a chat open)
    return col;
  }

  function mountPanel() {
    if (!isOpen()) return;
    const col = findColumn();
    if (col) {
      if (getComputedStyle(col).position === 'static') col.style.position = 'relative';
      if (panel.parentElement !== col) col.appendChild(panel);
      panel.classList.remove('wab-sheet');
      panel.style.left = '';
      panel.style.width = '';
    } else {
      if (panel.parentElement !== document.body) document.body.appendChild(panel);
      panel.classList.add('wab-sheet');
      let left = 0;
      if (navBtn && navBtn.isConnected && !navItem.classList.contains('wab-floating')) {
        const rail = navBtn.closest('header') || navBtn;
        left = Math.round(rail.getBoundingClientRect().right);
      }
      panel.style.left = left + 'px';
      panel.style.width = `min(420px, calc(100vw - ${left}px))`;
    }
  }

  const isOpen = () => !!panel && !panel.hidden;
  let chatAtOpen = '';
  const chatKey = () => {
    const t = document.querySelector(WA.mainTitle);
    return t ? t.getAttribute('title') || t.textContent || '' : '';
  };

  // The panel lives in the chat list column. On Calls, Status, Channels, Communities or
  // Settings that column is hidden behind the tab's own view (live 2026-11-19), so the
  // panel opened invisibly (BUG-010). Switch to Chats first: the first rail button.
  const chatsRailBtn = () => document.querySelector(WA.navButton); // Chats is always first
  const onChats = () => {
    const b = chatsRailBtn();
    return !b || b.getAttribute('aria-pressed') === 'true';
  };
  let switching = false;
  function openFromRail() {
    if (onChats()) return openPanel();
    if (switching) return;
    switching = true;
    chatsRailBtn().click();
    const until = Date.now() + 3000;
    const wait = () => {
      if (onChats() && findColumn()) {
        switching = false;
        // one more frame so the other tab's view is gone before we mount
        return requestAnimationFrame(() => openPanel());
      }
      if (Date.now() > until) {
        switching = false;
        return openPanel(); // best effort
      }
      setTimeout(wait, 50);
    };
    wait();
  }

  function openPanel() {
    if (!document.querySelector(WA.side)) return;
    if (!panel) buildPanel();
    render();
    panel.hidden = false;
    mountPanel();
    chatAtOpen = chatKey();
    navBtn && navBtn.setAttribute('aria-expanded', 'true');
    navBtn && navBtn.setAttribute('aria-pressed', 'true');
    navItem && navItem.classList.add('wab-active');
    // Focus the panel itself: Tab then reaches the back arrow and the controls in
    // visual order, and a mouse click doesn't leave a focus ring on the back arrow.
    panel.focus({ preventScroll: true });
  }

  function closePanel(restoreFocus = false) {
    if (!panel || panel.hidden) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    if (panel.isConnected) panel.remove();
    navBtn && navBtn.setAttribute('aria-expanded', 'false');
    navBtn && navBtn.setAttribute('aria-pressed', 'false');
    navItem && navItem.classList.remove('wab-active');
    if ((restoreFocus || hadFocus) && navBtn && navBtn.isConnected) navBtn.focus({ preventScroll: true });
  }

  // Another rail button (Chats, Status, Settings/You…) → WhatsApp shows its own view; close ours.
  document.addEventListener(
    'click',
    (e) => {
      if (!isOpen()) return;
      const b = e.target.closest && e.target.closest(WA.navButton);
      if (b && !b.closest('#wab-nav-item')) closePanel();
      // our own rail buttons: Archive opens in the same column (TASK-026); Stats covers it (TASK-027)
      else if (e.target.closest && e.target.closest('[data-wab-rail="archive"], [data-wab-rail="stats"]')) closePanel();
    },
    true
  );
  // Escape closes the panel when focus isn't inside some WhatsApp dialog.
  document.addEventListener(
    'keydown',
    (e) => {
      if (!isOpen() || e.key !== 'Escape') return;
      const a = document.activeElement;
      if (a && a !== document.body && !panel.contains(a) && a !== navBtn) return;
      closePanel(true);
      e.stopPropagation();
    },
    true
  );

  // ---- place the button in WhatsApp's left nav rail ----
  // The rail has a top group (Chats, Calls, Status…) and a bottom group
  // (Send feedback, Media, …, You). We go at the top of the bottom group.
  function findBottomGroup() {
    let sel = WA.navButton;
    let btns = [...document.querySelectorAll(sel)];
    if (!btns.length) btns = [...document.querySelectorAll((sel = WA.navButtonFallback))];
    btns = btns.filter((b) => !b.closest('#wab-nav-item'));
    if (!btns.length) return null;
    let item = btns[btns.length - 1];
    while (item.parentElement && item.parentElement.querySelectorAll(sel).length < 2) item = item.parentElement;
    return item.parentElement || null;
  }

  function placeNavItem() {
    if (!document.querySelector(WA.side)) {
      if (navItem && navItem.isConnected) navItem.remove();
      closePanel();
      return;
    }
    if (!navItem) buildNavItem();
    const group = findBottomGroup();
    if (group) {
      navItem.classList.remove('wab-floating');
      if (navItem.parentElement !== group || group.firstElementChild !== navItem) {
        group.insertBefore(navItem, group.firstElementChild);
      }
    } else if (!navItem.isConnected || !navItem.classList.contains('wab-floating')) {
      navItem.classList.add('wab-floating');
      document.body.appendChild(navItem);
    }
  }

  function tick() {
    placeNavItem();
    if (!isOpen()) return;
    const k = chatKey();
    if (k && k !== chatAtOpen) {
      closePanel(); // a chat was opened
      return;
    }
    chatAtOpen = k;
    mountPanel(); // re-attach after WhatsApp re-renders; switch column/sheet when the layout changes
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      tick();
    });
  }

  // ---- start ----
  async function init() {
    settings = await load();
    sendSettings(true);
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[STORE_KEY]) return;
        settings = merge(changes[STORE_KEY].newValue);
        render();
        sendSettings();
      });
    } catch {
      /* extension context gone */
    }
    new MutationObserver((muts) => {
      // ignore changes inside our own panel (progress updates)
      if (panel && muts.every((m) => panel.contains(m.target))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    placeNavItem();
  }

  init();
})();
