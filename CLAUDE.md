# WhatsApp Web Chrome extension

Chrome extension (Manifest V3, plain JS/CSS, no build step) that adds features to https://web.whatsapp.com. See [docs/PROJECT.md](docs/PROJECT.md).

## AI role workflow

Role workflow: docs/AI_WORKFLOW.md

This project uses the role-based AI workflow (`role-workflow` skill). At the start of every chat, wait for the owner to assign a role with `Role: Manager | Tasker | Coder | Auditor | Advisor | QA` — never assume one. Once assigned, load the `role-workflow` skill, read the file above for this project's settings, and stay inside that role until the owner changes it.
