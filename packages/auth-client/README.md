# Auth Client

Shared server-side OIDC integration for Next.js apps, including login initiation,
PKCE, callback verification, and encrypted session cookies.

Import the server entry from `@youngwon/auth-client/server`. Each app supplies its
Auth Server issuer, client configuration, session key, callback path, and role
requirements. The shared client initiates login, exchanges codes, verifies
the Auth Server's signed ID and access tokens, and manages the app session.

The `@youngwon/auth-client/browser` entry sends the credentialed logout request.
It reports confirmation only when the issuer responds with `204`. Each app
clears its local credentials and renders the outcome.
