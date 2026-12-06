import {getDomain} from "tldts";

/** yum cookie yum
 * config/cookies.js
 */
import config from "./env.js";

export function authCookieOptions() {
    if (getDomain(config.frontendUrl) != getDomain(config.backendUrl)) {
        // If the frontend uses a different host, we need to tell the
        // browser that cross-site access is allowed
        return {httpOnly: true, secure: true, sameSite: "none", partitioned: true};
    }
    return {httpOnly: true, secure: false, sameSite: "lax"};
}
