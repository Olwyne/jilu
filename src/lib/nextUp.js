// The next aired, unwatched episode of a work, in season then episode order.
export function nextAiredUnwatched(work, watched, now = Date.now()) {
  let first = null
  let remaining = 0
  for (const s of work.seasons || []) {
    for (const e of s.episodes || []) {
      if (!(e.air > 0 && e.air <= now)) continue
      if (watched[`${work.id}-${s.n}-${e.n}`]) continue
      remaining++
      if (!first) first = { s, e }
    }
  }
  return first ? { ...first, remaining } : null
}
