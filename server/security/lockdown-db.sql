-- Least-privilege lockdown for the app's MySQL account.
-- Run as root:   mysql -uroot -p -h127.0.0.1 < server/security/lockdown-db.sql
--
-- Before: mkt_app had ALL global privileges (SUPER, FILE, SHUTDOWN, CREATE USER, ...).
-- After:  mkt_app can only work inside the marketing_platform schema, plus the
--         temporary shadow databases that `prisma migrate dev` creates.

REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'mkt_app'@'127.0.0.1';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES,
      CREATE TEMPORARY TABLES, LOCK TABLES
  ON `marketing_platform`.* TO 'mkt_app'@'127.0.0.1';

-- Only needed in development for `prisma migrate dev`. Omit in production.
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON `prisma\_migrate\_shadow\_db%`.* TO 'mkt_app'@'127.0.0.1';

-- Disallow LOAD DATA LOCAL INFILE (file-read primitive if SQL injection ever lands).
SET PERSIST local_infile = 0;

FLUSH PRIVILEGES;
SHOW GRANTS FOR 'mkt_app'@'127.0.0.1';

-- Production (optional, stricter): use a second account for migrations and give
-- the runtime account DML only:
--   GRANT SELECT, INSERT, UPDATE, DELETE ON `marketing_platform`.* TO 'mkt_app'@'%';
