# TV Parental Control (TV Guard 4G) — Design System (`DESIGN.md`)

Unified visual and interaction specification for **Parent Web PWA** (`parent-web/`) and **Android TV & Tablet Agent** (`tv-agent/`).

---

## 1. Design Principles

1. **Clarity at a Glance**: Parents check device status, screen time, and lock/extend controls in under 3 seconds on mobile or desktop; children and parents read TV screens effortlessly from **3–4 meters (10-foot UI)**.
2. **Dual-Mode Legibility**: `parent-web` supports both **Dark Mode** (low-glare evening supervision) and **Crisp Light Mode** (daytime quick management) with WCAG AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text, UI boundaries, and focus rings).
3. **Zero Ambiguity on D-Pad**: Every focusable TV control uses a high-contrast **4dp cyan/amber focus border**, elevated fill, and generous touch/focus geometry (`>= 52dp` height).
4. **Overscan & Safe Area Discipline**: TV full-screen surfaces reserve **5% overscan safe margins** (`48dp` horizontal, `28dp` vertical); mobile PWA respects `env(safe-area-inset-bottom)` and `100dvh`.

---

## 2. Color Tokens

### 2.1 Parent Web PWA (`parent-web/src/styles.css`)

| Semantic Token | Dark Mode | Light Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--bg` | `#090e1a` | `#f2f2f7` | App canvas background |
| `--surface` | `#121a2e` | `#ffffff` | Primary cards, sticky topbar, modals |
| `--card` | `#17223b` | `#f8fafc` | Nested tiles, device rows, form controls |
| `--bg-inset` | `#0d1426` | `#e2e8f0` | Segmented tracks, progress tracks, chart wells |
| `--border` | `#263559` | `rgba(15,23,42,0.14)` | Card & input boundaries (`>= 3:1` contrast) |
| `--text` | `#f8fafc` | `#0f172a` | Primary headings & body copy |
| `--muted` | `#94a3b8` | `#475569` | Secondary metadata & labels |
| `--cyan` / `--accent-cyan-text` | `#38bdf8` | `#0369a1` | Live telemetry, active selection, focus ring |
| `--indigo` | `#6366f1` | `#2563eb` | Primary CTA, active segmented tabs |
| `--accent-green-text` | `#86efac` | `#15803d` | Clean unlock, safe/learning badges, +time |
| `--accent-amber-text` | `#fcd34d` | `#b45309` | Warnings, weekend limits, pending requests |
| `--accent-red-text` | `#fda4af` | `#be123c` | Full lock, blocked apps/channels, alerts |
| `--accent-gold-text` | `#fde68a` | `#92400e` | Highlights & special reminders |

### 2.2 Android TV 10-Foot UI (`tv-agent/app/src/main/res/values/colors.xml`)

| Token | Hex | Purpose |
| :--- | :--- | :--- |
| `bg_dark` | `#0A0F1E` | Soothing living-room dark canvas (reduces TV glare) |
| `bg_surface` | `#121A2F` | Dialogs, panels, secondary surfaces |
| `bg_card` | `#18223D` | App list rows & section headers |
| `bg_card_focused` | `#1E325C` | Focused card surface |
| `focus_ring` | `#7DD3FC` | Bright 4dp D-pad focus border |
| `focus_ring_green` | `#86EFAC` | Bright 4dp D-pad focus border for primary study CTA |
| `accent_cyan` | `#38BDF8` | Primary TV highlights & active PIN row border |
| `accent_indigo` | `#6366F1` | Focused button accent |
| `accent_green` | `#22C55E` | Safe / Unlocked / Study CTA |
| `accent_amber` | `#F59E0B` | Warnings & scheduled limits |
| `accent_red` | `#EF4444` | Lock state & urgent parent notices |
| `text_primary` | `#F8FAFC` | Primary TV text (`>= 15:1` on `bg_dark`) |
| `text_secondary` | `#CBD5E1` / `#94A3B8` | Supporting labels & package metadata |

---

## 3. Typography & Layout Scale

### 3.1 Parent Web PWA
- **Font Stack**: System native (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`) with `font-variant-numeric: tabular-nums` on durations and counters.
- **Responsive Shell**:
  - **Mobile (`< 900px`)**: Single-column fluid layout (`max-width: 920px`), compact sticky topbar with segmented device switcher, fixed 5-tab bottom navigation bar (`padding-bottom: env(safe-area-inset-bottom)`).
  - **Desktop (`>= 900px`)**: Expanded container (`max-width: 1120px`), centered floating/docked navigation bar with generous breathing room, and 2-column `.control-desktop-grid` pairing Status & Quick Controls alongside AI Auto-Pilot & Device Usage Breakdown.
- **Accessibility**: `color-scheme` declared in `<meta>` and `:root`, `:focus-visible` 2.5px outline, `min-height: 44px` interactive targets, `@media (prefers-reduced-motion: reduce)` and `@media (forced-colors: active)` support, zoomable viewport (no `user-scalable=no`).

### 3.2 Android TV (10-Foot UI)
- **Overscan 5% Safe Margins**: `48dp` start/end, `28dp` top/bottom on all full-screen TV activities & overlays (`activity_main`, `activity_lock_overlay`, `activity_video_warning`, `activity_onboarding`, `StudyBoardOverlayManager`).
- **Minimum Type Sizes**:
  - Screen Headings: `26sp–28sp` Bold
  - Card Titles / PIN Rows / Primary Values: `20sp–24sp` Bold
  - Body Copy / Action Buttons / Badges / Hints: `18sp–19sp`
  - PIN / D-Pad Entry Dots: `32sp` Bold monospace
- **Interactive Geometry**:
  - Primary Action Cards / Quick Tiles: `60dp–64dp` height
  - Standard TV Buttons & Dialog Actions: `52dp–56dp` height
  - D-Pad Focus Ring: `4dp` stroke (`#7DD3FC` / `#86EFAC`) with distinct focused fill.

---

## 4. Key Component Patterns

1. **Parent Control Card (`ControlTab`)**:
   - Live status banner (Overall Lock State + per-device breakdown).
   - 2 Primary Action Tiles (`⛔ Khóa toàn phần` / `🔓 Mở khóa sạch` or `🛡️ Bật lại khóa`).
   - Quick Time Extension Strip (`⏱️ Gia hạn nhanh: +15p | +30p | +60p`) sending `DEVICE_BONUS` immediately, plus per-device Lock / Unlock / `+15p` actions.
2. **TV Stealth Circular D-Pad PIN (`LockOverlayActivity`, `OverlayPinPromptHelper`)**:
   - 4 high-contrast rows (`22sp` monospace) paired with static circular D-pad legend (`18sp`), keeping individual key presses stealthy while clearly highlighting the active row (`3dp` `#7DD3FC` border).
3. **Cinema Split Video Warning (`activity_video_warning`, `WarningOverlayManager`)**:
   - 2-column living-room card with 3:4 parent portrait, status pill, `28sp` headline, `20sp` message, progress bar, and `60dp` tall D-pad focusable action buttons.
