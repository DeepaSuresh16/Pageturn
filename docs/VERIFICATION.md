# Delivery and verification

## Files delivered

This was a new project in an empty workspace. The source is organised into these groups.

| Path | Contents |
| --- | --- |
| `client/src/` | React routes, public library, account forms, private bookshelf, PDF reader, administrator pages, shared UI and data services. |
| `client/public/` | Original landing-page photography generated for PageTurn. |
| `client/tests/` | React Testing Library route, form and catalogue checks. |
| `server/src/` | Express app and startup, validated configuration, API routes, media controller, Mongoose models, domain services and local storage. |
| `server/src/scripts/` | Local replica-set initialization, secure admin creation, idempotent demo seed and storage maintenance. |
| `server/tests/` | Vitest/Supertest tests against MongoDB and temporary media storage. |
| Package files and environment examples | Project scripts, lockfiles, Vite/ESLint/Vitest configuration and example settings. |
| `README.md` and `docs/` | Setup, production notes, design diagrams, endpoint reference, verification and demonstration. |

For setup and environment variables, see [README](../README.md). For collections, architecture and workflows, see [Project design](PROJECT.md). For the endpoint list and request fields, see [REST API](API.md).

## Automated checks

The application was tested on macOS with Node 24.16.0, MongoDB 8.0.12 in an isolated single-node replica set, and Chrome for browser checks. Generated demo credentials and data were kept outside the deliverable.

| Check | Actual result |
| --- | --- |
| Express/Vitest/Supertest | **6 passed.** Covered input validation, case-insensitive duplicate prevention, role assignment, session rotation and expiry, CSRF, logout, authorization, deactivation and last-admin protection. The catalogue workflow also covered filtering, ISBN search, sorting, pagination, uploads, invalid input, ranges, download policy, isolation, favourites, replacement, cleanup and deletion. |
| React Testing Library/Vitest | **6 passed.** Covered protected reader and admin routes, password matching, loading and empty states, debounced search, and error/retry. |
| Lint | **Passed** in `client` and `server`. |
| Client production build | **Passed.** Vite emitted the PDF.js worker and a separate reader bundle. |
| Production dependency audit | **Passed** for the backend after updating sharp. The frontend installation reported zero known vulnerabilities. |
| Administrator creation and seed | **Passed.** A temporary administrator was created. The first seed added 12 titles and the second added zero. |
| Separate process restart | **Passed.** After stopping and starting the API with the same MongoDB and storage, a signed-in test account retained its session, saved page and favourite. |

The first browser attempt reached the macOS AirPlay listener on port 5000. The API now reports a bind failure and the README documents the Vite proxy override. Browser verification used API port 5500 and web port 5181.

## Browser walkthrough and visual checks

Browser walkthroughs ran in headless Chrome using Playwright against the production bundle and real local services.

| Walkthrough | Actual result |
| --- | --- |
| Catalogue and responsive layout | **Passed.** Seeded titles and covers loaded on desktop. Home, Library and Sign in fit a 390 px viewport. Desktop, phone-width and PDF reader captures were visually inspected. |
| Reader journey | **Passed.** Registered and signed in, searched and filtered the catalogue, saved a favourite, rendered PDF canvas and actual text, navigated and validated page bounds, zoomed, downloaded an enabled PDF, distinguished final page from completion, and resumed after reload and sign-out. |
| Administrator journey | **Passed.** Viewed live statistics, created a category, uploaded a PDF and cover in the browser, published and deleted a title, and deactivated the signed-in reader. Its next protected page redirected to sign-in. |

A physical-device pass, browser fullscreen, Windows install, Atlas deployment, production HTTPS session, screen-reader pass, and load test were not performed. The manual acceptance checklist below includes checks that were exercised only at the API level or left for the demonstration machine.

## College demonstration

1. Start MongoDB, Express and Vite using the [setup guide](../README.md). Create an administrator, run the seed, and open the home page.
2. Open **Explore library**. Search for `algorithm`, choose **Computer Science**, and change the sort to **Title A–Z**.
3. Register and sign in as a reader. Open **The Shape of an Algorithm**, add it to favourites and open the PDF.
4. Navigate to page 2, zoom, wait for **Position saved**, then reload. Sign out and back in and show **Continue reading**. Go to the last page and use **Mark as completed**.
5. Open **My books**. Show **Favourites**, **Completed**, and **History**. Demonstrate a confirmed reading reset on a sample.
6. Sign in as administrator in a separate browser profile. Show the dashboard counts, then add a category and a draft title using an original PDF and JPG, PNG or WebP.
7. Publish the title and confirm it appears to the reader. Replace its PDF with a shorter one to demonstrate page recounting and saved-position adjustment.
8. Deactivate the test reader and reload its protected page to show revocation. Reactivate it, then sign in again.
9. Delete your temporary book, check the reader's favourites and history, and delete the now-unused category.
10. Explain why transactions handle database references while old-file removal uses a retryable post-commit queue.

## Manual acceptance checklist

Using your demonstration machine and browser, repeat the walkthrough above and check the following.

- On desktop and mobile, tab through the header, forms, catalogue and reader. Check focus visibility, horizontal layout, and confirmation dialog focus.
- Use a short book on the first and final page. Try out-of-range numbers, zoom in and out, and toggle full-screen mode where supported.
- For a title with downloads disabled, confirm the control is absent and the download endpoint returns 403.
- Upload a renamed non-PDF and an invalid cover. Confirm the admin form shows the validation error.
- Confirm that a draft cannot be opened from a reader account, a category with books cannot be deleted, and the last active administrator cannot be demoted.
- Restart the API and sign in again. Check that saved positions, completions and favourites remain.

## Implementation status and limitations

The source includes the public catalogue, registration, session rotation, role checks, reader and personal library, separate administrator interface, transaction-backed media lifecycle, original seeds and academic documentation. Atlas, Windows and a public HTTPS environment are documented configurations and were not exercised here. Optional cloud storage, recommendations and DRM are outside this implementation. Settings provides current-account and service status. Runtime settings are configured through environment variables.
