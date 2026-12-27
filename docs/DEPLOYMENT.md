# Deployment

Nothing has been deployed. These services can cost money, so check current prices first.

1. **MongoDB Atlas.** Create a cluster and a database user. Allow only your API's addresses. To use Atlas Vector Search for the assistant, create the index in `infrastructure/deployment/atlas-vector-index.json` on `knowledgebasedocuments` and set `VECTOR_SEARCH=atlas`.
2. **Redis.** Use a provider that supports BullMQ, with eviction set to `noeviction`.
3. **S3 or compatible storage.** Keep the bucket private. The key needs only get, put and delete on `photos/*`.
4. **API and worker (Render or any container host).** Copy `infrastructure/deployment/render.yaml` to the repository root. Set `NODE_ENV=production`, two different 32+ character secrets, `CORS_ORIGINS` (your web address) and `TRUST_PROXY`. Run the API with `WORKER_MODE=api` and one or more workers with `node dist/worker.js`.
5. **First data.** Run once: `node dist/seed-cli.js --reference`, then `node dist/create-admin.js` with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Do not load demo accounts on a public site.
6. **Web (Vercel).** Set the root directory to `apps/web`. Set `API_ORIGIN`, `NEXT_PUBLIC_SOCKET_URL` (both your API address) and `IMAGE_ORIGIN` (your bucket address). They are fixed at build time, so redeploy after changing them. Choose a map tile provider for real traffic: the public OpenStreetMap server is not meant for it.
7. **Check it.** `API_URL=https://your-api node tests/smoke.mjs` needs demo accounts, so run it on a staging copy.

`/health` says the process is alive. `/ready` also checks MongoDB and Redis.

## iPhone, TestFlight

1. In Xcode choose your team and a unique bundle identifier.
2. Set your HTTPS API address in `apps/ios/Config/Release.xcconfig`.
3. For push, add the Push Notifications capability and set the `APNS_*` variables on the API, with `APNS_SANDBOX=false` for TestFlight.
4. Review `PrivacyInfo.xcprivacy` against what you really collect.
5. Product, Archive, then Distribute App.
