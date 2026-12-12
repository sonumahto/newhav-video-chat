# NewHav random 1v1 video chat

Independent prototype with login, random matching, WebRTC video/audio, text messaging, Next, Stop, mute, camera, and report controls.

## Local Windows CMD
1. Run `npm install` inside this folder.
2. Run `set JWT_SECRET=replace-with-your-own-long-random-secret-32chars`.
3. Run `npm start` and open http://localhost:3000.

## Render free hosting
1. Upload the contents of this project folder to the root of a GitHub repository.
2. In Render, create a Web Service from that repository (or use the included render.yaml blueprint).
3. Choose Free, build command `npm install`, start command `npm start`. Set a strong JWT_SECRET environment variable (render.yaml generates one).
4. Test the resulting HTTPS URL with two accounts on separate browsers/devices.

## Important limitations
This is a test prototype, not a public-production-ready chat service. Render Free has an ephemeral filesystem, so local JSON accounts and reports can disappear after restart, redeploy, or sleep. Use disposable test accounts only. Add a persistent database, abuse controls, moderation, age safeguards, TURN credentials, and security/privacy review before public launch. STUN alone may fail on restrictive networks. NewHav trademark and domain availability have NOT been legally cleared.
