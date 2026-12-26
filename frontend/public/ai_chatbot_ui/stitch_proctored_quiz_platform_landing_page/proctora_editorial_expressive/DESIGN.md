---
name: Proctora Editorial Expressive
colors:
  surface: '#fcf8ff'
  surface-dim: '#dcd8e5'
  surface-bright: '#fcf8ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f1ff'
  surface-container: '#f0ecf9'
  surface-container-high: '#ebe6f4'
  surface-container-highest: '#e5e0ee'
  on-surface: '#1c1a24'
  on-surface-variant: '#4d4632'
  inverse-surface: '#312f39'
  inverse-on-surface: '#f3effc'
  outline: '#7f7760'
  outline-variant: '#d0c6ab'
  surface-tint: '#715d00'
  primary: '#715d00'
  on-primary: '#ffffff'
  primary-container: '#ffd51e'
  on-primary-container: '#715c00'
  inverse-primary: '#ebc300'
  secondary: '#6a35d9'
  on-secondary: '#ffffff'
  secondary-container: '#8353f4'
  on-secondary-container: '#fffbff'
  tertiary: '#bc024c'
  on-tertiary: '#ffffff'
  tertiary-container: '#ffccd3'
  on-tertiary-container: '#bc024c'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffe177'
  primary-fixed-dim: '#ebc300'
  on-primary-fixed: '#231b00'
  on-primary-fixed-variant: '#554500'
  secondary-fixed: '#e9ddff'
  secondary-fixed-dim: '#cfbcff'
  on-secondary-fixed: '#22005c'
  on-secondary-fixed-variant: '#5410c4'
  tertiary-fixed: '#ffd9de'
  tertiary-fixed-dim: '#ffb2be'
  on-tertiary-fixed: '#400015'
  on-tertiary-fixed-variant: '#900039'
  background: '#fcf8ff'
  on-background: '#1c1a24'
  surface-variant: '#e5e0ee'
typography:
  headline-2xl:
    fontFamily: Newsreader
    fontSize: 64px
    fontWeight: '500'
    lineHeight: 72px
    letterSpacing: -0.02em
  headline-2xl-mobile:
    fontFamily: Newsreader
    fontSize: 40px
    fontWeight: '500'
    lineHeight: 48px
    letterSpacing: -0.01em
  headline-xl:
    fontFamily: Newsreader
    fontSize: 48px
    fontWeight: '500'
    lineHeight: 56px
    letterSpacing: -0.015em
  headline-xl-mobile:
    fontFamily: Newsreader
    fontSize: 32px
    fontWeight: '500'
    lineHeight: 40px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Newsreader
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 44px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Newsreader
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
  headline-sm:
    fontFamily: Newsreader
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 30px
  body-xl:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '400'
    lineHeight: 32px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '700'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 18px
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-sm: 1rem
  margin: 3rem
  margin-mobile: 1.25rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style
This design system pairs the human, warm editorial energy of vintage print publishing with modern, high-conversion SaaS utility. Built for an AI-powered proctoring and interactive assessment engine, it deliberately subverts the cold, punitive, and dystopian tropes typical of proctoring software. Instead, it frames evaluation as empowering, fair, and optimistic.

The visual direction merges mid-century editorial illustration with high-impact flat color blocking:
- **Tone:** Confident, intellectual, empathetic, and delightfully quirky.
- **Audience:** Academic institutions, independent educators, corporate compliance teams, and test-takers who value transparency, low anxiety, and clear feedback.
- **Design Movement:** Vintage Editorial meets Bold Neobrutalist warmth. It combines heavy color fields (vibrant warm canary yellow), deep contrast typography (characterful serif display paired with clean geometric sans-serif workhorse type), ink-line vignettes, and solid offset boundaries with friendly pill-shaped action badges.

## Colors
The color hierarchy is built around high-contrast grounding:

- **Primary Canary Yellow (`#FFD51E`):** The signature canvas background for hero banners, high-priority notification callouts, and expressive brand moments. Evokes clarity, energy, and warmth.
- **Secondary Electric Royal Violet (`#5003C0`):** The structural anchor. Applied to top navigation headers, primary CTAs, active states, and structural dividers. Provides unmistakable authority without corporate sterility.
- **Tertiary Punchy Pink (`#FF467A`) & Rich Magenta (`#AB03A9`):** Dynamic accents for AI triggers, "Live Proctoring" status badges, conversion triggers, celebration banners, and highlight stickers.
- **Crisp Ink (`#0F0E17`):** The primary text and outline tone. A deep charcoal-black that provides maximum readability and mimics vintage linework over stark digital `#000000`.
- **Pure Canvas White (`#FFFFFF`):** Reserved for card surfaces, data tables, assessment question sheets, and input fields to maintain high cognitive focus and legibility during test-taking workflows.
- **Soft Muted Tint (`#F8F6EB`):** Secondary parchment fill for background sections sitting beneath the primary yellow hero block.

## Typography
The system uses an expressive dual-personality typography stack:

1. **Display & Editorial Headlines (`Newsreader`):** Character-rich, literary, and dignified. It evokes classic academic rigor and trustworthy journalism. Used for hero titles, section headings, exam titles, and celebratory milestones.
2. **Product UI & Running Text (`Plus Jakarta Sans`):** Clean, open-apertured, geometric sans-serif with friendly geometric terminals. Ensures zero ambiguity across multiple-choice questions, proctoring alert logs, code snippets, timers, and mathematical prompts.

Hierarchy rules:
- Headlines above 32px employ optical sizing and negative letter spacing to preserve the ink-on-paper editorial punch.
- High-priority metrics and countdown timers use `Plus Jakarta Sans` with tabular figures (`tnum`) to eliminate width jumps during live assessments.

## Layout & Spacing
The layout system is grounded in an editorial block grid designed to mirror broadsheet layout discipline:

- **Desktop (1200px+):** 12-column grid, 1.5rem gutters, and a maximum content containment width of 1280px. Outer margins sit at 3rem.
- **Tablet (768px - 1199px):** 8-column grid with 1.25rem gutters and 2rem outer margins.
- **Mobile (Below 768px):** 4-column fluid layout with 1rem gutters and 1.25rem outer margins.

Spacing follows an organic 8pt baseline:
- Major sections employ generous vertical rhythm (`4rem` to `6rem`) within solid color bands to recreate Mailchimp-style color block storytelling.
- Dashboard cards and live exam interfaces compress into tightly structured clusters (`space-sm` to `space-md`) to minimize scrolling friction while an exam timer is running.

## Elevation & Depth
In alignment with the retro-editorial aesthetic, elevation relies on hard physical layering and crisp line boundaries rather than heavy, diffuse blur shadows.

- **Crisp Structural Outlines:** Surfaces utilize a solid `1.5px` or `2px` crisp dark ink border (`#0F0E17`).
- **Hard Offset Shadows ("Sticker Depth"):** Primary interactive elements, floating banners, and interactive cards apply an unblurred, directional drop-shadow: `box-shadow: 4px 4px 0px #0F0E17`. On click or active states, the offset reduces to `1px 1px 0px #0F0E17` with a matching positional translation to emulate a physical, stamped button press.
- **Flat Surface Tiering:** Depth between layers (e.g., test prompt vs. student response workspace) is achieved through sharp contrast shifts: White (`#FFFFFF`) card panels resting over Warm Yellow (`#FFD51E`) or Soft Parchment (`#F8F6EB`) backdrops.

## Shapes
A roundedness factor of `2` (8px base radius) is paired with intentional contrast details:

- **Standard Containers & Cards:** `0.5rem` (8px) on standard cards, code blocks, and test input panels, finished with crisp dark ink outlines.
- **Buttons, Filter Pills, & Status Badges:** Fully rounded pill silhouettes (`9999px`) provide high-contrast friendliness against the structural square layout blocks.
- **Illustrative Vignettes:** Framed within asymmetrical or rounded cutouts (`1.5rem` / 24px) to preserve a hand-drawn storybook quality.

## Components

### Buttons
- **Primary Action (CTA):** Electric Royal Violet (`#5003C0`) background, crisp white label text, `9999px` pill radius, `2px` solid `#0F0E17` border with a `3px 3px 0px #0F0E17` hard offset shadow. On hover, shifts downward to `1px 1px 0px`.
- **Secondary Action:** Primary Canary Yellow (`#FFD51E`) or Pure White (`#FFFFFF`), dark ink text (`#0F0E17`), `2px` solid ink border, and subtle `2px 2px 0px #0F0E17` shadow.
- **Destructive Action:** Vibrant Punchy Pink (`#FF467A`), white text, bold border outline.

### Navigation Bar
- Solid Royal Violet (`#5003C0`) band with stark white typography and Canary Yellow highlight links. Houses brand avatar, navigation links, and floating pill controls.

### Cards & Question Canvases
- Pure White (`#FFFFFF`) interior surface with `2px` `#0F0E17` perimeter outline and `4px 4px 0px rgba(15, 14, 23, 0.15)` offset backing.
- Header bands within cards may carry a solid Canary Yellow (`#FFD51E`) fill to separate question prompts from answer matrices.

### Badges & Status Chips
- Pill-shaped (`rounded-full`), padded with `0.25rem 0.75rem`.
- **Active / Proctoring Online:** Punchy Pink (`#FF467A`) background with crisp white uppercase text and micro dot indicator.
- **Verified / Safe:** Warm Yellow (`#FFD51E`) background with Ink (`#0F0E17`) text.
- **AI Alert:** Rich Magenta (`#AB03A9`) outline and tinted background.

### Input Fields & Selects
- Crisp white background, `2px` dark ink border, `0.5rem` roundedness, `Plus Jakarta Sans` typography. Focus state swaps the border to `#5003C0` with an outer ring of `#FFD51E` at `3px` width (no blur).

### Checkboxes & Radio Buttons
- Distinct `2px` ink stroke. Checkboxes adopt Canary Yellow fill with bold black checkmark when checked. Radio buttons utilize an inner filled dot in Electric Royal Violet (`#5003C0`).

### Proctoring & Quiz Specific Components
- **Exam Progress Bar:** Chunky `12px` height bar enclosed in an ink border; fill uses animated Punchy Pink (`#FF467A`) or Royal Violet (`#5003C0`).
- **Webcam / AI Feed Tile:** Rounded container with an editorial stamp border, featuring an overlay badge labeled "AI Proctor Active" set in Rich Magenta (`#AB03A9`) with an ink icon indicator.