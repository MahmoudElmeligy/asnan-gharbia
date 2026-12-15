-- 0001_init.sql — سكيما دليل أسنان الغربية
-- كل الأوامر idempotent: تشغيلها أكتر من مرة آمن.

CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'dentist',        -- dentist | centre
  name TEXT NOT NULL,
  specialty TEXT,
  area TEXT,                                    -- المدينة/المركز داخل الغربية
  address TEXT,
  phones TEXT NOT NULL DEFAULT '[]',            -- JSON: [{"number":"...","type":"clinic","source":"..."}]
  hours TEXT NOT NULL DEFAULT '{}',             -- JSON: {"السبت":"16:00-22:00", ...}
  lat REAL,
  lon REAL,
  map_url TEXT,
  source_name TEXT,                             -- اسم المصدر اللي البيانات جات منه
  source_url TEXT,                              -- لينك الصفحة الأصلية
  retrieved_at TEXT,                            -- تاريخ قراءة البيانات من المصدر
  claimed INTEGER NOT NULL DEFAULT 0,           -- 1 = صاحب الملف أكّد البيانات
  status TEXT NOT NULL DEFAULT 'published',     -- published | hidden
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_records_area ON records(area);
CREATE INDEX IF NOT EXISTS idx_records_kind ON records(kind);
CREATE INDEX IF NOT EXISTS idx_records_status ON records(status);
CREATE INDEX IF NOT EXISTS idx_records_name ON records(name);

-- طلبات «طالب بالملف»
CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_name TEXT NOT NULL,
  role TEXT,
  phone TEXT NOT NULL,
  email TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new',           -- new | approved | rejected
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- بلاغات الأخطاء
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_name TEXT NOT NULL,
  issue TEXT,
  note TEXT,
  contact TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
