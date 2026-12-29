// Revisionnages : { '1-3': [dates] } pour un épisode, { w: [dates] } pour une œuvre sans épisodes.
// La première date n'y est pas : elle reste dans la progression ou dans finishedAt.
import { RUNTIME } from './domain.js'

// Nombre de passages, le premier compris ; pour plusieurs épisodes, celui du moins revu
export const timesSeen = (rewatch, keys) => 1 + Math.min(...keys.map((k) => rewatch?.[k]?.length || 0))

// Même barème que le temps de visionnage de Statistiques et du profil
export function rewatchMinutes(work, rewatch) {
  let minutes = 0
  for (const [key, dates] of Object.entries(rewatch || {})) {
    if (key !== 'w') minutes += dates.length * (RUNTIME[work.category] || 42)
    else if (work.category === 'films' && work.status === 'termine') minutes += dates.length * RUNTIME.films
  }
  return minutes
}
