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
