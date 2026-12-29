// Efface tout ce qu'un compte a écrit dans Firestore. À appeler avant la suppression du compte lui-même :
// les règles exigent un utilisateur connecté.
import { collection, doc, documentId, getDocs, query, where, writeBatch } from 'firebase/firestore'
import { getTodayKey } from '../lib/quizQuestions.js'

const DAY = 24 * 60 * 60 * 1000

export async function deleteUserData(db, user, handle) {
  const uid = user.uid
  const deleteAll = async (refs) => {
    for (let i = 0; i < refs.length; i += 499) {
      const batch = writeBatch(db)
      refs.slice(i, i + 499).forEach((ref) => batch.delete(ref))
      await batch.commit()
    }
  }
  const deleteFound = async (q) => deleteAll((await getDocs(q)).docs.map((d) => d.ref))

  for (const name of ['works', 'watched', 'library', 'migrations']) await deleteFound(collection(db, 'users', uid, name))
  await deleteFound(query(collection(db, 'reviews'), where('userId', '==', uid)))
  // Fiches locales du catalogue (œuvres importées sans correspondance) : publiques, et l'uid est dans leur id
  await deleteFound(query(collection(db, 'catalog'), where(documentId(), '>=', `local-${uid}-`), where(documentId(), '<', `local-${uid}-\uf8ff`)))

  // Scores du quiz : un document par jour joué, sous quiz/{jour}. Sans liste des jours joués, on efface
  // chaque jour depuis la création du compte (± 1 jour : fuseaux horaires) ; effacer un score absent est sans effet.
  const scores = []
  const day = new Date(user.metadata?.creationTime || Date.now())
  day.setDate(day.getDate() - 1)
  for (; day.getTime() <= Date.now() + DAY; day.setDate(day.getDate() + 1)) {
    scores.push(doc(db, 'quiz', getTodayKey(day), 'scores', uid))
  }
  await deleteAll(scores)

  // En dernier, ensemble : le compte reste retrouvable si une étape précédente échoue
  await deleteAll([
    ...(handle ? [doc(db, 'pseudos', handle.toLowerCase())] : []),
    doc(db, 'follows', uid), doc(db, 'quotas', uid), doc(db, 'users', uid),
  ])
}
