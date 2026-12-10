# Middleware

The `middleware/` directory contains Express middleware used to process incoming
HTTP requests before they reach their route handlers. Its current responsibility
is authenticating users and protecting routes that require a valid account
session.

## Directory Contents

| File | Purpose |
| --- | --- |
| `authMiddleware.js` | Verifies authentication tokens, checks account and session validity against the database, and makes authenticated user information available to downstream route handlers. |

## Authentication Middleware

`authMiddleware.js` exports the asynchronous `authMiddleware(req, res, next)`
function. Protected routes can register this middleware before their route
handlers to ensure that only requests associated with a valid user session
are allowed to continue.

The middleware performs the following operations:

1. Retrieves the authentication token from the `token` request cookie.
2. Verifies the JSON Web Token (JWT) using the configured JWT secret and the
   HS256 signing algorithm. It also checks for a user ID and a valid integer
   session version (`sv`).
3. Uses a parameterized SQL query to retrieve the corresponding user from
   the `users` table.
4. Confirms that the account still exists and that its stored `session_version`
   matches the session version in the token.
5. Assigns the retrieved user record to `req.user` and calls `next()` to
   continue processing the request.

Checking the session version allows previously issued tokens to be invalidated
when the account's stored session version changes, such as during a password
change. A correctly signed, unexpired token alone is therefore insufficient
to authenticate a request.

### Authentication Outcomes

| Condition | Result |
| --- | --- |
| No authentication token is present. | HTTP `401` with `Not logged in`. |
| Token is invalid, expired, or missing required payload fields. | HTTP `401` with `Invalid or expired session`. |
| Account no longer exists or the session version does not match. | HTTP `401` with `Invalid or expired session`. |
| Token, account, and session version are valid. | Sets `req.user` and calls `next()`. |
| Database query or another operation in the account lookup fails. | Passes the error to Express using `next(error)`. |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| `jsonwebtoken` | Verifies the signature and validity of the JWT. |
| `../config/env.js` | Supplies the configured JWT secret. |
| `../config/database.js` | Supplies the MySQL connection pool for account and session verification. |

Cookie-parsing middleware must run before `authMiddleware` so that the
authentication token is accessible through `req.cookies`.

## Usage

Register the middleware before a protected route handler:

```javascript
import authMiddleware from "../middleware/authMiddleware.js";

router.get("/example", authMiddleware, (req, res) => {
    res.json({username: req.user.username});
});
```

The authenticated user record contains `id`, `username`, `email`, and
`session_version`. Route handlers can use this information to identify the
requesting user without repeating the authentication process.

This middleware establishes the identity of the requesting user. Additional
authorization checks, such as verifying resource ownership, remain the
responsibility of the routes or services that require them.
