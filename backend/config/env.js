/**
 * Loads, validates, and centralizes the backend's environment configuration.
 *
 * Environment variables may be supplied through a local .env file or
 * directly through the hosting environment. Required variables are
 * validated during initialization so configuration errors are detected
 * before the backend begins accepting requests.
 */

/**
 * Loads environment variables from the backend's .env file.
 *
 *
 * @throws {Error} If the environment file cannot be loaded for a reason
 *     other than the file not existing.
 */
function loadEnvironment() {
    try {
        process.loadEnvFile(new URL("../.env", import.meta.url));
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw error;
        }
    }
}

/**
 * Retrieves a required environment variable and removes surrounding
 * whitespace.
 *
 * @param {string} name
 * @returns {string} The non-empty value of the environment variable.
 * @throws {Error} If the variable is missing, empty, or contains only
 *     whitespace.
 */
function required(name) {
    const value = process.env[name]?.trim();

    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }

    return value;
}

/**
 * Retrieves a required environment variable as a positive integer.
 *
 * Used for numeric configuration values such as server and database ports.
 *
 * @param {string} name - Name of the environment variable.
 * @returns {number} The validated positive integer.
 * @throws {Error} If the variable is missing, empty, or does not
 *     represent a positive integer.
 */
function number(name) {
    const value = Number(required(name));

    if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive integer`);
    }

    return value;
}

// Load environment variables before constructing the configuration object.
loadEnvironment();

/**
 * Validated backend configuration shared across backend modules.
 *
 * Both the configuration object and its nested database object are
 * frozen to prevent accidental modification at runtime.
 */
const config = Object.freeze({
    nodeEnv: required("NODE_ENV"),
    port: number("PORT"),
    frontendUrl: required("FRONTEND_URL"),
    backendUrl: required("BACKEND_URL"),
    jwtSecret: required("JWT_SECRET"),

    // Credentials used to authenticate requests to external APIs.
    apiKeys: Object.freeze({
        tmdb: required("TMDB_READ_ACCESS_TOKEN"),
        watchmode: required("WATCHMODE_API_KEY")
    }),

    // MySQL database connection configuration.
    database: Object.freeze({
        host: required("DB_HOST"),
        user: required("DB_USER"),
        password: required("DB_PASSWORD"),
        name: required("DB_NAME"),
        port: number("DB_PORT")
    })
});

export default config;