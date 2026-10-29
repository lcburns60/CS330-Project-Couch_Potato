import fs from "node:fs";

/**
 * config/database.js
 *
 * Creates the MySQL connection pool used by every route.
 * The connection to Azure Database for MySQL is encrypted (TLS) and the
 * server's certificate is verified against the bundled CA certificate.
 */
import mysql from "mysql2/promise";

import config from "./env.js";

// Root CA certificate for Azure Database for MySQL, read once at startup
const caCert = fs.readFileSync(new URL("./DigiCertGlobalRootG2.crt.pem", import.meta.url));

console.log(`Connecting to MySQL at ${config.database.host}:${config.database.port}`);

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
        ca: caCert, // trust Azure's certificate chain
        rejectUnauthorized: true // refuse the connection if the certificate doesn't verify
    }
});

// Try one connection at startup so database problems show up in the logs immediately
pool.getConnection()
    .then((conn) => {
        console.log("Successfully connected to MySQL");
        conn.release();
    })
    .catch((err) => {
        console.error("MySQL connection failed on startup:", err.message);
    });

export default pool;
