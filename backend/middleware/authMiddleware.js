import jwt from "jsonwebtoken";
import config from "../config/env.js";
import pool from "../config/database.js";

// A signed token alone is not enough: the account must still exist and its
// session version must match. Password changes invalidate older tokens.
export default async function authMiddleware(req, res, next) {
    const token = req.cookies?.token;
    if (!token) return res.status(401).json({error: "Not logged in"});
    let payload;
    try {
        payload = jwt.verify(token, config.jwtSecret, {algorithms: ["HS256"]});
        if (!payload || !Number.isSafeInteger(payload.sv) || !payload.id) throw new Error();
    } catch {
        return res.status(401).json({error: "Invalid or expired session"});
    }
    try {
        const [rows] = await pool.execute(
            "SELECT id, username, email, session_version FROM users WHERE id = ?", [payload.id]);
        const user = rows[0];
        if (!user || Number(user.session_version) !== payload.sv) {
            return res.status(401).json({error: "Invalid or expired session"});
        }
        req.user = user;
        next();
    } catch (error) {
        next(error);
    }
}
