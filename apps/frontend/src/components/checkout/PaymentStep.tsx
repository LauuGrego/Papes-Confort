'use client';

import { useState, useEffect } from 'react';
import { CreditCard, Building2, ArrowRight, ArrowLeft, AlertCircle, Clock, Info, Sparkles } from 'lucide-react';
import { CheckoutStep, PaymentMethod } from '@papes-confort/shared';
import { useCheckoutStore } from '../../stores/checkout';
import { useCartStore } from '../../stores/cart';
import { fetchApi } from '../../lib/api';

interface PaymentStepProps {
  onComplete: () => void;
  onBack: () => void;
}

export default function PaymentStep({ onComplete, onBack }: PaymentStepProps) {
  const { paymentMethod, setPaymentMethod, setStep } = useCheckoutStore();
  const { items, subtotal, listSubtotal } = useCartStore();
  const hasOutletItems = items.some((item) => item.isOutlet);
  const effectiveListSubtotal = listSubtotal > 0 ? listSubtotal : subtotal;
  const transferSavings = Math.max(0, effectiveListSubtotal - subtotal);
  const formatPrice = (val: number) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);
  const [instructions, setInstructions] = useState<string>(
    'Aboná mediante transferencia y compartinos tu comprobante para procesar el pedido.'
  );
  const [error, setError] = useState<string | null>(null);

  // Asegurar selección válida; si hay artículos Outlet forzar Transferencia Bancaria
  useEffect(() => {
    if (hasOutletItems) {
      if (paymentMethod !== PaymentMethod.TRANSFER) {
        setPaymentMethod(PaymentMethod.TRANSFER);
      }
      return;
    }
    if (!paymentMethod) {
      setPaymentMethod(PaymentMethod.TRANSFER);
    }
  }, [paymentMethod, setPaymentMethod, hasOutletItems]);

  useEffect(() => {
    fetchApi<Record<string, string>>('/api/settings/public').then((res) => {
      if (res.success && res.data?.bank_transfer_instructions) {
        setInstructions(res.data.bank_transfer_instructions);
      }
    });
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentMethod) {
      setError('Por favor seleccioná un medio de pago para continuar.');
      return;
    }
    if (hasOutletItems && paymentMethod !== PaymentMethod.TRANSFER) {
      setError('Los productos del rubro Outlet solo admiten pago mediante Transferencia Bancaria.');
      return;
    }
    setError(null);
    onComplete();
    setStep(CheckoutStep.REVIEW);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {hasOutletItems && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 flex items-start gap-3 shadow-2xs">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 font-bold">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="space-y-0.5 text-left">
            <h4 className="text-xs sm:text-sm font-extrabold text-amber-950">
              Contenido exclusivo del Rubro Outlet
            </h4>
            <p className="text-[11px] sm:text-xs text-amber-900 leading-relaxed">
              Tu pedido incluye productos de liquidación y oportunidades del rubro <strong>Outlet</strong>. Por tratarse de precios directos y stock limitado, únicamente admiten pago mediante <strong>Transferencia Bancaria o Efectivo</strong>.
            </p>
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
          Elegí cómo abonar
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Opción 1: Transferencia Bancaria (Activa y Preseleccionada) */}
          <div
            onClick={() => {
              setPaymentMethod(PaymentMethod.TRANSFER);
              setError(null);
            }}
            className={`p-5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between relative ${
              paymentMethod === PaymentMethod.TRANSFER
                ? 'border-brand-red bg-red-50/20 shadow-md ring-2 ring-brand-red/10'
                : 'border-slate-100 hover:border-slate-200 bg-white'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="font-bold text-base text-slate-900 flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-brand-red" />
                  <span>Transferencia Bancaria</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2.5 py-0.5 uppercase tracking-wider">
                    Disponible
                  </span>
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === PaymentMethod.TRANSFER}
                    onChange={() => setPaymentMethod(PaymentMethod.TRANSFER)}
                    className="text-brand-red focus:ring-brand-red cursor-pointer"
                  />
                </div>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Te brindamos los datos de nuestra cuenta bancaria oficial para que transfieras desde tu banco o billetera virtual.
              </p>

              <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-0.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">Precio contado / transferencia</span>
                  <span className="text-base font-black text-brand-red">{formatPrice(subtotal)}</span>
                </div>
                {transferSavings > 0 && (
                  <p className="text-[11px] font-bold text-emerald-700 text-right">
                    Ahorrás {formatPrice(transferSavings)} respecto al precio de lista
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] text-amber-700 font-semibold">
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
              <span>Reserva de stock asegurada por 72 hs hábiles</span>
            </div>
          </div>

          {/* Opción 2: Tarjeta Mobbex */}
          <div
            onClick={() => {
              if (hasOutletItems) return;
              setPaymentMethod(PaymentMethod.CARD);
              setError(null);
            }}
            className={`p-5 rounded-2xl border-2 transition-all flex flex-col justify-between relative ${
              hasOutletItems
                ? 'border-slate-200/80 bg-slate-50/70 opacity-75 cursor-not-allowed select-none'
                : paymentMethod === PaymentMethod.CARD
                ? 'border-brand-red bg-red-50/20 shadow-md ring-2 ring-brand-red/10 cursor-pointer'
                : 'border-slate-100 hover:border-slate-200 bg-white cursor-pointer'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span
                  className={`font-bold text-base flex items-center gap-2 ${
                    hasOutletItems ? 'text-slate-600' : 'text-slate-900'
                  }`}
                >
                  <CreditCard
                    className={`h-5 w-5 ${
                      hasOutletItems ? 'text-slate-400' : 'text-brand-red'
                    }`}
                  />
                  <span>Tarjeta de Débito / Crédito</span>
                </span>
                <div className="flex items-center gap-2">
                  {hasOutletItems ? (
                    <span className="rounded-full bg-amber-100 border border-amber-200/80 text-amber-800 text-[10px] font-bold px-2 py-0.5 uppercase tracking-wider">
                      No aplicable a Outlet
                    </span>
                  ) : (
                    <>
                      <span className="rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2.5 py-0.5 uppercase tracking-wider">
                        Disponible
                      </span>
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === PaymentMethod.CARD}
                        onChange={() => {
                          if (!hasOutletItems) {
                            setPaymentMethod(PaymentMethod.CARD);
                            setError(null);
                          }
                        }}
                        className="text-brand-red focus:ring-brand-red cursor-pointer"
                      />
                    </>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Pagos en cuotas y acreditación instantánea con Visa, Mastercard, Cabal y tarjetas bancarias. Se aplica el <strong>precio de lista</strong>.
              </p>

              {!hasOutletItems && (
                <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">Precio de lista</span>
                    <span className="text-base font-black text-slate-900">
                      {formatPrice(effectiveListSubtotal)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] font-semibold">
              {hasOutletItems ? (
                <div className="flex items-start gap-2 text-amber-800 font-medium">
                  <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <span className="leading-tight">
                    Los artículos del rubro Outlet únicamente admiten <strong>Transferencia Bancaria</strong>.
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-600">
                  <Clock className="h-4 w-4 shrink-0 text-brand-red" />
                  <span>Reserva de stock por 15 minutos para completar el pago seguro</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {paymentMethod === PaymentMethod.TRANSFER && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4.5 text-xs text-amber-900 space-y-2.5">
          <p className="font-bold text-sm text-amber-950 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-brand-red" />
            <span>Instrucciones de Transferencia</span>
          </p>
          <p className="text-xs text-amber-900 leading-relaxed">{instructions}</p>

          <div className="pt-2 border-t border-amber-200/80 space-y-1.5 text-[11px] text-amber-800">
            <p className="flex items-center gap-1.5 font-bold text-amber-950">
              <Clock className="h-3.5 w-3.5 text-amber-700" />
              <span>Tu reserva de stock queda asegurada durante 72 horas hábiles.</span>
            </p>
            <p className="text-[10px] text-slate-500 italic pt-0.5">
              * Los datos bancarios completos (CBU, Alias y Titular) se mostrarán al confirmar el pedido.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Botones de Navegación */}
      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Volver a Envío</span>
        </button>

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-full bg-brand-red px-6 py-3 text-sm font-bold text-white shadow-lg shadow-brand-red/20 hover:bg-brand-red-dark transition-all duration-200 hover:scale-[1.01]"
        >
          <span>Revisar Pedido</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
