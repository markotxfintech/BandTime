# BandTime — Design System Specification (`DESIGN_SYSTEM.md`)

> **Version:** 1.0 (Synced 1:1 with Figma)  
> **Figma Source of Truth:** [Bandtime — Brand Assets](https://www.figma.com/design/54KrFdJSuRZjhiwAC5Yq7B/Bandtime?node-id=0-1) (`fileKey: 54KrFdJSuRZjhiwAC5Yq7B`)  
> **Moodboard Reference:** [Bandtime Pinterest UX Board](https://www.pinterest.com/markoinsomnia/bandtime/)  
> **PRD Alignment:** [`bandtime_prd_v1_0.md`](./bandtime_prd_v1_0.md) §3 & §12 (iOS/Android portrait, light/dark themes, accessible contrast, screen readers, 12/24h, kg/lb, i18n-ready).

---

## 1. Brand Direction & Voice

- **Visual DNA:** Vivid stage-lit brand accents (**Magenta `#E9609B`**, **Cyan `#46BBCA`**, **Yellow `#E8E138`**, bridged by **Stage Violet `#8A38F5`**) layered over a **dark violet-gray studio canvas** (`#161421` / `#1E1B2E` — **never pure `#000000` black**).
- **Shape Harmony:**
  - **Buttons:** `12px` rounded corners (`radius/md`) to harmonize with the geometric curves of the BandTime logotype and `bt` monogram.
  - **Cards & Bento Tiles:** `24px` squircle corners (`radius/xl`) on elevated dark violet-gray surfaces (`#262238`) with occasional high-energy color-blocked hero tiles (`#E8E138` Yellow or `Velvet Stage` gradient).
  - **Navigation & Chips:** Full-pill (`999px`) floating bottom tab bar, band switcher pill, and status/RSVP chips.
- **Copywriting & Capitalization Rule (Mandatory):**
  - **Always use Sentence case** for all headlines, sub-headlines, card titles, button labels, badges, section labels, and micro-copy (e.g., `Create event`, `Confirm event`, `Open poll`, `High conflict`, `Full-band gig rehearsal`).
  - **Only capitalize proper nouns** (`BandTime`, band names like `The Velvet Groove`, days/months like `Sat, Dec 12`, and time zones like `CET`).
- **Approved Brand Taglines & Card Sub-Headlines:**
  - Primary brand slogan (logo lockup): `In the pocket`
  - Hero / onboarding / dashboard sub-headline: **`Plan less. Play more.`**
  - Polls / scheduling cards sub-headline: **`Less talk. More tones.`**
  - Cross-band calendar headline: `All your bands. One beat.`

---

## 2. Color Tokens (Synced to Figma Variables)

All tokens exist in Figma under **`BandTime Primitives`** (47 tokens) and **`BandTime Colors`** (37 semantic aliases across **Dark** and **Light** modes).

### 2.1 Dark Violet-Gray Neutrals (Surfaces, Borders & Ink)

| Primitive Token | Hex | Dark Mode Semantic Role | Light Mode Equivalent | Contrast Note |
|---|---|---|---|---|
| `neutral/950` | `#161421` | `bg/canvas` (Deep stage) | `neutral/50` (`#F7F5FC`) | Never use `#000000` |
| `neutral/900` | `#1E1B2E` | `bg/surface` (Primary surface) | `neutral/white` (`#FFFFFF`) | 15.1:1 vs `#F7F5FC` (AAA) |
| `neutral/850` | `#262238` | `bg/elevated` (Cards, sheets, dock) | `neutral/100` (`#EEEBF7`) | Elevated bento surface |
| `neutral/800` | `#312C47` | `bg/interactive` (Inputs, chips, hover) | `neutral/200` (`#D2CEE3`) | Subtle interactive fill |
| `neutral/700` | `#423C5C` | `border/default` | `neutral/400` (`#968FB3`) | Card & control outlines |
| `neutral/600` | `#5B5478` | `border/strong` | `neutral/600` (`#5B5478`) | Ghost buttons & icons |
| `neutral/400` | `#968FB3` | `text/muted` | `neutral/600` (`#5B5478`) | 5.4:1 on `#1E1B2E` (AA) |
| `neutral/200` | `#D2CEE3` | `text/secondary` | `neutral/700` (`#423C5C`) | 11.1:1 on `#1E1B2E` (AAA) |
| `neutral/50` | `#F7F5FC` | `text/primary` (Stage white) | `neutral/900` (`#1E1B2E`) | Primary readable ink |

### 2.2 Vivid Brand Core (Anchored to BandTime Logo)

| Family | Core (`500`) | Ramp (`300 / 400 / 500 / 600 / 900`) | Semantic Token (Dark / Light) | Usage |
|---|---|---|---|---|
| **BandTime Magenta** | `#E9609B` | `#F59BC2` / `#F07CAE` / `#E9609B` / `#D13F80` / `#471A32` | `brand/primary` (`500` / `600`) | Logo mark, primary creation CTAs (`Create event`), active workspace accent |
| **BandTime Cyan** | `#46BBCA` | `#84DCE6` / `#5FD0DE` / `#46BBCA` / `#299AA9` / `#173B46` | `brand/secondary` (`500` / `600`) | Logotype, secondary CTAs, focus rings, poll `Preferred (3)` vote |
| **BandTime Yellow** | `#E8E138` | `#F5F17D` / — / `#E8E138` / `#C7BE1D` / `#3D3A17` | `brand/accent` (`500` / `600`) | Slogan pop, active calendar day pill, hero bento highlight (**always pair with `#161421` dark ink**) |
| **Stage Violet** | `#8A38F5` | `#C299FF` / `#A66BFF` / `#8A38F5` / `#6F22D6` / `#2E1C4F` | `brand/violet` (`500` / `600`) | Harmonic gradient bridge, ambient hero aura orbs, `Owner` role badge |

### 2.3 Semantic, Attendance & Poll Availability States

| Semantic Token | Dark Hex | Subtle BG (`900`) | Ink on Fill | Domain Meaning |
|---|---|---|---|---|
| `status/success` | `#2CE59B` | `#163B34` | `#161421` | **Confirm action (`Confirm event`)**, `Confirmed` event, RSVP `Going`, Poll `Available (2)`, Song `Ready` |
| `brand/secondary` | `#46BBCA` | `#173B46` | `#161421` | Poll `Preferred (3)`, open poll highlight |
| `status/warning` | `#FFB020` | `#403018` | `#161421` | `Tentative` event, RSVP `Maybe`, Poll `Maybe (1)`, `Medium` conflict / travel buffer warning |
| `status/danger` | `#FF4D6D` | `#451A28` | `#FFFFFF` | **Reject/Cancel action (`Cancel gig`)**, `Cancelled` event, RSVP `Not going`, Poll `Unavailable (0)`, `High` conflict |
| `status/info` | `#58A6FF` | `#1B2F4D` | `#161421` | `Proposed` slot, `Low` conflict, informational notices |

> **Critical Action Semantics Rule:** Confirm / Approve / Accept buttons **always** use **`status/success` (Emerald Green `#2CE59B`)** with dark text `#161421`, paired semantically against Reject / Cancel / Delete buttons in **`status/danger` (Coral Red `#FF4D6D`)**. Reserve Magenta (`#E9609B`) for neutral-positive brand creation CTAs (`Create event`, `Create band`).

### 2.4 Multi-Band Calendar Identifier Palette (8 Vivid Bands)

| Token | Name | Dark Hex | Light Hex |
|---|---|---|---|
| `band/magenta` | Magenta | `#E9609B` | `#D13F80` |
| `band/cyan` | Cyan | `#46BBCA` | `#299AA9` |
| `band/yellow` | Yellow | `#E8E138` | `#C7BE1D` |
| `band/violet` | Violet | `#A66BFF` | `#6F22D6` |
| `band/emerald` | Mint | `#2CE59B` | `#129E67` |
| `band/tangerine` | Orange | `#FF7A3D` | `#FF7A3D` |
| `band/sky` | Sky | `#58A6FF` | `#2274D6` |
| `band/coral` | Coral | `#FF4D6D` | `#D62849` |

---

## 3. Gradients & Elevation Effects (Figma Paint & Effect Styles)

| Gradient Paint Style | Stops & Angle | Recommended Use |
|---|---|---|
| `Gradient/Stage Neon` | `#E9609B` → `#8A38F5` (135°) | Hero CTA (`Publish poll`, `Vote on 3 slots`), active Floating Tab Bar pill, Band cover overlay |
| `Gradient/In The Pocket` | `#E9609B` → `#8A38F5` → `#46BBCA` (90°) | Poll score progress bars, splash accent line, brand banners |
| `Gradient/Electric Groove` | `#46BBCA` → `#8A38F5` (135°) | Gig/venue media overlays, featured calendar card |
| `Gradient/Spotlight Pop` | `#E8E138` → `#46BBCA` (135°) | Top recommended poll slot highlight (pair with `#161421` ink) |
| `Gradient/Encore Glow` | `#E9609B` → `#FF7A3D` → `#E8E138` (135°) | Live concert / gig spotlight |
| `Gradient/Velvet Stage` | `#2B2542` → `#181525` (180°) | Subtle dark violet-gray surface depth for workspace cards & app icon |

**Effect Styles:**
- `Elevation/Card`: `0 12px 28px -4px rgba(10, 8, 23, 0.48)`
- `Glow/Magenta`: `0 8px 22px -2px rgba(233, 96, 155, 0.38)` (Primary & Gradient default CTA)
- `Glow/Cyan`: `0 8px 22px -2px rgba(70, 187, 202, 0.35)` (Secondary default CTA)
- `Glow/Success`: `0 8px 22px -2px rgba(44, 229, 155, 0.35)` (Confirm default CTA)

---

## 4. Typography, Spacing & Radii

### 4.1 Type Ramp (Figma Text Styles)

| Style Name | Family | Weight | Size / Line Height | Letter Spacing | Usage |
|---|---|---|---|---|---|
| `Display/Section` | `Plus Jakarta Sans` | ExtraBold (800) | `32 / 40` | `-2%` | Hero headlines, giant tabular bento metrics (`4/5`) |
| `Heading/H1` | `Plus Jakarta Sans` | Bold (700) | `22 / 28` | `-1.5%` | Screen & primary card titles |
| `Heading/H2` | `Plus Jakarta Sans` | Bold (700) | `18 / 24` | `-1%` | Section headers, modal titles |
| `Heading/H3` | `Plus Jakarta Sans` | SemiBold (600) | `15 / 20` | `-0.5%` | Band switcher title, compact list titles |
| `Body/Default` | `Inter` | Regular (400) | `14 / 20` | `0%` | Standard UI copy, event descriptions |
| `Body/Small` | `Inter` | Regular (400) | `12 / 16` | `0%` | Sub-headlines, timestamps, metadata |
| `Label/Button` | `Plus Jakarta Sans` | Bold (700) | `14 / 18` | `0%` | Button labels, active tab label, RSVP pills |
| `Label/Badge` | `Inter` | SemiBold (600) | `11 / 14` | `+3%` | Status badges, category chips (sentence case) |
| `Mono/Token` | `Inter` | Medium (500) | `11 / 15` | `+1%` | Tabular durations (`180 min`), dates, hex/weights |

### 4.2 Spacing & Radii (`BandTime Spacing & Radii`)
- **Spacing:** `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 24`, `2xl = 32`, `3xl = 48`
- **Radii:** `sm = 8` (inputs/chips), **`md = 12` (buttons — logo-aligned)**, `lg = 16` (bars/compact tiles), **`xl = 24` (bento cards & modals)**, `full = 999` (floating tab dock, badges, avatars)

---

## 5. Core Components & UX Blueprints (Figma Component Map)

| Figma Section | Component / Pattern | Node ID | Implementation Spec (React Native / Expo) |
|---|---|---|---|
| `01. Logo` | `Logo`, `Logotype`, `Logo FULL`, `Slogan` | `3:2` | Vector SVG assets; never distort or place dark `#1E1E1E` variants on `#161421` without light/elevated backing |
| `04. Buttons` | `Button` (`Style` × `State`, 21 variants) | `8:116` | `height: 46px` (min touch target ≥ 44pt), `borderRadius: 12`, 7 styles (`primary`, `gradient`, `secondary`, `accent`, `ghost`, `success`, `danger`) × 3 states (`default`, `pressed`, `disabled`) |
| `04. Buttons` | Quick RSVP & Poll Availability Pills | `8:72` | Horizontal pill controls; Poll weights display numeric cues (`Preferred (3)`, `Available (2)`, `Maybe (1)`, `Unavailable (0)`) so meaning never relies on color alone |
| `05. Cards` | `Card / Next Event`, `Active Poll`, `Conflict Alert`, `Band Workspace` | `8:162`–`8:205` | `borderRadius: 24`, `padding: 20–22`, `1px` semantic border, overlapping `28px` musician avatar stack (`-8px` overlap, `2px` surface ring) |
| `06. Images` | App Icons, Splash Lockup, 16:9 & 4:3 Media Slots | `9:74` | Dark violet-gray + Stage Neon app icons; gradient duotone overlays keep text legible over arbitrary band/gig photos |
| `07. UX Patterns` | `Nav / Floating Tab Bar` | `13:135` | Floating bottom pill dock (`marginHorizontal: 16`, `bottom: safeArea + 12`, `height: 66`, `borderRadius: 999`) for `Home`, `Calendar`, `Polls`, `Messages`, `More` with `Stage Neon` active highlight and Yellow unread dot |
| `07. UX Patterns` | Band Switcher Top Bar | `13:110` | Persistent header pill showing active band color dot + name + chevron, paired with `All bands` quick toggle and Notification Centre bell |
| `07. UX Patterns` | 7-Day Calendar Strip & Bento Grid | `13:110` | Horizontal week strip (`Sat 13` active in vivid `#E8E138` Yellow + multi-band color dots) above 2-column `24px` bento tiles |
| `03. Calendar` (`3:287`) | Expandable Week ↔ Full Month Calendar Card | `16:146` | Collapsible calendar card with a centered grabber handle + `Expand month ⌄` / `Collapse to week ⌃` toggle: smoothly spreads from the compact 7-day strip into a full 5-week month grid with multi-band color dots, conflict day indicator, band legend, and selected-day agenda preview below. |
| `03. Calendar` (`3:287`) | RSVP `Not going` Inline Reason Input | `16:146` | Selecting `Not going` expands an optional `Reason or explanation` text box directly inside the RSVP card (`Shared with this band only` + `Save note`), storing `event_participants.rsvp_note` so bandmates see context without chasing in chat. |
| `07. UX Patterns` | Hero Aura Header | `13:110` | Deep violet-gray background with blurred Violet/Magenta/Cyan glow orbs, frosted status pill (`In the pocket • 2 bands active`), and `Plan less. Play more.` sub-headline |
| `01. Onboarding` (`3:287`) | Instrument Selector (`Primary instrument` + `+ Add more`) | `15:112` | Searchable single-select dropdown ordered by real-world band frequency: `Vocals`, `Guitar`, `Bass`, `Drums`, `Keys / Piano`, `Synth`, `Percussion`, `Saxophone`, `Trumpet`, `Trombone`, `Violin / Strings`, `DJ / Electronics`, and `Other (type custom)` pinned at the bottom (reveals custom text input). Tapping `+ Add more` appends an additional instrument row with a remove (`×`) button. |
| `07. Equipment Input` (`3:287`) | Equipment Form & 5-Photo Strip | `28:157` | 2-step form capturing `Name*`, `Value` + ISO currency, `Weight` (`kg`/`lb`), `Serial number` (locks quantity to 1), `Color / finish`, `Note` (scratches/stickers/signage), and up to **5 camera/library photos** (server-enforced cap). |
| `08. Setlist Creator` (`3:287`) | Setlist Builder, Song Form, PDF Export & Live Stage Mode | `35:160` | 4-screen setlist workflow capturing `Name of the song*`, `Key`, `Version / arrangement` (e.g., *Live from Woodstock*), `Author`, streaming `Reference links` (`Spotify`, `Tidal`, `YouTube`, custom), `Part of a medley` chaining, **Setlist PDF export**, and **Active Live Stage Mode (`08.4`)** displaying 4 song cards (`Previous` dimmed, `Now playing` on vivid BandTime Yellow `#E8E138` with live duration timer/progress bar, and `Up next` + `After that` in dimmed complementary deep violet `#2E1C4F` and deep cyan `#173B46` cards showing song Name + Key). |
| `09. Rehearsal Studios` (`3:287`) | Shared Rehearsal Studio Directory & Community Add | `40:163` | 3-screen global directory accessible across all bands: cascading `Region / country → Town / city → Part of town / area` search backed by BandTime's local `rehearsal_studios` table (quarterly OpenStreetMap/Overture sync + BandTime community additions), studio detail with `Use for rehearsal / event` and `Add as poll location option`, plus **`09.3 Add Unlisted Studio`** so users can directly add local rehearsal rooms. |

---

## 6. Accessibility, States & Formatting Checklist (PRD §12)

1. **Contrast & Color-Blind Safety:** All text/surface pairs pass WCAG AA (`≥ 4.5:1` body, `≥ 3:1` large/UI). Statuses (RSVP, Poll availability, Conflict severity) **always** pair color with explicit text labels and/or icons.
2. **Touch Targets & Dynamic Type:** Every interactive control meets `≥ 44×44pt` hit area; layouts use flex wrapping and avoid fixed single-line height locks on body copy so iOS Dynamic Type / Android font scaling never clips text.
3. **Screen Readers:** Explicit `accessibilityRole`, `accessibilityLabel`, and `accessibilityState` (`selected`, `disabled`, `busy`) on floating tab bar slots, calendar day cells, RSVP pills, and poll vote buttons.
4. **Standard Screen States:** Every data-driven screen implements consistent **Loading** (dark violet-gray shimmer skeletons on `#262238`), **Error + Retry** (coral-accented inline banner with retry CTA), **Empty** (muted stage illustration + sentence-case sub-headline + single primary CTA), and **Offline Stale** banner (Calendar & Event details).
5. **Locale & Units:** Externalize all strings via `i18next` (`en.json` in MVP); respect user preferences for `12h`/`24h`, locale date format, `kg`/`lb` weight conversion (stored canonically in `kg`), and currency-grouped formatting (`Intl.NumberFormat`).
