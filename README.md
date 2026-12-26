<div align="center">

# French Tacos

**One platform for all 7 branches in Tirana: from the customer's order to the receipt, the kitchen, the courier and the owner's report.**

<a href="https://github.com/seadmustafa/FT_Platform/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/seadmustafa/FT_Platform/actions/workflows/ci.yml/badge.svg?branch=main"></a>
<img alt="Languages sq en it" src="https://img.shields.io/badge/Languages-sq%20en%20it-FFC72C?style=flat-square">
<img alt="Theme light and dark" src="https://img.shields.io/badge/Theme-light%20and%20dark-24120D?style=flat-square">
<img alt="Fiscalization test only" src="https://img.shields.io/badge/Fiscalization-test%20only-B3261E?style=flat-square">
<img alt="License MIT" src="https://img.shields.io/badge/License-MIT-555555?style=flat-square">

[Why](#why) · [Screenshots](#screenshots) · [How it works](#how-it-works) · [Technology](#technology) · [Configuration](#configuration) · [Status](#status) · [Getting started](docs/getting-started.md) · [Decisions](docs/architecture.md)

<p><img src="docs/screenshots/panel.webp" alt="Head office panel: today's revenue, the branches and what needs attention" width="900"></p>

</div>

> [!NOTE]
> Names, orders and figures in the screenshots are sample data. The logo is a placeholder.

## Why

The network has 7 branches with different owners, but customers see a single brand. Orders come from the counter, the phone, WhatsApp, the app and Wolt. When each branch keeps its own records, nobody knows how much was sold, what is running out or why an order was cancelled. The platform brings it all into one place.

| Problem | How it is solved |
|---|---|
| Every branch has different names and prices | One central menu, with availability and prices per branch |
| Cancellations disappear | A cancellation is its own document. The database does not allow deleting history |
| The internet goes down and work stops | The till sells, prints and numbers orders offline, then sends them by itself |
| WhatsApp orders are typed in by hand | The assistant turns the conversation into an order; staff only accept it |
| Each branch looks for its own courier | Shared couriers. The offer goes to whoever can get there first |
| Profit is known only at the end of the month | Recipes, stock and expenses show what is left every day |

### Who it is for

| Who | What they use | What they do |
|---|---|---|
| **Customer** | App or WhatsApp | Orders, tracks the order, collects points, leaves a review |
| **Cashier** | Till | Sells, accepts orders, looks after the cash drawer |
| **Kitchen** | Kitchen and hall screens | Cooks in order; the number is called out loud |
| **Courier** | Courier app | Accepts, delivers, brings back the money |
| **Manager** | Panel | Runs one branch: stock, shifts, deliveries, cancellations |
| **Owner** | Panel on computer or phone | Sees only their own branches: revenue, reports, alerts |
| **Head office** | Panel | Menu, recipes, staff, offers and the network's rules |

## Screenshots

### Customer app

The usual order in one tap, tacos built to taste, live tracking and points.

<p><img src="docs/screenshots/customer.webp" alt="Home, building a tacos, order tracking and points" width="100%"></p>

### Till, kitchen and hall

Three screens from one program. The number moves from the till to the kitchen and is called in the hall.

<p><img src="docs/screenshots/till.webp" alt="The till with products and an order in progress" width="100%"></p>

| Kitchen | Hall |
|---|---|
| <img src="docs/screenshots/kitchen.webp" alt="Kitchen tickets with waiting minutes"> | <img src="docs/screenshots/hall.webp" alt="Hall screen with the numbers that are ready"> |

### Courier app

One decision per screen, with large buttons for use on the road.

<p><img src="docs/screenshots/courier.webp" alt="The offer, pickup at the branch and delivery" width="75%"></p>

### Panel

| Deliveries across all branches | WhatsApp with an assistant |
|---|---|
| <img src="docs/screenshots/deliveries.webp" alt="Couriers on a timeline"> | <img src="docs/screenshots/whatsapp.webp" alt="A customer conversation and an order awaiting acceptance"> |
| **Recipes and margins** | **Inventory and what to order** |
| <img src="docs/screenshots/recipes.webp" alt="Products with price, cost and margin"> | <img src="docs/screenshots/inventory.webp" alt="Stock count"> |

The weekly report, in dark mode:

<p><img src="docs/screenshots/report.webp" alt="Weekly report in dark mode" width="100%"></p>

### Panel on the phone

The same site, added to the home screen, in light and dark mode.

<p><img src="docs/screenshots/manager.webp" alt="Revenue and one branch, on the phone" width="50%"></p>

## How it works

### The system

A single server decides prices, numbers and permissions. The apps are windows onto it.

```mermaid
flowchart TB
  K["Customer<br/>app"] --> C
  M["Courier<br/>app"] --> C
  A["Till, kitchen<br/>and hall"] --> C
  P["Panel"] --> C
  C["Caddy: HTTPS and web pages"]
  subgraph S["Spring Boot server"]
    W["WhatsApp<br/>and assistant"]
    D["Deliveries<br/>and notifications"]
    O["Orders, till and<br/>fiscalization"]
    R["Stock, money<br/>and reports"]
  end
  C --> W & D & O & R
  W --> META(["Meta"]) & AI(["Claude"])
  D --> SMS(["Twilio SMS"]) & PUSH(["Expo, Web Push"])
  O --> FISK(["Fiscalization, test"])
  W & D & O & R --> DB[("PostgreSQL")]
```

### The path of a delivery order

The kitchen and the courier are notified at the same time, so food does not wait.

```mermaid
sequenceDiagram
  autonumber
  actor K as Customer
  participant S as Server
  participant F as Branch
  participant Z as Kitchen
  actor M as Courier
  K->>S: Orders from the app or WhatsApp
  S->>S: Checks the menu, calculates the total
  S->>F: Order awaiting acceptance
  F->>S: Accepts, with cooking minutes
  par At the same time
    S->>Z: Ticket on the screen
  and
    S->>M: Offer, 30 seconds to answer
  end
  M->>S: Accepts
  Z->>S: Ready
  M->>S: Picked up, on the way
  S-->>K: Courier is coming, with the time
  M->>S: Money collected, delivered
  S->>S: Issues the test receipt
  M->>F: Hands over the branch's envelope
  F->>S: Counts it and accepts it into the drawer
```

### Order states

```mermaid
stateDiagram-v2
  state "Awaiting acceptance" as P
  state "In the kitchen" as G
  state "Ready" as R
  state "On the way" as O
  state "Completed" as C
  state "Declined" as X
  state "Cancelled" as N
  [*] --> P: app, WhatsApp
  [*] --> G: counter, phone
  P --> G: accepted
  P --> X: declined with a reason
  G --> R: kitchen
  R --> C: picked up at the branch
  R --> O: courier sets off
  O --> C: delivered
  O --> R: returned to the branch
  C --> N: cancelled with a correcting document
```

An order that is not completed yet can be cancelled too. Above 1,000 L it takes two people, and the order always stays in the history.

### The till without internet

The path is the same with and without a connection, so there is no backup mode that gets tested only on a bad day.

```mermaid
flowchart LR
  S["Sale"] --> L[("Saved on the till<br/>IndexedDB")]
  L --> K["Receipt and ticket<br/>are printed"]
  L --> Q["Sending queue"]
  Q --> I{"Online?"}
  I -- yes --> V["The server records it<br/>exactly once"]
  I -- no --> Q
  V --> T["Reports, stock,<br/>fiscalization"]
```

### The WhatsApp assistant

Claude understands the sentence. The server sets prices and makes decisions, and a person takes the sensitive cases.

```mermaid
flowchart LR
  T["Customer's message"] --> A["Claude: products<br/>and intent"]
  A --> B{"Allergy, complaint<br/>or unclear?"}
  B -- yes --> H["Staff take over<br/>the conversation"]
  B -- no --> S["Server: menu,<br/>total, summary"]
  S --> K{"Customer<br/>confirms?"}
  K -- no --> T
  K -- yes --> F["The branch accepts<br/>or declines"]
```

### Main data

The database has 66 tables. These carry the daily work.

```mermaid
erDiagram
  LEGAL_ENTITY ||--|{ BRANCH : "holds tax number for"
  BRANCH ||--o{ ORDER : "cooks"
  CUSTOMER |o--o{ ORDER : "places"
  ORDER ||--|{ ORDER_LINE : "contains"
  PRODUCT ||--o{ ORDER_LINE : "sold as"
  PRODUCT ||--o{ RECIPE : "has versions"
  RECIPE ||--|{ INGREDIENT : "uses"
  INGREDIENT ||--o{ STOCK_MOVEMENT : "moves as"
  ORDER ||--o| CANCELLATION : "may have"
  ORDER ||--o{ PAYMENT : "paid with"
  ORDER ||--o{ RECEIPT : "issues"
  SHIFT ||--o{ PAYMENT : "collects"
  ORDER ||--o| DELIVERY : "may have"
  COURIER ||--o{ DELIVERY : "carries"
```

### Security and trust

- **The database protects history.** Orders, cancellations, prices and actions cannot be changed, not even by head office.
- **Each role sees only its own work.** Owners see their own branches; couriers see only the orders they have taken.
- **Access ends at once** when someone leaves the company.
- **Claude does not receive the customer's phone number**, unless they type it in the conversation. Conversations are deleted after 90 days.
- **The courier's location** is read only during a shift, and only the last point is stored.
- **Customers can delete their own account.** Name, number, addresses and comments are removed.

## Technology

**Server**

<p>
<img alt="Java 21" src="https://img.shields.io/badge/Java-21-ED8B00?style=flat-square&logo=openjdk&logoColor=white">
<img alt="Spring Boot 4.2" src="https://img.shields.io/badge/Spring%20Boot-4.2-6DB33F?style=flat-square&logo=springboot&logoColor=white">
<img alt="Spring Security sessions" src="https://img.shields.io/badge/Spring%20Security-sessions-6DB33F?style=flat-square&logo=springsecurity&logoColor=white">
<img alt="PostgreSQL 16" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white">
<img alt="Flyway migrations" src="https://img.shields.io/badge/Flyway-migrations-CC0200?style=flat-square&logo=flyway&logoColor=white">
<img alt="OpenAPI springdoc 3" src="https://img.shields.io/badge/OpenAPI-springdoc%203-6BA539?style=flat-square&logo=openapiinitiative&logoColor=white">
<img alt="Maven build" src="https://img.shields.io/badge/Maven-build-C71A36?style=flat-square&logo=apachemaven&logoColor=white">
</p>

**Panel and till**

<p>
<img alt="TypeScript 6.0" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white">
<img alt="React 19.3" src="https://img.shields.io/badge/React-19.3-20232A?style=flat-square&logo=react&logoColor=61DAFB">
<img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-9135FF?style=flat-square&logo=vite&logoColor=white">
<img alt="TanStack Query 5" src="https://img.shields.io/badge/TanStack%20Query-5-FF4154?style=flat-square&logo=reactquery&logoColor=white">
<img alt="React Router 7" src="https://img.shields.io/badge/React%20Router-7-CA4245?style=flat-square&logo=reactrouter&logoColor=white">
<img alt="PWA offline" src="https://img.shields.io/badge/PWA-offline-5A0FC8?style=flat-square&logo=pwa&logoColor=white">
<img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8D8?style=flat-square&logo=tauri&logoColor=black">
</p>

**Phones**

<p>
<img alt="React Native 0.88" src="https://img.shields.io/badge/React%20Native-0.88-20232A?style=flat-square&logo=react&logoColor=61DAFB">
<img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-1C2024?style=flat-square&logo=expo&logoColor=white">
<img alt="iOS supported" src="https://img.shields.io/badge/iOS-supported-000000?style=flat-square&logo=apple&logoColor=white">
<img alt="Android supported" src="https://img.shields.io/badge/Android-supported-3DDC84?style=flat-square&logo=android&logoColor=black">
</p>

**External services**

<p>
<img alt="Claude Haiku 5.5" src="https://img.shields.io/badge/Claude-Haiku%205.5-D97757?style=flat-square&logo=claude&logoColor=white">
<img alt="WhatsApp Cloud API" src="https://img.shields.io/badge/WhatsApp-Cloud%20API-25D366?style=flat-square&logo=whatsapp&logoColor=white">
<img alt="Twilio SMS" src="https://img.shields.io/badge/Twilio-SMS-F22F46?style=flat-square">
<img alt="Web Push alerts" src="https://img.shields.io/badge/Web%20Push-alerts-4285F4?style=flat-square&logo=googlechrome&logoColor=white">
</p>

**Quality and operations**

<p>
<img alt="JUnit 79 tests" src="https://img.shields.io/badge/JUnit-79%20tests-25A162?style=flat-square&logo=junit5&logoColor=white">
<img alt="Testcontainers PostgreSQL" src="https://img.shields.io/badge/Testcontainers-PostgreSQL-291A3F?style=flat-square">
<img alt="Vitest 36 tests" src="https://img.shields.io/badge/Vitest-36%20tests-00A35C?style=flat-square&logo=vitest&logoColor=white">
<img alt="Playwright 15 tests" src="https://img.shields.io/badge/Playwright-15%20tests-2EAD33?style=flat-square">
<img alt="GitHub Actions CI" src="https://img.shields.io/badge/GitHub%20Actions-CI-2088FF?style=flat-square&logo=githubactions&logoColor=white">
<img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white">
<img alt="Caddy automatic HTTPS" src="https://img.shields.io/badge/Caddy-automatic%20HTTPS-1F88C0?style=flat-square&logo=caddy&logoColor=white">
</p>

| Choice | Why |
|---|---|
| One Spring Boot server, not microservices | It easily carries seven branches, and a small team can maintain it |
| Plain SQL on PostgreSQL | History rules live in the database, and reports stay readable |
| One language, TypeScript, on every screen | Types, translations, basket and colours are written once |
| Tauri for the till | A light Windows program with the same code that opens in the browser |
| Expo for the phones | One codebase for iPhone and Android |
| Claude Haiku 5.5 | The cheapest model. One setting changes it |

### Project layout

| Folder | What it holds |
|---|---|
| [`backend`](backend) | The server: rules, data and external connections |
| [`apps/panel`](apps/panel) | The panel for head office, owners and managers |
| [`apps/pos`](apps/pos) | Till, kitchen and hall, in the browser and on Windows |
| [`apps/customer`](apps/customer) | The customer app |
| [`apps/courier`](apps/courier) | The courier app |
| [`packages/shared`](packages/shared) | Types, languages, calculations, colours and illustrations |
| [`packages/ui`](packages/ui), [`packages/native`](packages/native) | Components for web and for phones |
| [`deploy`](deploy), [`e2e`](e2e) | Server deployment and end-to-end tests |

## Configuration

How to start the platform, with commands and demo users, is in [docs/getting-started.md](docs/getting-started.md).

### When the server is set up

Set once, in a file that never goes into Git. The list with empty values is in [`.env.example`](.env.example).

| Setting | What it is for | Without it |
|---|---|---|
| `DB_PASSWORD` | Database password | The platform does not start with Docker |
| `PROFILE` | `demo` loads sample data. **Never for real work** | The database starts empty |
| `BOOTSTRAP_USERNAME`, `BOOTSTRAP_PASSWORD` | The first head office user, only when the database is empty | Nobody can sign in to a new database |
| `SITE_ADDRESS` | The domain. The HTTPS certificate is obtained automatically | It opens without HTTPS only |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | WhatsApp assistant and weekly comment | Staff take the conversations; the comment is rule-based |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Connection to the WhatsApp number at Meta | Only the test inside the panel works |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Sign-in codes and at-the-door messages by SMS | Customers cannot sign in, except in demo |
| `PUSH_CONTACT` | The contact Apple and Google require for alerts | A sample address is used |
| `FISCAL_MODE` | Fiscalization mode. Only `test` exists today | It stays in test |

For special cases the server also accepts `CORS_ORIGINS` (allowed addresses), `SMS_PREFIXES` (countries where SMS is allowed), `PUSH_ENABLED` and `API_DOCS`. The phone apps get the server address from `EXPO_PUBLIC_API_URL`, the till program from `VITE_API_URL`.

### From the panel, without touching the server

Head office changes these under **Branches**. The values below are the defaults, and some still need confirming.

| Area | Setting | Value |
|---|---|---|
| **Cancellations** | Amount above which two people are needed | 1,000 L |
| | Always two people | No |
| **Till** | Drawer difference that needs an explanation | 100 L |
| | Alert when a till has been offline | 30 minutes |
| **Points and offers** | Lekë per point | 10 L |
| | Days between two offers to the same customer | 7 |
| **Delivery** | Fee and radius | 200 L, 4 km |
| | Usual delivery time | 30 minutes |
| | Above this time, only pickup is offered | 50 minutes |
| **Couriers** | Time to answer an offer | 30 seconds |
| | Orders at once | 3 |
| | Most cash to carry | 20,000 L |
| | Wait when the customer does not answer | 5 minutes |
| | Scheduled orders: when to look for a courier | 40 minutes before |
| | Alert when an order is waiting for a courier | 10 minutes |
| **Stock and profit** | Count difference that needs an explanation | 3% |
| | Days a goods order should cover | 3 |
| | Lowest accepted margin | 55% |
| | Wolt commission | 0%, not confirmed |
| **Privacy** | Days WhatsApp conversations are kept | 90 |

### Languages and themes

The apps open in Albanian by default, with complete English and Italian. A new language is added as one translation file in [`packages/shared/src/i18n`](packages/shared/src/i18n), and the project does not build if even one text is missing. Light or dark mode follows the device, or the person's choice.

## Status

| Phase | What it brought | Code |
|---|---|---|
| 1 | Server, menu, staff roles, orders, cancellations, panel | Done |
| 2 | Customer app, points, coupons, offers, reviews | Done |
| 3 | WhatsApp orders with an assistant | Done |
| 4 | Till online and offline, kitchen, hall with voice, test fiscalization | Done |
| 5 | Recipes, stock, costs, reports, panel on the phone | Done |
| 6 | Courier app, assignment, cash handover | Done |

> [!WARNING]
> **Not ready for real work yet.** The code passes its automated tests, but has not been tried on real phones, printers or tills.

Needed before opening:

- [ ] A certified fiscalization provider. Today's receipts start with "TEST-" and do not reach the tax authority.
- [ ] Accounts at Meta, Twilio, Claude, Apple and Google.
- [ ] Trials with a thermal printer, Windows and real phones.
- [ ] Real recipes and costs. The demo ones are samples.
- [ ] The final logo and voices.

The full list of questions for the client is at the end of [docs/architecture.md](docs/architecture.md#what-the-client-must-confirm).

## License

[MIT](LICENSE). The French Tacos name and brand belong to their owners.
