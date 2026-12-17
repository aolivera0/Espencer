import { collection, doc, getDocs, writeBatch } from 'firebase/firestore'
import { db } from './firebase'

// Las deudas viven en el usuario (personales) o en el hogar (compartidas con sus miembros).
export const personalDebts = (uid) => `users/${uid}/debts`
export const householdDebts = (householdId) => `households/${householdId}/debts`

// Borra la deuda junto con todos sus abonos (Firestore no borra subcolecciones solo).
export async function deleteDebt(debtPath) {
  const payments = await getDocs(collection(db, `${debtPath}/payments`))
  const batch = writeBatch(db)
  payments.docs.forEach((payment) => batch.delete(payment.ref))
  batch.delete(doc(db, debtPath))
  await batch.commit()
}

// Mueve la deuda y sus abonos a otra colección (personal <-> hogar) en una sola escritura.
export async function moveDebt(debtPath, targetCollection, data) {
  const payments = await getDocs(collection(db, `${debtPath}/payments`))
  const target = doc(collection(db, targetCollection))
  const batch = writeBatch(db)
  batch.set(target, data)
  payments.docs.forEach((payment) => {
    batch.set(doc(db, `${target.path}/payments/${payment.id}`), payment.data())
    batch.delete(payment.ref)
  })
  batch.delete(doc(db, debtPath))
  await batch.commit()
}
