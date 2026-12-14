const { parentPort, workerData } = require("worker_threads");

// Each worker filters one partition of the post collection.
// This is useful for CPU-heavy filtering on larger datasets.
const { posts, query, fromDate, toDate, itemType } = workerData || {};
const normalizedQuery = String(query || "").trim().toLowerCase();
const normalizedFrom = String(fromDate || "").trim();
const normalizedTo = String(toDate || "").trim();
const normalizedType = String(itemType || "").trim();

const list = Array.isArray(posts) ? posts : [];

const result = list.filter(post => {
  if (!post) return false;

  const searchable = [
    post.item_name,
    post.description,
    post.location
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const matchesText = !normalizedQuery || searchable.includes(normalizedQuery);
  const matchesFrom = !normalizedFrom || (post.item_date && post.item_date >= normalizedFrom);
  const matchesTo = !normalizedTo || (post.item_date && post.item_date <= normalizedTo);
  const matchesType = !normalizedType || normalizedType === "all" || post.item_type === normalizedType;

  return matchesText && matchesFrom && matchesTo && matchesType;
});

parentPort.postMessage(result);