import { parseFile } from "./timeline.js";

// One transaction per file. Failed imports leave the previous atlas intact.
async function run({ action, file }) {
  const incoming = action === "import" ? await parseFile(file) : null;
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("roam-local", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("events");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        "events",
        action === "load" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("events");
      const counts = { added: 0, updated: 0 };
      tx.onabort = () => reject(tx.error);
      if (action === "load") {
        const rows = store.getAll();
        tx.oncomplete = () => resolve(rows.result);
        return;
      }
      tx.oncomplete = () => resolve(counts);
      if (action === "clear") {
        store.clear();
        return;
      }
      for (const [key, row] of incoming) {
        const req = store.get(key);
        req.onsuccess = () => {
          if (req.result && JSON.stringify(req.result) === JSON.stringify(row))
            return;
          counts[req.result ? "updated" : "added"]++;
          store.put(row, key);
        };
      }
    });
  } finally {
    db.close();
  }
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ result: await run(data) });
  } catch {
    self.postMessage({ failed: true });
  }
};
