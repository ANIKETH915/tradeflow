# TradeFlow — Market Lab

TradeFlow is an educational stock trading simulation and paper-trading portfolio management platform delivered as a full-stack web workspace (Spring Boot, PostgreSQL, React, Tailwind CSS v4) alongside a standalone offline Java Swing desktop simulator.

- **Live Web App:** https://tradeflow-hazel-seven.vercel.app
- **Production API:** https://tradeflow-backend-ls06.onrender.com
- **Repository:** https://github.com/ANIKETH915/tradeflow

---

## 1. Project Overview

TradeFlow helps learners practice order execution, portfolio valuation, technical charting, risk inspection, and strategy backtesting in virtual Indian Rupees (`₹`) without real-money risk, brokerage fees, or live exchange feeds. Every newly registered web account starts with `₹1,00,000.00` in virtual cash, backed by server-authoritative `BigDecimal` accounting and PostgreSQL constraints.

---

## 2. Key Features

- **Server-authoritative accounting:** Cash balances, weighted average cost basis, realized P&L, unrealized P&L, and holdings are computed and locked transactionally on the server using `BigDecimal` and PostgreSQL `NUMERIC(19, 2)` columns.
- **Simulated market feed with history:** Seeds five equities (`AAPL`, `AMZN`, `GOOGL`, `MSFT`, `TSLA`) in virtual INR (`₹`), records time-series price observations, and broadcasts real-time `MARKET_UPDATED` invalidations over WebSocket with automatic REST recovery.
- **Smart backend wake-up & connection recovery:** Coordinates startup readiness checks against database-backed `GET /api/v1/status` (waits of about `1s` growing to `8s` with random jitter, `12s` per-attempt timeout, `180s` bounded deadline), stops checking once ready, pauses WebSocket/mutations during outages, and recovers automatically when service returns.
- **Dual client experience:** Full-stack React web application backed by Spring Boot and PostgreSQL, plus the original standalone offline Java 17 Swing desktop simulator with atomic local file persistence.
- **Educational analytics & strategy lab:** Portfolio history charts, asset allocation breakdowns, trade win-rate CSV exports, observed risk scoring, and rule-based strategy backtesting isolated from paper balances.

---

## 3. Web Application Features

- **Public Landing, Registration & Login:** Responsive marketing landing page with dark/light theming, strict 12–72 character (<= 72 UTF-8 byte) registration rules, non-enumerating registration responses (`HTTP 202`), and JWT sign-in (`15`-minute tokens held strictly in React memory). When a session ends, the page stays in place behind a sign-in prompt. Each page has its own address, so the back button and bookmarks work.
- **Personal Overview:** Account value over time, available and held cash, holdings, realized and unrealized P&L, allocation, stock prices, waiting orders, and first-trade steps for new accounts.
- **Market & Trade Terminal:** Three-column workspace featuring live Market Watch (search and sorting), interactive Candlestick & Line price history (`1H`, `1D`, `7D` windows; overlays `SMA 20`, `SMA 50`, `EMA 20`, and sub-panel `RSI 14`), two-step market Buy/Sell Order Ticket with idempotency protection, and position breakdown.
- **Watchlist & Price Alerts:** Saved instruments alongside above-target and below-target price rules evaluated during market updates, a header bell for reached alerts, and acknowledgement actions.
- **Conditional Orders:** Limit buy, limit sell, stop-loss, stop-limit, trailing stop, and exit plan orders with optional expiry (up to `50` pending orders per account), an estimate before placing, separate pending and past lists, safe idempotent `UUID` creation/retry, status verification, and cancellation. The cash or shares a pending order needs are reserved when it is placed, and an order the account cannot cover is rejected immediately. See [section 12](#order-and-performance-api) for the API.
- **Portfolio & Order History:** Holdings ledger with weighted-average cost basis (`4` decimal display scale), allocation breakdown, and newest-first paginated execution ledger (`page` zero-based, `size` `1`–`100`).
- **Performance Analytics:** Net-worth time series (`1D`, `7D`, `30D`, retained `30` days), ROI relative to `₹1,00,000.00`, sell-trade win rate, and CSV exports (`portfolio` history and latest `1,000` `trades` with `X-TradeFlow-Truncated` notification).
- **Strategy Lab:** Heuristic portfolio risk analysis (largest-stock concentration, observed peak-to-trough drawdown, `3`–`7`-minute interval volatility, non-annualized zero-risk-free Sharpe ratio) and backtesting (`BUY_HOLD`, `SMA_CROSSOVER` `5`/`20`, `RSI` `14` `30`/`70`, `1,000`–`10,000,000` INR capital, up to `10,140` recorded samples, which covers seven days at the shortest one-minute interval, never thinned out) executing signals strictly on the following observation with whole shares and zero look-ahead bias.

---

## 4. Java Swing Desktop Application

The `desktop/` module preserves the standalone **offline** Java 17 Swing trading simulator (`Dashboard` and `SplashScreen`). It makes no network calls and requires neither the Spring Boot backend nor PostgreSQL:

- **Independent local storage:** Uses atomic temporary-file staging and target replacement with rollback (`FileManager`) against text files inside a local `data/` directory (`stocks.txt`, `portfolio.txt`, `transactions.txt`) rather than PostgreSQL.
- **Self-initializing dataset:** On first launch without existing `data/` files beside the JAR (or working directory), the simulator automatically creates `data/`, initializes a `₹1,00,000.00` virtual account, and seeds default quotes.
- **Built-in trading & theme UI:** Interactive market table, `BigDecimal` weighted-average cost accounting, quick-quantity order pad, portfolio P&L summary, transaction log, dark/light themes, manual reset option, and explicit save-error/save-warning dialogs (never misleading success dialogs) when local persistence fails.

---

## 5. Technology Stack

- **Backend:** Java 17, Spring Boot 4.2.0 (Web MVC, WebSocket, Actuator, Validation, Data JPA, Security + OAuth2 Resource Server JWT), Flyway (`V1`–`V13`), HikariCP, PostgreSQL JDBC Driver.
- **Database:** PostgreSQL (compatible with local PostgreSQL and Neon hosted PostgreSQL).
- **Frontend:** React 19, Vite 7, Tailwind CSS v4, Lucide Icons, native browser Fetch + WebSocket APIs.
- **Desktop:** Java 17 Standard Edition (`javax.swing`, `java.awt`), packaged via Maven JAR plugin.
- **Build Tooling:** Apache Maven 3.9+ (multi-module workspace), Node.js 22.12+ with npm.

---

## 6. System Architecture

1. **Client Layer (`frontend/`):** React SPA communicating over stateless HTTPS/REST (`/api/v1/**`) with `Authorization: Bearer <token>` and `credentials: 'omit'`. Shares a single-flight `BackendReadinessContext` across pages to handle cold starts and transient outages without continuous polling, pausing WebSocket and account mutations until readiness returns. Receives lightweight notifications (`READY` / `MARKET_UPDATED`) from `/api/v1/market/stream` to refresh account/market REST endpoints; periodic polling covers missed socket events.
2. **Application Layer (`backend/`):** Enforces body limits, per-peer/per-account fixed-window rate limits, JWT claim validation, fail-closed routing (`.anyRequest().denyAll()`), sanitized error advice (`AuthErrorHandler`, `TradingErrorHandler`), and CORS/WebSocket origin rules before delegating to transactional services that serialize account mutations with `PESSIMISTIC_WRITE` row locks (`paper_accounts`, then `stock_quotes`, then the order row).
3. **Simulation & Analytics Schedulers (`backend/`):** Opt-in via `TRADEFLOW_SIMULATION_ENABLED=true`. Steps quotes at most once per interval (`5` minutes by default) within `±0.5%`, using a per-stock volatility, tick size, and minimum price, with calm and busy spells. Records `market_price_history` (retaining `7` days), evaluates `price_alerts` and every eligible or expired conditional order in batches of `100` (up to `5,000` per cycle, oldest first), and captures `5`-minute `portfolio_snapshots` buckets (retaining `30` days).
4. **Database Layer (PostgreSQL):** Stores normalized schema tables managed exclusively via Flyway migrations (`V1`–`V13`) and validated at startup by Hibernate (`ddl-auto=validate`).
5. **Desktop Runtime (`desktop/`):** Standalone offline desktop JVM process storing user state separately in local `.txt` files.

---

## 7. Project Folder Structure

```text
tradeflow/
├── backend/
│   ├── src/main/java/com/tradeflow/
│   │   ├── analytics/        # Analytics, CSV export, snapshots, RiskMetrics, BacktestEngine, indicators
│   │   ├── config/           # WebSocket & market simulation schedulers
│   │   ├── controller/       # Auth, market, price history, DB readiness (StatusController), trading & error handlers
│   │   ├── dto/              # Request & redacted response records
│   │   ├── entity/           # JPA entities matching Flyway V1–V13
│   │   ├── market/           # Per-IP bounded WebSocket broadcast handler & simulated price model
│   │   ├── orders/           # Order terms, reservations, exit plans, estimates & scheduled processor
│   │   ├── repository/       # Spring Data JPA repositories & row locks
│   │   ├── security/         # JWT, SecurityFilterChain, ApiBudgetFilter, JsonBodyLimitFilter
│   │   ├── service/          # TradingService, AuthService, MarketSimulationService, PriceHistoryService
│   │   └── watchlist/        # Watchlist & price-alert services and rules
│   ├── src/main/resources/
│   │   ├── db/migration/     # Flyway SQL migrations V1–V9, V11, V12
│   │   ├── db/postgresql/    # Flyway V10 and V13, which need PostgreSQL-only syntax
│   │   └── application.properties
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile
│   └── pom.xml
├── desktop/
│   ├── src/main/java/
│   │   ├── controller/       # FileManager (atomic staging/rollback) & StockMarket
│   │   ├── model/            # Stock, Portfolio, User, Transaction
│   │   ├── view/             # Swing Dashboard & SplashScreen
│   │   └── Main.java
│   └── pom.xml
├── frontend/
│   ├── public/media/         # Landing and sign-in photography, walkthrough video, CREDITS.txt
│   ├── src/
│   │   ├── components/       # Workspace views, charts, BackendConnection, landing tour, OrderTicket, Watchlist, etc.
│   │   ├── context/          # BackendReadinessContext (single-flight wake-up & recovery state)
│   │   ├── hooks/            # Auth, market order idempotency, WebSocket stream, drawer, watchlist
│   │   ├── pages/            # Landing, AuthPage, Workspace
│   │   ├── services/         # REST client & safe error mapping (api.js), backendHealth.js, validators, WS manager
│   │   ├── styles/           # Theme tokens and page styles
│   │   └── utils/            # BigInt paise formatters, chart adapters, research helpers
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── vercel.json
│   └── vite.config.js
├── scripts/
│   ├── desktop.mjs           # Java Swing desktop JAR build/launch helper
│   ├── dev.mjs               # Single-command backend + frontend startup orchestrator
│   └── lib.mjs               # Shared prerequisite, env, port, and process helpers
├── .gitignore
├── package.json
├── pom.xml
└── README.md
```

---

## 8. Prerequisites

- **Java Development Kit:** JDK 17 or newer (`java -version`)
- **Apache Maven:** Maven 3.9+ (`mvn -version`)
- **Node.js & npm:** Node.js 22.12+ and npm (`node -v`, `npm -v`)
- **PostgreSQL:** PostgreSQL 16+ locally or a hosted Neon PostgreSQL project

---

## 9. Installation and Local Setup

1. Clone the repository and enter the project root:

   ```powershell
   git clone https://github.com/ANIKETH915/tradeflow.git
   cd tradeflow
   ```

2. Install frontend dependencies:

   ```powershell
   npm --prefix frontend ci
   ```

3. Create your private backend runtime configuration from [backend/.env.example](backend/.env.example):

   ```powershell
   Copy-Item backend/.env.example backend/.env
   ```

   Update `TRADEFLOW_DB_URL` (for Neon, include `?sslmode=verify-full&channelBinding=require&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory` as shown in [backend/.env.example](backend/.env.example)), `TRADEFLOW_DB_USER`, `TRADEFLOW_DB_PASSWORD`, and generate a random 32+ byte Base64 `TRADEFLOW_JWT_SECRET`. Keep `backend/.env` private and untracked.

4. Start both the Spring Boot backend and React frontend with one command from the project root:

   ```powershell
   npm run dev
   ```

   `scripts/dev.mjs` validates Java 17+, Apache Maven, frontend dependencies, required env variables, port availability (`8080` and `5173`), and PostgreSQL reachability, builds `backend/target/tradeflow-backend.jar` if missing or stale, waits for `/actuator/health` (`UP`), and starts Vite at `http://localhost:5173`. Press `Ctrl+C` to stop both services cleanly.

5. Optional full build check (`desktop`, `backend`, and `frontend` production bundle):

   ```powershell
   npm run build
   ```

---

## 10. Environment Variables

Never commit private `.env` files, database passwords, or JWT signing keys to Git. Reference [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example).

### Backend (`backend/.env.example`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `TRADEFLOW_DB_URL` | Yes | — | PostgreSQL JDBC URL (`jdbc:postgresql://localhost:5432/tradeflow` locally, or `jdbc:postgresql://<neon-host>/<database>?sslmode=verify-full&channelBinding=require&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory` for Neon) |
| `TRADEFLOW_DB_USER` | Yes | — | Database role with schema ownership / Flyway DDL privileges |
| `TRADEFLOW_DB_PASSWORD` | Yes | — | Database password |
| `TRADEFLOW_JWT_SECRET` | Yes | — | Base64-encoded random HMAC-SHA256 secret (`>= 32` decoded bytes), kept stable across restarts |
| `PORT` | No | `8080` | HTTP server port |
| `TRADEFLOW_SIMULATION_ENABLED` | No | `false` | Set to `true` on **one** backend instance to advance quotes, alerts, conditional orders, and portfolio snapshots |
| `TRADEFLOW_SIMULATION_INTERVAL_SECONDS` | No | `300` | Seconds between simulated price steps (`60`–`3600`) |
| `TRADEFLOW_MAX_QUOTE_AGE_SECONDS` | No | `900` | While simulation is enabled, trades are refused on quotes older than this (at least twice the interval) |
| `TRADEFLOW_API_ALLOWED_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated CORS origins (exact scheme + host + optional port; **no trailing slash**) |
| `TRADEFLOW_MARKET_ALLOWED_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated WebSocket origins (**no trailing slash**) |
| `TRADEFLOW_FORWARD_HEADERS_STRATEGY` | No | `none` | Keep `none` when directly exposed; set `native` only behind a single trusted reverse proxy |
| `TRADEFLOW_DB_MAX_POOL` | No | `5` | HikariCP maximum pool size |
| `TRADEFLOW_DB_MIN_IDLE` | No | `1` | HikariCP minimum idle connections |
| `TRADEFLOW_API_MAX_JSON_BYTES` | No | `16384` | Maximum JSON command body size in bytes |

### Frontend (`frontend/.env.example`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | No | Same-origin `/api/v1` | Hosted backend origin (`https://<backend-host>`, no trailing slash) for split hosting |
| `VITE_MARKET_SOCKET_URL` | No | Auto-derived in dev/same-origin | Full `wss://<backend-host>/api/v1/market/stream` URL when backend sits on another origin |
| `VITE_API_TIMEOUT_MS` | No | `10000` | Standard REST deadline (`1`–`120000` ms). Sign-in and registration always allow at least `30000` |
| `VITE_RESEARCH_TIMEOUT_MS` | No | `30000` | Strategy backtest / risk deadline (`1`–`120000` ms) |

---

## 11. PostgreSQL Configuration

- Create an empty dedicated database (e.g., `tradeflow`) and role permitted to create tables and apply Flyway migrations (`V1`–`V13`).
- Flyway executes `V1`–`V13` automatically on startup (`spring.flyway.clean-disabled=true`), seeding the initial 5 stocks (`stock_quotes`), creating tables (`traders`, `paper_accounts`, `holdings`, `paper_trades`, `market_price_history`, `watchlists`, `price_alerts`, `conditional_orders`, `portfolio_snapshots`), row-level `CHECK` constraints, and trade idempotency indexes.
- Hibernate is locked to `spring.jpa.hibernate.ddl-auto=validate` and `open-in-view=false`; never manually alter applied Flyway migration files.
- For **Neon** (both local development and Render production), disable connection pooling on migration/DDL roles and use a direct connection configured with `jdbc:postgresql://<neon-host>/<database>?sslmode=verify-full&channelBinding=require&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory`. This enforces TLS certificate and hostname verification, channel binding, and PostgreSQL's `DefaultJavaSSLFactory` backed by Java's default `cacerts` trust store, while keeping Hikari pool sizes conservative (`5` max / `1` min idle) to fit serverless limits.

---

## 12. Backend Startup (Standalone)

When starting only the backend (with required variables set in `backend/.env` or exported in your shell):

```powershell
npm run backend
```

Or run the packaged JAR directly with variables exported in your environment:

```powershell
java -jar backend/target/tradeflow-backend.jar
```

Verify readiness once Flyway completes:

- `GET http://localhost:8080/actuator/health/liveness` -> `UP` while the process runs (the health check for hosts)
- `GET http://localhost:8080/actuator/health/readiness` -> `UP` when the database answers too, or `DOWN` within about `3` seconds when it does not
- `GET http://localhost:8080/api/v1/status` -> `200 UP` or `503 DOWN` (`Cache-Control: no-store`, coalesced database validation with `3s` wait/fast-fail and `2s` result cache)
- `GET http://localhost:8080/api/v1/market/stocks`

### Order and performance API

All routes below need `Authorization: Bearer <token>`. The web workspace uses them, except the risk and reward estimate. The original `/conditional-orders` routes stay available for older clients.

| Route (under `/api/v1`) | Purpose |
| :--- | :--- |
| `GET /orders?status=&symbol=&page=&size=` | Order history, newest first. `status=COMPLETED` returns every order that is no longer pending |
| `GET /orders/{id}` | One order |
| `POST /orders` | Place `LIMIT_BUY`, `LIMIT_SELL` (`limitPrice`), `STOP_LOSS` (`stopPrice`), `STOP_LIMIT` (both), or `TRAILING_STOP` (`trailAmount` or `trailPercent`) |
| `POST /orders/exit-plans` | Link a take-profit and a stop on the same shares; filling one cancels the other |
| `POST /orders/{id}/modify`, `POST /orders/{id}/cancel` | Edit or cancel a pending order |
| `POST /orders/estimate/preview` | Cost, average cost, break-even, maximum quantity, and any reason the order would be refused; changes nothing |
| `POST /orders/estimate/risk-reward` | Risk, reward, and break-even win rate for an entry, stop, and target |
| `GET /portfolio/performance?range=1D\|7D\|30D` | Day change, drawdown, closed-position results, and diversification |

- Placing an order needs a client-generated `UUID` `id`; repeating the same request returns the original order.
- `timeInForce` is `GTC` (default), `DAY` (until the next `00:00` UTC, which is when the simulator starts a new day), or `GTD` with `expiresAt` (up to `90` days). The web app shows the exact end in the trader's own time zone.
- Limit, stop, take-profit and trailing amounts must be multiples of the stock's `tickSize` (in `GET /market/stocks`, `₹0.05` by default); others are refused with `INVALID_PRICE_STEP`. A trailing stop is rounded down to a price the stock can have.
- Cancelling one order of an exit plan leaves the other one active, with its shares still held. Cancel both to end the plan.
- `/trades/buy` and `/trades/sell` accept an optional `expectedPrice` and refuse the trade with `QUOTE_CHANGED` if the price has changed. The web order ticket always sends the reviewed price.
- Orders that were pending before `V10` receive a reservation during the upgrade (`V13`), oldest first. One the account cannot cover stays pending without a reservation and is checked against available cash or shares when it triggers.
- Refusals return a `message`, a stable `code` (such as `INSUFFICIENT_CASH` or `QUOTE_STALE`), and often a `detail`.

---

## 13. Frontend Startup (Standalone)

From the repository root (or `cd frontend && npm run dev`):

```powershell
npm run frontend
```

Open `http://localhost:5173`. Vite's local dev server automatically proxies `/api` requests to `http://127.0.0.1:8080` (configurable via `VITE_DEV_PROXY_TARGET`), while WebSocket market invalidations connect directly to `/api/v1/market/stream`.

---

## 14. Desktop Application Startup

From the repository root:

```powershell
npm run desktop
```

`scripts/desktop.mjs` verifies Java 17+, builds `desktop/target/TradeFlow.jar` via Maven if missing or stale, and launches the Swing simulator directly. (Use `npm run desktop:build` to force a fresh JAR rebuild.) To retain desktop portfolios permanently across `mvn clean`, copy `desktop/target/TradeFlow.jar` into a dedicated folder alongside its `data/` directory.

---

## 15. Security Architecture

- **Password & Identity Protection:** Passwords require `12`–`72` characters (max `72` UTF-8 bytes) and are hashed with `BCryptPasswordEncoder(12)`. Unknown logins trigger a dummy BCrypt check; valid registrations return uniform `HTTP 202` responses without exposing email existence.
- **JWT Session Model:** Tokens use HS256 with `iss="tradeflow"`, `aud="tradeflow-api"`, UUID `sub` + `jti`, and a `900`-second lifetime. The React client retains JWTs in memory only (`credentials: 'omit'`, never stored in browser storage); `401` responses trigger automatic session sign-out.
- **API & Rate-Limit Controls:** Fixed `60`-second process-local limits cap peers at `300` API requests, `30` logins, and `30` registrations, and cap authenticated accounts at `60` trade/conditional-order mutations and `12` backtests (`20,000`-key cap, `HTTP 429` + `Retry-After: 60`). JSON command payloads fail at `16,384` bytes (`HTTP 413`).
- **Headers, CORS & Error Hygiene:** API responses enforce `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store` on authenticated/error payloads. Routing fails closed (`.anyRequest().denyAll()`), stack traces and internal error details are suppressed (`server.error.include-*=never`), backend error advice returns sanitized JSON (`AuthErrorHandler`, `TradingErrorHandler`), and the frontend maps responses through an explicit safe-message allowlist (`api.js`).
- **WebSocket & CSV Safeguards:** Market WebSockets accept read-only traffic only (`8` max connections per IP, `64` global max, `256`-byte frame limit, `45`-second heartbeat ping). CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).
- **Trading & Idempotency Safety:** Market buys/sells require `Idempotency-Key` (`UUID`) stored in PostgreSQL under the account lock, matching `(symbol, side, quantity)` on replay and exposing `GET /api/v1/trades/receipts/{key}` for uncertain outcome recovery. Conditional orders use matching client UUID deduplication.

---

## 16. Deployment Overview

TradeFlow is deployed in a split cloud architecture using **Vercel** (frontend), **Render** (backend), and **Neon** (PostgreSQL):

- **Frontend:** https://tradeflow-hazel-seven.vercel.app
- **Backend:** https://tradeflow-backend-ls06.onrender.com

1. **Neon PostgreSQL:** Provision a dedicated database and configure its direct TLS JDBC string using placeholder credentials/hostnames replaced at runtime: `jdbc:postgresql://<neon-host>/<database>?sslmode=verify-full&channelBinding=require&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory`.
2. **Render Web Service (`backend/`):** Set Render Root Directory to `backend/` (uses [backend/Dockerfile](backend/Dockerfile)). Set the health check path to `/actuator/health/liveness`, so that a database outage does not make Render restart the server. Configure `TRADEFLOW_DB_URL` with the verified `?sslmode=verify-full&channelBinding=require&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory` JDBC URL, `TRADEFLOW_DB_USER`, `TRADEFLOW_DB_PASSWORD`, a stable `TRADEFLOW_JWT_SECRET`, `TRADEFLOW_SIMULATION_ENABLED=true` (single instance), `TRADEFLOW_FORWARD_HEADERS_STRATEGY=native` (only behind Render's proxy so rate limits stay per client), and `TRADEFLOW_API_ALLOWED_ORIGINS` / `TRADEFLOW_MARKET_ALLOWED_ORIGINS` set to `https://tradeflow-hazel-seven.vercel.app` (exact HTTPS origin, no trailing slash).
3. **Vercel Frontend (`frontend/`):** Set Vercel Root Directory to `frontend/`. [frontend/vercel.json](frontend/vercel.json) provides SPA fallback rewrites and security headers. Set `VITE_API_BASE_URL` to `https://tradeflow-backend-ls06.onrender.com` and `VITE_MARKET_SOCKET_URL` to `wss://tradeflow-backend-ls06.onrender.com/api/v1/market/stream`.
4. Ensure both Render and Vercel enforce HTTPS/WSS. Note that free/sleeping hosting tiers pause the backend scheduler when idle; the web client's readiness flow (`BackendReadinessContext`) handles cold-start wake-up automatically. To shorten that start, the image build runs the server once against a throwaway database ([backend/train.sh](backend/train.sh)) and saves the loaded and linked classes for later starts, and Spring works out its configuration at build time (Maven profile `fast-start`). The image runs on Java 25; the code still targets Java 17.

---

## 17. Educational Simulation Disclaimer

- TradeFlow is strictly an educational paper-trading simulator; no real money, deposits, withdrawals, taxes, brokerage fees, margin, short selling, slippage, or partial fills exist.
- Live simulated market ticks, historical candles, triggered price alerts, conditional order fills (`LIMIT_BUY`, `LIMIT_SELL`, `STOP_LOSS`), and periodic portfolio snapshots **only execute while the Spring Boot backend is running with `TRADEFLOW_SIMULATION_ENABLED=true`**.
- Historical charts display recorded intervals accurately without synthetic backfill; periods when the backend was offline are shortened and marked as pauses, never filled in. Analytics and backtests reflect past recorded simulated observations and do not predict future returns.

---

## 18. Author Information

- **Author:** Aniketh Bhat ([ANIKETH915](https://github.com/ANIKETH915))
- **Repository:** [ANIKETH915/tradeflow](https://github.com/ANIKETH915/tradeflow)

---

## 19. License Information

No root license file is included in this repository at this time. Attribution for bundled photography is provided in [frontend/public/media/landing/CREDITS.txt](frontend/public/media/landing/CREDITS.txt) and [frontend/public/media/auth/CREDITS.txt](frontend/public/media/auth/CREDITS.txt).
