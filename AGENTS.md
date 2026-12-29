# Local setup for Roam

The goal is a working local atlas and one successful test export. Treat travel data as sensitive.

1. Use a local terminal on the viewer's own computer. If you only have a remote sandbox, guide them through README.md on their machine. Never tunnel or deploy this app. Never ask for a Timeline attachment, Google login, screenshots of real routes or file contents.
2. Check git, node, pnpm and python3 (Windows py -3). Prefer Node 24 LTS, pnpm 12, Python 3.11+. Ask before system changes. If needed, install pnpm with npm install --global pnpm@12. Use a fresh clone in a new directory. Never overwrite another checkout or reuse an existing database.
3. From the checkout run pnpm install --frozen-lockfile and pnpm build. Run node --test map-style.test.js replay.test.js trips.test.js. Fix missing prerequisites without changing lockfiles. Do not run raster downloads.
4. Start python3 server.py --demo in a persistent terminal. Check the printed URL and /health. Expect HTTP 200 and {"ok":true}. If the bind fails, pick an unused PORT and use the new printed URL. Never connect to an unknown process. Only inspect pages in the demo you started. No need to request /events directly.
5. In a recent desktop Chromium browser, verify Trips shows a 1,285 km train journey. Try Make video → 5 seconds → Portrait → 720p Fast → Save video. Check the demo download if possible. Otherwise describe this test and say what remains unverified. Stop only your own demo process.
6. Start python3 server.py in a terminal the user can keep open. Check /health only. Give the user the printed loopback URL and tell them how to stop and restart it. Leave all data selection, import and personal rendering to them. Do not view the app after handoff, inspect private/, capture network bodies or log filenames. For troubleshooting use the synthetic demo.
7. Ask Android or iPhone and quote the matching export steps in README.md. Explain local transfer, Import, date filters, preview and Save video. Mention IST, approximate routes and the privacy review before sharing. Never commit, push, upload or share anything during setup.
