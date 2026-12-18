# ANSI SQL Dummy Data Generator

A Node.js web application by **Pioneer Automations** that accepts a **database schema** (SQL DDL, JSON, Tabular UI, or Excel `.xlsx` template) or a **live database connection string** (`.env`, `.json`, `.ini`, `.conf`, `.txt`) and generates realistic dummy data as **ANSI SQL**, **CSV**, or **JSON** compatible with **SQLite, MySQL, SQL Server, and Oracle**.

---

## Features

- **4 Schema Input Modes**:
  - **DDL / JSON**: Upload or paste `CREATE TABLE` DDL from SQLite, MySQL, SQL Server (`[dbo].[table]`, `IDENTITY`, `BIT`, `NVARCHAR`, `DATETIME2`), Oracle (`VARCHAR2`, `NUMBER`, `GENERATED AS IDENTITY`), or ANSI SQL, as well as JSON schema files.
  - **Tabular Builder**: Visually design tables, columns, data types, sizes/precision, PK/Not Null/Unique constraints, and defaults directly in the browser.
  - **Excel (`.xlsx`) Template**: Download a pre-formatted `schema_template.xlsx` with dropdowns and instructions, fill it out, and upload it.
  - **DB Connection**: Introspect live databases via `.env`, `.json`, `.ini`, or raw connection strings (`sqlite://`, `mysql://`, `mssql://`, `Server=...;Database=...;`, `oracle://`, or Oracle EZCONNECT).
- **Cross-Database ANSI SQL Compatibility**:
  - Single-row `INSERT INTO table (col1, col2) VALUES (...);` statements universal across SQLite, MySQL, SQL Server, and Oracle.
  - Standard ANSI single-quote escaping (`''`), universal `1`/`0` booleans, explicit column lists, and configurable ISO-8601 vs. ANSI-92 `DATE`/`TIMESTAMP` literals.
  - Topological sorting of tables to guarantee **foreign key referential integrity** (including self-referencing FKs and inferred FKs).
  - Respects `PRIMARY KEY`, `FOREIGN KEY`, `NOT NULL`, `UNIQUE`, `CHECK (... IN (...))`, numeric/date ranges, `VARCHAR(n)` max lengths, and `DECIMAL(p, s)` precision/scale.
- **Built-in Verification, AI Enrichment & Export**:
  - Live execution check against an in-memory SQLite database (`node:sqlite`) with `PRAGMA foreign_keys = ON`, plus a per-engine compatibility matrix.
  - Optional **Gemini AI Assistant** to enrich unknown string columns (cached in SQLite) and apply natural-language rules.
  - Streaming `.sql` and `.csv` downloads, `.json` export, copy-to-clipboard, **Setup Presets** (`.json`), and direct **Move Data to Database** loading.

---

## User Guide: Step-by-Step

### Part 1: Install & Run the Application

#### Prerequisites
- **Node.js 22 or later** (required for the built-in `node:sqlite` module). Check with:
  ```bash
  node -v
  ```

#### Setup & Start
1. **Install dependencies**:
   ```bash
   npm install
   ```
2. *(Optional)* **Configure environment variables**:
   Copy `.env.example` to `.env` if you want to customize the port, row limits, security guardrails, or add a `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
3. **Seed the SQLite faker dictionaries** (creates and populates `data/dictionaries.sqlite` for realistic names, emails, addresses, etc.):
   ```bash
   npm run seed
   ```
4. **Start the server**:
   ```bash
   npm start
   ```
5. **Open the web app**:
   Navigate to **http://localhost:3000** in your browser.

> On first start, the server also creates `samples/ecommerce.sqlite` and `samples/connection.env` so you can immediately test live SQLite introspection.

---

### Part 2: Navigating the Application (4-Step Workflow)

The interface is split into two areas:
- **Left Sidebar (`Workflow Steps`)**: Shows your progress through the 4 steps and lets you jump between steps or save/load **Setup Presets**.
- **Right Pane**: Displays the active step's controls and tabs.

#### Step 1: Schema Source
Choose one of the 4 tabs at the top of the right pane to load your schema:

1. **DDL / JSON**
   - For a quick test, click one of the sample chips: **E-Commerce (ANSI)**, **HR Hierarchy (Oracle)**, or **Banking (T-SQL)**.
   - Or drag-and-drop / **browse** a `.sql`, `.ddl`, or `.json` file, or paste `CREATE TABLE` statements directly into the editor.
   - Click **Parse Schema & Continue →**.
2. **Tabular Builder**
   - Click **+ Add Table** to create tables (or **Import from Parsed Schema** to edit an already-parsed schema).
   - Enter a **Table Name**, then add columns using **+ Add Field** (or press `Enter` inside any row) to configure **Field Name**, **Data Type**, **Size / Precision**, **PK**, **Not Null**, **Unique**, and **Default**.
   - Click **Apply Fields & Continue →**.
3. **Excel (`.xlsx`)**
   - Click **Download Excel Template (.xlsx)** to download `schema_template.xlsx`.
   - Fill in the template columns (`Table Name`, `Field Name`, `Data Type`, `Size / Precision`, `Primary Key`, `Not Null`, `Unique`, `Default`, `References (Table.Column)`).
   - Drop or **browse** the filled `.xlsx` file, then click **Upload & Continue →**.
4. **DB Connection**
   - Click **Load Sample SQLite connection.env** for a quick local test, or drop/paste your own `.env`, `.json`, `.ini`, or connection string (`sqlite://`, `mysql://`, SQL Server `Server=...`, `oracle://`).
   - Click **Connect & Continue →** to introspect the live database schema.

---

#### Step 2: Configure Tables
After loading a schema, the app automatically resolves table dependencies and displays the **Insertion order** (parent tables before child tables).

1. **Select / Exclude Tables**: Use the **All Tables** checkbox or individual table checkboxes to choose which tables receive generated data. Use **Filter tables...** to search large schemas.
2. **Override Row Counts**: Set a custom row count on any table, or click **Apply Default Rows** to reset all tables to the default count.
3. **Configure Columns**: Click a table's arrow (or **Expand All**) to inspect columns and optionally set:
   - Custom **Default** values
   - **Min / Max ranges** for numeric, date, or time columns
   - **Max length** overrides for string columns
4. *(Optional)* **Gemini AI Assistant**: Expand the **✨ Gemini AI Assistant** accordion (requires `GEMINI_API_KEY` in `.env`) to:
   - Click **✨ AI Enrich Unknown Columns** to generate realistic value pools for unmatched column names (cached permanently in SQLite).
   - Enter natural-language rules (for example, `"Set Age 20-65, EstimatedCost 100-800, IsActive true, exclude config"`) and click **Apply AI Rules**.
5. Click **Next: Generation Options →**.

---

#### Step 3: Generation Options
Fine-tune global generation and SQL formatting settings:

- **Default Rows / Table**: Baseline number of rows per table (up to `MAX_ROWS_PER_TABLE`, default `100,000`).
- **Random Seed**: Integer seed for deterministic, reproducible data generation.
- **NULL % (Nullable Cols)**: Percentage chance (`0–50%`) of generating `NULL` for nullable columns.
- **Date / Timestamp Format**: Choose **Universal ISO-8601 (`'YYYY-MM-DD'`)** or **Strict ANSI-92 (`DATE 'YYYY-MM-DD'`)**.
- **Identifier Style**: Choose **Unquoted ANSI** or **Double-Quoted ANSI (`"col"`)**.
- **Global Date Range (From / To)**: Constrains generated dates/timestamps across all tables.
- **Script Toggles**:
  - **Header comments** — adds metadata comments at the top of the SQL script.
  - **DELETE cleanup header** — prepends reverse-order `DELETE FROM` statements before inserts.
  - **Append COMMIT;** — ends the script with `COMMIT;`.
  - **Enforce inferred FKs** — detects and enforces likely foreign keys even when not explicitly declared.
  - **Use schema DEFAULTs** — respects column `DEFAULT` expressions from the schema.

Click **Generate ANSI SQL & Preview →** (or **Move Data to Database** if you connected to a live database in Step 1).

---

#### Step 4: Preview & Export
Inspect, verify, and download your generated data:

1. **Scope Picker**: Switch between **All Tables** or any individual table to filter both the preview and exports.
2. **Output Tabs**:
   - **ANSI SQL Script**: View syntax-highlighted `INSERT` statements.
   - **Tabular Data Preview**: Inspect generated rows in a scrollable table grid per table.
   - **Relationships & Compatibility**: Review foreign key reference checks and cross-database compatibility results (including live in-memory SQLite execution).
3. **Export Actions**:
   - **Copy SQL**: Copies the generated SQL to your clipboard.
   - **Download `.sql`** / **Download `.csv`**: Streams full datasets directly from the server (handles large row counts smoothly).
   - **Download `.json`**: Exports structured JSON data.
   - **Move Data to DB**: Inserts generated rows directly into the connected database (available when loaded via **DB Connection**).

---

#### Saving & Reusing Setup Presets
In the left sidebar under **Setup Presets**:
- Click **Save (.json)** to export your parsed schema, per-table row counts, exclusions, column defaults, and ranges as a `.json` file.
- Click **Load Preset** anytime to restore a saved setup without re-entering your configuration.

---

### Optional Live Remote Database Drivers

SQLite, MySQL (`mysql2`), and SQL Server (`mssql`) drivers are included in `package.json`. For live **Oracle** database introspection/loading, install:

```bash
npm install oracledb
```

---

## Configuration (`.env`)

All server and generator defaults are configured in `.env` (see [.env.example](.env.example) for the full template) and loaded automatically by `src/config.js`. Environment variables always override `.env` values.

Key variables include `HOST`, `PORT`, `MAX_BODY_SIZE_MB`, `MAX_ROWS_PER_TABLE`, `DEFAULT_ROWS_PER_TABLE`, `DEFAULT_SEED`, `DEFAULT_NULL_PROBABILITY`, `DEFAULT_DATE_LITERAL_MODE`, `DEFAULT_IDENTIFIER_STYLE`, `DEFAULT_USE_SCHEMA_DEFAULTS`, `DEFAULT_PREVIEW_LIMIT`, `UI_MAX_DISPLAY_SQL_LINES`, `BLOCK_PRIVATE_DB_HOSTS`, and `GEMINI_API_KEY`.

---

## Linux VPS Deployment

### Option A: Ubuntu / Debian VPS (systemd + Existing Caddy)

> Designed to co-host alongside an existing Caddy site without touching its configuration. Choose a free local port (e.g. `3001`) in `/opt/ansi-sql-generator/.env`.

1. Clone or copy this repository onto your VPS and run the setup script:
   ```bash
   sudo bash deploy/setup-vps.sh
   ```
   This installs Node.js 22+ (if needed), creates a non-root `datagenerator` service user, copies the app to `/opt/ansi-sql-generator`, installs production dependencies, seeds `data/dictionaries.sqlite`, installs `ansi-sql-generator.service`, and verifies `/api/health`.

2. Edit `/opt/ansi-sql-generator/.env` to set your unused `PORT` (e.g. `PORT=3001`) and `BLOCK_PRIVATE_DB_HOSTS=true`, then restart:
   ```bash
   sudo systemctl restart ansi-sql-generator
   ```

3. Append the site block from [deploy/Caddyfile.snippet](deploy/Caddyfile.snippet) to `/etc/caddy/Caddyfile` (matching your `PORT`), then validate and reload Caddy:
   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```

*(An Nginx template is also available in [deploy/nginx.conf](deploy/nginx.conf) if you use Nginx instead of Caddy.)*

### Option B: Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

The container listens on `127.0.0.1:3000` (ready to sit behind Caddy or Nginx) and includes a built-in `/api/health` healthcheck.

---

## Running Tests

```bash
npm test
```
