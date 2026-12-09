/**
 * accountTransaction.js
 *
 * Provides centralized database transaction management for
 * operations that modify user-owned data.
 *
 * Responsibilities:
 * - Acquire and release database connections.
 * - Serialize account mutations using database row locking.
 * - Verify that the account and session are still valid.
 * - Execute account-related database operations.
 * - Commit successful transactions.
 * - Roll back failed transactions.
 * - Provide standardized account-related errors.
 *
 * Exports:
 * AccountError
 *     Custom error class containing an HTTP status code and message.
 *
 * withAccountTransaction(user, work)
 *     Executes an account-related operation within a protected
 *     database transaction.
 */

import pool from "../config/database.js";


// ============================================================
// Account Error Class
// ============================================================
/**
 * Represents an account-related error that can be translated
 * into an HTTP error response by the calling route.
 */
export class AccountError extends Error {
     
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// ============================================================
// Account Transaction Management
// ============================================================

/**
 * Executes an account-related operation within a database transaction.
 *
 * Locks the user's database record before executing the supplied
 * operation. This serializes operations that acquire the same
 * user-row lock, preventing conflicting account modifications.
 *
 * The account's existence and session version are revalidated
 * after acquiring the lock. This prevents requests authenticated
 * before account deletion or session invalidation from performing
 * unauthorized writes.
 *
 * @param {Object} user - Authenticated user information containing
 *     the user ID and session version.
 * @param {Function} work - Callback containing the database
 *     operations to execute within the transaction.
 * @returns {Promise<*>} Result returned by the supplied callback
 *     after the transaction successfully commits.
 * @throws {AccountError} If the account no longer exists or
 *     the authenticated session version is no longer valid.
 * @throws {Error} If a database or callback operation fails.
 */
export async function withAccountTransaction(user, work) {

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // Acquire an exclusive lock on the user's database record.
        // Other transactions attempting to acquire the same lock
        // must wait until this transaction commits or rolls back.
        const [rows] = await connection.execute(
            `SELECT id, username, email, password_hash, session_version
             FROM users WHERE id = ? FOR UPDATE`,
            [user.id]
        );

        const current = rows[0];

        // Revalidate the authenticated session after obtaining
        // the lock because the account or its session version
        // may have changed since authentication was performed.
        if (
            !current ||
            Number(current.session_version) !==
                Number(user.session_version)
        ) {
            throw new AccountError(
                401,
                "Invalid or expired session"
            );
        }

        // Execute the caller's database operations using the
        // active transaction connection and current user record.
        const result = await work(connection, current);

        await connection.commit();

        return result;

    } catch (error) {
        // Undo uncommitted database changes.
        // Suppress rollback errors so they do not replace
        // the original error encountered by the transaction.
        await connection.rollback().catch(() => {});

        throw error;

    } finally {
        // Return the connection to the database pool regardless
        // of whether the transaction succeeded or failed.
        connection.release();
    }
}