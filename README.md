# REROLL for beyond20 — Chrome Extension (`0.6.0-beta`)

A zero-build-step **Manifest V3 Chrome Extension** compatible with **all D&D Beyond classes, subclasses, and multiclass builds** under the **2024/2025 D&D ruleset** — both as a full-sheet companion roller AND as a **live Roll20 interceptor** that automatically upgrades rolls clicked directly through **Beyond20** on D&D Beyond.

**GitHub Repository:** https://github.com/jakemctigue/REROLL-Beyond20

## Features (`0.6.0-beta`)
- **Live Beyond20 Roll Interception in Roll20 (`Intercept Beyond20` — On by Default):**
  - Automatically intercepts outgoing **Beyond20** `&{template:default}` chat posts in Roll20 before they send, rewriting every roll on the fly while preserving Beyond20's exact card layout, custom weapon names, Versatile `1-Hand`/`2-Hand` rows, conditional magic-item damages, and recalculated `Totals`:
    - **Attacks** → Best-of-2 `d20` (single die shown, kept `{box}` first, zero `1d0` markers) + honors your active **Crit / Advantage / Elven Accuracy** mode in REROLL (automatically generating `<Type> Critical Damage` & Combined Totals when a Crit triggers).
    - **Saves, Ability Checks, Skills & Initiative** → Best-of-3 `d20` (single die shown, Crit mode support, and automatically updates Roll20's `[[total &{tracker}]]` on Initiative).
    - **Damage & Healing** → Uncapped Best-of-3 per nominal die (1 kept face shown per die), **Chromatic Orb** 100% guaranteed doubles, and recalculated `Total Damage` / `Total 1-Handed Damage` / `Total 2-Handed Damage` / `Total Combined` rows.
- **Full Multi-Damage, Custom-Named & Versatile Weapon Parity in REROLL's Own Panel:**
  - Syncs custom renamed items from D&D Beyond (`characterValues`, e.g., *Rao, Holy Avenger*), `fixedValue` magic weapon bonuses (`+3` *Dragonlance*, *Holy Avenger*), `set`-score magic items (*Belt of Giant Strength*, *Gauntlets of Ogre Power*, *Amulet of Health*), **Versatile** `1-Hand` + `2-Hand` damage rows, magic-item conditional bonus damages (*Dragonlance* Force vs Dragons, *Holy Avenger* Radiant vs Fiends/Undead, *Flame Tongue*, etc.), Paladin **Radiant Strikes** / *Improved Divine Smite* (`+1d8 Radiant`), duplicate row-key `(2)` deduplication, and Beyond20's `Totals` summary rows.
- **All D&D Beyond Classes, Subclasses & Multiclass Builds:**
  - Supports every caster, half-caster, pact-caster, and pure martial: **Barbarian, Bard, Cleric, Druid, Fighter, Monk, Paladin, Ranger, Rogue, Sorcerer, Warlock, Wizard**, plus **Artificer, Blood Hunter, Illrigger**, and custom/homebrew characters.
  - Per-class & per-spell casting abilities (`INT`, `WIS`, `CHA`, etc.), dynamic class combat toggles (*Bladesong*, *Pact Blade*, *Battle Smith / Armorer INT Weapon*, *Rage*, *Sneak Attack*, *Hunter's Mark*, *Hex*, *Innate Sorcery*), and expanded Critical Hit thresholds (`20`, `19–20`, `18–20`).
- **2025 Ruleset Only (with D&D Beyond Sheet Exception):**
  - Strictly uses 2024/2025 rules for spells & features present in 2024/2025 (automatically deduplicating and upgrading 2014 `"Legacy"` entries), while preserving any non-2025 spell, feat, or feature present on your synced D&D Beyond sheet with a `DDB` badge.

## How to Load in Chrome (Unpacked)
1. Clone or use the local folder off your home directory:
   `C:\Users\Jake\REROLL-Beyond20`
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select `C:\Users\Jake\REROLL-Beyond20` *(or click **Reload** if updating an existing installation)*.
5. Reload any already-open **Roll20** (`app.roll20.net/editor`) and **D&D Beyond** (`dndbeyond.com/characters/*`) tabs so the updated content scripts attach.
6. Roll either directly through **Beyond20** on D&D Beyond (with **Intercept Beyond20** enabled) or from the **REROLL** popup / side panel / floating drawer!

## Running Automated Verification Tests
```powershell
node "C:\Users\Jake\REROLL-Beyond20\tests\verify.mjs"
```
