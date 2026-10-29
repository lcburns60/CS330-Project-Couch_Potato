function loadEnvironment() {
    try {
        process.loadEnvFile(new URL("../.env", import.meta.url));
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw error;
        }
    }
}

function required(name) {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}

function number(name, fallback) {
    const raw = process.env[name];
    if (raw === undefined || raw.trim() === "") {
        return fallback;
    }

    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive integer`);
    }
    return value;
}

loadEnvironment();

const config = Object.freeze({
    nodeEnv: process.env.NODE_ENV?.trim() || "development",
    port: number("PORT", 5175),
    frontendUrl: required("FRONTEND_URL"),
    jwtSecret: required("JWT_SECRET"),
    database: Object.freeze({
        host: required("DB_HOST"),
        user: required("DB_USER"),
        password: required("DB_PASSWORD"),
        name: required("DB_NAME"),
        port: number("DB_PORT", 3306)
    })
});

export default config;
