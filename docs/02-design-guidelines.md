# Visual & UI Design Guidelines

**Goal:** Build a calm, crisp, **utilitarian**, high-trust personal finance interface that feels like a precision instrument (think **Mercury**, **Stripe**, **Linear**, **Copilot Money**)—never a generic "AI vibe-coded" dashboard full of decorative widgets.

---

## 1. Utilitarian First: Zero Vanity Metrics

AI-generated dashboards frequently invent 4–6 top-row KPI cards and filler charts just to make a screen look "full." **We explicitly forbid this.**

### The Pixel-Justification Rule
Before adding any metric, card, badge, or chart to a view, it must pass this test:
> *"What specific question does this answer, or what concrete action does it help the user take right now?"*

If the answer is vague, cut it.

- **Ban filler/vanity metrics:** No made-up "Financial Health Score: 84/100", no "Total Transactions This Month: 142", no "Active Categories: 14", no "AI Insights Generated: 9", no decorative sparklines without actionable meaning.
- **Ban symmetric card grids for the sake of symmetry:** Never invent a 4th KPI card just because a 4-column grid looks balanced. If only 1 or 2 numbers matter on a screen, show only 1 or 2 numbers.
- **Lead with the working surface, not a wall of stat cards:**
  - On the **Home / Budget view**: Show what matters immediately—e.g., *Flex remaining + pace*, upcoming/unpaid fixed bills, and the actual transactions/needs-review items (like unmatched Amazon charges or notable AI anomalies).
  - On the **Transactions view**: Lead straight into the filterable ledger—don't bury it under a banner of summary cards.
  - On the **Insights view**: Show concrete, data-backed findings (*"Dining is \$142 above your 3-month average — driven by 6 DoorDash orders"*) with direct click-through to the underlying transactions.
- **Progressive disclosure over clutter:** Secondary details (receipt line-items, raw bank memo, sync timestamps, category history) stay tucked behind an expandable row or slide-over drawer until clicked.

---

## 2. Anti-"Vibe-Coded" Rules (What to Explicitly Avoid)

- **No neon gradients or glowing cards** (no purple-to-cyan headers, no colored drop shadows, no artificial glow borders).
- **No decorative glassmorphism** (`backdrop-blur` only sparingly for sticky headers/overlays, never over busy charts).
- **No card-inside-card soup** — use whitespace, clean dividers, and subtle `1px` borders instead of nesting rounded boxes with heavy `shadow-lg`.
- **No rainbow charts** — use restrained monochrome/neutral series with a single purposeful accent and semantic colors only when conveying meaning (income, overspend, warning).
- **No emoji clutter** in navigation, section headers, or primary metrics (use crisp stroke icons like `Lucide` at consistent stroke width `1.5`–`1.75`).
- **No bloated SaaS marketing fluff** — dashboards should show real numbers cleanly and immediately.

---

## 3. Aesthetic System & Tokens (Accepted: Slate & Deep Pine)

### Theme & Color Palette
- **Default Theme:** Light mode, with a first-class Light / Dark toggle stored in `localStorage`.
- **Tonal Layering (No White-on-White):**
  - **Light Mode:** Cool slate canvas (`#EEF2F5`), grounded slate sidebar (`#E5EBF0`), crisp white working panels (`#FFFFFF`) framed by cool slate hairline borders (`#D6DFE6`), and soft `#F6F8FA` table headers.
  - **Dark Mode:** Deep slate canvas (`#0C1116`), darker rail (`#090D11`), lifted slate panels (`#131A22`), and subtle `#222E3A` hairline borders.
- **Hero Contrast Anchor:** The primary **Flex Remaining** block on the Budget view uses an inverted **deep slate-pine surface** (`#111D21` in light mode, `#0F2422` in dark mode) so the #1 figure commands immediate focus without adding extra KPI cards.
- **Primary Accent — Deep Pine:** `#0F6E5C` (light) / `#10B981` (dark), used intentionally on active nav items, primary CTAs, pace bars, and chart bars.
- **Semantic States & Bucket Dots (Muted):**
  - Positive / under pace: pine-emerald tint.
  - Warning / ahead of pace: muted amber tint.
  - Negative / over budget: muted rose tint.
  - Bucket cues use tiny `6px` dots (`Fixed`, `Savings`, `Flex`, `Income`) rather than loud full-color pill rainbows.

### Typography & Numbers
- **Font Family:** Clean geometric/neo-grotesque sans-serif (`Inter` or `Geist Sans`), optionally paired with a clean mono (`JetBrains Mono` / `Geist Mono`) for transaction IDs or codes.
- **Tabular Figures Everywhere:** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to **every** dollar amount, percentage, date, and metric so numbers align vertically down every column.
- **Hierarchy:** Clear typographic contrast using weight and muted foreground colors (`text-muted-foreground`) rather than loud colors.

### Layout & Density
- **Desktop:** Clean left sidebar navigation (`220px–240px`), minimal sticky top bar (page title, timeframe selector, global search / `⌘K`), structured grid with generous breathing room around compact, scannable data rows.
- **Mobile-First Ready:** Sidebar collapses cleanly into a thumb-friendly bottom navigation bar on mobile viewports (`< 768px`), and transaction tables adapt cleanly into crisp 2-line list rows.

---

## 4. UI Library Stack (Clean & Understandable)

- **Tailwind CSS v4:** Utility-first styling with CSS variable design tokens (easy to inspect, no hidden cascade surprises).
- **shadcn/ui (built on Radix UI primitives):** Accessible dialogs, popovers, command palette, selects, and tabs where the component source lives directly in our repo—no black-box theme overrides.
- **Lucide Icons:** Consistent, sharp, lightweight icon set.
- **TanStack Table:** Clean, fast, sortable/filterable transaction ledgers.
- **Recharts:** Minimalist, responsive charts with custom hairline axes, subtle gridlines, and crisp tooltips.
