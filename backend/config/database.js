/**
 * config/database.js
 *
 * Creates the MySQL connection pool used by every route.
 * The connection to Azure Database for MySQL is encrypted (TLS)
 */
import mysql from "mysql2/promise";
import config from "./env.js";

const pool = mysql.createPool({
    host: config.database.host,
    user: config.database.user,
    password: config.database.password,
    database: config.database.name,
    port: config.database.port,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ssl: {
        rejectUnauthorized: true
    }
});

// Check the database connection at startup, except during testing.
if (config.nodeEnv !== "test") {
    console.log(`Connecting to MySQL at ${config.database.host}:${config.database.port}`);

    pool.getConnection()
        .then((conn) => {
            console.log("Successfully connected to MySQL");
            conn.release();
        })
        .catch((err) => {
            console.error("MySQL connection failed on startup:", err.message);
        });
}

export default pool;