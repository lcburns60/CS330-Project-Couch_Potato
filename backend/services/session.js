import jwt from "jsonwebtoken";
import config from "../config/env.js";
import {authCookieOptions} from "../config/cookies.js";

export function setSession(res, user) {
    const token = jwt.sign({id: user.id, sv: Number(user.session_version)}, config.jwtSecret,
        {algorithm: "HS256", expiresIn: 3600});
    res.cookie("token", token, {...authCookieOptions(), maxAge: 3600000});
}

export function publicUser(user) {
    return {id: user.id, username: user.username, email: user.email};
}
