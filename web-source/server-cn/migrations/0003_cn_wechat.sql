-- WeChat mini program sign-in: one-time tickets that move a sign-in from wx.request into the web-view.
-- Each ticket is used once and expires after a minute; expired rows are swept with the other one-time codes.
CREATE TABLE cn_login_tickets (
  ticket_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES cn_accounts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX cn_login_tickets_expiry ON cn_login_tickets (expires_at);
