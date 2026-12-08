CREATE TABLE IF NOT EXISTS menu_cache (
  day TEXT NOT NULL,
  hall TEXT NOT NULL,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  synced_at INTEGER,
  menu TEXT,
  PRIMARY KEY (day, hall)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS reviews (
  day TEXT NOT NULL,
  hall TEXT NOT NULL,
  meal TEXT NOT NULL CHECK (meal IN ('Breakfast','Lunch','Dinner')),
  user_id TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (day, hall, meal, user_id)
);
