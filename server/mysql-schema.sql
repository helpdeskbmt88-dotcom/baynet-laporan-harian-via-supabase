CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  division VARCHAR(64) NOT NULL,
  role VARCHAR(32) NOT NULL,
  review_divisions TEXT NOT NULL,
  password_hash VARCHAR(161) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  expires BIGINT NOT NULL,
  INDEX sessions_expires (expires),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  author_id INT NOT NULL,
  date CHAR(10) NOT NULL,
  shift VARCHAR(5) NOT NULL CHECK (shift IN ('Pagi', 'Siang')),
  slot VARCHAR(6) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  activities MEDIUMTEXT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at CHAR(24) NOT NULL,
  updated_at CHAR(24) NOT NULL,
  UNIQUE (author_id, date, slot),
  INDEX reports_date (date, status),
  FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  report_id INT NOT NULL,
  status VARCHAR(32) NOT NULL,
  actor_id INT NOT NULL,
  note TEXT NOT NULL,
  at CHAR(24) NOT NULL,
  FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  report_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  mime VARCHAR(127) NOT NULL,
  size INT NOT NULL,
  content MEDIUMBLOB NOT NULL,
  FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO settings VALUES ('__write_lock', '1') ON DUPLICATE KEY UPDATE value = value;
