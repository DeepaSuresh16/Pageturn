# Project design and viva notes

## Problem and objectives

Readers need one place to discover e-books, read PDFs, and resume progress across sessions. Administrators need a catalogue they can maintain without distributing raw storage references or exposing draft books. PageTurn connects those workflows through a browser-based digital library with a separate administration interface.

## Requirements

| Audience | Functional requirements |
| --- | --- |
| Visitor | Browse featured, recent and categorised books, search and sort the paginated catalogue, view published book details, and register. |
| Reader | Sign in and out, open PDFs, navigate and zoom, resume a saved position, explicitly mark completion, manage favourites, and download where enabled. |
| Administrator | Manage books and media, categories, publication status, accounts and roles, and review database-backed statistics. |
| Operator | Provision the first administrator, seed original demo content, configure a local or Atlas database, and retry storage cleanup. |

Non-functional requirements include server-side authorization, private storage, transactional integrity, keyboard-accessible controls with visible focus, responsive layouts, actionable validation, consistent API errors, progressive loading, and repeatable testing with an isolated database.

## Architecture

```mermaid
flowchart LR
  Browser["React / Vite · PDF.js"] --> API["Express REST API"]
  API --> Middleware["CSRF · CORS · auth · uploads"]
  Middleware --> Routes["Route handlers / media controller"]
  Routes --> Services["Auth · catalogue · reading · admin"]
  Services --> Models["Mongoose models"]
  Models --> DB[("MongoDB")]
  Services --> Storage["Local storage adapter"]
  Storage --> Files[("Private PDFs and WebP covers")]
```

The browser uses the same origin for the app and `/api`. Vite proxies API requests in development. Express validates and authorizes requests before invoking business operations. The file adapter owns local storage keys and validation. Mongoose persists records and indexes. The browser loads the PDF reader and its worker only when the reader route opens.

## Use cases

```mermaid
flowchart LR
  Visitor["Visitor"] --> Browse([Browse, search and filter catalogue])
  Visitor --> Register([Register and sign in])
  Reader["Reader"] --> Browse
  Reader --> Read([Open PDF, navigate and resume])
  Reader --> Manage([Manage favourites and completions])
  Admin["Administrator"] --> Read
  Admin --> Publish([Upload, publish and maintain books])
  Admin --> Categories([Manage categories])
  Admin --> Accounts([Manage accounts and roles])
  Admin --> Stats([Review activity statistics])
```

## Data flow

```mermaid
flowchart TD
  Person["Reader or administrator"] --> Search["Search / manage catalogue"]
  Person --> Auth["Register / sign in / refresh"]
  Person --> Reading["Read pages / save position"]
  Auth <--> Users[("Users and refresh sessions")]
  Search <--> Books[("Books and categories")]
  Reading --> Books
  Search --> Storage[("Private file storage")]
  Storage --> Reading
  Reading --> Progress[("Reading progress and favourites")]
  Progress --> Reports["Personal dashboard and admin aggregates"]
  Reports --> Person
```

## Database relationships

```mermaid
erDiagram
  USER ||--o{ REFRESH_SESSION : owns
  USER ||--o{ READING_PROGRESS : records
  USER ||--o{ FAVOURITE : saves
  USER ||--o{ BOOK : uploads
  CATEGORY ||--o{ BOOK : groups
  BOOK ||--o{ READING_PROGRESS : tracks
  BOOK ||--o{ FAVOURITE : receives
```

| Collection | Records and constraints |
| --- | --- |
| Users | Name, normalized unique email, selected-only password hash, active flag, role, last login, timestamps. |
| Books | Catalogue metadata, category and uploader references, page count, publication and download flags, media version and private file metadata. Indexed by status, category, creation time and title. |
| Categories | Unique normalized name and slug, description and timestamps. |
| Reading progress | Unique user and book pair, saved page, PDF version, status, start and latest reading times, and explicit completion timestamp. |
| Favourites | Unique user and book pair and creation time. |
| Refresh sessions | User reference, unique hashed token, revocation flag and expiration TTL. |
| Admin guards | Single revision record serializes role and active-status changes. |
| Pending files | Storage keys queued for deletion after a database commit. |

## Authentication workflow

Registration strips unrecognized fields, normalizes email, checks password confirmation and hashes with bcrypt. Login issues a short-lived JWT and a random refresh credential in HttpOnly SameSite cookies. The refresh credential is stored as a SHA-256 hash. Refresh atomically rotates the hash and preserves the original expiration. Protected requests verify the JWT and check the session and active account in MongoDB. Logout revokes the session. Deactivation revokes all account sessions, and reactivation requires fresh login. An exact origin check and custom header protect mutating routes.

## Upload and deletion workflow

1. An administrator submits multipart metadata, a PDF and a cover. Size, extension and MIME checks happen before the files are accepted. The server parses the PDF to count pages and decodes and re-encodes the image.
2. The adapter writes new files under random storage keys. A MongoDB transaction commits the references, PDF version, any reading-position changes and old-file cleanup entries.
3. On failure before commit, staged files are removed. Cleanup of old files happens after commit and is retried through the database-backed queue. Orphan maintenance handles interrupted staging after a grace period.
4. Book deletion removes related favourites and progress in the transaction and queues both files. Category deletion locks the same category record as book reassignment and refuses deletion while references exist.

## Reading and completion workflow

The reader loads the current PDF version and the signed-in reader's saved position. It renders only the visible page and bounds navigation to the document's page count. Position changes are debounced, with a best-effort flush when leaving. The API checks the current PDF version and page bounds before upserting the user's record. If replacement shortens the book, the transaction clamps positions and sets a flag displayed when the reader opens the new version. Reading percentage is the position divided by total pages. Only an explicit completion action sets the completed status. Reset removes the progress record after confirmation.

## Statistics definitions

- **Published books** counts books whose status is published.
- **Registered users** counts all accounts, including administrators.
- **Active accounts** counts accounts enabled for login, regardless of recent activity.
- **Categories** counts all category records.
- **Completed readings** counts explicitly completed user/book progress records, including records kept for drafts.
- **Most-read books** ranks all books by the number of distinct user/book progress records, limited to five.
- **Recent uploads** returns the five most recently created book records, including drafts.

## Security mechanisms and limitations

Passwords and private file fields are excluded from normal model queries. Role and ownership checks occur in the API. Inputs are validated and write fields are allowlisted. Search regex characters are escaped and page size is bounded. Secure cookies are enabled in production, and registration, login, and refresh are rate-limited per API process. Uploads use strict MIME checks, PDF parsing, image decoding, server-generated keys, and protected range-enabled streaming.

The download flag controls the application download endpoint and controls. A browser-rendered PDF can still be captured or copied. The project supports private local storage and MongoDB GridFS for a single API instance. In-memory multipart uploads are bounded by the configured PDF size per file and expected concurrency must fit available memory. Email verification, password resets, cloud storage, DRM and recommendations are outside this implementation. The settings page shows account and service status. Deployment values are configured through the server environment. Future work could add recoverable account flows, cloud storage and pagination for very long personal reading histories.
