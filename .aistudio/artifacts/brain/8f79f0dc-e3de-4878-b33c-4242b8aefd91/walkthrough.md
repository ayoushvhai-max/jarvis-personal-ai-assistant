# Security Summary

**Reviewed Files**: 14 core server, frontend, and config files (`server.ts`, `server/auth.ts`, `server/releases.ts`, `server/releaseNotes.ts`, `server/security.ts`, `firestore.rules`, `src/App.tsx`, `src/lib/apiClient.ts`, `src/components/DownloadsView.tsx`, `src/components/ReleaseNotesView.tsx`, `src/components/MarkdownRenderer.tsx`, `src/types/jarvis.ts`, `vite.config.ts`, `package.json`)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Download Publish Mismatch | `server/releases.ts` | 790 | Manually placed files in `releases/` could display as available in the Download Center while the download route returned `404`. | Medium | Fixed | Aligned `resolveDownloadableArtifact` with `inspectArtifact` so verified files inside `releases/` serve cleanly unless explicitly unpublished. |
| External Download URL Checks | `server/releases.ts` | 152 | HTTPS URL validation did not block embedded login credentials, `0.0.0.0`, bracketed IPv6 loopback, or `.local`/`.internal` hostnames. | Medium | Fixed | Expanded `isValidOfficialDownloadUrl` to reject embedded credentials, `0.0.0.0`, `[::1]`, `[::]`, `127.*`, `.local`, and `.internal` hosts. |
| Upload Overflow & Cleanup | `server.ts` | 331 | Oversized uploads were only checked after buffering chunks and attempted immediate file removal before the write stream finished closing; `.pkg` lacked header validation. | Medium | Fixed | Rejected oversized `content-length` upfront, paused/destroyed the stream on overflow, cleaned up temp files on stream `close`, and added XAR (`xar!`) header validation for `.pkg` uploads. |
| Host Header CORS Validation | `server/security.ts` | 59 | Request `host` / `x-forwarded-host` values were added to the CORS allowlist without strict hostname syntax checking. | Medium | Fixed | Restricted trusted request hosts to valid `host[:port]` syntax (`^[a-zA-Z0-9.-]+(?::\d{1,5})?$`). |
| Markdown Image URL Filtering | `src/components/MarkdownRenderer.tsx` | 97 | Rendered AI markdown images did not enforce `http://` or `https://` schemes. | Low | Fixed | Added a custom `img` renderer that permits only `http://` and `https://` URLs with lazy loading. |
| Client Integrity & Duplicate Releases | `src/lib/apiClient.ts`, `server/releaseNotes.ts` | 617, 306 | Browser downloads did not verify the server SHA-256 checksum, and release notes allowed duplicate versions (including `v`-prefixed duplicates). | Medium | Fixed | Added WebCrypto SHA-256 verification before saving downloaded binaries and normalized/deduplicated release note versions (`409` on conflict). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/aiProvider.ts`, `src/` | `GEMINI_API_KEY` and optional provider keys are read only on the server; client source contains zero embedded private keys. |
| Authentication & Admin Access | `server/auth.ts`, `server.ts` | All AI, provider, release admin, upload, and release note admin routes verify Firebase RS256 ID tokens, issuer/audience/expiry, verified email, and owner email (`401` when signed out, `403` for non-owners). |
| Database Isolation | `firestore.rules` | Default-deny catch-all rule with per-owner `request.auth.uid` checks, field allowlists, and verified email enforcement (passes `eslint firestore.rules`). |
| HTTP Security Headers & Limits | `server/security.ts`, `server.ts` | `x-powered-by` disabled; CSP (no `unsafe-eval` in production, `object-src 'none'`), `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS on HTTPS, strict CORS (`403` on bad preflight), and IP rate limiters enabled. |
| Dependency Audit | `bun.lock` | `bun audit` checked 532 packages and reported 0 vulnerabilities. |

## PoC Verification

### 1. Embedded-Credential & Internal HTTPS Release URL Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe External Download URL |
| Impact | Medium |
| Affected File | `server/releases.ts:152` |
| Test Scenario | `https://user:pass@example.com/app.exe`, `https://169.254.169.254/latest/meta-data/`, `https://db.internal/app.exe`, `https://localhost/app.exe`, `http://example.com/app.exe` |

#### How It Was Fixed
`isValidOfficialDownloadUrl` parses the URL, requires `https:`, rejects embedded credentials, and blocks loopback, private IP ranges, link-local metadata, `.local`, and `.internal` hosts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Candidate URL enters `isValidOfficialDownloadUrl` | Parsed with `new URL()` |
| 2 | Protocol, credentials, and hostname checks run | Non-HTTPS, credentialed, private, or internal host detected |
| 3 | Function returns `false` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only public credential-free HTTPS URLs are accepted as official release links.

---

### 2. Disguised Script & Invalid Installer Signature Blocking
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Binary Upload |
| Impact | Medium |
| Affected File | `server/releases.ts:102`, `server.ts:331` |
| Test Scenario | HTML payload (`<!doctype html><html>`) uploaded as `.exe` and shell script (`#!/bin/sh`) uploaded as `.pkg` |

#### How It Was Fixed
Uploads enforce upfront `content-length` limits, stream cleanup on error, and binary header checks (`MZ` for `.exe`, OLE for `.msi`, `PK` for `.apk`/`.aab`/`.zip`, `xar!` for `.pkg`) while rejecting HTML/script prefixes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Upload reaches `POST /api/releases/upload/:artifactId` | Auth (`requireAuth`, `requireReleaseAdmin`) and `content-length` checked first |
| 2 | First bytes checked by `validateInstallerSignature` | Text/script header or mismatched magic bytes rejected |
| 3 | Temp file deleted on stream close; `400` returned | **Handled Safely** |

#### Conclusion
**Fix Verified** - Spoofed scripts and invalid installer archives cannot be published or left behind in server storage.

---

### 3. Duplicate Release Note Version Prevention
#### Summary
| Field | Value |
|---|---|
| Issue Type | Data Integrity / Duplicate Release Entries |
| Impact | Medium |
| Affected File | `server/releaseNotes.ts:306`, `server.ts:460` |
| Test Scenario | Attempting to create a new release note with version `v2.3.0` when `2.3.0` already exists |

#### How It Was Fixed
Versions are normalized by stripping any leading `v`/`V`, and both manual creation/updates and automated publish recording check normalized uniqueness before writing (`409 Conflict` for API conflicts).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `createReleaseNoteRecord({ version: 'v2.3.0', ... })` runs | Normalized to `2.3.0` |
| 2 | Uniqueness check matches existing `jarvis-2-3-0-initial` | Throws conflict error before writing |
| 3 | Existing store count remains unchanged | **Handled Safely** |

#### Conclusion
**Fix Verified** - Duplicate release entries with matching or `v`-prefixed version strings are blocked cleanly.

---

### 4. Unauthenticated Admin & Disallowed CORS Preflight Blocking
#### Summary
| Field | Value |
|---|---|
| Issue Type | Access Control & Cross-Origin Protection |
| Impact | High |
| Affected File | `server.ts:243`, `server/security.ts:91` |
| Test Scenario | Unauthenticated calls to 10 protected API routes and `OPTIONS /api/releases` from `https://evil.example.com` |

#### How It Was Fixed
All admin, AI, provider, and upload endpoints enforce server-side Firebase token verification and owner authorization, while `corsMiddleware` validates request hosts strictly and rejects disallowed preflights with `403`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Disallowed `OPTIONS /api/releases` arrives with `Origin: https://evil.example.com` | `corsMiddleware` returns `403` |
| 2 | Unauthenticated requests arrive at admin/AI routes | `requireAuth` returns `401` |
| 3 | Malformed JSON arrives at `/api/chat` | Error middleware returns `400` |

#### Conclusion
**Fix Verified** - Protected endpoints reject unauthenticated callers and disallowed cross-origin preflights without exposing internals.
