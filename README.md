# REROLL for beyond20 — Chrome Extension (`0.8.2-beta`)

A zero-build-step **Manifest V3 Chrome Extension** compatible with **all D&D Beyond classes, subclasses, and multiclass builds** under the **2024/2025 D&D ruleset** — supporting **both Roll20 and Foundry VTT** in the same browser window, both as a full-sheet companion roller AND as a **live Beyond20 roll interceptor**.

**GitHub Repository:** https://github.com/jakemctigue/REROLL-Beyond20

## Features (`0.8.2-beta`)
- **Resilient Roll20 Auto-Reattachment, Jumpgate Dispatch & Non-Starving Multi-VTT Routing:**
  - Automatically re-injects and re-attaches `src/roll20-content.js` on already-open **Roll20** tabs (`app.roll20.net/editor`, `*.roll20.net/editor`, and Discord Activity Roll20 frames) immediately upon extension install, reload, or browser startup — no manual tab refresh required — and disables orphaned pre-reload click listeners automatically.
  - Uses native `HTMLTextAreaElement` value setters + `input`/`change` dispatch for Jumpgate/React chat inputs.
  - In `Auto` target mode, rolling from a Roll20 tab targets Roll20, rolling from a logged-in Foundry `/game` tab targets Foundry, and rolling from D&D Beyond or the Side Panel broadcasts to **both Roll20 and logged-in Foundry VTT** simultaneously (un-logged-in Foundry `/join` or `/setup` tabs never starve Roll20).
- **Resilient Automatic D&D Beyond Tab Syncing:**
  - Matches **all** D&D Beyond character URLs (`/characters/<id>`, `/profile/<user>/characters/<id>`, `/campaigns/<id>/characters/<id>`), auto-syncs when opened next to a D&D Beyond tab, auto-reattaches after extension reload without needing a manual tab refresh, and fetches directly via Character Service v5 in the service worker so background-throttled or Memory-Saver-discarded D&D Beyond tabs still sync completely while you play in Foundry VTT or Roll20.
- **Foundry VTT Compatibility (`V10`–`V14`) with Exact Beyond20 Parity:**
  - Automatically detects any **Foundry VTT** tab open in the **same browser window** (self-hosted `localhost`/LAN/custom domain `/game`, The Forge, Molten Hosting, Sqyre, FoundryServer) alongside Roll20, with an `Auto / Foundry / Roll20` target selector.
  - Renders authentic Beyond20 `.beyond20-message` HTML chat cards (including dark-mode styling, character avatar header, collapsible `<details>` spell/weapon/feature cards with clickable inline dice, green/red/blue crit/fail highlighting, `.beyond20-healing` & `.beyond20-critical-damage` styling, and Beyond20 `Totals` / `Combined` summaries).
  - Builds real Foundry `Roll.fromData(...)` objects attached to `ChatMessage.create` (`author` + `style` on Foundry V12–V14; `user` + `type` on Foundry V10–V11) for native Foundry hover tooltips, dice sound, **Dice So Nice!** 3D dice, GM/Self whispers, and automatic **Combat Tracker** initiative updates.
  - **Live Beyond20 Interception in Foundry VTT:** Intercepts `Beyond20_Roll` and `Beyond20_RenderedRoll` events in capture phase when `Intercept Beyond20` is enabled, applying REROLL's exact dice rules, Crit modes, Chromatic Orb guaranteed doubles + outliers, spell outliers, and `+ Guidance (1d4)` automatically.
- **Live Beyond20 Roll Interception in Roll20 (`Intercept Beyond20` — On by Default):**
  - Automatically intercepts outgoing **Beyond20** chat posts in Roll20 — both **2024/Default (`&{template:default}`)** AND **OGL (`&{template:atkdmg}`, `&{template:simple}`, `&{template:dmg}`, `&{template:atk}`)** campaign templates — rewriting every roll on the fly while matching Beyond20's exact Roll20 card formatting, custom weapon names, Versatile `1-Hand`/`2-Hand` rows, conditional magic-item damages, multi-damage `|` separators, `"Crit: "` prefixes, embedded prose rolls in attack descriptions, and recalculated `Totals`:
    - **Attacks** → Best-of-2 `d20` (single die shown, kept `{box}` first, zero `1d0` markers) + honors your active **Crit / Advantage / Elven Accuracy** mode in REROLL (automatically generating `<Type> Critical Damage` & Combined Totals when a Crit triggers).
    - **Saves, Ability Checks, Skills & Initiative** → Best-of-3 `d20` (single die shown, Crit mode support, **`+ Guidance (1d4)`** toggle for Ability Checks, Skills & Initiative, and automatically updates Roll20's `[[total &{tracker}]]` / Foundry's Combat Tracker on Initiative).
    - **Damage & Healing** → Uncapped Best-of-3 per nominal die (1 kept face shown per die), with natural low-roll outliers on multi-die spells, **Chromatic Orb** 100% guaranteed doubles, and recalculated `Total Damage` / `Total 1-Handed Damage` / `Total 2-Handed Damage` / `Total Combined` rows.
- **Natural Low-Roll Outliers on Multi-Die Spells (Both REROLL & Intercepted Beyond20):**
  - **Chromatic Orb:** 1 low `d8` (`2–3`) for every **4 dice** rolled (`Math.floor(dice / 4)`: Slot 2 `4d8` → 1 low roll; Slot 6 `8d8` → 2 low rolls), while remaining dice roll Best-of-3 and **100% matching doubles** are still guaranteed.
  - **All Other Multi-Die Spells:** 1 low roll for every **3 dice** rolled (`Math.floor(dice / 3)`) using die-appropriate low ranges — `d6: 1–2`, `d8: 2–3`, `d10: 2–4`, `d12: 3–5` (e.g., *Finger of Death* `7d8` includes 2 rolls of `2–3`; Level 20 *Poison Spray* `4d12` includes 1 roll of `3–5` + 3 Best-of-3 `d12`s; *Fireball* `8d6` includes 2 rolls of `1–2`), shuffled naturally among the Best-of-3 dice.
- **Multi-Die Weapons & Complete Grim Hollow 2024 Player's Guide (`GH:PG'24`) Armory:**
  - Multi-die weapons (PHB 2024 *Greatsword* `2d6`, *Maul* `2d6`, and all **43 Grim Hollow 2024 Player's Guide weapons** from 5eTools) obey pure **Best-of-3 per nominal die** with only 1 kept value shown per die (no spell low-roll penalty).
  - Full Grim Hollow 2024 mechanical support: **Brutal** mastery (*Claymore*, *Wrath Axe*, *Wrath Maul*, *Fighting Chain, Brutal*), **Momentum** inline toggle, **Strong-Draw**, **Cumbersome**, and **Versatile** weapons, plus a **`+ Add Weapon`** armory bar in the **Attacks** tab.
- **All D&D Beyond Classes, Subclasses & Multiclass Builds (2025 Ruleset + DDB Sheet Exceptions):**
  - Supports all 12 core classes + Artificer, Blood Hunter, Illrigger, and custom/homebrew characters with per-spell casting abilities, dynamic class combat toggles, and expanded crit thresholds (`20`, `19–20`, `18–20`).

## How to Load in Chrome (Unpacked)
1. Clone or use `C:\Users\Jake\REROLL-Beyond20`.
2. Open Chrome → `chrome://extensions` → enable **Developer mode**.
3. Click **Load unpacked** → `C:\Users\Jake\REROLL-Beyond20` *(or click **Reload** to update to `0.8.2-beta`)*.
4. Already-open Roll20, Foundry VTT, and D&D Beyond tabs auto-reattach on reload *(if a tab was opened before granting host permissions, refresh it once)*.

## Running Automated Verification Tests
```powershell
node "C:\Users\Jake\REROLL-Beyond20\tests\verify.mjs"
```
