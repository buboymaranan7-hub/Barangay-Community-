const { Worker } = require("worker_threads");
const os = require("os");
const path = require("path");

function filterChunk(posts, filters = {}) {
  const q = String(filters.query || "").trim().toLowerCase();
  const fromDate = String(filters.fromDate || "").trim();
  const toDate = String(filters.toDate || "").trim();
  const itemType = String(filters.itemType || "").trim();

  return posts.filter(post => {
    if (!post) return false;
    const text = [post.item_name, post.description, post.location]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const matchesQuery = !q || text.includes(q);
    const matchesFrom = !fromDate || (post.item_date && post.item_date >= fromDate);
    const matchesTo = !toDate || (post.item_date && post.item_date <= toDate);
    const matchesType = !itemType || itemType === "all" || post.item_type === itemType;

    return matchesQuery && matchesFrom && matchesTo && matchesType;
  });
}

// Split an array into partitions and process them in separate worker threads.
// For small collections, single-thread filtering avoids worker thread startup overhead.
function parallelFilter(posts, filters = {}) {
  if (!Array.isArray(posts) || posts.length === 0) {
    return Promise.resolve([]);
  }

  if (posts.length < 500) {
    return Promise.resolve(filterChunk(posts, filters));
  }

  const cpuCount = Math.max(1, Math.min(os.cpus().length, 4));
  const workerCount = Math.min(cpuCount, posts.length);
  const chunkSize = Math.ceil(posts.length / workerCount);
  const chunks = [];

  for (let i = 0; i < posts.length; i += chunkSize) {
    chunks.push(posts.slice(i, i + chunkSize));
  }

  return Promise.all(
    chunks.map(chunk => new Promise((resolve, reject) => {
      let settled = false;
      const worker = new Worker(path.join(__dirname, "workers", "filterWorker.js"), {
        workerData: { posts: chunk, ...filters }
      });

      worker.once("message", result => {
        if (!settled) {
          settled = true;
          resolve(Array.isArray(result) ? result : []);
        }
      });

      worker.once("error", err => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      worker.once("exit", code => {
        if (!settled && code !== 0) {
          settled = true;
          reject(new Error(`Filter worker stopped with exit code ${code}`));
        }
      });
    }))
  ).then(groups => groups.flat());
}

module.exports = { parallelFilter, filterChunk };