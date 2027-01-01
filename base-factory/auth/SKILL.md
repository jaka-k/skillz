---
name: auth
description: How auth works in my projects. Read before writing an endpoint, a login flow or any auth code.
---

# Auth

- **JWT in httpOnly cookies:** the server sets the token in an `httpOnly`, `Secure` cookie. Client JavaScript never reads or stores a token, and nothing goes in `localStorage`.
- **Verify every request:** the server checks the signature and expiry on every request. Claims count only after verification.
- **CSRF:** the browser sends cookies automatically, so the cookie is `SameSite=Lax` or stricter, and requests that change state also get an origin check.
- **Short-lived tokens:** the access token expires in minutes. A refresh token in a second httpOnly cookie gets a new one.
