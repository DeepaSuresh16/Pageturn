# PageTurn

PageTurn is a MERN digital library with a searchable catalogue, an in-browser PDF reader, a personal bookshelf, and an administration console. It uses MongoDB for persistent records and a private local directory for PDFs and covers.

## Requirements

- Node.js **24 LTS** with npm. Use the standard Node distribution to support native bcrypt and sharp modules.
- MongoDB Atlas or a local MongoDB **8.0** replica set. Transactions protect category and book references, reading data, and administrator accounts.
- A current browser. The reader uses PDF.js and renders one page at a time.

## macOS

1. Install Node and MongoDB, or provision an Atlas cluster. From the project root, configure the backend.

   ```sh
   cd server
   npm ci
   cp .env.example .env
   node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
   ```

   Enter the generated value as `JWT_ACCESS_SECRET` in `server/.env`. Keep it private.

2. For local MongoDB, start a fresh loopback-only instance in a separate terminal from the project root. Keep that terminal open.

   ```sh
   mkdir -p server/uploads/mongo-data
   mongod --dbpath server/uploads/mongo-data --bind_ip 127.0.0.1 --port 27017 --replSet pageturn
   ```

   Back in `server/`, run `npm run db:init:local` once. Allow a few seconds for the primary election. If port 27017 is already in use, select a free port and update both `LOCAL_MONGO_PORT` for initialization and `MONGODB_URI` in `.env`.

3. From `server/`, create the initial admin interactively. The password prompt hides input. Run the optional demo seed and start the API.

   ```sh
   npm run admin:create
   npm run seed
   npm run dev
   ```

4. From the project root in a separate terminal, start the web app.

   ```sh
   cd client
   npm ci
   npm run dev
   ```

## Windows PowerShell

From the project root, configure the backend.

```powershell
Set-Location server
npm.cmd ci
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Enter the generated value as `JWT_ACCESS_SECRET` in `server\.env`. For local MongoDB, run the following from the project root in a separate PowerShell window. If MongoDB's executable is outside PATH, invoke its full path with PowerShell's call operator.

```powershell
New-Item -ItemType Directory -Force server/uploads/mongo-data | Out-Null
mongod.exe --dbpath server/uploads/mongo-data --bind_ip 127.0.0.1 --port 27017 --replSet pageturn
```

In the backend terminal, initialize the replica set once, allow a few seconds for election, then create the administrator.

```powershell
npm.cmd run db:init:local
npm.cmd run admin:create
npm.cmd run seed
npm.cmd run dev
```

In another terminal from the project root:

```powershell
Set-Location client
npm.cmd ci
npm.cmd run dev
```

Open [the web app](http://localhost:5173). The API is on [port 5000](http://localhost:5000/api/health). Keep the browser hostname consistent with `CLIENT_ORIGIN`.

## MongoDB Atlas

Create a cluster, create a database user with read/write access to the PageTurn database, and allow the application's IP in Atlas network access. Put the driver's `mongodb+srv://` URI in `MONGODB_URI` with an explicit database name. Percent-encode special characters in the database password. Atlas clusters already support transactions. Skip local replica set initialization when using Atlas.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | API port, default `5000`. |
| `NODE_ENV` | `development`, `test`, or `production`. |
| `MONGODB_URI` | Required MongoDB connection string. Choose a dedicated database. |
| `JWT_ACCESS_SECRET` | Required random signing secret of at least 32 characters. |
| `ACCESS_TOKEN_EXPIRY` | Access JWT lifetime in seconds, default `900`. |
| `REFRESH_TOKEN_EXPIRY` | Absolute refresh-session lifetime in seconds, default `604800`. |
| `CLIENT_ORIGIN` | Required exact browser origin. HTTPS in production. |
| `STORAGE_PROVIDER` | `local` or `gridfs`. |
| `UPLOAD_DIRECTORY` | Private persistent file directory, default `./uploads`. |
| `MAX_PDF_SIZE` / `MAX_IMAGE_SIZE` | Limits in bytes, default 50 MiB and 5 MiB. |
| `PAGETURN_API_TARGET` | Optional Vite proxy target in `client/.env`; defaults to `http://127.0.0.1:5000`. |
| `TEST_MONGODB_URI` | Optional Vitest test replica-set URI with database name `pageturn_test` or a name beginning `pageturn_test_`. |
| `LOCAL_MONGO_PORT` | Optional port for the local initialization command, default `27017`. |

The admin script can also take `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` from a process environment for noninteractive provisioning. Prefer the hidden prompt on a personal machine. The admin command refuses to alter an existing account. The seed requires an active administrator and creates 12 original short books and 12 categories. Re-running it skips existing sample records. Sample text and generated sample cover designs are released under CC0 1.0. The sample author names are fictional.

## Verification

Run `npm run lint` in both packages. Run `npm run build` and `npm test` in `client`. In `server`, point the test runner at a dedicated local test database.

```sh
TEST_MONGODB_URI='mongodb://127.0.0.1:27017/pageturn_test?replicaSet=pageturn' npm test
```

```powershell
$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017/pageturn_test?replicaSet=pageturn'
npm.cmd test
```

The suite adds a random suffix to the test database name, creates its own temporary upload directory, and drops only the generated test database. Without the test URI it runs the database-independent test and skips the integration cases. Never supply a production cluster to the test process.

## Production

Build `client/dist` with `npm run build`. Set `SERVE_CLIENT=true` to serve that build directly from Express, as in [the Render Blueprint](docs/RENDER.md). For a separate static server, put the static files and Express API behind one HTTPS origin. Forward `/api/*` to Express, preserve the browser `Origin` header, and route frontend URLs to `index.html`. Set `NODE_ENV=production` and `CLIENT_ORIGIN` to the public HTTPS origin, then run `npm start` from `server/`. Configure the reverse proxy request-body limit to accommodate both allowed files plus multipart overhead. Persist and back up both MongoDB and the private storage volume. Run a single API instance with local storage and keep uploads outside the static web root. Keep API access limited to the reverse proxy at the network layer.

`npm run storage:clean` retries queued deletions. `npm run storage:clean -- --orphans` also removes UUID-named files over 24 hours old that have no database reference. Take backups and run orphan maintenance with API and seed writes stopped. Coordinate restores of the database and storage volume.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Startup reports invalid settings | Create `server/.env`, set a strong secret and check the origin and database URI. |
| API port 5000 is in use | Set `PORT=5500` in `server/.env` and `PAGETURN_API_TARGET=http://127.0.0.1:5500` in `client/.env`, then restart both apps. On macOS, AirPlay Receiver may already use port 5000. |
| Database connection fails locally | Check the port, replica-set name, and primary election. |
| MongoDB says transactions require a replica set | Start `mongod` with `--replSet pageturn` and initialize it once. |
| Login or updates fail with a CSRF error | Open the configured origin exactly. If a proxy is in use, check that it preserves `Origin` and `X-PageTurn`. |
| Uploaded PDF or cover fails validation | Check the extension, actual file format and size. Use a valid, unencrypted PDF with at least one page. |
| Uploaded content disappears after deployment | Verify that the API uses the intended persistent upload directory and that both database and files were restored together. |

- [Render and Atlas deployment](docs/RENDER.md)
- [Architecture, workflows and viva notes](docs/PROJECT.md)
- [REST API reference](docs/API.md)
- [Verification record and college demo walkthrough](docs/VERIFICATION.md)
