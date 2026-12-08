import pool from "../config/database.js";
try {
    const [tables] = await pool.execute(`SELECT TABLE_NAME AS name, ENGINE AS engine
        FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('users','reviews','user_media')`);
    const [indexes] = await pool.execute(`SELECT INDEX_NAME AS name,
        GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns_list,
        MAX(CASE WHEN SUB_PART IS NOT NULL THEN 1 ELSE 0 END) AS partial_index
        FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'users' AND NON_UNIQUE = 0 GROUP BY INDEX_NAME`);
    const issues = [];
    for (const name of ["users", "reviews", "user_media"]) {
        if (tables.find(t => t.name === name)?.engine?.toLowerCase() !== "innodb") issues.push(`${name} must exist and use InnoDB`);
    }
    for (const column of ["username", "email"]) {
        if (!indexes.some(i => i.columns_list === column && !Number(i.partial_index))) issues.push(`users.${column} needs a full single-column UNIQUE index`);
    }
    if (issues.length) { console.error(issues.join("\n")); process.exitCode = 1; }
    else console.log("Required tables, transaction engines and unique indexes are present.");
} finally { await pool.end(); }
