/* WhatsApp Web Tools — F17: export contacts / chat list (MAIN world). TASK-018.
 *
 * Panel action 'export-contacts' (settings.js SCHEMA, Export section). Reads
 * WhatsApp's own stores (never writes), builds rows and saves a file through
 * the shared export layer (page/export-core.js). No network requests.
 *
 * Data (checked live 2026-11-18, docs/WA_INTERNALS.md → F17):
 *  - WAWebCollections.Contact: id (…@c.us / …@lid / …@g.us …), name (saved name),
 *    pushname, verifiedName, isBusiness, labels (label ids), phoneNumber (wid; on
 *    @lid contacts = the phone number). The same person is often in the store
 *    twice (@c.us and @lid) → merged by phone number.
 *  - WAWebFrontendContactGetters.getIsMyContact(contact) → saved in the address book.
 *  - WAWebCollections.Chat: id, t (seconds), unreadCount, labels, contact, formattedTitle.
 *  - WAWebCollections.Label: id, name.
 *
 * Groups are only included with the chat-list source (no phone number; "Is group" = Yes).
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.exportContactsLoaded) return;
  wab.exportContactsLoaded = true;

  const KEY = 'export-contacts';
  const COUNTRY_KEY = 'exportContactsCountry';
  const LABEL_KEY = 'exportContactsLabel';
  const CHUNK = 200;
  const USER_SERVERS = new Set(['c.us', 'lid']);

  const idOf = (x) => {
    if (x == null) return '';
    try {
      if (typeof x === 'string') return x;
      if (x._serialized) return String(x._serialized);
      const s = x.toString();
      return s && s !== '[object Object]' ? s : '';
    } catch {
      return '';
    }
  };
  const serverOf = (wid) => {
    try {
      return String((wid && wid.server) || idOf(wid).split('@')[1] || '');
    } catch {
      return '';
    }
  };
  const userOf = (wid) => {
    try {
      return String((wid && wid.user) || idOf(wid).split('@')[0] || '').split(':')[0];
    } catch {
      return '';
    }
  };

  let stores = null;
  function getStores() {
    const wa = wab.wa;
    const coll = wa.get('WAWebCollections');
    const getters = wa.get('WAWebFrontendContactGetters');
    if (!coll || !coll.Contact || !coll.Chat || typeof coll.Contact.getModelsArray !== 'function') return null;
    return {
      Contact: coll.Contact,
      Chat: coll.Chat,
      Label: coll.Label && typeof coll.Label.getModelsArray === 'function' ? coll.Label : null,
      isMyContact: getters && typeof getters.getIsMyContact === 'function' ? getters.getIsMyContact : null,
    };
  }

  // ---- one contact → plain record ----
  /** "+<digits>" or '' — @c.us ids are the number; @lid contacts carry phoneNumber. */
  function phoneOf(contact, wid) {
    const server = serverOf(wid);
    if (server === 'c.us') return '+' + userOf(wid);
    if (server === 'lid') {
      const pn = contact && contact.phoneNumber;
      if (pn && serverOf(pn) === 'c.us') return '+' + userOf(pn);
    }
    return '';
  }
  function isSaved(contact) {
    if (!contact) return false;
    try {
      if (stores.isMyContact) return !!stores.isMyContact(contact);
    } catch {
      /* fall back */
    }
    return !!contact.name;
  }
  function labelIds(model) {
    try {
      return Array.isArray(model && model.labels) ? model.labels.map(String) : [];
    } catch {
      return [];
    }
  }
  function record(contact, wid) {
    const c = contact || {};
    const saved = isSaved(contact);
    return {
      key: '',
      name: (saved && c.name) || c.name || c.pushname || c.verifiedName || '',
      phone: phoneOf(contact, wid),
      saved,
      business: !!c.isBusiness,
      labels: labelIds(contact),
      isGroup: false,
      lastTime: 0,
      unread: 0,
    };
  }

  // ---- sources ----
  async function fromContacts(signal, progress) {
    const all = stores.Contact.getModelsArray();
    const byKey = new Map();
    for (let i = 0; i < all.length; i++) {
      if (i % CHUNK === 0) {
        progress(i, all.length, `Reading contacts ${i} of ${all.length}`);
        await wab.exp.pace(signal);
      }
      const c = all[i];
      if (!c || !c.id || !USER_SERVERS.has(serverOf(c.id))) continue;
      const r = record(c, c.id);
      r.key = r.phone || idOf(c.id);
      const prev = byKey.get(r.key);
      if (!prev) byKey.set(r.key, r);
      else {
        // same person as @c.us and @lid: keep the best of both
        prev.name = (r.saved && r.name) || prev.name || r.name;
        prev.saved = prev.saved || r.saved;
        prev.business = prev.business || r.business;
        prev.labels = [...new Set([...prev.labels, ...r.labels])];
      }
    }
    return [...byKey.values()];
  }

  async function fromChats(signal, progress) {
    const all = stores.Chat.getModelsArray();
    const rows = [];
    for (let i = 0; i < all.length; i++) {
      if (i % CHUNK === 0) {
        progress(i, all.length, `Reading chats ${i} of ${all.length}`);
        await wab.exp.pace(signal);
      }
      const ch = all[i];
      if (!ch || !ch.id) continue;
      const server = serverOf(ch.id);
      let r;
      if (server === 'g.us') {
        r = { name: ch.formattedTitle || ch.name || '', phone: '', saved: false, business: false, labels: [], isGroup: true };
      } else if (USER_SERVERS.has(server)) {
        let contact = null;
        try {
          contact = ch.contact || stores.Contact.get(ch.id);
        } catch {
          contact = null;
        }
        r = record(contact, ch.id);
        if (!r.name) r.name = ch.formattedTitle || '';
      } else continue; // broadcast lists, status, channels
      r.key = idOf(ch.id);
      r.labels = [...new Set([...(r.labels || []), ...labelIds(ch)])];
      r.lastTime = (Number(ch.t) || 0) * 1000;
      const u = Number(ch.unreadCount) || 0;
      r.unread = u > 0 ? u : 0;
      r.markedUnread = u < 0; // "Mark as unread" shows as -1
      rows.push(r);
    }
    return rows;
  }

  // ---- filters (options from the panel) ----
  function filter(rows, o) {
    const fromChatList = o.exportContactsSource !== 'contacts';
    return rows.filter((r) => {
      if (o.exportContactsAccount === 'business' && !r.business) return false;
      if (fromChatList && o.exportContactsUnread && !(r.unread > 0 || r.markedUnread)) return false;
      if (o.exportContactsUnsaved && (r.saved || r.isGroup)) return false;
      const cc = o.exportContactsCountry;
      if (cc && cc !== 'all' && wab.exp.callingCode(r.phone) !== cc) return false;
      const lb = o.exportContactsLabel;
      if (lb && lb !== 'all' && !r.labels.includes(lb)) return false;
      return true;
    });
  }

  function labelNames() {
    const m = new Map();
    try {
      if (stores.Label) for (const l of stores.Label.getModelsArray()) if (l && l.id != null) m.set(String(l.id), String(l.name || ''));
    } catch {
      /* none */
    }
    return m;
  }

  // ---- the action ----
  async function run(o, { progress, signal }) {
    stores = stores || getStores();
    if (!stores) throw new Error('WhatsApp contact list not found');
    const fromChatList = o.exportContactsSource !== 'contacts';
    const format = ['xlsx', 'csv', 'vcf'].includes(o.exportContactsFormat) ? o.exportContactsFormat : 'xlsx';
    let rows = fromChatList ? await fromChats(signal, progress) : await fromContacts(signal, progress);
    rows = filter(rows, o);
    rows.sort((a, b) => (fromChatList ? b.lastTime - a.lastTime : 0) || a.name.localeCompare(b.name));
    wab.exp.checkCancel(signal);
    progress(rows.length, rows.length, `Writing ${rows.length} rows…`);
    await wab.exp.pace(signal);

    const labels = labelNames();
    const noPhone = rows.filter((r) => !r.isGroup && !r.phone).length;
    const out = rows.map((r) => ({
      name: r.name,
      phone: r.phone,
      saved: r.isGroup ? '' : r.saved,
      business: r.isGroup ? '' : r.business,
      labels: r.labels.map((id) => labels.get(id) || '').filter(Boolean).join(', '),
      lastTime: wab.exp.dateTime(r.lastTime),
      unread: r.unread || 0,
      isGroup: r.isGroup,
    }));
    const columns = [
      { key: 'name', title: 'Name', width: 32 },
      { key: 'phone', title: 'Phone number', width: 20 },
      { key: 'saved', title: 'Saved', width: 8 },
      { key: 'business', title: 'Business', width: 10 },
      { key: 'labels', title: 'Labels', width: 24 },
      ...(fromChatList
        ? [
            { key: 'lastTime', title: 'Last message time', width: 18 },
            { key: 'unread', title: 'Unread count', width: 13, type: 'number' },
            { key: 'isGroup', title: 'Is group', width: 9 },
          ]
        : []),
    ];

    let blob;
    let skipped = 0;
    if (format === 'vcf') {
      const cards = out.filter((r) => !r.isGroup && r.phone);
      skipped = out.length - cards.length;
      blob = wab.exp.toVcf(cards);
    } else if (format === 'csv') blob = wab.exp.toCsv(out, columns);
    else blob = wab.exp.toXlsx([{ name: fromChatList ? 'Chat list' : 'Contacts', columns, rows: out }]);
    wab.exp.checkCancel(signal); // Cancel → no file
    const file = `whatsapp_contacts_${wab.exp.stamp()}.${format}`;
    wab.exp.saveFile(blob, file);

    const n = format === 'vcf' ? out.length - skipped : out.length;
    let text = `Exported ${n} ${fromChatList ? 'chats' : 'contacts'} (${noPhone} without a phone number) to ${file}.`;
    if (format === 'vcf' && skipped) text += ` ${skipped} skipped (groups or no number).`;
    return text;
  }

  // ---- dynamic choices for the panel: countries and labels present ----
  function reportChoices() {
    try {
      stores = stores || getStores();
      if (!stores) return;
      const counts = new Map();
      for (const c of stores.Contact.getModelsArray()) {
        if (!c || !c.id || !USER_SERVERS.has(serverOf(c.id))) continue;
        const cc = wab.exp.callingCode(phoneOf(c, c.id));
        if (cc) counts.set(cc, (counts.get(cc) || 0) + 1);
      }
      const countries = [...counts.keys()]
        .map((cc) => ({ value: cc, label: wab.exp.countryLabel(cc) }))
        .sort((a, b) => a.label.localeCompare(b.label));
      wab.reportOptions && wab.reportOptions(COUNTRY_KEY, countries);
      const labels = stores.Label
        ? stores.Label.getModelsArray()
            .filter((l) => l && l.id != null && l.name)
            .map((l) => ({ value: String(l.id), label: String(l.name) }))
        : [];
      wab.reportOptions && wab.reportOptions(LABEL_KEY, labels); // none → the Label select stays hidden
    } catch (err) {
      console.warn('[wab] export choices failed', err);
    }
  }

  function unavailable(reason) {
    try {
      wab.reportStatus && wab.reportStatus(KEY, false, reason);
    } catch {
      /* ignore */
    }
  }

  if (!wab.wa || !wab.wa.ready || !wab.exp) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      stores = getStores();
      if (!stores) return unavailable('WhatsApp contact list not found in this WhatsApp version');
      wab.onAction(KEY, run);
      wab.reportStatus && wab.reportStatus(KEY, true);
      reportChoices();
      setTimeout(reportChoices, 30000); // contacts keep syncing after start-up
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
