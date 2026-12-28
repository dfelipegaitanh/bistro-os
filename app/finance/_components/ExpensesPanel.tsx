'use client';

import React, { useState } from 'react';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseRecord,
} from '@/lib/finance/analytics';

interface ExpensesPanelProps {
  expenses: ExpenseRecord[];
  total: number;
  defaultDate: string;
  loading: boolean;
  onChanged: () => void;
}

export function ExpensesPanel({
  expenses,
  total,
  defaultDate,
  loading,
  onChanged,
}: ExpensesPanelProps) {
  const [category, setCategory] = useState<ExpenseCategory>('merma');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(defaultDate);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const numAmount = Number(amount.replace(',', '.'));
    if (!description.trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Ingresa descripción y monto mayor a 0.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/finance/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          description: description.trim(),
          amount: numAmount,
          expense_date: expenseDate,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudo registrar el gasto');
      }
      setDescription('');
      setAmount('');
      onChanged();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error creando gasto');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/finance/expenses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Error eliminando gasto');
      }
      onChanged();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al eliminar');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">Gastos Operativos & Merma</h2>
          <p className="text-xs text-neutral-400">
            Arriendo, nómina, servicios, merma, publicidad e insumos extra del período.
          </p>
        </div>
        <span className="text-sm font-mono font-bold text-rose-300">
          Total período: -${total.toFixed(2)} CAD
        </span>
      </div>

      {/* Add Form */}
      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-[#09090b] p-3.5 rounded-xl border border-white/[0.07]"
      >
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
          className="rounded-lg bg-[#131316] border border-white/[0.1] px-2.5 py-2 text-xs text-white"
        >
          {EXPENSE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {EXPENSE_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descripción (ej. Gas cocina)"
          maxLength={240}
          className="rounded-lg bg-[#131316] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-neutral-500"
        />

        <input
          type="number"
          step="0.01"
          min="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Monto CAD"
          className="rounded-lg bg-[#131316] border border-white/[0.1] px-3 py-2 text-xs font-mono text-white placeholder:text-neutral-500"
        />

        <input
          type="date"
          value={expenseDate}
          onChange={(e) => setExpenseDate(e.target.value)}
          className="rounded-lg bg-[#131316] border border-white/[0.1] px-2.5 py-2 text-xs font-mono text-white"
        />

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold py-2 px-3 disabled:opacity-50 cursor-pointer"
        >
          {submitting ? 'Guardando...' : '+ Registrar Gasto'}
        </button>
      </form>

      {errorMsg && <p className="text-xs font-mono text-rose-300">{errorMsg}</p>}

      {loading && expenses.length === 0 ? (
        <p className="text-xs text-neutral-500 text-center py-4">Cargando gastos...</p>
      ) : expenses.length === 0 ? (
        <p className="text-xs text-neutral-500 text-center py-4">
          No hay gastos registrados en este rango de fechas.
        </p>
      ) : (
        <ul className="space-y-2">
          {expenses.map((exp) => (
            <li
              key={exp.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#09090b] border border-white/[0.06] px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-neutral-300">
                  {EXPENSE_CATEGORY_LABELS[exp.category]}
                </span>
                <span className="text-white truncate">{exp.description}</span>
                <span className="text-[10px] font-mono text-neutral-500">{exp.expense_date}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono text-rose-300 font-semibold">
                  -${exp.amount.toFixed(2)} CAD
                </span>
                <button
                  type="button"
                  disabled={deletingId === exp.id}
                  onClick={() => handleDelete(exp.id)}
                  className="text-[10px] font-mono text-neutral-400 hover:text-rose-300 underline cursor-pointer"
                >
                  {deletingId === exp.id ? '...' : 'Eliminar'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
