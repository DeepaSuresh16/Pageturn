# Deploy PageTurn to Render and MongoDB Atlas

The Blueprint provisions one paid Render Web Service and a 1 GB persistent disk. Review Render's charges before confirming. It builds React and serves that build and the API through Express on one HTTPS origin. Render supplies the public origin via `RENDER_EXTERNAL_URL`. Uploaded PDFs and covers are stored under `/var/data/uploads`. Atlas stores accounts and catalogue records.

1. Create a MongoDB Atlas cluster and a database user with `readWrite` access to a dedicated `pageturn` database. In Atlas, select **Connect → Drivers** and use a URI that includes the database name, such as `mongodb+srv://USER:PASSWORD@HOST/pageturn?retryWrites=true&w=majority`. Percent-encode special characters in credentials. In Atlas network access, allow your Render service's outbound CIDR ranges. You can find those in Render under **Connect → Outbound** once the service exists. If the first deploy fails while the Atlas allowlist is being set up, update the allowlist and manually redeploy.
2. Push the contents of this project to a GitHub repository, with `render.yaml` at the repository root. Keep the repository private if preferred. Leave local credentials, uploads, and database files outside the repository.
3. In Render, select **New → Blueprint**, connect the repository, and enter `MONGODB_URI` in the secret field. Review the plan and disk, then deploy. Render generates the access-token secret. Use the assigned `onrender.com` origin. If you later use a custom hostname, set `CLIENT_ORIGIN` to that exact HTTPS origin and use it consistently.
4. Once `/api/health` returns readiness, open the Render service’s **Shell**. From the repository root, run:

   ```sh
   cd server
   npm run admin:create
   npm run seed
   ```

   Choose a fresh administrator email and password. The password prompt hides input. Seed on the running service so the files land on the mounted disk.
5. Open the public URL in a private window. Verify that the home shows the seeded books, register a reader, open a PDF, and refresh the reader route directly. In a separate window, sign in as administrator, upload a test PDF and cover, then delete the test title. Send your professor the public HTTPS URL. They can browse as a guest or register as a reader.

## Commands if configuring the service manually

| Render setting | Value |
| --- | --- |
| Runtime | Node 24 |
| Root Directory | Repository root |
| Build | `npm --prefix client ci --include=dev && npm --prefix client run build && npm --prefix server ci --omit=dev` |
| Start | `npm --prefix server start` |
| Health Check | `/api/health` |
| Mount disk | `/var/data` |
| `NODE_ENV` | `production` |
| `SERVE_CLIENT` | `true` |
| `UPLOAD_DIRECTORY` | `/var/data/uploads` |
| `MONGODB_URI` | Atlas connection string, stored as a secret |
| `JWT_ACCESS_SECRET` | Fresh random value of at least 32 characters |

- [Render Blueprint reference](https://render.com/docs/blueprint-spec)
- [Render outbound IP addresses](https://render.com/docs/outbound-ip-addresses)
- [MongoDB Atlas connection setup](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
