-- Schema-only initialization for a NEW, empty authdb database.
-- Based on the supplied SHOW CREATE TABLE definitions.
-- Live AUTO_INCREMENT counter values are intentionally omitted; column attributes are retained.
-- No data, credentials, DROP, or migration statements are included.
-- Select the intended server and verify that authdb has no existing tables before execution.
-- Do not run as an upgrade against an existing database. MySQL DDL is not atomic across tables.

CREATE DATABASE IF NOT EXISTS `authdb`;
USE `authdb`;

CREATE TABLE `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `email` varchar(255) NOT NULL,
  `username` varchar(255) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `bio` varchar(500) CHARACTER SET utf8mb4 NOT NULL DEFAULT '',
  `profile_image` blob,
  `session_version` int(10) unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE `reviews` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `media_type` enum('movie','tv') NOT NULL,
  `media_id` int(10) unsigned NOT NULL,
  `title` varchar(150) NOT NULL,
  `rating` tinyint(4) NOT NULL,
  `body` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `media_title` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_reviews_media` (`media_type`,`media_id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `reviews_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE `user_media` (
  `user_id` int(11) NOT NULL,
  `media_type` enum('movie','tv') NOT NULL,
  `media_id` int(10) unsigned NOT NULL,
  `list_type` enum('recent','favorite','watchlist') NOT NULL,
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`user_id`,`media_type`,`media_id`,`list_type`),
  KEY `idx_user_media_recent` (`user_id`,`list_type`,`updated_at`),
  CONSTRAINT `user_media_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE `provider_id_map` (
  `tmdb_provider_id` int(10) unsigned NOT NULL,
  `tmdb_provider_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `source_system` enum('SG','WM') COLLATE utf8mb4_unicode_ci NOT NULL,
  `external_provider_id` int(10) unsigned NOT NULL,
  `external_provider_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wm_host_source_id` int(10) unsigned DEFAULT NULL,
  `wm_host_source_name` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `relationship_type` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `confidence` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`tmdb_provider_id`,`source_system`,`external_provider_id`),
  KEY `idx_external_provider` (`source_system`,`external_provider_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `sg_plan_prices` (
  `plan_price_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `sg_service_id` int(10) unsigned NOT NULL,
  `service_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `plan_name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `currency` char(3) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'USD',
  `billing_interval_unit` enum('month','year') COLLATE utf8mb4_unicode_ci NOT NULL,
  `monthly_equivalent` decimal(10,4) NOT NULL,
  `verification_status` enum('checked','pending') COLLATE utf8mb4_unicode_ci NOT NULL,
  `price_checked_date` date DEFAULT NULL,
  `dataset_updated` date NOT NULL,
  `source_url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `service_url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `raw_plan_text` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`plan_price_id`),
  UNIQUE KEY `uq_sg_plan_billing` (`sg_service_id`,`plan_name`,`billing_interval_unit`),
  KEY `idx_sg_service` (`sg_service_id`),
  KEY `idx_sg_service_name` (`service_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `sg_plan_prices_staging` (
  `plan_price_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `sg_service_id` int(10) unsigned NOT NULL,
  `service_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `plan_name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `currency` char(3) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'USD',
  `billing_interval_unit` enum('month','year') COLLATE utf8mb4_unicode_ci NOT NULL,
  `monthly_equivalent` decimal(10,4) NOT NULL,
  `verification_status` enum('checked','pending') COLLATE utf8mb4_unicode_ci NOT NULL,
  `price_checked_date` date DEFAULT NULL,
  `dataset_updated` date NOT NULL,
  `source_url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `service_url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `raw_plan_text` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`plan_price_id`),
  UNIQUE KEY `uq_sg_plan_billing` (`sg_service_id`,`plan_name`,`billing_interval_unit`),
  KEY `idx_sg_service` (`sg_service_id`),
  KEY `idx_sg_service_name` (`service_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `wm_title_id_map` (
  `watchmode_id` bigint(20) unsigned NOT NULL,
  `tmdb_id` bigint(20) unsigned DEFAULT NULL,
  `tmdb_media_type` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `imdb_id` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`watchmode_id`),
  KEY `idx_tmdb_lookup` (`tmdb_media_type`,`tmdb_id`),
  KEY `idx_imdb_lookup` (`imdb_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `wm_title_id_map_staging` (
  `watchmode_id` bigint(20) unsigned NOT NULL,
  `tmdb_id` bigint(20) unsigned DEFAULT NULL,
  `tmdb_media_type` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `imdb_id` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`watchmode_id`),
  KEY `idx_tmdb_lookup` (`tmdb_media_type`,`tmdb_id`),
  KEY `idx_imdb_lookup` (`imdb_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `wm_title_fetches` (
  `watchmode_id` bigint(20) unsigned NOT NULL,
  `region` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'US',
  `last_attempt_at` datetime DEFAULT NULL,
  `last_success_at` datetime DEFAULT NULL,
  `fetch_status` enum('never','success','failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'never',
  `source_count` int(10) unsigned DEFAULT NULL,
  `sub_count` int(10) unsigned DEFAULT NULL,
  `rent_count` int(10) unsigned DEFAULT NULL,
  `buy_count` int(10) unsigned DEFAULT NULL,
  `error_message` text COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`watchmode_id`,`region`),
  KEY `idx_fetch_status` (`fetch_status`,`last_success_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `wm_sub_prices` (
  `offer_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `watchmode_id` bigint(20) unsigned NOT NULL,
  `wm_source_id` int(10) unsigned NOT NULL,
  `source_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `region` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'US',
  `offer_type` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'sub',
  `offer_format` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `price` decimal(10,2) DEFAULT NULL,
  `raw_price` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `currency` char(3) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `web_url` text COLLATE utf8mb4_unicode_ci,
  `raw_source` json NOT NULL,
  `fetched_at` datetime NOT NULL,
  PRIMARY KEY (`offer_id`),
  KEY `idx_sub_title` (`watchmode_id`,`region`,`wm_source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `wm_rent_prices` (
  `offer_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `watchmode_id` bigint(20) unsigned NOT NULL,
  `wm_source_id` int(10) unsigned NOT NULL,
  `source_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `region` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'US',
  `offer_type` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'rent',
  `offer_format` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `price` decimal(10,2) DEFAULT NULL,
  `raw_price` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `currency` char(3) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `web_url` text COLLATE utf8mb4_unicode_ci,
  `raw_source` json NOT NULL,
  `fetched_at` datetime NOT NULL,
  PRIMARY KEY (`offer_id`),
  KEY `idx_rent_title` (`watchmode_id`,`region`,`wm_source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `wm_buy_prices` (
  `offer_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `watchmode_id` bigint(20) unsigned NOT NULL,
  `wm_source_id` int(10) unsigned NOT NULL,
  `source_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `region` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'US',
  `offer_type` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'buy',
  `offer_format` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `price` decimal(10,2) DEFAULT NULL,
  `raw_price` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `currency` char(3) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `web_url` text COLLATE utf8mb4_unicode_ci,
  `raw_source` json NOT NULL,
  `fetched_at` datetime NOT NULL,
  PRIMARY KEY (`offer_id`),
  KEY `idx_buy_title` (`watchmode_id`,`region`,`wm_source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
