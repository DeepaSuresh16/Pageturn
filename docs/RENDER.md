# Free deployment on Render and MongoDB Atlas

The Blueprint uses a Render Free Web Service and stores PDFs and covers in MongoDB Atlas GridFS. Atlas also keeps accounts, catalogue metadata and reading activity. Render serves the React build and API from the same HTTPS address. The free web service sleeps after idle periods, so opening the link after inactivity can take about a minute. Keep the demo within the Render and Atlas free-tier quotas.

## 1. Prepare MongoDB Atlas

Create a free Atlas cluster and a dedicated database user with `readWrite` access to the `pageturn` database. In **Connect → Drivers**, use a URI that includes the database name, such as `mongodb+srv://USER:PASSWORD@HOST/pageturn?retryWrites=true&w=majority`. Percent-encode special characters in the database password.

In Atlas **Network Access**, allow your Mac’s public IP while seeding. For the deployed app, allow the complete outbound CIDR list from the Render service’s **Connect → Outbound** tab. If the first Render deploy reports a database timeout while the allowlist is being configured, add those ranges and manually redeploy.

## 2. Deploy on Render

In Render, choose **New → Blueprint** and select the GitHub repository containing this project. On the review page, the instance should be Free with no persistent disk. Enter the connection string only in the `MONGODB_URI` secret field. The Blueprint generates the JWT secret and uses Render’s assigned HTTPS origin. If using a custom domain later, set `CLIENT_ORIGIN` to that exact HTTPS origin.

## 3. Create the admin and add the sample books

Run the admin and seed commands from the `server/` directory on your Mac because Render Free has no service shell. Set the variables below in that terminal session so your local demo’s environment stays intact. When prompted, use the Atlas URI, then choose a fresh hosted administrator email and password.

```sh
export NODE_ENV=development STORAGE_PROVIDER=gridfs CLIENT_ORIGIN=http://localhost:5173
export JWT_ACCESS_SECRET="$(node -e 'console.log(require("node:crypto").randomBytes(48).toString("hex"))')"
read -rs 'MONGODB_URI?Paste the Atlas URI (hidden): '
export MONGODB_URI
echo
npm ci
npm run admin:create
npm run seed
unset MONGODB_URI STORAGE_PROVIDER JWT_ACCESS_SECRET CLIENT_ORIGIN NODE_ENV
```

The temporary JWT value satisfies the setup scripts’ configuration validation. The hosted service keeps its separate, Render-generated secret. A repeated seed skips existing sample records. Use a fresh cloud database when moving from local files to GridFS.

## 4. Verify the public demo

Open the assigned `onrender.com` URL in a private window. Check `/api/health`, the 12 seeded titles, reader registration, PDF rendering and one admin upload. Share the URL once these work. Professors can browse as guests or register as readers.

| Manual Render setting | Value |
| --- | --- |
| Plan | Free |
| Root directory | Repository root |
| Build | `npm --prefix client ci --include=dev && npm --prefix client run build && npm --prefix server ci --omit=dev` |
| Start | `npm --prefix server start` |
| Health check | `/api/health` |
| Persistent disk | None |
| Environment | `NODE_ENV=production`, `SERVE_CLIENT=true`, `STORAGE_PROVIDER=gridfs` |
| Secrets | Atlas `MONGODB_URI` and generated `JWT_ACCESS_SECRET` |

- [Render Free limitations](https://render.com/docs/free)
- [Render outbound IP addresses](https://render.com/docs/outbound-ip-addresses)
- [MongoDB Atlas connection setup](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
