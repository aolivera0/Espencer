import { useCallback, useState } from 'react'
import DebtCard from '../components/DebtCard'
import { IconCard, IconCheck, IconClock, IconPlus, IconUsers, IconWallet } from '../components/Icons'
import StatCard from '../components/StatCard'
import { useAuth } from '../context/auth'
import { useConfirm } from '../context/confirm'
import { formatMoney, formatPercent } from '../data/mock'
import useCollection from '../hooks/useCollection'
import { householdDebts, moveDebt, personalDebts } from '../lib/debtActions'

const debtFields = (debt) => ({ name: debt.name || '', total: Number(debt.total) || 0, order: debt.order ?? Date.now() })

function DebtGroup({ title, hint, path, uid, members, newDebt, onMove, onStats }) {
  const debts = useCollection(path)
  const [justAdded, setJustAdded] = useState(null)

  const addDebt = async () => {
    const created = await debts.add({ name: '', total: 0, ...newDebt })
    if (created) setJustAdded(created.id)
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-white">{title}</h2>
          <p className="mt-0.5 text-[12px] text-slate-500">{hint}</p>
        </div>
        <button
          type="button"
          onClick={addDebt}
          className="inline-flex items-center gap-2 self-start rounded-xl bg-emerald-400 px-3.5 py-2.5 text-[13px] font-semibold text-[#06120d] transition hover:bg-emerald-300 sm:self-auto"
        >
          <IconPlus />
          Agregar deuda
        </button>
      </div>

      {!debts.ready ? (
        <div className="grid h-32 place-items-center" role="status" aria-label="Cargando">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-emerald-400" />
        </div>
      ) : debts.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/[0.08] px-4 py-6 text-center text-[13px] text-slate-500">
          Aún no hay deudas aquí. Agrega una con su valor total y registra los abonos para ver su tabla de
          amortización.
        </p>
      ) : (
        <div className="space-y-4">
          {debts.items.map((debt) => (
            <DebtCard
              key={debt.id}
              uid={uid}
              debtPath={`${path}/${debt.id}`}
              debt={debt}
              members={members}
              // Una deuda del hogar solo la puede volver personal quien paga sus cuotas.
              onMove={onMove && (!members || debt.ownerId === uid) ? () => onMove(debt) : undefined}
              defaultOpen={debts.items.length <= 3 || debt.id === justAdded}
              scrollOnMount={debt.id === justAdded}
              onChange={(patch) => debts.update(debt.id, patch)}
              onStats={onStats}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default function Deudas({ household, onNavigate }) {
  const { user } = useAuth()
  const confirm = useConfirm()
  const [stats, setStats] = useState({})
  const uid = user.uid
  const hid = household.householdId && !household.removed ? household.householdId : null
  const members = hid ? household.members : null

  const reportStats = useCallback((id, value) => {
    setStats((current) => {
      const previous = current[id]
      if (!value) {
        if (!previous) return current
        const next = { ...current }
        delete next[id]
        return next
      }
      if (
        previous &&
        previous.total === value.total &&
        previous.paid === value.paid &&
        previous.remaining === value.remaining
      ) {
        return current
      }
      return { ...current, [id]: value }
    })
  }, [])

  const share = async (debt) => {
    const accepted = await confirm({
      title: `¿Compartir ${debt.name || 'esta deuda'}?`,
      message: `Todos los miembros de ${household.household?.name || 'tu hogar'} podrán verla y editar sus abonos. Seguirás apareciendo como quien paga las cuotas.`,
      confirmLabel: 'Compartir',
    })
    if (!accepted) return
    moveDebt(`${personalDebts(uid)}/${debt.id}`, householdDebts(hid), {
      ...debtFields(debt),
      ownerId: uid,
      createdBy: uid,
    }).catch((error) => console.error('No se pudo compartir la deuda', error))
  }

  const makePersonal = async (debt) => {
    const accepted = await confirm({
      title: `¿Pasar ${debt.name || 'esta deuda'} a tus deudas personales?`,
      message: 'Los demás miembros del hogar dejarán de verla. Sus abonos se conservan.',
      confirmLabel: 'Pasar a personales',
    })
    if (!accepted) return
    moveDebt(`${householdDebts(hid)}/${debt.id}`, personalDebts(uid), debtFields(debt)).catch((error) =>
      console.error('No se pudo mover la deuda', error),
    )
  }

  const values = Object.values(stats)
  const total = values.reduce((sum, item) => sum + item.total, 0)
  const paid = values.reduce((sum, item) => sum + item.paid, 0)
  const remaining = values.reduce((sum, item) => sum + item.remaining, 0)
  const active = values.filter((item) => item.remaining > 0).length
  const pct = (value) => (total > 0 ? (value / total) * 100 : 0)

  return (
    <div className="space-y-6">
      <header>
        <p className="text-[13px] font-medium text-emerald-400/90">Deudas</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
          Cuánto te falta por pagar
        </h1>
        <p className="mt-1 text-[13px] text-slate-500">
          Registra cada abono y mira cómo baja el saldo de tus deudas.
        </p>
      </header>

      {values.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          <StatCard
            label="Deuda total"
            value={formatMoney(total)}
            hint={`${values.length} ${values.length === 1 ? 'deuda' : 'deudas'}`}
            icon={IconCard}
            tone="rose"
            delay={0}
          />
          <StatCard
            label="Abonado"
            value={formatMoney(paid)}
            hint="Abonos marcados como pagados"
            percent={pct(paid)}
            percentLabel={formatPercent(pct(paid))}
            icon={IconCheck}
            tone="emerald"
            delay={60}
          />
          <StatCard
            label="Restante"
            value={formatMoney(remaining)}
            hint="Lo que aún se debe"
            percent={pct(remaining)}
            percentLabel={formatPercent(pct(remaining))}
            icon={IconWallet}
            tone="amber"
            delay={120}
          />
          <StatCard
            label="Deudas con saldo"
            value={String(active)}
            hint={active === 0 ? 'Todo al día' : 'Aún tienen pagos pendientes'}
            icon={IconClock}
            tone="violet"
            delay={180}
          />
        </section>
      )}

      {hid && (
        <DebtGroup
          key={hid}
          title={`Compartidas con ${household.household?.name || 'tu hogar'}`}
          hint="Todos los miembros del hogar las ven y editan en tiempo real."
          path={householdDebts(hid)}
          uid={uid}
          members={members}
          newDebt={{ ownerId: uid, createdBy: uid }}
          onMove={makePersonal}
          onStats={reportStats}
        />
      )}

      <DebtGroup
        title={hid ? 'Personales' : 'Tus deudas'}
        hint={hid ? 'Solo tú las ves.' : 'Registra cada deuda y su tabla de amortización.'}
        path={personalDebts(uid)}
        uid={uid}
        onMove={hid ? share : undefined}
        onStats={reportStats}
      />

      {!hid && !household.loading && (
        <section className="flex flex-col gap-3 rounded-2xl border border-white/[0.06] bg-[#0f1117] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-slate-300">
              <IconUsers />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-white">¿Pagan deudas en familia?</p>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Crea un hogar o únete a uno en Gastos diarios para compartir deudas con tu familia.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('diarios')}
            className="h-10 shrink-0 self-start rounded-xl border border-white/[0.1] px-4 text-[13px] font-medium text-slate-200 transition hover:border-white/[0.2] hover:text-white sm:self-auto"
          >
            Ir a Gastos diarios
          </button>
        </section>
      )}
    </div>
  )
}
