export const MIGRATIONS: string[] = [
  // Migration 1: Initial schema
  `
  CREATE TABLE items (
    item_id            TEXT PRIMARY KEY,
    institution        TEXT NOT NULL,
    connector_name     TEXT,
    status             TEXT,
    execution_status   TEXT,
    status_detail_json TEXT,
    source_updated_at  TEXT,
    consent_expires_at TEXT,
    last_sync_at       TEXT,
    alert              TEXT,
    raw_json           TEXT
  );

  CREATE TABLE accounts (
    account_id            TEXT PRIMARY KEY,
    item_id               TEXT NOT NULL REFERENCES items(item_id),
    kind                  TEXT NOT NULL CHECK (kind IN ('BANK','CREDIT')),
    subtype               TEXT,
    name                  TEXT NOT NULL,
    marketing_name        TEXT,
    number                TEXT,
    institution           TEXT NOT NULL,
    owner                 TEXT,
    tax_number            TEXT,
    currency              TEXT NOT NULL DEFAULT 'BRL',
    balance_cents         INTEGER NOT NULL DEFAULT 0,
    credit_limit_cents    INTEGER,
    available_limit_cents INTEGER,
    close_date            TEXT,
    due_date              TEXT,
    brand                 TEXT,
    level                 TEXT,
    last_tx_sync_at       TEXT,
    last_sync_at          TEXT,
    is_removed            INTEGER NOT NULL DEFAULT 0,
    raw_json              TEXT
  );

  CREATE TABLE transactions (
    local_key             TEXT PRIMARY KEY,
    pluggy_id             TEXT NOT NULL,
    provider_id           TEXT,
    account_id            TEXT NOT NULL REFERENCES accounts(account_id),
    date                  TEXT NOT NULL,
    description           TEXT NOT NULL,
    description_raw       TEXT,
    amount_original_cents INTEGER NOT NULL,
    currency              TEXT NOT NULL DEFAULT 'BRL',
    type                  TEXT NOT NULL CHECK (type IN ('DEBIT','CREDIT')),
    status                TEXT NOT NULL DEFAULT 'POSTED',
    spend_cents           INTEGER NOT NULL,
    operation_type        TEXT,
    pluggy_category_id    TEXT,
    pluggy_category       TEXT,
    bill_id               TEXT,
    bill_forecast_month   TEXT,
    installment_number    INTEGER,
    total_installments    INTEGER,
    purchase_date         TEXT,
    mcc                   TEXT,
    counterpart_name      TEXT,
    counterpart_doc       TEXT,
    statement_month       TEXT NOT NULL,
    category_id           TEXT NOT NULL DEFAULT '99000000',
    category_source       TEXT NOT NULL DEFAULT 'none',
    is_movement           INTEGER NOT NULL DEFAULT 0,
    movement_reason       TEXT,
    is_duplicate          INTEGER NOT NULL DEFAULT 0,
    duplicate_of          TEXT,
    is_removed            INTEGER NOT NULL DEFAULT 0,
    removed_at            TEXT,
    in_totals             INTEGER NOT NULL DEFAULT 1,
    flow                  TEXT NOT NULL DEFAULT 'expense',
    refund_of             TEXT,
    is_new                INTEGER NOT NULL DEFAULT 0,
    first_seen_at         TEXT NOT NULL,
    last_seen_at          TEXT NOT NULL,
    raw_json              TEXT
  );
  CREATE INDEX tx_account_date ON transactions(account_id, date);
  CREATE INDEX tx_statement_month ON transactions(statement_month);
  CREATE INDEX tx_pluggy_id ON transactions(pluggy_id);

  CREATE TABLE bills (
    bill_id               TEXT PRIMARY KEY,
    account_id            TEXT NOT NULL REFERENCES accounts(account_id),
    due_date              TEXT NOT NULL,
    closing_date          TEXT,
    total_cents           INTEGER NOT NULL,
    minimum_cents         INTEGER,
    finance_charges_cents INTEGER NOT NULL DEFAULT 0,
    payments_json         TEXT,
    raw_json              TEXT
  );

  CREATE TABLE investments (
    investment_id         TEXT PRIMARY KEY,
    item_id               TEXT NOT NULL REFERENCES items(item_id),
    name                  TEXT NOT NULL,
    type                  TEXT NOT NULL,
    subtype               TEXT,
    asset_class           TEXT NOT NULL,
    code                  TEXT,
    isin                  TEXT,
    issuer                TEXT,
    institution           TEXT NOT NULL,
    balance_cents         INTEGER NOT NULL,
    amount_cents          INTEGER,
    amount_original_cents INTEGER,
    quantity              REAL,
    unit_value            REAL,
    rate                  REAL,
    rate_type             TEXT,
    fixed_annual_rate     REAL,
    due_date              TEXT,
    issue_date            TEXT,
    purchase_date         TEXT,
    tax_exempt            INTEGER,
    status                TEXT,
    reference_date        TEXT,
    is_removed            INTEGER NOT NULL DEFAULT 0,
    last_sync_at          TEXT,
    raw_json              TEXT
  );

  CREATE TABLE investment_transactions (
    id               TEXT PRIMARY KEY,
    investment_id    TEXT NOT NULL REFERENCES investments(investment_id),
    date             TEXT NOT NULL,
    type             TEXT,
    movement_type    TEXT,
    quantity         REAL,
    unit_value       REAL,
    amount_cents     INTEGER,
    net_amount_cents INTEGER,
    description      TEXT,
    raw_json         TEXT
  );
  CREATE INDEX invtx_investment ON investment_transactions(investment_id, date);

  CREATE TABLE account_snapshots (
    account_id      TEXT NOT NULL,
    date            TEXT NOT NULL,
    balance_cents   INTEGER NOT NULL,
    liability_cents INTEGER,
    PRIMARY KEY (account_id, date)
  );

  CREATE TABLE investment_snapshots (
    investment_id TEXT NOT NULL,
    date          TEXT NOT NULL,
    balance_cents INTEGER NOT NULL,
    amount_cents  INTEGER,
    quantity      REAL,
    PRIMARY KEY (investment_id, date)
  );

  CREATE TABLE categories (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    parent_id   TEXT REFERENCES categories(id),
    color       TEXT NOT NULL,
    sort        INTEGER NOT NULL,
    is_movement INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE category_rules (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    pattern     TEXT NOT NULL,
    match_type  TEXT NOT NULL DEFAULT 'contains',
    category_id TEXT NOT NULL REFERENCES categories(id),
    created_at  TEXT NOT NULL,
    UNIQUE (pattern, match_type)
  );

  CREATE TABLE manual_overrides (
    local_key   TEXT PRIMARY KEY,
    category_id TEXT REFERENCES categories(id),
    is_movement INTEGER,
    reviewed_at TEXT,
    updated_at  TEXT NOT NULL
  );

  CREATE TABLE insights (
    id           TEXT PRIMARY KEY,
    type         TEXT NOT NULL,
    severity     TEXT NOT NULL,
    title        TEXT NOT NULL,
    body         TEXT NOT NULL,
    amount_cents INTEGER,
    relevance    REAL NOT NULL,
    link         TEXT,
    related_json TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    dismissed_at TEXT,
    active       INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE benchmarks (
    series TEXT NOT NULL,
    date   TEXT NOT NULL,
    value  REAL NOT NULL,
    PRIMARY KEY (series, date)
  );

  CREATE TABLE sync_log (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at    TEXT NOT NULL,
    finished_at   TEXT,
    trigger       TEXT NOT NULL,
    status        TEXT NOT NULL,
    summary_json  TEXT,
    warnings_json TEXT,
    error         TEXT
  );

  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // Migration 2: alert_kind and prev_is_new for exact undo
  `
  ALTER TABLE items ADD COLUMN alert_kind TEXT;
  ALTER TABLE manual_overrides ADD COLUMN prev_is_new INTEGER;
  `,
  // Migration 3: auto and manual account hiding
  `
  ALTER TABLE accounts ADD COLUMN auto_hidden INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE accounts ADD COLUMN hidden_override INTEGER;
  `,
  // Migration 4: manual investments
  `
  CREATE TABLE manual_investments (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,
    institution    TEXT NOT NULL,
    asset_class    TEXT NOT NULL,
    currency       TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','BRL','EUR')),
    quantity       REAL,
    value_cents    INTEGER NOT NULL,
    invested_cents INTEGER,
    reference_date TEXT NOT NULL,
    note           TEXT,
    start_date     TEXT NOT NULL,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL,
    deleted_at     TEXT
  );
  `,
  // Migration 5: ticker-based manual investments and asset metadata cache
  `
  ALTER TABLE manual_investments ADD COLUMN kind TEXT NOT NULL DEFAULT 'value';
  ALTER TABLE manual_investments ADD COLUMN ticker TEXT;
  CREATE TABLE asset_info (
    ticker          TEXT PRIMARY KEY,
    name            TEXT,
    currency        TEXT NOT NULL,
    exchange        TEXT,
    instrument_type TEXT,
    updated_at      TEXT NOT NULL
  );
  `,
  // Migration 6: manual investment flows for TWR
  `
  CREATE TABLE manual_investment_flows (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    manual_id  INTEGER NOT NULL REFERENCES manual_investments(id),
    date       TEXT NOT NULL,
    flow_cents INTEGER NOT NULL
  );
  `,
  // Migration 7: review_flag for ambiguous automated decisions
  `
  ALTER TABLE transactions ADD COLUMN review_flag TEXT;
  `,
  // Migration 8: optional Material Symbols icon on categories
  `
  ALTER TABLE categories ADD COLUMN icon TEXT;
  `,
  // Migration 9: SQL accent-free search_text, personal note, category kind, flow currency & perf indexes
  `
  ALTER TABLE transactions ADD COLUMN search_text TEXT;
  ALTER TABLE manual_overrides ADD COLUMN note TEXT;
  ALTER TABLE categories ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense';
  ALTER TABLE manual_investment_flows ADD COLUMN currency TEXT NOT NULL DEFAULT 'BRL';
  ALTER TABLE manual_investment_flows ADD COLUMN flow_brl_cents INTEGER;
  CREATE INDEX IF NOT EXISTS tx_date ON transactions(date);
  CREATE INDEX IF NOT EXISTS tx_flow_removed_stmt ON transactions(flow, is_removed, statement_month);
  CREATE INDEX IF NOT EXISTS tx_category ON transactions(category_id);
  CREATE INDEX IF NOT EXISTS tx_bill ON transactions(bill_id);
  CREATE INDEX IF NOT EXISTS bills_account_due ON bills(account_id, due_date);
  CREATE INDEX IF NOT EXISTS acct_snap_date ON account_snapshots(date);
  CREATE INDEX IF NOT EXISTS inv_snap_date ON investment_snapshots(date);
  CREATE INDEX IF NOT EXISTS manual_flows_manual_date ON manual_investment_flows(manual_id, date);
  `,
  // Migration 10: bank-authorized payments (Pix BR Code + Open Finance ITP / mock)
  `
  CREATE TABLE IF NOT EXISTS payment_recipients (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    pix_key    TEXT NOT NULL,
    key_type   TEXT NOT NULL CHECK (key_type IN ('cpf','cnpj','email','phone','evp')),
    bank_name  TEXT,
    city       TEXT NOT NULL DEFAULT 'SAO PAULO',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_intents (
    id                  TEXT PRIMARY KEY,
    idempotency_key     TEXT NOT NULL UNIQUE,
    provider            TEXT NOT NULL CHECK (provider IN ('mock','pluggy')),
    external_id         TEXT,
    kind                TEXT NOT NULL CHECK (kind IN ('pix_key','brcode','bill')),
    status              TEXT NOT NULL CHECK (status IN ('draft','awaiting_bank_auth','authorized','completed','rejected','expired','canceled')),
    amount_cents        INTEGER NOT NULL CHECK (amount_cents > 0),
    description         TEXT NOT NULL,
    source_account_id   TEXT REFERENCES accounts(account_id),
    recipient_name      TEXT NOT NULL,
    recipient_key       TEXT,
    recipient_key_type  TEXT,
    recipient_city      TEXT,
    brcode_payload      TEXT,
    auth_url            TEXT,
    linked_tx_local_key TEXT,
    error_message       TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    authorized_at       TEXT,
    completed_at        TEXT
  );
  CREATE INDEX IF NOT EXISTS pay_created ON payment_intents(created_at DESC);
  CREATE INDEX IF NOT EXISTS pay_status_created ON payment_intents(status, created_at);

  CREATE TABLE IF NOT EXISTS payment_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    payment_id  TEXT NOT NULL REFERENCES payment_intents(id),
    actor       TEXT NOT NULL CHECK (actor IN ('user','provider','system')),
    event_type  TEXT NOT NULL,
    detail_json TEXT,
    created_at  TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS pay_events_payment ON payment_events(payment_id, id);
  `,
  // Migration 11: optional per-transaction financial month override
  `
  ALTER TABLE manual_overrides ADD COLUMN statement_month TEXT;
  `,
];
