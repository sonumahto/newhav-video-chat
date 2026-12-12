# Aura — deployable random video chat starter

A complete starter app with a responsive landing page, real-time waiting queue, one-to-one WebRTC video/audio, text chat, Next/Leave controls, and a basic report event.

## Requirements
- Node.js 20 or newer
- npm
- HTTPS in production (required for camera/microphone access)

## Run locally
```bash
npm install
npm start
```
Open http://localhost:3000. Open the same URL in two separate browsers/devices to test a match. Allow camera and microphone access on both.

## Deploy to Render
1. Push this folder to a GitHub repository.
2. In Render, choose **New → Web Service** and connect the repository.
3. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
4. Deploy. Render provides HTTPS automatically; open the generated URL on two devices to test.

A `render.yaml` Blueprint is included for convenience. You can also deploy the Dockerfile to any container host that supports WebSockets.

## Deploy with Docker
```bash
docker build -t aura-video-chat .
docker run --rm -p 3000:3000 aura-video-chat
```
Then visit http://localhost:3000.

## Important production requirements — do not skip
This is a functional starter, not a fully audited public consumer service.
- **TURN server:** STUN alone is not enough for many mobile, corporate, and restrictive networks. This build supports Metered TURN through the server-side `METERED_TURN_CREDENTIAL_URL` environment variable. Create a TURN credential in Metered, copy its credential-scoped Get Credential URL, and set that full URL in Render. The browser requests `/api/ice-servers`; the Node server fetches the provider's ICE server list without exposing the API key in client JavaScript. Keep the URL private and rotate the credential if it is exposed.
- **Moderation:** the sample report handler is memory-only and reports disappear on restart. Add authenticated moderator tooling, durable private report storage, rate limits, blocking, abuse response procedures, and safety escalation.
- **Age and consent:** the checkbox is only a self-attestation, not age verification. Add a compliant age-assurance and consent flow appropriate to the jurisdictions where you operate. Do not market this as a verified 18+ service until implemented.
- **Privacy/legal:** publish accurate Terms, Privacy Policy, community rules, retention details, and contact details. Explain WebRTC peer-to-peer networking and the metadata your infrastructure can see.
- **Scale:** the in-memory queue is single-process. Use one server instance for this starter. For multiple instances, use a shared matchmaking store (e.g. Redis), Socket.IO Redis adapter, and appropriate sticky-session/load-balancer configuration.
- **Security:** add origin allowlisting, robust input validation, bot prevention, abuse monitoring, CSP, dependency scanning, and operational alerts before public launch.
- **Availability:** WebRTC media is peer-to-peer where possible; a server-side TURN relay may carry media traffic and incur bandwidth costs.

## Environment
- `PORT` — hosting platform port (defaults to 3000)
- `METERED_TURN_CREDENTIAL_URL` — full Metered Get TURN Credentials URL, including its credential-scoped `apiKey`; set this as a secret environment variable in Render. The app fetches the ICE server list server-side at match time, so the key is not exposed in browser JavaScript.

## Project structure
- `server.js` — Express app, Socket.IO matchmaking/signaling relay, chat and report events
- `public/index.html` — landing page and chat UI
- `public/style.css` — responsive styles
- `public/app.js` — browser WebRTC client and controls
