# Security and privacy

| Threat | Protection |
|---|---|
| Stolen passwords | Argon2id. Five failures per account and address in 15 minutes, then a lockout. Same reply for unknown accounts |
| Stolen sessions | 15-minute access tokens. Refresh tokens are stored hashed, used once, and reuse ends the whole session |
| Script access to tokens | Browser refresh token is in an httpOnly, Secure, SameSite=Strict cookie. Access token is in memory only. iPhone uses the Keychain |
| Reading or changing other people's data | Checked on the server for every record. Hidden records answer "not found" |
| Injection | Strict schemas reject unknown fields and operator objects. Search text is escaped. CSV cells are defused |
| Malicious uploads | Files are decoded and re-encoded, limited to 8 MB and 50 megapixels. The original bytes are never stored |
| Location leaks | Photo metadata is removed. Public positions are rounded to about 110 m |
| Floods | Limits per address and per person, shared through Redis |
| Leaked secrets | Environment only. Production refuses to start with weak secrets. Logs hide tokens, cookies and query strings |
| Lost accountability | Staff actions are logged with before, after and reason |

Error monitoring is off by default, and personal data is excluded when it is on.

## Before real use

- Have the system reviewed by a security professional, and get legal advice on India's data protection law
- Add email verification and password reset
- Require a second factor for staff
- Move the web content security policy from `unsafe-inline` to nonces
- Serve photos from a separate domain and scan them for abuse
- Moderate report text before it is public. Today unreviewed text is visible, though photos are not
- Set `TRUST_PROXY` to the real number of proxies
- Back up the database and test the restore
