import express from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import pool from "../config/database.js";
import config from "../config/env.js";
import {authCookieOptions} from "../config/cookies.js";
import authMiddleware from "../middleware/authMiddleware.js";
import {AccountError, withAccountTransaction} from "../services/accountTransaction.js";
import {publicUser, setSession} from "../services/session.js";
import {validateAvatar} from "../services/avatar.js";

const router = express.Router();
const passwordLimiter = rateLimit({windowMs: 15 * 60 * 1000, limit: 20,
    standardHeaders: "draft-8", legacyHeaders: false,
    message: {error: "Too many attempts. Please wait 15 minutes and try again."}});

// CORS alone does not prevent cross-site state-changing requests. Require a
// trusted browser Origin for account mutations (non-browser clients may omit it).
router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("Origin");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && origin &&
        origin !== new URL(config.frontendUrl).origin && origin !== new URL(config.backendUrl).origin) {
        return res.status(403).json({error: "Untrusted request origin"});
    }
    next();
});
router.use(authMiddleware);

function handle(work) {
    return async (req, res, next) => {
        try { await work(req, res); }
        catch (error) {
            if (error instanceof AccountError) return res.status(error.status).json({error: error.message});
            if (error.code === "ER_DUP_ENTRY") return res.status(409).json({error: "That username is already taken"});
            if (error.code === "ER_DATA_TOO_LONG") return res.status(400).json({error: "Input is too long"});
            next(error);
        }
    };
}

async function profile(db, id) {
    const [rows] = await db.execute("SELECT bio, profile_image FROM users WHERE id = ?", [id]);
    const row = rows[0];
    if (!row) throw new AccountError(401, "Account not found");
    return {bio: row.bio ?? "", avatarDataUrl: row.profile_image ?
        `data:image/jpeg;base64,${row.profile_image.toString("base64")}` : null};
}

async function verifyPassword(password, user) {
    if (typeof password !== "string" || !password || !(await bcrypt.compare(password, user.password_hash))) {
        throw new AccountError(401, "Current password is incorrect");
    }
}

router.get("/profile", handle(async (req, res) => {
    res.json(await profile(pool, req.user.id));
}));

router.patch("/profile", handle(async (req, res) => {
    const {bio} = req.body ?? {};
    if (typeof bio !== "string" || bio.length > 500) throw new AccountError(400, "Bio must be at most 500 characters");
    const result = await withAccountTransaction(req.user, async (db) => {
        await db.execute("UPDATE users SET bio = ? WHERE id = ?", [bio, req.user.id]);
        return profile(db, req.user.id);
    });
    res.json(result);
}));

router.put("/avatar", handle(async (req, res) => {
    const image = await validateAvatar(req.body?.imageDataUrl);
    const result = await withAccountTransaction(req.user, async (db) => {
        await db.execute("UPDATE users SET profile_image = ? WHERE id = ?", [image, req.user.id]);
        return profile(db, req.user.id);
    });
    res.json(result);
}));

router.delete("/avatar", handle(async (req, res) => {
    await withAccountTransaction(req.user, (db) =>
        db.execute("UPDATE users SET profile_image = NULL WHERE id = ?", [req.user.id]));
    res.json({message: "Profile image removed"});
}));

router.patch("/username", handle(async (req, res) => {
    const raw = req.body?.username;
    const username = typeof raw === "string" ? raw.trim() : "";
    if (!username) throw new AccountError(400, "Username is required");
    // The existing users.username UNIQUE index is the authoritative duplicate
    // check, including simultaneous requests and the database's collation.
    const user = await withAccountTransaction(req.user, async (db, current) => {
        await db.execute("UPDATE users SET username = ? WHERE id = ?", [username, current.id]);
        return publicUser({...current, username});
    });
    res.json({user});
}));

router.patch("/password", passwordLimiter, handle(async (req, res) => {
    const {currentPassword, newPassword} = req.body ?? {};
    if (typeof newPassword !== "string" || newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
        throw new AccountError(400, "New password must be at least 8 characters and at most 72 UTF-8 bytes");
    }
    const user = await withAccountTransaction(req.user, async (db, current) => {
        await verifyPassword(currentPassword, current);
        if (await bcrypt.compare(newPassword, current.password_hash)) throw new AccountError(400, "Choose a different password");
        const hash = await bcrypt.hash(newPassword, 10);
        await db.execute("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?", [hash, current.id]);
        return {...current, session_version: Number(current.session_version) + 1};
    });
    setSession(res, user);
    res.json({message: "Password changed"});
}));

async function deleteData(req, res, removeAccount) {
    await withAccountTransaction(req.user, async (db, current) => {
        await verifyPassword(req.body?.password, current);
        await db.execute("DELETE FROM reviews WHERE user_id = ?", [current.id]);
        // All three list types are stored in the same table.
        await db.execute("DELETE FROM user_media WHERE user_id = ?", [current.id]);
        if (removeAccount) await db.execute("DELETE FROM users WHERE id = ?", [current.id]);
        else await db.execute("UPDATE users SET bio = '', profile_image = NULL WHERE id = ?", [current.id]);
    });
    if (removeAccount) res.clearCookie("token", authCookieOptions());
    res.json({message: removeAccount ? "Account deleted" : "Personal data deleted"});
}

router.delete("/data", passwordLimiter, handle((req, res) => deleteData(req, res, false)));
router.delete("/", passwordLimiter, handle((req, res) => deleteData(req, res, true)));
export default router;
