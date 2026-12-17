import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { householdDebts, personalDebts } from '../lib/debtActions'
import { db } from '../lib/firebase'
import { shiftMonth } from '../lib/months'

const toDebt = (item) => ({ path: item.ref.path, name: item.data().name || '' })

// Los abonos de las deudas con fecha en el mes aparecen como objetivos de categoría "Deudas":
// las personales y las del hogar de las que el usuario es titular (quien paga las cuotas).
// El abono es la única fuente de verdad: marcarlo en cualquiera de los dos lados cambia el mismo dato.
export default function useDebtGoals(uid, monthId, householdId) {
  const [personal, setPersonal] = useState({ key: null, items: [] })
  const [shared, setShared] = useState({ key: null, items: [] })
  const [payments, setPayments] = useState({})

  useEffect(
    () =>
      onSnapshot(
        collection(db, personalDebts(uid)),
        (snap) => setPersonal({ key: uid, items: snap.docs.map(toDebt) }),
        (error) => console.error('No se pudieron leer las deudas', error),
      ),
    [uid],
  )

  const sharedKey = householdId ? `${householdId}/${uid}` : null

  useEffect(() => {
    if (!householdId) return undefined
    return onSnapshot(
      query(collection(db, householdDebts(householdId)), where('ownerId', '==', uid)),
      (snap) => setShared({ key: `${householdId}/${uid}`, items: snap.docs.map(toDebt) }),
      (error) => console.error('No se pudieron leer las deudas del hogar', error),
    )
  }, [uid, householdId])

  const debts = useMemo(
    () => [
      ...(personal.key === uid ? personal.items : []),
      ...(sharedKey && shared.key === sharedKey ? shared.items : []),
    ],
    [personal, shared, uid, sharedKey],
  )

  const paths = debts.map((debt) => debt.path).join('|')

  useEffect(() => {
    const start = `${monthId}-01`
    const end = `${shiftMonth(monthId, 1)}-01`
    const unsubscribes = (paths ? paths.split('|') : []).map((path) =>
      onSnapshot(
        query(collection(db, `${path}/payments`), where('date', '>=', start), where('date', '<', end)),
        (snap) =>
          setPayments((current) => ({
            ...current,
            [`${monthId}/${path}`]: snap.docs.map((item) => ({ id: item.id, ...item.data() })),
          })),
        (error) => console.error('No se pudieron leer los abonos', error),
      ),
    )
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
  }, [monthId, paths])

  const goals = useMemo(
    () =>
      debts
        .flatMap((debt) =>
          (payments[`${monthId}/${debt.path}`] ?? [])
            .filter((payment) => payment.kind !== 'increase')
            .map((payment) => ({
              id: `debt-${debt.path}-${payment.id}`,
              concept: `Abono · ${debt.name || 'Deuda sin nombre'}`,
              amount: Number(payment.amount) || 0,
              category: 'Deudas',
              done: Boolean(payment.paid),
              date: payment.date,
              linked: { paymentPath: `${debt.path}/payments/${payment.id}` },
            })),
        )
        .sort((a, b) => a.date.localeCompare(b.date)),
    [debts, payments, monthId],
  )

  const setDone = useCallback(
    (goal, done) =>
      updateDoc(doc(db, goal.linked.paymentPath), { paid: done }).catch((error) =>
        console.error('No se pudo actualizar el abono', error),
      ),
    [],
  )

  return { goals, setDone }
}
