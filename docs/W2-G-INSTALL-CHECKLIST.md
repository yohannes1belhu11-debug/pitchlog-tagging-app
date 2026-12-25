# W2-g — Windows Install Smoke-Test Checklist (owner)

Register row **W2-g**: Windows installer verification. The BUILD half is done for you — CI runs `npm run dist` on a real Windows runner and uploads the installer as a workflow artifact. Your part is the install + smoke test (~10 minutes). **The final W2-g closure is yours**: this checklist is the manual-install smoke test the register asks for.

## 0. Interim: portable ZIP (no installer — available TODAY)

Before the CI installer exists, a portable build was delivered:
**`ethio-electric-0.3.0-win-portable.zip`** — the current packed app (P2 polish round: ETHIO ELECTRIC rename + EESC logo + sunlight white/red theme + dashboard empty state + tag-click feedback; README.txt at the zip root explains which file to open). The earlier `MatchTag-0.2.0-win-portable.zip` remains the record of the owner's app-surface QA PASS (2026-12-20).

1. Unzip anywhere (e.g. the Desktop) — the zip now carries a `README.txt` at its root with these steps — open the `win-unpacked` folder → double-click **`ETHIO ELECTRIC.exe`**.
2. Skip section 2 (nothing installs); run the section 3 smoke test as written.
3. Caveats vs the real installer: no Start-menu/desktop shortcuts, default Electron icon (the icon-stamping step needs Windows), no uninstaller — delete the folder to remove.
4. This zip is for verifying the app surfaces NOW; the formal W2-g closure still uses the NSIS installer below.

## 1. Get the installer (~2 min)

1. Open the repo on GitHub → the **Actions** tab → the workflow **"Windows installer build (W2-g)"**.
2. Click the latest **green** run on `main` (or trigger one yourself: **Run workflow**).
3. Scroll to **Artifacts** at the bottom of the run summary → download **`MatchTag-windows-installer`**.
4. Unzip it — inside is `ETHIO ELECTRIC Setup <version>.exe` (the P2 rename applies to the installer productName and shortcut).

## 2. Install (~2 min)

1. Double-click the `.exe`. Windows SmartScreen will warn because the app is **unsigned** — click **More info → Run anyway** (expected; not a defect).
2. **If the message says "Smart App Control blocked …"** (Windows 11, stricter than SmartScreen): there is **no "Run anyway"** — SAC only trusts apps Microsoft has seen widely, so an unsigned build is blocked outright. Turn SAC off: Start → type "Smart App Control" → *Smart App Control settings* → **Off** → run the exe again (the SmartScreen "More info → Run anyway" path may still appear once). Microsoft's design: once Off, SAC stays Off until Windows is reset/reinstalled. The portable zip's README.txt carries these exact steps (owner hit this live, 2026-12-25).
2. The assisted NSIS installer opens: pick the install directory (or accept the default), finish. Desktop and Start-menu shortcuts ("MatchTag") are created by the config.

## 3. Smoke test (~5 min)

Run through ALL of these; each maps to a verified-in-CI surface:

- [ ] **Launch**: MatchTag opens from the Start-menu shortcut with the tag grid and no error dialog.
- [ ] **Clock**: start the match clock — it ticks.
- [ ] **Tag**: log a Goal (score increments), a Card → Red, and a Sub (the Sub panel takes players).
- [ ] **Analytics**: the Analytics tab renders, including the new **On pitch (final)** and **Minutes with extra player** rows (11 / 11 with no red cards, or 10 / 11 after your Red).
- [ ] **Season export**: export the season CSV — it carries the new trailing **`minutes`** column (74 columns total).
- [ ] **Persistence**: close the app, reopen — the autosave/session restores.
- [ ] **Clean close**: no crash on exit.

## 4. Report back

Reply with pass/fail per checklist item (and the installer version from the exe name). On PASS the register row W2-g is closed with your confirmation as the evidence.

## Known limitations (expected, not defects)

- **SmartScreen warning** — the installer is unsigned (no code-signing certificate).
- **No auto-update metadata** — `latest.yml` is only produced when publish config exists; it doesn't, so the artifact contains just the `.exe`.
- The artifact expires after **30 days** — if you install later, re-run the workflow.
