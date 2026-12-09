/** Daily housekeeping for free-plan Watchmode cache retention.
 * Safely deletes cached source data older than 29 days (not 30+).
 * This does not call Watchmode or affect SG/TMDB tables.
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
