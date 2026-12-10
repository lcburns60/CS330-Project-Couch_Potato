/**
 * @file Runs a manual diagnostic of the backend title-pricing service.
 *
 * Calls getTitlePrices directly with a TMDB title ID and media type supplied
 * as command-line arguments. Defaults to ID 550 and media type "movie" when
 * the respective arguments are omitted. Prints the returned pricing data as
 * formatted JSON, reports errors with a nonzero exit code, and closes the
 * configured database pool.
 *
 *
 * @example
 * node scripts/testTitlePrices.js 550 movie
 */

import pool from "../config/database.js";
import {getTitlePrices} from "../services/titlePrices.js";

const tmdbId = Number(process.argv[2] ?? 550);
const mediaType = process.argv[3] ?? "movie";
try {
    const result = await getTitlePrices(tmdbId, mediaType);
    console.log(JSON.stringify(result, null, 2));
} catch (error) {
    console.error(error);
    process.exitCode = 1;
} finally {
    await pool.end();
}
