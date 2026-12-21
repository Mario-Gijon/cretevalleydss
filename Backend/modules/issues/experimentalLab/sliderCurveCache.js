// Process-local, read-only cache for bounded slider curves. A snapshot hash
// identifies the official attempt and model inputs. In-flight work is shared.
export function createSliderCurveCache({ maxEntries = 16, maxBytes = 8 * 1024 * 1024,
  ttl = 15 * 60_000, maxPending = 4, now = Date.now, busy } = {}) {
  const entries = new Map(), pending = new Map();
  let bytes = 0;
  const remove = (key) => { const old = entries.get(key); if (old) { bytes -= old.bytes; entries.delete(key); } };
  return async (key, load) => {
    const time = now();
    for (const [k, item] of entries) if (item.expires <= time) remove(k);
    const hit = entries.get(key);
    if (hit) { entries.delete(key); entries.set(key, hit); return hit.value; }
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= maxPending) throw busy?.() ?? new Error("Slider curve cache is busy.");
    const work = Promise.resolve().then(load).then((value) => {
      const size = Buffer.byteLength(JSON.stringify(value));
      if (size <= maxBytes) {
        while (entries.size && (entries.size >= maxEntries || bytes + size > maxBytes)) remove(entries.keys().next().value);
        entries.set(key, { value, bytes: size, expires: now() + ttl }); bytes += size;
      }
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}
