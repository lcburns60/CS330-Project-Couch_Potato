/**
 * server.js
 *
 * Entry point for the backend server.
 *
 * Starts the Express application on the configured port.
 * Server startup is separated from app.js so the application
 * can be imported and tested without opening a network port.
 */

import app from "./app.js";
import config from "./config/env.js";

// Start listening for incoming HTTP requests.
app.listen(config.port, () => {
    console.log(`Server is running on ${config.port}`);
});