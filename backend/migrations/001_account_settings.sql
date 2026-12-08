-- Run ONCE against the application's MySQL database, before deploying code.
-- Back up the database first. Confirm that users.username and users.email
-- each have a single-column UNIQUE constraint and that all three tables use
-- InnoDB. If missing, see README before executing the ALTER below.
ALTER TABLE users
    ADD COLUMN bio VARCHAR(500) CHARACTER SET utf8mb4 NOT NULL DEFAULT '',
    ADD COLUMN profile_image BLOB NULL,
    ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0;
