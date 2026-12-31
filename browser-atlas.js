export function localAtlas(action, file) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./browser-worker.js", import.meta.url), {
      type: "module",
    });
    const fail = () => {
      worker.terminate();
      reject(new Error("Browser import or storage failed"));
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.failed) reject(new Error("Browser storage or file unavailable"));
      else resolve(data.result);
    };
    worker.postMessage({ action, file });
  });
}
export async function fictionalRows() {
  const [{ records }, { default: demo }] = await Promise.all([
    import("./timeline.js"),
    import("./examples/demo.json"),
  ]);
  return [...records(demo).values()];
}
