# Roam

Turn Google Maps Timeline into an interactive travel journal and a short animated map video on your computer. Explore a year, pick a round trip or choose your own dates. No map API key or Roam account required.

[Open Roam](https://roam.stochasthetic.com/) · [Try the sample trip](https://roam.stochasthetic.com/#demo) · [Product guide](https://stochasthetic.com/roam/) · [Browser storage and limits](#browser-edition)

![An invented train journey from Paris through Brussels, Amsterdam and Cologne](docs/demo.jpg)

**Keep your Timeline private.** Use the browser edition for local processing or download the code and keep exports outside the checkout. Never attach them to an AI chat, GitHub issue or online demo. You can try everything with the fictional trip above before importing your own history.

## Copy this into Claude Code, Codex or another local coding assistant

Use an assistant that can run commands on your computer. A chat-only assistant can walk you through the same steps.

```text
Set up https://github.com/stochasthetic/roam locally for me. Read README.md and AGENTS.md first. Check my OS and existing tools, install missing prerequisites with my permission, clone into a fresh folder, install locked dependencies, build and verify the demo. Show me the working local URL and how to export a portrait video. Then start the normal app with an empty database and guide me through exporting Google Maps Timeline for my phone and selecting it myself in Import. Never read, upload, copy or print my own data, inspect the app after personal import, or expose the server to a network. Leave me the exact restart and stop commands. If you cannot use my terminal, give me one step at a time.
```

## Manual setup

Use a desktop with [Node.js 24 LTS](https://nodejs.org/), [pnpm](https://pnpm.io/installation) 12, [Python](https://www.python.org/downloads/) 3.11 or newer and a recent desktop Chrome, Brave or Edge with WebCodecs. Install Node and Python first. If pnpm is missing, run `npm install --global pnpm@12`. No Python packages are required.

1. In Terminal or PowerShell, run the following. Without Git, choose **Code → Download ZIP**, extract the archive and open a terminal in the folder containing package.json. Skip the first two commands in that case.

   ```sh
   git clone https://github.com/stochasthetic/roam.git
   cd roam
   pnpm install --frozen-lockfile
   pnpm build
   python3 server.py --demo
   ```

   On Windows replace `python3` with `py -3` throughout. If PowerShell blocks pnpm, use `pnpm.cmd`. Installation needs internet. The built app uses local maps.
2. Open [the read-only demo](http://127.0.0.1:8753/) on that computer. Press **Play** or open **Trips**. Expect one fictional train trip covering 1,285 km. Try the video steps below. The demo uses a temporary database and refuses imports.
3. Stop the demo with **Ctrl+C**. Run `python3 server.py` and open [your own atlas](http://127.0.0.1:8752/). Keep the terminal open. A new copy starts empty.
4. To stop, press **Ctrl+C**. To return, open a terminal in the same folder and run `python3 server.py` again. On macOS you can also double-click **Open Roam.command** after building. Rebuild after changing the frontend.

## Get your Google Maps Timeline

In Google Maps, tap your profile picture → **Your Timeline** and check a day you remember. Use the device that actually contains your trips. Enabling Timeline today cannot recreate missing journeys.

- **[Android](https://support.google.com/maps/answer/6258979?hl=en&co=GENIE.Platform%3DAndroid)** · Open the phone’s **Settings → Location → Location services → Timeline → Export Timeline data → Continue**. Pick a local folder and tap **Save**. Wait for “Export complete”.
- **[iPhone or iPad](https://support.google.com/maps/answer/6258979?hl=en&co=GENIE.Platform%3DiOS)** · Open **Google Maps → profile picture → Settings → Location & Privacy → Export Timeline data → Save to Files**. Pick a local folder and tap **Save**. Look for `location-history.json`. Apple export formats vary. Some files may yield only partial results.

**Desktop or laptop** · [Google Maps on a computer](https://support.google.com/maps/answer/6258979?hl=en&co=GENIE.Platform%3DDesktop) cannot export current Timeline history. If you already have supported JSON, skip the phone steps. Otherwise use your phone to export it.

**Browser edition** · On the same phone, open [Roam](https://roam.stochasthetic.com/), choose Import and select the saved JSON. For a larger screen, transfer the file privately by USB or AirDrop and import it on your computer. Browser records do not sync. Choose Trips → a trip → Make video → Preview, then reopen Make video → Save video.

**Self-hosted edition** · Transfer the JSON privately to your computer using a cable or AirDrop, for example. Keep the original safe. In the normal app choose **Import JSON** on the empty screen, the upload icon, or **More → Import**. Choose the JSON and wait for the added/updated count. The browser sends the file to the Python server on this computer.

The main input is Android Timeline JSON with `semanticSegments`. Lists of visits and activities and older `timelineObjects` have partial support. Encrypted backups and raw signals alone won't produce a replay. Optional [Takeout](https://takeout.google.com/) ZIPs can add supported photo locations, reviews, labels and saved places to Library. These entries alone cannot create a journey.

## Explore and make a video

1. In **Atlas**, press Play, drag the timeline or change speed. Drag the map to pan, zoom with +/− and use Fit map to reset. **Library** searches city, place, mode or YYYY-MM-DD. A single visit has no route.
2. In **Trips**, open a card to see places, time and transport shares. Choose **Replay trip** or use the video action. Expand the summary to adjust the distance and time thresholds. If a trip is missing, set dates directly in **Make video**.
3. Select **Make video → Period** and choose a year or trip, or set **From** and **Through**. Filter by travel mode and minimum leg distance. Start with **All modes** and **0 km**.
4. Choose **5–59 seconds**, **Portrait 9:16** for Reels or Shorts, **Landscape 16:9** or **Square 1:1**. Try **720p Fast** first, then **1080p HD**. Set Atlas, Terrain or Satellite, Arrow or Line, camera, dark mode and place names. Choose **Overview arcs** for a schematic route or **GPS samples** for recorded points. Dashed links indicate missing samples.
5. Tap **Preview**, then reopen **Make video → Save video**. Leave the tab active until the download finishes. Preview speed and manual zoom do not change the export. The camera fits the selected route. The silent download is H.264 MP4 where supported, otherwise WebM. Check Downloads.
6. Watch the whole file before sharing. Dates, repeated stops and route shapes can identify home or work even with place names off. Choose a narrower period or avoid publishing sensitive routes.

## Limits and troubleshooting

- **Empty map or disabled Save video** — Reset filters, select a period containing movement and check Library for activities. Visits or GPS paths alone are insufficient. An unchanged reimport can show zero additions. Test the demo to distinguish a file issue from an installation issue.
- **No inferred trips** — Detection estimates a frequent base within a 50-day window on either side. Defaults look for a return after at least six hours away, a stop of 30 minutes and travel beyond 45 km. Missing returns or long stays can fool it. Place names are approximate. Distances and transport shares use recorded meters. Dates use India Standard Time (UTC+05:30).
- **Export fails** — Use a current Chromium browser on the printed loopback URL. Try five seconds at 720p. Close other tabs. WebCodecs support depends on the device and browser.
- **Server won't open** — Use the printed address exactly. Stop an older instance first. On macOS/Linux use `PORT=8760 python3 server.py` for another port. On Windows PowerShell run `$env:PORT=8760` before starting. A static file server or Vite alone cannot serve imports.
- **Storage** — Imported records persist in `private/roam.sqlite`, outside the served folders, without separate encryption. Local programs can access the server. Keep it on loopback. Use one folder per account. Matching start times can update activities. Reimporting does not remove deleted or shifted entries. To start fresh, stop the server and move the entire private folder to a secure backup elsewhere. Also manage original exports and downloaded videos separately.
- **Command-line import** — From the checkout run `python3 server.py "/absolute/path/to/Timeline.json"` locally, then start the server or reload. Only use trusted files. Never put personal data in public/, dist/ or maps/.

## Maps and credits

Bundled overview maps work without external tiles. For more detail the MapLibre renderer recognizes optional Protomaps-compatible `maps/world-z6.pmtiles` or `maps/india.pmtiles` with local glyphs in `maps/fonts/{fontstack}/{range}.pbf`. With vector maps enabled, matching `satellite.pmtiles` and `terrain.pmtiles` are optional, otherwise those layers fall back to Atlas. Archives and glyphs are not included. See [raster utility](scripts/bake_rasters.py) for optional preparation. Check provider terms and download sizes before fetching tiles.

- City names, positions and population adapted from [GeoNames cities15000](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Film labels may differ.
- [Natural Earth](https://www.naturalearthdata.com/) populated places, India point-of-view boundaries, state lines and shaded relief. Northern India uses a simplified [Survey of India outline](https://surveyofindia.gov.in/pages/outline-maps-of-india). The bundled satellite overview uses NASA Blue Marble via [GIBS](https://www.earthdata.nasa.gov/platforms/gibs).
- Optional layers use [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [Protomaps](https://protomaps.com/), [EOX Sentinel-2 cloudless](https://s2maps.eu/) and [Terrarium elevation](https://registry.opendata.aws/terrain-tiles/). Retain applicable credits when sharing.

Roam is an independent project. Google Maps and Timeline belong to Google.

## License

The original Roam code is available under the [MIT License](LICENSE). Third-party data, imagery, fonts and dependencies retain their own licenses and attribution requirements. See Maps and credits above.

## Browser edition

Run `pnpm build:web` for a standalone static build. Serve only `dist/` on a dedicated HTTPS origin. The Pages redirect and discovery links are specific to Stochasthetic. The private Python build remains available with `pnpm build`.

The browser edition reads JSON or selected JSON entries in Takeout ZIPs in a worker and stores records in IndexedDB. Files and extracted JSON are limited to 128 MiB each, and available memory may impose a lower limit. Use trusted exports. Keep the original safe. Clearing site data can lose the atlas. More → Clear local atlas deletes the imported records in this browser. Demo mode uses a separate fictional trip. No server sync or optional map archives are included. Review downloaded videos for sensitive places before sharing.

### Satellite imagery in the browser edition

Satellite uses NASA Blue Marble Shaded Relief with Bathymetry via [NASA GIBS](https://www.earthdata.nasa.gov/platforms/gibs). The first use with a trip requests the same additional 24 MiB pack for everyone. Roam crops it on your device for both playback and video. The world mosaic is 16,384 pixels wide. South Asia has an additional 8,192-pixel mosaic covering a smaller area. The service worker caches these files when space permits.

For a smaller trip, **Make video → Map style → Satellite → Load NASA region** optionally requests a broad, rounded map square from NASA GIBS. NASA sees your IP address and the requested region. No file, dates, exact stops or route geometry are sent. This selection is not saved. Use the offline pack to avoid regional requests. For city-scale journeys, try Atlas or Fixed overview. Blue Marble does not resolve individual buildings.
