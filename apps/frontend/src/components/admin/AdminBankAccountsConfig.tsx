'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Save,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';
import {
  BankAccountDto,
  CreateBankAccountPayload,
  UpdateBankAccountPayload,
} from '@papes-confort/shared';
import { fetchApi } from '../../lib/api';

// Tipos locales
interface FormErrors {
  bankName?: string;
  accountHolder?: string;
  alias?: string;
  cbu?: string;
}

export default function AdminBankAccountsConfig() {
  const [accounts, setAccounts] = useState<BankAccountDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Estado del modal de alta / edición
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<BankAccountDto | null>(null);
  const [bankName, setBankName] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [alias, setAlias] = useState('');
  const [cbu, setCbu] = useState('');
  const [isActive, setIsActive] = useState(false);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  // Carga inicial
  const loadAccounts = useCallback(async () => {
    setStatus('loading');
    setErrorMsg(null);
    const res = await fetchApi<BankAccountDto[]>('/api/admin/bank-accounts');
    if (res.success && Array.isArray(res.data)) {
      setAccounts(res.data);
      setStatus('success');
    } else {
      setErrorMsg(res.error || 'No se pudieron cargar las cuentas bancarias.');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  // Validación del formulario
  const validateForm = (): boolean => {
    const errors: FormErrors = {};
    const cleanCbu = cbu.replace(/\s+/g, '');

    if (bankName.trim().length < 2) {
      errors.bankName = 'Ingresá el nombre del banco o billetera virtual.';
    }
    if (accountHolder.trim().length < 2) {
      errors.accountHolder = 'Ingresá el nombre o razón social del titular.';
    }
    if (alias.trim().length < 3) {
      errors.alias = 'Ingresá un alias válido (mínimo 3 caracteres).';
    }
    if (!/^\d{22}$/.test(cleanCbu)) {
      errors.cbu = 'El CBU/CVU debe tener exactamente 22 dígitos numéricos.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Apertura y cierre de modal
  const openCreateModal = () => {
    setEditingAccount(null);
    setBankName('');
    setAccountHolder('');
    setAlias('');
    setCbu('');
    setIsActive(accounts.length === 0);
    setFormErrors({});
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (account: BankAccountDto) => {
    setEditingAccount(account);
    setBankName(account.bankName);
    setAccountHolder(account.accountHolder);
    setAlias(account.alias);
    setCbu(account.cbu);
    setIsActive(account.isActive);
    setFormErrors({});
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setIsModalOpen(false);
    setEditingAccount(null);
    setFormErrors({});
  };

  // Operaciones ABM
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanCbu = cbu.replace(/\s+/g, '');

    if (editingAccount) {
      const payload: UpdateBankAccountPayload = {
        bankName: bankName.trim(),
        accountHolder: accountHolder.trim(),
        alias: alias.trim(),
        cbu: cleanCbu,
        isActive,
      };
      const res = await fetchApi<BankAccountDto>(`/api/admin/bank-accounts/${editingAccount.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMsg('Cuenta bancaria actualizada correctamente.');
        setIsModalOpen(false);
        setEditingAccount(null);
        await loadAccounts();
      } else {
        setErrorMsg(res.error || 'No se pudo actualizar la cuenta bancaria.');
      }
    } else {
      const payload: CreateBankAccountPayload = {
        bankName: bankName.trim(),
        accountHolder: accountHolder.trim(),
        alias: alias.trim(),
        cbu: cleanCbu,
        isActive,
      };
      const res = await fetchApi<BankAccountDto>('/api/admin/bank-accounts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMsg('Cuenta bancaria agregada correctamente.');
        setIsModalOpen(false);
        await loadAccounts();
      } else {
        setErrorMsg(res.error || 'No se pudo crear la cuenta bancaria.');
      }
    }

    setSubmitting(false);
  };

  const handleActivate = async (account: BankAccountDto) => {
    setActionLoadingId(account.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await fetchApi<BankAccountDto>(`/api/admin/bank-accounts/${account.id}/activate`, {
      method: 'PATCH',
    });

    if (res.success) {
      setSuccessMsg(
        `La cuenta de ${account.bankName} (${account.alias}) ahora es la cuenta activa para pagos por transferencia.`
      );
      await loadAccounts();
    } else {
      setErrorMsg(res.error || 'No se pudo activar la cuenta bancaria.');
    }

    setActionLoadingId(null);
  };

  const handleDelete = async (account: BankAccountDto) => {
    if (
      !confirm(
        `¿Seguro que deseas eliminar la cuenta de ${account.bankName} (Alias: ${account.alias})? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }

    setActionLoadingId(account.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await fetchApi<{ id: string }>(`/api/admin/bank-accounts/${account.id}`, {
      method: 'DELETE',
    });

    if (res.success) {
      setSuccessMsg('Cuenta bancaria eliminada correctamente.');
      await loadAccounts();
    } else {
      setErrorMsg(res.error || 'No se pudo eliminar la cuenta bancaria.');
    }

    setActionLoadingId(null);
  };

  const handleCopy = (value: string, key: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const activeAccount = accounts.find((acc) => acc.isActive) || null;

  return (
    <section className="space-y-6">
      {/* Alertas */}
      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-2xl bg-emerald-50 border border-emerald-200/80 p-4 text-xs font-semibold text-emerald-700 shadow-xs"
        >
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 border border-rose-200/80 p-4 text-xs font-semibold text-rose-700 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {status === 'error' && (
            <button
              type="button"
              onClick={loadAccounts}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reintentar</span>
            </button>
          )}
        </div>
      )}

      {/* Encabezado y resumen de cuenta visible */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand-red" />
              <h2 className="text-lg font-extrabold text-slate-800">
                Cuentas para Pagos por Transferencia
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Cargá todas las cuentas bancarias o billeteras virtuales de la tienda y elegí cuál se mostrará a los clientes al finalizar una compra por transferencia.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-brand-red text-white text-xs font-bold hover:bg-brand-red-dark transition-all shadow-md shadow-brand-red/20 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva Cuenta Bancaria</span>
          </button>
        </div>

        {/* Estado de cuenta activa actual */}
        {status === 'success' && accounts.length > 0 && !activeAccount && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900"
          >
            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-950">Ninguna cuenta está activa actualmente</p>
              <p className="mt-0.5">
                Seleccioná una de las cuentas de abajo con el botón <strong>Usar para transferencias</strong> para que los clientes reciban el CBU y Alias al comprar.
              </p>
            </div>
          </div>
        )}

        {/* Loading skeleton */}
        {status === 'loading' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="rounded-2xl border border-slate-200/80 p-5 space-y-3 animate-pulse"
              >
                <div className="h-5 w-40 rounded-lg bg-slate-200" />
                <div className="h-4 w-56 rounded-lg bg-slate-100" />
                <div className="h-10 w-full rounded-xl bg-slate-100" />
                <div className="h-9 w-36 rounded-xl bg-slate-200" />
              </div>
            ))}
          </div>
        )}

        {/* Estado vacío */}
        {status === 'success' && accounts.length === 0 && (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-10 text-center space-y-3">
            <div className="h-12 w-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
              <Building2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-800">
                Todavía no hay cuentas bancarias cargadas
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Agregá al menos una cuenta bancaria o billetera virtual para que el cliente reciba el Alias y CBU/CVU cuando elija pagar por transferencia.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-brand-red text-white text-xs font-bold hover:bg-brand-red-dark transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Agregar Primera Cuenta</span>
            </button>
          </div>
        )}

        {/* Listado de cuentas */}
        {status === 'success' && accounts.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {accounts.map((account) => {
              const isBusy = actionLoadingId === account.id;
              const hasOrders = (account.ordersCount ?? 0) > 0;

              return (
                <article
                  key={account.id}
                  className={`rounded-2xl border-2 p-5 flex flex-col justify-between gap-4 transition-all ${
                    account.isActive
                      ? 'border-emerald-500 bg-emerald-50/25 shadow-sm ring-2 ring-emerald-500/10'
                      : 'border-slate-200/80 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-base text-slate-900 truncate">
                          {account.bankName}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          Titular: <strong className="text-slate-700">{account.accountHolder}</strong>
                        </p>
                      </div>

                      {account.isActive ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-200 px-3 py-1 text-[11px] font-extrabold text-emerald-800 shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Activa en Tienda</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-[11px] font-bold text-slate-500 shrink-0">
                          Inactiva
                        </span>
                      )}
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Alias
                          </span>
                          <span className="font-mono font-bold text-slate-900 break-all">
                            {account.alias}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(account.alias, `alias-${account.id}`)}
                          aria-label={`Copiar alias de ${account.bankName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                        >
                          {copiedKey === `alias-${account.id}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            CBU / CVU
                          </span>
                          <span className="font-mono font-bold text-slate-900 break-all">
                            {account.cbu}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(account.cbu, `cbu-${account.id}`)}
                          aria-label={`Copiar CBU de ${account.bankName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                        >
                          {copiedKey === `cbu-${account.id}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Acciones de la tarjeta */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      {!account.isActive ? (
                        <button
                          type="button"
                          onClick={() => handleActivate(account)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>Usar para transferencias</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          Cuenta visible actualmente en el checkout
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(account)}
                        disabled={isBusy}
                        aria-label={`Editar cuenta de ${account.bankName}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(account)}
                        disabled={isBusy || hasOrders}
                        title={
                          hasOrders
                            ? `No se puede eliminar porque tiene ${account.ordersCount} pedido(s) asociado(s)`
                            : 'Eliminar cuenta bancaria'
                        }
                        aria-label={`Eliminar cuenta de ${account.bankName}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Alta / Edición */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bank-account-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="relative w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <h3
                id="bank-account-modal-title"
                className="font-display text-lg font-extrabold text-brand-black"
              >
                {editingAccount ? 'Editar Cuenta Bancaria' : 'Nueva Cuenta Bancaria'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Cerrar modal"
                className="p-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="overflow-y-auto p-6 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="bank-name-input"
                  className="text-xs font-bold text-slate-600 uppercase tracking-wider block"
                >
                  Banco o Billetera Virtual
                </label>
                <input
                  id="bank-name-input"
                  type="text"
                  required
                  placeholder="Ej. Banco Nación / Banco Entre Ríos / Mercado Pago"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  aria-invalid={Boolean(formErrors.bankName)}
                  aria-describedby={formErrors.bankName ? 'bank-name-error' : undefined}
                  className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-sm text-brand-black focus:border-brand-red focus:bg-white transition-all"
                />
                {formErrors.bankName && (
                  <p id="bank-name-error" className="text-xs font-semibold text-rose-600">
                    {formErrors.bankName}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="account-holder-input"
                  className="text-xs font-bold text-slate-600 uppercase tracking-wider block"
                >
                  Titular de la Cuenta
                </label>
                <input
                  id="account-holder-input"
                  type="text"
                  required
                  placeholder="Ej. Alejandro Papes / Papes Confort"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  aria-invalid={Boolean(formErrors.accountHolder)}
                  aria-describedby={formErrors.accountHolder ? 'account-holder-error' : undefined}
                  className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-sm text-brand-black focus:border-brand-red focus:bg-white transition-all"
                />
                {formErrors.accountHolder && (
                  <p id="account-holder-error" className="text-xs font-semibold text-rose-600">
                    {formErrors.accountHolder}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="account-alias-input"
                  className="text-xs font-bold text-slate-600 uppercase tracking-wider block"
                >
                  Alias
                </label>
                <input
                  id="account-alias-input"
                  type="text"
                  required
                  placeholder="Ej. PAPES.CONFORT.BNA"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  aria-invalid={Boolean(formErrors.alias)}
                  aria-describedby={formErrors.alias ? 'account-alias-error' : undefined}
                  className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-sm font-mono text-brand-black focus:border-brand-red focus:bg-white transition-all"
                />
                {formErrors.alias && (
                  <p id="account-alias-error" className="text-xs font-semibold text-rose-600">
                    {formErrors.alias}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="account-cbu-input"
                  className="text-xs font-bold text-slate-600 uppercase tracking-wider block"
                >
                  CBU / CVU (22 dígitos)
                </label>
                <input
                  id="account-cbu-input"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={22}
                  placeholder="0000000000000000000000"
                  value={cbu}
                  onChange={(e) => setCbu(e.target.value.replace(/\D/g, '').slice(0, 22))}
                  aria-invalid={Boolean(formErrors.cbu)}
                  aria-describedby={formErrors.cbu ? 'account-cbu-error' : 'account-cbu-hint'}
                  className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-sm font-mono tracking-wider text-brand-black focus:border-brand-red focus:bg-white transition-all"
                />
                <p id="account-cbu-hint" className="text-[11px] text-slate-500">
                  {cbu.replace(/\D/g, '').length}/22 dígitos ingresados.
                </p>
                {formErrors.cbu && (
                  <p id="account-cbu-error" className="text-xs font-semibold text-rose-600">
                    {formErrors.cbu}
                  </p>
                )}
              </div>

              <div className="flex items-start gap-2.5 pt-2">
                <input
                  id="account-active-checkbox"
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded-md border-slate-300 text-brand-red focus:ring-brand-red cursor-pointer"
                />
                <label
                  htmlFor="account-active-checkbox"
                  className="text-xs font-semibold text-slate-700 cursor-pointer leading-snug"
                >
                  Establecer como cuenta activa para pagos por transferencia
                  <span className="block text-[11px] font-normal text-slate-500">
                    Si la marcás, esta será la cuenta que verán los clientes al confirmar un pedido por transferencia (reemplaza a la anterior activa).
                  </span>
                </label>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-2xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-brand-red text-white text-xs font-bold hover:bg-brand-red-dark transition-all disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{editingAccount ? 'Guardar Cambios' : 'Crear Cuenta'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
