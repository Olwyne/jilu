// Suppression de compte contre l'émulateur et les vraies règles : tout ce qui est au compte part, rien d'autre.
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, it, expect } from 'vitest'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { deleteUserData } from '../../src/data/deleteUserData.js'
import { getTodayKey } from '../../src/lib/quizQuestions.js'

let env
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-jilu', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
  await env.clearFirestore()
})
afterAll(() => env.cleanup())

it('efface toutes les données du compte, et seulement les siennes', async () => {
  const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const of = (uid) => [
    `users/${uid}`, `users/${uid}/works/w`, `users/${uid}/watched/w`, `users/${uid}/library/w`, `users/${uid}/migrations/v2`,
    `reviews/${uid}-r`, `catalog/local-${uid}-ete`, `pseudos/${uid}`, `follows/${uid}`, `quotas/${uid}`,
    `quiz/${getTodayKey()}/scores/${uid}`, `quiz/${getTodayKey(lastWeek)}/scores/${uid}`,
  ]
  const kept = [...of('bob'), 'catalog/tmdb-tv-1']
  const left = (paths) => env.withSecurityRulesDisabled(async (c) => {
    const snaps = await Promise.all(paths.map((p) => getDoc(doc(c.firestore(), p))))
    left.found = paths.filter((_, i) => snaps[i].exists())
  }).then(() => left.found)
  await env.withSecurityRulesDisabled(async (c) => {
    for (const uid of ['alice', 'bob']) for (const p of of(uid)) await setDoc(doc(c.firestore(), p), { uid, userId: uid })
    await setDoc(doc(c.firestore(), 'catalog/tmdb-tv-1'), { title: 'Partagée' })
  })

  await deleteUserData(env.authenticatedContext('alice').firestore(), { uid: 'alice', metadata: { creationTime: lastWeek.toUTCString() } }, 'Alice')

  expect(await left(of('alice'))).toEqual([])
  expect(await left(kept)).toEqual(kept)
})
