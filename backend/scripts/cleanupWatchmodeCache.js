/**
 * @file Removes expired Watchmode cache records as part of daily housekeeping.
 *
 * Deletes subscription, rental, and purchase price records whose fetch time is
 * older than 29 days (UTC). Also deletes title-fetch tracking records based on
 * the last successful fetch, or the last attempt if no successful fetch exists.
 * The 29-day cutoff is intended to stay within free-plan cache retention limits.
 *
 * Uses the configured backend database pool; does not call the Watchmode API
 * or modify SubscriptionGauge or TMDB tables. Deletions run sequentially, not
 * as a single transaction. Logs affected row counts, sets a nonzero exit code
 * on failure, and closes the pool before exiting.
 *
 * @example
 * node scripts/cleanupWatchmodeCache.js
 * last ran 12/9/2026
 * If this was a long-term project this script would be automated to run daily.
 */

import pool from "../config/database.js";
try {
    for (const table of ["wm_sub_prices", "wm_rent_prices", "wm_buy_prices"]) {
        const [result] = await pool.query(
            `DELETE FROM ${table} WHERE fetched_at < UTC_TIMESTAMP() - INTERVAL 29 DAY`
        );
        console.log(`${table}: deleted ${result.affectedRows} old rows`);
    }
    const [result] = await pool.query(
        `DELETE FROM wm_title_fetches
      WHERE (last_success_at IS NOT NULL AND
             last_success_at < UTC_TIMESTAMP() - INTERVAL 29 DAY)
         OR (last_success_at IS NULL AND
             last_attempt_at < UTC_TIMESTAMP() - INTERVAL 29 DAY)`
    );
    console.log(`wm_title_fetches: deleted ${result.affectedRows} old rows`);
} catch (error) {
    console.error("Watchmode cache cleanup failed:", error);
    process.exitCode = 1;
} finally {
    await pool.end();
}
