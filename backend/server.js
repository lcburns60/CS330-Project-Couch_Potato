import fs from "node:fs";

import express from "express";
import mysql from "mysql2/promise";

try {
    process.loadEnvFile(new URL(".env", import.meta.url));
} catch (err) {
    if (err.code !== "ENOENT") throw err;
}

const caCert = fs.readFileSync(new URL("./DigiCertGlobalRootG2.crt.pem", import.meta.url));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT,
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

let app = express();
app.listen(Number(process.env.PORT), () => {
    console.log(`Server is running on ${process.env.PORT}`);
});
