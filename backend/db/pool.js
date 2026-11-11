import "../config/env.js";
import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";

// Adjust only this path if your certificate is stored elsewhere.
const ca = await readFile(new URL("../config/DigiCertGlobalRootG2.crt.pem", import.meta.url));

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD ?? "",
  database: process.env.DB_NAME,
  ssl: { ca, rejectUnauthorized: true },
  waitForConnections: true,
  connectionLimit: 5,
  charset: "utf8mb4",
  dateStrings: true
});
