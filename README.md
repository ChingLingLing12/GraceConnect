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

## Admin roster management

In either ministry, open **Dashboard → Manage roster**. Choose **Remove child** in any view, or open **Household** and choose **Remove family**. Review the names before confirming. Select **Done** to return to attendance.

- Removing a child unlinks them from all active households. Empty families remain accessible in Manage roster.
- Removing a family archives the family and its children, except for children linked to another active family.
- Sign out anyone leaving the roster first. Past attendance stays in Statistics. The database retains archived records, and the dashboard has no restore action.

Deploy the API and frontend together. Rebuild the backend before running `npm start` because it loads compiled files from `dist`. The existing Docker build compiles both projects. Removals use transactions and require a MongoDB replica set such as Atlas. Existing records need no migration.

### Integration tests

From `grace-connect-backend`, run `npm test` with a local MongoDB replica set. The default address is `mongodb://127.0.0.1:27017`. Set `TEST_MONGO_URI` for a different local port. The tests create and drop their own randomly named database and ignore `MONGO_URI`.
