import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

export const SAMPLE_SCHEMAS = {
  ecommerce: {
    name: 'E-Commerce Store (ANSI SQL)',
    description: 'Customers, categories, products, orders, and order items with foreign keys and CHECK constraints.',
    ddl: `CREATE TABLE customers (
    customer_id INTEGER PRIMARY KEY,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    phone VARCHAR(25),
    city VARCHAR(60),
    country_code CHAR(2) NOT NULL,
    is_active BOOLEAN NOT NULL,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE categories (
    category_id INTEGER PRIMARY KEY,
    category_name VARCHAR(60) NOT NULL UNIQUE,
    description VARCHAR(200)
);

CREATE TABLE products (
    product_id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL,
    sku VARCHAR(30) NOT NULL UNIQUE,
    product_name VARCHAR(100) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL CHECK (unit_price >= 1),
    stock_qty INTEGER NOT NULL CHECK (stock_qty >= 0),
    is_available BOOLEAN NOT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(category_id)
);

CREATE TABLE customer_orders (
    order_id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL,
    order_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
    total_amount DECIMAL(12, 2) NOT NULL CHECK (total_amount >= 0),
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
);

CREATE TABLE order_items (
    order_item_id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    unit_price DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES customer_orders(order_id),
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);`
  },
  hr: {
    name: 'HR & Org Hierarchy (Oracle / SQL Server)',
    description: 'Departments and self-referencing employees table using Oracle VARCHAR2 / NUMBER and SQL Server styles.',
    ddl: `CREATE TABLE departments (
    dept_id NUMBER(10) PRIMARY KEY,
    dept_name VARCHAR2(80) NOT NULL UNIQUE,
    location_city VARCHAR2(60) NOT NULL,
    annual_budget NUMBER(12, 2) NOT NULL
);

CREATE TABLE employees (
    emp_id NUMBER(10) PRIMARY KEY,
    dept_id NUMBER(10) NOT NULL,
    manager_id NUMBER(10),
    first_name VARCHAR2(50) NOT NULL,
    last_name VARCHAR2(50) NOT NULL,
    email VARCHAR2(120) NOT NULL UNIQUE,
    job_title VARCHAR2(80) NOT NULL,
    hire_date DATE NOT NULL,
    salary NUMBER(10, 2) NOT NULL CHECK (salary >= 40000 AND salary <= 250000),
    is_full_time NUMBER(1) NOT NULL,
    CONSTRAINT fk_emp_dept FOREIGN KEY (dept_id) REFERENCES departments(dept_id),
    CONSTRAINT fk_emp_mgr FOREIGN KEY (manager_id) REFERENCES employees(emp_id)
);`
  },
  banking: {
    name: 'Banking Ledger (MySQL / T-SQL)',
    description: 'Accounts, transactions, and branches with strict CHECK constraints and decimal precision.',
    ddl: `CREATE TABLE [dbo].[branches] (
    [branch_id] INT IDENTITY(1,1) PRIMARY KEY,
    [branch_code] VARCHAR(20) NOT NULL UNIQUE,
    [city] NVARCHAR(60) NOT NULL,
    [state] CHAR(2) NOT NULL
);

CREATE TABLE [dbo].[accounts] (
    [account_id] INT IDENTITY(1,1) PRIMARY KEY,
    [branch_id] INT NOT NULL,
    [account_number] VARCHAR(30) NOT NULL UNIQUE,
    [customer_name] NVARCHAR(100) NOT NULL,
    [account_type] VARCHAR(20) NOT NULL CHECK (account_type IN ('CHECKING', 'SAVINGS', 'BUSINESS')),
    [currency] CHAR(3) NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP', 'INR')),
    [balance] DECIMAL(14, 2) NOT NULL CHECK (balance >= 0),
    [opened_date] DATE NOT NULL,
    [is_frozen] BIT NOT NULL,
    FOREIGN KEY ([branch_id]) REFERENCES [dbo].[branches]([branch_id])
);

CREATE TABLE [dbo].[ledger_entries] (
    [entry_id] INT IDENTITY(1,1) PRIMARY KEY,
    [account_id] INT NOT NULL,
    [entry_type] VARCHAR(10) NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
    [amount] DECIMAL(12, 2) NOT NULL CHECK (amount >= 1),
    [posted_at] DATETIME2 NOT NULL,
    [notes] NVARCHAR(200),
    FOREIGN KEY ([account_id]) REFERENCES [dbo].[accounts]([account_id])
);`
  }
};

export function ensureSampleSqliteDb(projectRoot) {
  const samplesDirName = config.server.samplesDir || 'samples';
  const samplesDir = path.join(projectRoot, samplesDirName);
  if (!fs.existsSync(samplesDir)) {
    fs.mkdirSync(samplesDir, { recursive: true });
  }

  const dbPath = path.join(samplesDir, 'ecommerce.sqlite');
  if (!fs.existsSync(dbPath)) {
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA foreign_keys = ON;');
      db.exec(SAMPLE_SCHEMAS.ecommerce.ddl);
    } finally {
      db.close();
    }
  }

  const envPath = path.join(samplesDir, 'connection.env');
  const envContent = `# Sample Database Connection String File\nDATABASE_URL=sqlite://./${samplesDirName}/ecommerce.sqlite\n`;
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(envPath, envContent, 'utf8');
  }

  return {
    dbPath,
    envPath,
    envContent
  };
}
