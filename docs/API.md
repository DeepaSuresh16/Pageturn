# REST API reference

Base path is `/api`. Successful JSON uses `{ success: true, message, data }`. Errors use `{ success: false, message, code }`. PDF and cover responses return media bytes. Mutations require cookies when authorized and must include the configured browser `Origin` and `X-PageTurn: 1` headers.

## Authentication and readiness

| Method | Path | Input or result |
| --- | --- | --- |
| POST | `/auth/register` | `name`, `email`, `password`, `confirmPassword`. Creates a reader account. |
| POST | `/auth/login` | `email`, `password`. Sets session cookies. |
| POST | `/auth/refresh` | Refresh cookie. Rotates it and sets a new access cookie. |
| POST | `/auth/logout` | Revokes the current session and clears cookies. |
| GET | `/auth/me` | Signed-in account profile. |
| GET | `/health` | Public application readiness, HTTP 503 if the database is unavailable. |

## Catalogue and category administration

| Method | Path | Access and behavior |
| --- | --- | --- |
| GET | `/books` | Public published catalogue. Admins can use `view=admin` to see drafts and filter by status. |
| GET | `/books/:id` | Public published details. Admins can inspect drafts. |
| POST | `/books` | Admin multipart upload. Creates a title from a PDF, cover and metadata. |
| PUT | `/books/:id` | Admin partial metadata edit or multipart replacement. |
| DELETE | `/books/:id` | Admin. Deletes the record, favourites and progress, then queues file cleanup. |
| GET | `/books/:id/cover` | Public cover for published books. Draft covers require admin access. |
| GET | `/books/:id/read` | Signed in. Streams a PDF and accepts HTTP Range requests. Optional `v` selects the current version. |
| GET | `/books/:id/download` | Signed in, with download enabled. Returns the PDF as an attachment. |
| GET | `/categories` | Public category list and published-book counts. Admin `view=admin` counts drafts too. |
| POST | `/categories` | Admin. Creates from `name` and optional `description`. |
| PUT | `/categories/:id` | Admin. Updates name and description. |
| DELETE | `/categories/:id` | Admin. Returns 409 while the category is in use. |

Catalogue parameters are `q` (max 100 characters), `category` (ID), `sort` (`recent` or `title`), `page` (1-based), `pageSize` (maximum 48), and optional `featured=true|false`. Admin catalogue requests may set `status=draft|published`. Paged responses contain `page`, `pageSize`, `totalRecords`, `totalPages`, and `results`.

Book fields are `title`, `author`, `description`, `categoryId`, optional `isbn`, `language`, `publicationYear`, `status`, `featured`, and `allowDownload`. Multipart names are `pdf` and `cover`. Boolean multipart fields use `true` or `false`. Create defaults to draft, unfeatured and download disabled. File counts, paths and versions are server-controlled.

## Private reader library

| Method | Path | Result |
| --- | --- | --- |
| GET | `/users/me` | Current profile. |
| GET | `/users/me/dashboard` | Favourites, reading, completed, recent and history. |
| GET | `/users/me/library` | Same collections for My Books. |
| GET | `/users/me/favorites` | Favourited books. |
| PUT | `/users/me/favorites/:bookId` | Idempotently saves a favourite. |
| DELETE | `/users/me/favorites/:bookId` | Removes a favourite. |
| GET | `/reading/progress` | Current reader's records, newest reading activity first. |
| GET | `/reading/progress/:bookId` | Saved progress or null. |
| PUT | `/reading/progress/:bookId` | Saves integer `currentPage` and `bookVersion`. |
| GET | `/reading/history` | Current reader's records, newest reading activity first. |
| PUT | `/reading/progress/:bookId/complete` | Explicit completion, optionally with page and version. |
| DELETE | `/reading/progress/:bookId` | Clears the saved position and completion. |

Private operations use the authenticated session's user ID. Personal collections show books that are currently published.

## Administration

| Method | Path | Input or result |
| --- | --- | --- |
| GET | `/admin/dashboard` | Summary counters, most-read books and recent uploads. |
| GET | `/admin/statistics` | Same database-derived statistics. |
| GET | `/admin/users` | Search by `q`, paginate with `page`. |
| GET | `/admin/users/:id` | One account profile. |
| PATCH | `/admin/users/:id/status` | Boolean `isActive`. Deactivation revokes existing sessions. |
| PATCH | `/admin/users/:id/role` | `role` set to `user` or `admin`. |

Common error statuses are 401 for missing or expired authentication, 403 for forbidden actions, 404 for missing or inaccessible resources, 409 for duplicate or conflicting state, 413 for size limits, 415 for unsupported file types, 422 for validation, and 429 for rate limits.
