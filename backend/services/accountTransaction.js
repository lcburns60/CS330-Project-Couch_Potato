import pool from "../config/database.js";

export class AccountError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// Lock the user row before any account-owned write. This also prevents a
// request authenticated before account deletion from inserting orphaned data.
export async function withAccountTransaction(user, work) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
            `SELECT id, username, email, password_hash, session_version
             FROM users WHERE id = ? FOR UPDATE`, [user.id]);
        const current = rows[0];
        if (!current || Number(current.session_version) !== Number(user.session_version)) {
            throw new AccountError(401, "Invalid or expired session");
        }
        const result = await work(connection, current);
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally {
        connection.release();
    }
}
