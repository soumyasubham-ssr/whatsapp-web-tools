# Screenshots

The PNGs in this folder come from [`demo.html`](demo.html). It is a WhatsApp-Web-like page with **made-up** people, groups and messages, styled with the extension's own CSS. Its settings panel is the real `extension/settings.js`. Never use screenshots of a real account: they show other people's names, numbers and messages.

| File | Scene (`demo.html?shot=…`) |
|---|---|
| `panel.png` | `panel` — Privacy tab, device labels, a restored deleted message, "Mark as read" |
| `forward.png` | `forward` — List chips in the forward dialog |
| `chats.png` | `chats` — Chats tab (Forward settings) and the forwarding progress line |
| `blur.png` | `blur` — privacy blur on the chat list and messages |
| `export.png` | `export` — Export tab |

## Make them again (Windows, PowerShell, from the repo root)

```powershell
$page = ("file:///" + ((Get-Location).Path -replace '\\','/') + "/docs/screenshots/demo.html") -replace ' ','%20'
foreach ($s in 'panel','forward','chats','blur','export') {
  & "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --user-data-dir="$env:TEMP\wab-shots" --hide-scrollbars --allow-file-access-from-files --window-size=1360,760 --virtual-time-budget=3000 --screenshot="docs\screenshots\$s.png" "$page`?shot=$s"
}
```
