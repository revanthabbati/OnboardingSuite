# OnboardingSuite

Customer onboarding tracking and management — from the moment a request is received to go-live.

**Live app:** https://revanthabbati.github.io/OnboardingSuite/

## What it does

| Area | Capabilities |
|---|---|
| **Dashboard** | Customizable: choose which KPI cards and widgets to show, their order and width (Customize button). Widgets include needs attention, status distribution donut, open onboardings by phase, active load by CSE and by CSM, customers and go-lives by quarter, monthly go-lives and new requests, aging, average time in phase vs target, and recent activity. Filter by CSM and CSE. |
| **Customers** | Switch between a table view and a card grid view (remembered per browser). Search, filter by phase, health, CSM, CSE and quarter received, sort, and export CSV. |
| **Status board** | Kanban by phase — drag a card to another column to change its phase. |
| **Customer timeline** | Phase stepper, SLA panel (active vs paused days against target), time-per-phase strip, full phase history with who/when/comment, undo last change, tasks, notes, and linked Zendesk tickets. |
| **Zendesk** | Create a ticket pre-filled with the customer's details, current phase and history. Ticket numbers are logged on the customer's timeline with status. |
| **Admin setup** | Configure phases (name, colour, order, type, per-phase target, "pauses SLA clock"), overall go-live target and at-risk threshold, stalled threshold, CSMs/sales reps/plans/regions, Zendesk settings, backup/import/reset. |

### Default phases (fully configurable)
Received → Kick-off Call → Instance & Logins → Feature Enablement → Training Scheduled → Integrations → Monitoring → **Go Live**

Off-path (blocked / waiting, pause the SLA clock): On Hold, Pending at Sales, Need Sales Confirmation, Customer Paused.
Terminal failure: Failed to Launch.

### How health is calculated
- **Active days** = days since request received, minus days spent in phases flagged *pauses SLA* (toggle in Admin).
- **Target** = customer's own target if set, otherwise the global target (Admin → Targets & SLA).
- **On track** below the at-risk threshold · **At risk** at or above it · **Overdue** past target · **Paused** while in a pausing phase · **Live on time / Live (late)** · **Failed to launch**.
- **Stalled** = in the same phase longer than the configured number of days.

### Roles
Each onboarding has a **CSM** (Customer Success Manager — owns the relationship and go-live date) and a **CSE** (Customer Success Engineer — owns setup, configuration and integrations). Manage both lists in Admin → Team & lists.

## Zendesk integration
- **Default mode (no setup):** enter your Zendesk subdomain in Admin → Zendesk. *Create Zendesk ticket* copies the ticket text and opens `https://<subdomain>.zendesk.com/agent/tickets/new`; paste, submit, then type the ticket number to log it.
- **API mode:** point the app at your own HTTPS endpoint (e.g. a Cloudflare Worker / AWS Lambda) that holds the Zendesk API token and forwards `POST {"ticket": {...}}` to `/api/v2/tickets.json`, returning `{"ticket": {"id": 123}}`. Never put a Zendesk API token in this static site.

## Data storage
This is a static, backend-free app (GitHub Pages). All data is stored in **your browser's localStorage** — it is per-browser and per-user, not shared with teammates. Use **Admin → Data** to export/import JSON backups. Demo data is loaded on first visit; delete it from Admin → Data.

## Run locally
No build step. Serve the folder with any static server, e.g.:

```bash
npx serve .
```

(ES modules don't load from `file://`, so open it through a local server.)

## Tech
Vanilla JavaScript (ES modules), HTML and CSS. No dependencies, hash-based routing so deep links work on GitHub Pages, light/dark theme, responsive down to phone width.
