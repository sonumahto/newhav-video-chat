# NewHav persistent database upgrade

This is a **drop-in backend upgrade** for the existing working GitHub repository. Keep your current `public/index.html` and `public/app.js` unchanged. Replace only root `server.js` and root `package.json` with the included files.

## Configure Supabase
1. Create a Supabase project (free plan if available).
2. In the Supabase dashboard select **Connect** and choose the **Session pooler** connection string (IPv4, port 5432). Use the exact hostname/username from the dashboard. Replace the password placeholder with your database password; percent-encode special URL characters in passwords.
3. In Render -> your NewHav service -> Environment, add `DATABASE_URL` with that connection string. Never put it in GitHub or browser code.
4. Keep your existing `JWT_SECRET` unchanged to avoid invalidating signed-in sessions.
5. Commit the two replacement files to GitHub and deploy the latest commit. The server automatically creates `users` and `reports` tables on startup.
6. Register a NEW test account, then redeploy and confirm it can still log in.

## Important
- Previous accounts in `data/users.json` are **not automatically migrated**. If the old Render service has already restarted or slept, those files may be gone. Users should register again.
- The app will refuse to start until `DATABASE_URL` is set and the database is reachable. Set it on Render before deploying the replacement code.
- This keeps WebRTC, matching, and chat in memory; only user accounts and reports are persisted. A single Render instance is still assumed.
- Supabase free projects can pause due to inactivity; verify current plan limits.
- For public launch, implement stronger authentication, moderation, age checks, data retention, privacy policies, backups, and TURN servers.
