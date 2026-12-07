CREATE TABLE visitors (
  digest TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE comments (
  id INTEGER PRIMARY KEY,
  visitor TEXT NOT NULL REFERENCES visitors(digest),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 280),
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX comments_by_visitor ON comments(visitor, created);
