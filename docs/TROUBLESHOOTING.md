# Troubleshooting

| Problem | Try |
|---|---|
| `Port 3000 is in use` | Stop the other program. On a Mac: `lsof -i :3000` |
| Demo stops while downloading MongoDB | A proxy or firewall may block `fastdl.mongodb.org`. Install MongoDB and use `npm run dev` |
| `sharp` or `argon2` fails to load | `node_modules` came from another system. Delete it and run `npm install` |
| Signed out at every reload | The session cookie needs the web address you built for. Use `http://localhost:3000`, not an IP address |
| No live updates | `NEXT_PUBLIC_SOCKET_URL` must reach the API, and `CORS_ORIGINS` must list the web address |
| Map has pins but no streets | Map tiles are blocked. Check your network, or set `NEXT_PUBLIC_TILE_URL` |
| Everything is "Other" in demo mode | The mock provider reads your words, not the photo. Describe the problem |
| "Use my location" fails | Browsers allow it only on HTTPS or localhost |
| "Too many requests" at login | Wait 15 minutes, or restart the API when running without Redis |
| Analysis never finishes | With `WORKER_MODE=api` a worker must be running |
| iPhone cannot reach the API | A real phone cannot use `localhost`. Put your Mac's name in `Config/Debug.xcconfig` |
