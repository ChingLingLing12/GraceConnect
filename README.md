backend: ts-node app.ts
MAC: rm -rf node_modules
    npm install
    npx ts-node app.ts
    
frontend: npm run dev

npm install react-chartjs-2 chart.js

DOCKER: (in this directory run)
docker compose up -d --build

to close run:
docker compose down

## Updating the reverse proxy

Compose mounts `nginx/default.conf` into the proxy. After pulling configuration changes, test and reload the running proxy from the project directory.

```sh
docker compose exec -T nginx nginx -t && docker compose exec -T nginx nginx -s reload
```

Nginx 1.27.3 or newer uses Docker DNS to refresh the frontend and backend service addresses after container replacements. If a 502 persists, check `docker compose ps -a` and `docker compose logs --tail=30 nginx frontend backend` on the server.

## Admin roster management

In either ministry, open **Dashboard → Manage roster**. Use the orange pencil to edit a child in any view or a family's guardian details in **Household**. Choose **Save** to apply changes or **Cancel** to discard them. The red trash icon opens a confirmation before removal. Select **Done** to return to attendance.

- In **Household**, use the green plus to register a new child in the selected family. New children start signed out. Each child can belong to only one active household.
- Removing a child unlinks them from all active households. Empty families remain accessible in Manage roster.
- Removing a family archives the family and its children. For older records already linked to multiple families, the child stays with the remaining family.
- Sign out anyone leaving the roster first. Past attendance stays in Statistics. The database retains archived records, and the dashboard has no restore action.

Deploy the API and frontend together. Rebuild the backend before running `npm start` because it loads compiled files from `dist`. The existing Docker build compiles both projects. Registration, adding children and removals use transactions and require a MongoDB replica set such as Atlas. Existing records need no migration.

### Integration tests

From `grace-connect-backend`, run `npm test` with a local MongoDB replica set. The default address is `mongodb://127.0.0.1:27017`. Set `TEST_MONGO_URI` for a different local port. The tests create and drop their own randomly named database and ignore `MONGO_URI`.
