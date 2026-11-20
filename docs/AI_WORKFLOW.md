# AI Project Roles & Workflow

**Last Updated:** 2026-11-18
**Status:** Active convention — governs how AI sessions operate on this project

This project uses the **role-workflow** skill (Manager, Tasker, Coder, Auditor, Advisor, QA). The skill holds the full role definitions; this file holds **this project's settings and any project-specific rules**, which override the skill's defaults.

The owner assigns a role at the start of each chat with `Role: <name>`. The AI must not assume a role.

---

## Project Settings

```yaml
# Where the shared project memory lives
docs_dir: docs
tasks_dir: docs/tasks
changelog: docs/CHANGELOG.md
task_id_format: TASK-NNN / BUG-NNN    # file names: TASK-001-short-slug.md

# Roles available in this project
roles_enabled: [Manager, Tasker, Coder, Auditor, Advisor, QA]

auditor:
  git_sync: off              # git repo since 2026-11-20 (github.com/soumyasubham-ssr/whatsapp-web-tools); owner commits and pushes
  git_scope: audited
  branch_policy: new-branch
  scan_chat_sessions: true
  verify_sources:
    - code
    - manifest.json (what Chrome actually loads)

qa_targets:
  - chrome extension: load the `extension/` folder unpacked at chrome://extensions (Developer mode), then open https://web.whatsapp.com while logged in
  - mock page: for logic that doesn't need a real account, a local page with a WhatsApp-like flex layout (`#app`, `#side`, `#main`) and a chrome.storage shim, served on localhost (see TASK-001 Result)
```

---

## Project-specific notes

- **The target page is not ours.** Everything runs as a content script on https://web.whatsapp.com. WhatsApp changes its DOM often and uses generated class names, so code must locate elements by stable hooks (`#app`, `#side`, `#pane-side`, `#main`, `data-icon`, `aria-label`, `role`) and never by class names. Keep all WhatsApp selectors in one place per script so they are easy to update.
- **Testing needs a logged-in WhatsApp account.** An AI session usually cannot log in, so Coder/QA must say clearly which behaviour was verified in a live WhatsApp Web session and which was only syntax-checked.
- **No build step, no dependencies.** Plain JavaScript/CSS, Manifest V3. Don't add a bundler or npm packages unless the owner decides to. One owner-approved exception: a single spreadsheet library file in `extension/lib/` for `.xlsx` export (PROJECT.md Decisions, 2026-11-18). Not used so far: TASK-018 writes `.xlsx` itself (owner's choice), so `extension/lib/` does not exist.
- **No extension popup.** Every setting and action lives in the panel inside WhatsApp's left side column (F10). New UI must meet the professional / enterprise-grade standard in PROJECT.md Decisions.
- **Prefix everything we inject** with `wab-` (ids, classes, storage keys `wab*`) so it never clashes with WhatsApp's own styles.
- **Docs map:** [PROJECT.md](PROJECT.md) (overview, architecture, decisions), [REQUIREMENTS.md](REQUIREMENTS.md) (features and status), [tasks/](tasks/) (task and bug files), [CHANGELOG.md](CHANGELOG.md) (log of every change).

---

## Change History

| Date | Change | Reason |
|---|---|---|
| 2026-11-18 | File created from the role-workflow skill template | Owner asked to adopt the role-based workflow (Manager, then Tasker) |
| 2026-11-18 | QA targets point at the `extension/` folder; mock-page testing added | Extension moved into one folder (TASK-001) |
