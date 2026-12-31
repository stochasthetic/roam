export function TimelineGuide() {
  return (
    <div className="timeline-guide">
      <h3>Get your Timeline file</h3>
      <p>
        In Google Maps, tap your profile picture → Your Timeline. Check a day
        you travelled. Export from the phone that shows the trip.
      </p>
      <details name="device">
        <summary>Android</summary>
        <ol>
          <li>
            Open your phone’s <strong>Settings</strong> → Location → Location
            services → Timeline.
          </li>
          <li>
            Tap <strong>Export Timeline data</strong>. Save the JSON file in
            Downloads.
          </li>
          <li>Return here and choose that file below.</li>
        </ol>
      </details>
      <details name="device">
        <summary>iPhone or iPad</summary>
        <ol>
          <li>
            In <strong>Google Maps</strong>, tap your profile picture → Settings
            → Location &amp; Privacy.
          </li>
          <li>
            Tap <strong>Export Timeline data</strong> → Save to Files. Choose a
            folder on your device and tap Save.
          </li>
          <li>Return here, browse Files and select the saved JSON.</li>
        </ol>
      </details>
      <details name="device">
        <summary>Desktop or laptop</summary>
        <p>
          Google Maps on desktop can’t export current Timeline history. If you
          already have Timeline JSON, choose it below.
        </p>
        <ol>
          <li>Otherwise, export on Android or iPhone using the steps above.</li>
          <li>
            Transfer the JSON privately by USB or AirDrop. Keep your original
            file.
          </li>
          <li>
            Open Roam on your computer, choose <strong>Import</strong> and
            select the JSON. Records do not sync between browsers.
          </li>
        </ol>
      </details>
      <details>
        <summary>How do I make a video?</summary>
        <p>
          Choose a trip in <strong>Trips</strong> or set dates in{" "}
          <strong>Make video</strong>. Start with 5 seconds, Portrait and 720p
          Fast. Preview, reopen Make video and choose{" "}
          <strong>Save video</strong>. Keep the tab open. Check for sensitive
          stops before sharing.
        </p>
        <p>
          No trips? Check for recorded activities in Library. Visits or GPS
          points alone cannot make a replay. Try a recent desktop Chrome or Edge
          if export fails.
        </p>
      </details>
    </div>
  );
}
