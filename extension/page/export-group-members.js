/* WhatsApp Web Tools — F18: export group members (MAIN world). TASK-019.
 *
 * Panel action 'export-group-members' (settings.js SCHEMA, Export section).
 * Reads WhatsApp's own stores (never writes) and saves one file through the
 * shared export layer (page/export-core.js). The only network traffic is
 * WhatsApp's own group-info query for a group whose member list isn't loaded
 * yet, paced at least 1 s apart.
 *
 * Data (checked live 2026-11-18, docs/WA_INTERNALS.md → F18):
 *  - WAWebCollections.Chat: groups have id.server 'g.us'; getter groupMetadata;
 *    isReadOnly (true for groups you left, and you are then not a participant).
 *  - chat.groupMetadata.participants: a collection of { id (…@lid, rarely …@c.us),
 *    isAdmin, isSuperAdmin, contact }. contact.phoneNumber (wid) = the number for @lid.
 *    Usually loaded at start-up; a few fill in later.
 *  - WAWebGroupQueryJob.queryAndUpdateGroupMetadataById({ id }) → fetches the group's
 *    info from WhatsApp's server and updates the stores (resolves undefined, ~0.8 s).
 *  - WAWebUserPrefsMeUser.getMaybeMeLidUser() / getMaybeMePnUser() → our own ids.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.exportGroupsLoaded) return;
  wab.exportGroupsLoaded = true;

  const KEY = 'export-group-members';
  const GROUPS_KEY = 'exportGroupsSelected';
  const QUERY_GAP = 1000; // ms between two of WhatsApp's group queries
  const QUERY_TIMEOUT = 20000;
  const CHUNK = 200;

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
    if (!coll || !coll.Chat || typeof coll.Chat.getModelsArray !== 'function') return null;
    const job = wa.get('WAWebGroupQueryJob');
    const getters = wa.get('WAWebFrontendContactGetters');
    const me = wa.get('WAWebUserPrefsMeUser');
    return {
      Chat: coll.Chat,
      Contact: coll.Contact || null,
      query: job && typeof job.queryAndUpdateGroupMetadataById === 'function' ? job.queryAndUpdateGroupMetadataById : null,
      isMyContact: getters && typeof getters.getIsMyContact === 'function' ? getters.getIsMyContact : null,
      me,
    };
  }

  // ---- groups ----
  function meIds() {
    const out = new Set();
    for (const fn of ['getMaybeMeLidUser', 'getMaybeMePnUser']) {
      try {
        const w = stores.me && typeof stores.me[fn] === 'function' && stores.me[fn]();
        if (w) out.add(userOf(w) + '@' + serverOf(w));
      } catch {
        /* unknown */
      }
    }
    return out;
  }
  function participantsOf(chat) {
    try {
      const ps = chat.groupMetadata && chat.groupMetadata.participants;
      if (!ps) return [];
      if (typeof ps.getModelsArray === 'function') return ps.getModelsArray();
      return Array.isArray(ps) ? ps : [];
    } catch {
      return [];
    }
  }
  const isMe = (p, me) => !!p && !!p.id && me.has(userOf(p.id) + '@' + serverOf(p.id));
  /** Groups you're in. Left groups are read-only and no longer list you → excluded. */
  function myGroups() {
    const me = meIds();
    const out = [];
    for (const ch of stores.Chat.getModelsArray()) {
      if (!ch || !ch.id || serverOf(ch.id) !== 'g.us') continue;
      let left = false;
      try {
        left = !!ch.isReadOnly && !participantsOf(ch).some((p) => isMe(p, me));
      } catch {
        left = false;
      }
      if (!left) out.push(ch);
    }
    return out;
  }
  const groupName = (ch) => {
    try {
      return String(ch.formattedTitle || (ch.groupMetadata && ch.groupMetadata.subject) || ch.name || '').trim() || 'Unnamed group';
    } catch {
      return 'Unnamed group';
    }
  };

  // ---- loading a member list WhatsApp hasn't loaded yet (paced) ----
  let lastQuery = 0;
  async function ensureMembers(chat, signal) {
    if (participantsOf(chat).length || !stores.query) return;
    const wait = lastQuery + QUERY_GAP - Date.now();
    if (wait > 0) await wab.exp.pace(signal, wait);
    lastQuery = Date.now();
    let timer;
    try {
      await Promise.race([
        Promise.resolve(stores.query({ id: chat.id })),
        new Promise((resolve) => (timer = setTimeout(resolve, QUERY_TIMEOUT))),
      ]);
    } catch (err) {
      console.warn('[wab] group query failed', err);
    } finally {
      clearTimeout(timer);
      lastQuery = Date.now();
    }
    wab.exp.checkCancel(signal);
  }

  // ---- one participant → plain record ----
  function phoneOf(p, contact) {
    const server = serverOf(p.id);
    if (server === 'c.us') return '+' + userOf(p.id);
    const pn = contact && contact.phoneNumber;
    if (pn && serverOf(pn) === 'c.us') return '+' + userOf(pn);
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
  function myName() {
    try {
      const n = stores.me && typeof stores.me.getMaybeMeDisplayName === 'function' && stores.me.getMaybeMeDisplayName();
      return n ? String(n) + ' (you)' : 'You';
    } catch {
      return 'You';
    }
  }
  const ROLE_ORDER = { 'Super admin': 0, Admin: 1, None: 2 };
  function record(p, me) {
    let contact = null;
    try {
      contact = p.contact || (stores.Contact && stores.Contact.get(p.id)) || null;
    } catch {
      contact = null;
    }
    const self = isMe(p, me);
    const saved = !self && isSaved(contact);
    const c = contact || {};
    let phone = phoneOf(p, contact);
    if (!phone && self) {
      try {
        const pn = stores.me && stores.me.getMaybeMePnUser && stores.me.getMaybeMePnUser();
        if (pn) phone = '+' + userOf(pn);
      } catch {
        /* none */
      }
    }
    return {
      name: self ? myName() : (saved && c.name) || c.name || c.pushname || c.verifiedName || '',
      phone,
      saved,
      self,
      admin: p.isSuperAdmin ? 'Super admin' : p.isAdmin ? 'Admin' : 'None',
    };
  }

  // ---- the action ----
  async function run(o, { progress, signal }) {
    stores = stores || getStores();
    if (!stores) throw new Error('WhatsApp chat list not found');
    const format = ['xlsx', 'csv', 'vcf'].includes(o.exportGroupsFormat) ? o.exportGroupsFormat : 'xlsx';
    const unsavedOnly = o.exportGroupsMembers === 'unsaved';
    const noAdmins = !!o.exportGroupsNoAdmins;
    const wanted = new Set(Array.isArray(o[GROUPS_KEY]) ? o[GROUPS_KEY].map(String) : []);
    const groups = myGroups().filter((ch) => wanted.has(idOf(ch.id)));
    if (!groups.length) throw new Error('Pick at least one group');
    groups.sort((a, b) => groupName(a).localeCompare(groupName(b)));

    const me = meIds();
    const sheets = [];
    const all = [];
    let notLoaded = 0;
    for (let g = 0; g < groups.length; g++) {
      const ch = groups[g];
      const name = groupName(ch);
      progress(g, groups.length, `Group ${g + 1} of ${groups.length}: ${name}`);
      await wab.exp.pace(signal);
      await ensureMembers(ch, signal);
      const ps = participantsOf(ch);
      if (!ps.length) notLoaded++;
      const rows = [];
      for (let i = 0; i < ps.length; i++) {
        if (i && i % CHUNK === 0) await wab.exp.pace(signal);
        const p = ps[i];
        if (!p || !p.id) continue;
        const r = record(p, me);
        if (unsavedOnly && (r.saved || r.self)) continue;
        if (noAdmins && r.admin !== 'None') continue;
        r.group = name;
        rows.push(r);
      }
      rows.sort((a, b) => ROLE_ORDER[a.admin] - ROLE_ORDER[b.admin] || a.name.localeCompare(b.name));
      sheets.push({ name, rows });
      all.push(...rows);
    }
    progress(groups.length, groups.length, `Writing ${all.length} rows…`);
    await wab.exp.pace(signal);

    const cell = (r) => ({ group: r.group, name: r.name, phone: r.phone, saved: r.self ? '' : r.saved, admin: r.admin });
    const memberCols = [
      { key: 'name', title: 'Name', width: 32 },
      { key: 'phone', title: 'Phone number', width: 20 },
      { key: 'saved', title: 'Saved', width: 8 },
      { key: 'admin', title: 'Admin', width: 12 },
    ];
    const withGroup = [{ key: 'group', title: 'Group', width: 30 }, ...memberCols];
    const noPhone = all.filter((r) => !r.phone).length;

    let blob;
    let skipped = 0;
    let dupes = 0;
    if (format === 'vcf') {
      // one card per number: the same person in several groups would import twice
      const seen = new Set();
      const cards = [];
      for (const r of all) {
        if (!r.phone) {
          skipped++;
          continue;
        }
        if (seen.has(r.phone)) {
          dupes++;
          continue;
        }
        seen.add(r.phone);
        cards.push({ name: r.name, phone: r.phone });
      }
      blob = wab.exp.toVcf(cards);
    } else if (format === 'csv') blob = wab.exp.toCsv(all.map(cell), withGroup);
    else
      blob = wab.exp.toXlsx([
        { name: 'All members', columns: withGroup, rows: all.map(cell) },
        ...sheets.map((s) => ({ name: s.name, columns: memberCols, rows: s.rows.map(cell) })),
      ]);
    wab.exp.checkCancel(signal); // Cancel → no file
    const file = `whatsapp_group_members_${wab.exp.stamp()}.${format}`;
    wab.exp.saveFile(blob, file);
    reportChoices(); // member counts may have filled in

    const n = format === 'vcf' ? all.length - skipped - dupes : all.length;
    const gs = `${groups.length} group${groups.length === 1 ? '' : 's'}`;
    let text = `Exported ${n} ${format === 'vcf' ? 'contacts' : 'members'} from ${gs} (${noPhone} without a phone number) to ${file}.`;
    if (format === 'vcf' && (skipped || dupes)) text += ` Skipped ${skipped} without a number and ${dupes} duplicates.`;
    if (notLoaded) text += ` ${notLoaded} group${notLoaded === 1 ? '' : 's'} had no member list.`;
    return text;
  }

  // ---- group choices for the panel ----
  function reportChoices() {
    try {
      stores = stores || getStores();
      if (!stores || !wab.reportOptions) return;
      const list = myGroups()
        .map((ch) => {
          let n = participantsOf(ch).length;
          if (!n) n = Number(ch.groupMetadata && ch.groupMetadata.size) || 0;
          return { value: idOf(ch.id), label: groupName(ch), hint: n ? `${n} member${n === 1 ? '' : 's'}` : 'Members not loaded' };
        })
        .filter((o) => o.value)
        .sort((a, b) => a.label.localeCompare(b.label));
      wab.reportOptions(GROUPS_KEY, list);
    } catch (err) {
      console.warn('[wab] group choices failed', err);
    }
  }
  let reportTimer = 0;
  const reportSoon = () => {
    clearTimeout(reportTimer);
    reportTimer = setTimeout(reportChoices, 2000);
  };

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
      if (!stores) return unavailable('WhatsApp chat list not found in this WhatsApp version');
      wab.onAction(KEY, run);
      wab.reportStatus && wab.reportStatus(KEY, true);
      reportChoices();
      // groups joined / left, and member lists that load after start-up
      try {
        stores.Chat.on('add remove', reportSoon);
      } catch {
        /* no events → timers below */
      }
      setTimeout(reportChoices, 15000);
      setTimeout(reportChoices, 60000);
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
