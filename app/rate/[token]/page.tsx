'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getRatingEligibilityStatus,
  type RatingOrderItemDTO,
} from '@/lib/ratings/ratings';
import { RatingForm } from './_components/RatingForm';

interface RateApiResponse {
  success: boolean;
  status: string;
  orderNumber: number;
  customerName: string | null;
  alreadyRated: boolean;
  items: RatingOrderItemDTO[];
}

export default function RateOrderPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orderData, setOrderData] = useState<RateApiResponse | null>(null);

  const loadOrder = useCallback(async () => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setNotFound(false);

    try {
      const res = await fetch(`/api/rate/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        setOrderData(null);
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'No pudimos cargar este pedido.');
      }
      setOrderData(data as RateApiResponse);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error cargando encuesta.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const eligibility = notFound
    ? 'NOT_FOUND'
    : orderData
    ? getRatingEligibilityStatus({
        status: orderData.status,
        alreadyRated: orderData.alreadyRated,
      })
    : null;

  return (
    <main className="min-h-screen bg-[#09090b] text-neutral-200 flex flex-col font-sans px-4 py-8">
      <div className="max-w-lg w-full mx-auto space-y-6 flex-1">
        {/* Brand Header */}
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-serif font-bold text-lg">
              B
            </div>
            <div>
              <span className="font-semibold text-white text-sm block leading-none">
                Bistro OS
              </span>
              <span className="text-[10px] font-mono text-amber-400">
                Encuesta de Satisfacción
              </span>
            </div>
          </Link>

          <Link
            href="/kiosk"
            className="text-xs font-mono text-neutral-400 hover:text-white px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08]"
          >
            Ver Menú
          </Link>
        </header>

        {loading ? (
          <div className="rounded-2xl bg-[#131316] border border-white/[0.08] p-10 text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin mx-auto" />
            <p className="text-xs text-neutral-400 font-mono">
              Cargando detalles de tu pedido...
            </p>
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-8 text-center space-y-4">
            <p className="text-3xl">⚠️</p>
            <h1 className="text-lg font-semibold text-white">Error al cargar</h1>
            <p className="text-xs text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={loadOrder}
              className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold text-rose-100 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : eligibility === 'NOT_FOUND' ? (
          <div className="rounded-2xl bg-[#131316] border border-white/[0.08] p-8 text-center space-y-3">
            <p className="text-4xl">🔎</p>
            <h1 className="text-xl font-semibold text-white">
              Enlace no encontrado
            </h1>
            <p className="text-sm text-neutral-400">
              Este enlace de calificación no existe o es inválido. Verifica la URL de tu ticket.
            </p>
            <Link
              href="/kiosk"
              className="inline-flex mt-2 px-5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-semibold"
            >
              Volver al Kiosko
            </Link>
          </div>
        ) : eligibility === 'NOT_DELIVERED' ? (
          <div className="rounded-2xl bg-[#131316] border border-amber-500/25 p-8 text-center space-y-3">
            <p className="text-4xl">👨‍🍳</p>
            <h1 className="text-xl font-semibold text-white">
              Pedido #{orderData?.orderNumber} en camino
            </h1>
            <p className="text-sm text-neutral-300">
              Todavía estamos preparando tu pedido — vuelve cuando te lo entreguen para contarnos qué tal estuvo.
            </p>
            <button
              type="button"
              onClick={loadOrder}
              className="inline-flex mt-2 px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] text-white text-xs font-semibold cursor-pointer"
            >
              Actualizar estado
            </button>
          </div>
        ) : eligibility === 'CANCELLED' ? (
          <div className="rounded-2xl bg-[#131316] border border-rose-500/25 p-8 text-center space-y-3">
            <p className="text-4xl">🚫</p>
            <h1 className="text-xl font-semibold text-white">
              Pedido #{orderData?.orderNumber} cancelado
            </h1>
            <p className="text-sm text-neutral-400">
              Este pedido fue cancelado y no admite calificación.
            </p>
            <Link
              href="/kiosk"
              className="inline-flex mt-2 px-5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-white text-xs font-semibold"
            >
              Hacer un nuevo pedido
            </Link>
          </div>
        ) : eligibility === 'ALREADY_RATED' ? (
          <div className="rounded-2xl bg-emerald-950/25 border border-emerald-500/35 p-8 text-center space-y-3">
            <p className="text-4xl">🙏</p>
            <h1 className="text-xl font-semibold text-white">
              ¡Gracias por tu calificación!
            </h1>
            <p className="text-sm text-neutral-300">
              Tu opinión sobre el pedido #{orderData?.orderNumber} ya quedó registrada. Nos ayuda muchísimo a seguir mejorando.
            </p>
            <Link
              href="/kiosk"
              className="inline-flex mt-2 px-5 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-semibold"
            >
              Volver al menú
            </Link>
          </div>
        ) : orderData ? (
          <RatingForm
            token={token}
            orderNumber={orderData.orderNumber}
            customerName={orderData.customerName}
            items={orderData.items}
            onSubmitted={() =>
              setOrderData((prev) => (prev ? { ...prev, alreadyRated: true } : prev))
            }
          />
        ) : null}
      </div>
    </main>
  );
}
