# ANSI SQL Dummy Data Generator

A zero-dependency Node.js web application that accepts a **database schema** (SQL DDL or JSON) or a **database connection string file** (`.env`, `.json`, `.ini`, `.conf`, `.txt`) and generates realistic dummy data as **ANSI SQL** compatible with **SQLite, MySQL, SQL Server, and Oracle**.

## Features

- **Dual Input Modes**:
  - **Schema (DDL / JSON)**: Upload or paste `CREATE TABLE` DDL from SQLite, MySQL, SQL Server (`[dbo].[table]`, `IDENTITY`, `BIT`, `NVARCHAR`, `DATETIME2`), Oracle (`VARCHAR2`, `NUMBER`, `GENERATED AS IDENTITY`), or ANSI SQL, as well as JSON schema files.
  - **Connection String File**: Upload or paste `.env`, `.json`, `.ini`, or raw connection strings (`sqlite://`, `mysql://`, `mssql://`, `Server=...;Database=...;`, `oracle://`, or Oracle EZCONNECT `user/pass@host:port/service`).
- **Cross-Database ANSI SQL Compatibility**:
  - Single-row `INSERT INTO table (col1, col2) VALUES (...);` statements (universal across SQLite, MySQL, SQL Server, and Oracle).
  - Standard ANSI single-quote escaping (`''`), universal `1`/`0` booleans, explicit column lists, and configurable ISO-8601 vs. ANSI-92 `DATE`/`TIMESTAMP` literals.
  - Topological sorting of tables to guarantee **foreign key referential integrity** (including self-referencing FKs).
  - Respects `PRIMARY KEY`, `FOREIGN KEY`, `NOT NULL`, `UNIQUE`, `CHECK (... IN (...))`, numeric range `CHECK` constraints, `VARCHAR(n)` max lengths, and `DECIMAL(p, s)` precision/scale.
- **Built-in Verification & Compatibility Matrix**:
  - Live execution check against an in-memory SQLite database (`node:sqlite`) with `PRAGMA foreign_keys = ON`.
  - Per-engine compatibility analyzer for SQLite, MySQL, SQL Server, and Oracle.
- **Interactive Web UI**:
  - Schema inspector with per-table row count overrides, syntax-highlighted SQL output, tabular data preview, copy-to-clipboard, and `.sql` / `.json` downloads.

## Quick Start

Requires **Node.js 22+** (uses built-in `node:sqlite`, no external npm install required).

```bash
npm run seed   # Creates and populates data/dictionaries.sqlite upfront
npm start
```

Open **http://localhost:3000** in your browser.

> On first start, the server creates `samples/ecommerce.sqlite` and `samples/connection.env` so you can immediately test live connection-string introspection.

### Optional Live Remote Database Drivers

SQLite introspection works out of the box. To introspect live remote databases via connection string files, install the relevant driver:

- **MySQL**: `npm install mysql2`
- **SQL Server**: `npm install mssql`
- **Oracle**: `npm install oracledb`

## Configuration (`.env`)

All server and generator defaults are configured in [.env](.env) (see [.env.example](.env.example) for the full template) and loaded automatically by `src/config.js`. Environment variables always override `.env` values.

Key variables include `HOST`, `PORT`, `MAX_BODY_SIZE_MB`, `MAX_ROWS_PER_TABLE`, `DEFAULT_ROWS_PER_TABLE`, `DEFAULT_SEED`, `DEFAULT_NULL_PROBABILITY`, `DEFAULT_DATE_LITERAL_MODE`, `DEFAULT_IDENTIFIER_STYLE`, `DEFAULT_USE_SCHEMA_DEFAULTS`, `DEFAULT_PREVIEW_LIMIT`, and `UI_MAX_DISPLAY_SQL_LINES`.

## Linux VPS Deployment

### Option A: Ubuntu / Debian VPS (systemd + Nginx + HTTPS for `mockdata.pioneerautomations.tech`)

> Co-hosted alongside `aidatacleaner.pioneerautomations.tech` on the same VPS using Nginx name-based virtual hosting (`server_name`). If `aidatacleaner` already uses port `3000`, set a free port (e.g. `PORT=3001`) in `/opt/ansi-sql-generator/.env` and update `proxy_pass http://127.0.0.1:3001;` in Nginx.

1. Clone or copy this repository onto your VPS, then run the setup script:
   ```bash
   sudo bash deploy/setup-vps.sh
   ```
   This installs Node.js 22+ (if needed), creates a non-root `datagenerator` service user, copies the app to `/opt/ansi-sql-generator`, creates `.env`, installs `ansi-sql-generator.service`, and verifies `http://127.0.0.1:3000/api/health`.

2. Edit `/opt/ansi-sql-generator/.env` if you want a different `PORT` or security/generator defaults, then restart:
   ```bash
   sudo systemctl restart ansi-sql-generator
   ```

3. Configure the dedicated Nginx virtual host for `mockdata.pioneerautomations.tech` and enable HTTPS with Certbot (without modifying `aidatacleaner.pioneerautomations.tech`):
   ```bash
   sudo cp deploy/nginx.conf /etc/nginx/sites-available/mockdata.pioneerautomations.tech
   sudo ln -s /etc/nginx/sites-available/mockdata.pioneerautomations.tech /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d mockdata.pioneerautomations.tech
   ```

### Option B: Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

The container listens on `127.0.0.1:3000` (ready to sit behind Nginx or Caddy) and includes a built-in `/api/health` healthcheck.

## Running Tests

```bash
npm test
```
