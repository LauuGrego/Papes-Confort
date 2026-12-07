'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi, ONLINE_PURCHASES_ENABLED } from '../../../../lib/api';
import {
  OrderDetailDto,
  OrderStatus,
  PaymentMethod,
  ShippingType,
  PaginatedResponse,
  BankAccountDto,
  UpdateAdminOrderPayload,
} from '@papes-confort/shared';
import {
  Search,
  Loader2,
  Eye,
  CheckCircle2,
  Clock,
  Truck,
  Package,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Landmark,
  CreditCard,
  X,
  Phone,
  Mail,
  MapPin,
  Calendar,
  FileText,
  Printer,
  ExternalLink,
  ArrowRight,
  Edit2,
  Save,
  Check,
  Copy,
  Receipt,
} from 'lucide-react';
import Pagination from '../../../../components/Pagination';

// Helper para formato moneda argentina
function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}

// Helper para formatear fechas
function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return dateString;
  }
}

// Configuración de visualización por estado
const STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; bg: string; text: string; border: string; icon: React.ElementType; badgeBg: string }
> = {
  [OrderStatus.PENDING_CONFIRMATION]: {
    label: 'Pendiente de Transferencia',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-300',
    badgeBg: 'bg-amber-500',
    icon: Clock,
  },
  [OrderStatus.PENDING_GATEWAY]: {
    label: 'Esperando Pago',
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-300',
    badgeBg: 'bg-slate-400',
    icon: Clock,
  },
  [OrderStatus.PENDING_PAYMENT]: {
    label: 'Esperando Pago',
    bg: 'bg-yellow-50',
    text: 'text-yellow-800',
    border: 'border-yellow-300',
    badgeBg: 'bg-yellow-500',
    icon: Clock,
  },
  [OrderStatus.PAID]: {
    label: 'Pago Confirmado',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-300',
    badgeBg: 'bg-emerald-500',
    icon: CheckCircle2,
  },
  [OrderStatus.PACKED]: {
    label: 'En Preparación',
    bg: 'bg-blue-50',
    text: 'text-blue-800',
    border: 'border-blue-300',
    badgeBg: 'bg-blue-500',
    icon: Package,
  },
  [OrderStatus.SHIPPED]: {
    label: 'En Camino (Despachado)',
    bg: 'bg-purple-50',
    text: 'text-purple-800',
    border: 'border-purple-300',
    badgeBg: 'bg-purple-500',
    icon: Truck,
  },
  [OrderStatus.DELIVERED]: {
    label: 'Entregado',
    bg: 'bg-slate-100',
    text: 'text-slate-800',
    border: 'border-slate-300',
    badgeBg: 'bg-slate-600',
    icon: CheckCircle2,
  },
  [OrderStatus.CANCELLED]: {
    label: 'Cancelado',
    bg: 'bg-rose-50',
    text: 'text-rose-800',
    border: 'border-rose-300',
    badgeBg: 'bg-rose-500',
    icon: XCircle,
  },
};

const ORDER_FLOW_STEPS: Array<{
  status: OrderStatus;
  shortLabel: string;
  actionLabel: string;
  icon: React.ElementType;
}> = [
  { status: OrderStatus.PAID, shortLabel: 'Pagado', actionLabel: 'Marcar Pagado', icon: CreditCard },
  { status: OrderStatus.PACKED, shortLabel: 'Empaquetado', actionLabel: 'Marcar Empaquetado', icon: Package },
  { status: OrderStatus.SHIPPED, shortLabel: 'Enviado', actionLabel: 'Marcar Enviado', icon: Truck },
  { status: OrderStatus.DELIVERED, shortLabel: 'Entregado', actionLabel: 'Marcar Entregado', icon: CheckCircle2 },
];

function getNextStatusAction(
  order: OrderDetailDto
): { nextStatus: OrderStatus; label: string; buttonClass: string } | null {
  switch (order.status) {
    case OrderStatus.PAID:
      return {
        nextStatus: OrderStatus.PACKED,
        label: 'Empaquetar',
        buttonClass: 'bg-blue-600 hover:bg-blue-700 text-white',
      };
    case OrderStatus.PACKED:
      return {
        nextStatus: OrderStatus.SHIPPED,
        label: 'Despachar',
        buttonClass: 'bg-indigo-600 hover:bg-indigo-700 text-white',
      };
    case OrderStatus.SHIPPED:
      return {
        nextStatus: OrderStatus.DELIVERED,
        label: 'Entregado',
        buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      };
    default:
      return null;
  }
}

function getFlowStepIndex(status: OrderStatus): number {
  switch (status) {
    case OrderStatus.PAID:
      return 1;
    case OrderStatus.PACKED:
      return 2;
    case OrderStatus.SHIPPED:
      return 3;
    case OrderStatus.DELIVERED:
      return 4;
    default:
      return 0;
  }
}

export default function AdminPedidosPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ONLINE_PURCHASES_ENABLED) {
      router.replace('/admin');
    }
  }, [router]);
  const [ordersData, setOrdersData] = useState<PaginatedResponse<OrderDetailDto> | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');

  // Listado de cuentas bancarias activas
  const [bankAccounts, setBankAccounts] = useState<BankAccountDto[]>([]);

  // Modales
  const [selectedOrder, setSelectedOrder] = useState<OrderDetailDto | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Modal Confirmar Transferencia
  const [confirmTransferOrder, setConfirmTransferOrder] = useState<OrderDetailDto | null>(null);
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Modal Cambiar Estado
  const [statusChangeOrder, setStatusChangeOrder] = useState<OrderDetailDto | null>(null);
  const [newStatus, setNewStatus] = useState<OrderStatus | ''>('');
  const [cancelReason, setCancelReason] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Avance rápido de estado (desde la tabla o detalle)
  const [quickStatusLoadingId, setQuickStatusLoadingId] = useState<string | null>(null);

  // Edición de datos de entrega y observaciones dentro del Modal de Detalle
  const [isEditingDelivery, setIsEditingDelivery] = useState(false);
  const [editShippingType, setEditShippingType] = useState<ShippingType>(ShippingType.LOCAL_FREE);
  const [editShippingAddress, setEditShippingAddress] = useState('');
  const [editShippingCity, setEditShippingCity] = useState('');
  const [editShippingPostalCode, setEditShippingPostalCode] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Mensaje de éxito temporal
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopyText = async (value: string, fieldKey: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      setTimeout(() => setCopiedField((prev) => (prev === fieldKey ? null : prev)), 2000);
    } catch {
      showToast('No se pudo copiar al portapapeles.');
    }
  };

  const formatBillingSummary = (order: OrderDetailDto): string => {
    const billing = order.customerBilling;
    const cuil = order.customerCuilCuit || billing?.cuilCuit || 'Sin cargar';
    const fiscalParts = [
      billing?.address,
      billing?.city,
      billing?.province,
      billing?.postalCode ? `CP ${billing.postalCode}` : null,
    ].filter(Boolean);
    const fiscalAddress = fiscalParts.length > 0 ? fiscalParts.join(', ') : 'Sin domicilio fiscal cargado';
    const itemsList = (order.items || [])
      .map((i) => `- ${i.quantity}x ${i.productName} (Cód: ${i.sku}) - ${formatCurrency(Number(i.total))}`)
      .join('\n');

    return [
      `Pedido: #${order.orderNumber}`,
      `Fecha: ${formatDate(order.createdAt)}`,
      `Cliente: ${order.customerName}`,
      `CUIL/CUIT: ${cuil}`,
      `Email: ${order.customerEmail}`,
      `Teléfono: ${order.customerPhone || 'Sin cargar'}`,
      `Domicilio fiscal: ${fiscalAddress}`,
      `Productos:\n${itemsList}`,
      `Total: ${formatCurrency(Number(order.total))}`,
    ].join('\n');
  };

  const openOrderDetail = (order: OrderDetailDto) => {
    setSelectedOrder(order);
    setEditShippingType(order.shippingType);
    setEditShippingAddress(order.shippingAddress || '');
    setEditShippingCity(order.shippingCity || '');
    setEditShippingPostalCode(order.shippingPostalCode || '');
    setEditCustomerPhone(order.customerPhone || '');
    setEditNotes(order.notes || '');
    setIsEditingDelivery(false);
    setEditError(null);
    setIsDetailOpen(true);
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Carga de cuentas bancarias al montar
  useEffect(() => {
    async function loadBankAccounts() {
      try {
        const res = await fetchApi<BankAccountDto[]>('/api/admin/orders/meta/bank-accounts');
        if (res.success && Array.isArray(res.data)) {
          setBankAccounts(res.data);
          if (res.data.length > 0) {
            setSelectedBankId(res.data[0].id);
          }
        }
      } catch (err) {
        console.error('Error cargando cuentas bancarias:', err);
      }
    }
    loadBankAccounts();
  }, []);

  // Carga de pedidos
  const fetchOrders = async (
    p: number,
    query: string,
    statusVal: string,
    paymentVal: string
  ) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(p));
      params.set('pageSize', '12');

      if (query.trim()) params.set('search', query.trim());
      if (statusVal !== 'ALL') params.set('status', statusVal);
      if (paymentVal !== 'ALL') params.set('paymentMethod', paymentVal);

      const res = await fetchApi<PaginatedResponse<OrderDetailDto>>(
        `/api/admin/orders?${params.toString()}`
      );

      if (res.success && res.data) {
        setOrdersData(res.data);
      }
    } catch (err) {
      console.error('Error cargando pedidos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders(page, search, statusFilter, paymentFilter);
  }, [page, search, statusFilter, paymentFilter]);

  // Debounce buscador
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Manejo de Confirmar Transferencia
  const handleConfirmTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTransferOrder || !selectedBankId) return;

    setConfirmLoading(true);
    setConfirmError(null);

    try {
      const res = await fetchApi<OrderDetailDto>(
        `/api/admin/orders/${confirmTransferOrder.id}/confirm-transfer`,
        {
          method: 'POST',
          body: JSON.stringify({ bankAccountId: selectedBankId }),
        }
      );

      if (res.success && res.data) {
        showToast(`¡Transferencia de la orden #${confirmTransferOrder.orderNumber} confirmada con éxito!`);
        setConfirmTransferOrder(null);
        if (selectedOrder?.id === confirmTransferOrder.id) {
          setSelectedOrder(res.data);
        }
        fetchOrders(page, search, statusFilter, paymentFilter);
      } else {
        setConfirmError(res.error || 'Error al confirmar la transferencia');
      }
    } catch (err: any) {
      setConfirmError(err.message || 'Error de red al confirmar la transferencia');
    } finally {
      setConfirmLoading(false);
    }
  };

  // Manejo de Cambio de Estado
  const handleStatusChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusChangeOrder || !newStatus) return;

    setStatusLoading(true);
    setStatusError(null);

    try {
      const res = await fetchApi<OrderDetailDto>(
        `/api/admin/orders/${statusChangeOrder.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: newStatus,
            ...(newStatus === OrderStatus.CANCELLED && cancelReason.trim()
              ? { reason: cancelReason.trim() }
              : {}),
          }),
        }
      );

      if (res.success && res.data) {
        showToast(`Orden #${statusChangeOrder.orderNumber} actualizada a estado ${STATUS_CONFIG[newStatus].label}.`);
        setStatusChangeOrder(null);
        setCancelReason('');
        if (selectedOrder?.id === statusChangeOrder.id) {
          setSelectedOrder(res.data);
          setEditNotes(res.data.notes || '');
        }
        fetchOrders(page, search, statusFilter, paymentFilter);
      } else {
        setStatusError(res.error || 'Error al actualizar estado');
      }
    } catch (err: any) {
      setStatusError(err.message || 'Error al actualizar estado');
    } finally {
      setStatusLoading(false);
    }
  };

  // Avance directo de estado en 1 clic
  const handleQuickStatusChange = async (order: OrderDetailDto, targetStatus: OrderStatus) => {
    if (targetStatus === OrderStatus.CANCELLED) {
      setStatusChangeOrder(order);
      setNewStatus(OrderStatus.CANCELLED);
      setCancelReason('');
      setStatusError(null);
      return;
    }

    if (targetStatus === OrderStatus.SHIPPED) {
      const confirmed = confirm(
        `¿Marcar la orden #${order.orderNumber} como En Camino (Despachado)? Se enviará un correo al cliente avisando el despacho.`
      );
      if (!confirmed) return;
    }

    setQuickStatusLoadingId(order.id);
    try {
      const res = await fetchApi<OrderDetailDto>(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: targetStatus }),
      });

      if (res.success && res.data) {
        showToast(`Orden #${order.orderNumber} actualizada a ${STATUS_CONFIG[targetStatus].label}.`);
        if (selectedOrder?.id === order.id) {
          setSelectedOrder(res.data);
        }
        fetchOrders(page, search, statusFilter, paymentFilter);
      } else {
        showToast(res.error || 'No se pudo actualizar el estado del pedido.');
      }
    } finally {
      setQuickStatusLoadingId(null);
    }
  };

  // Guardar datos de entrega y observaciones del pedido
  const handleSaveOrderDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    setEditSaving(true);
    setEditError(null);

    const payload: UpdateAdminOrderPayload = {
      shippingType: editShippingType,
      shippingAddress: editShippingAddress.trim() || 'Retiro en Sucursal',
      shippingCity: editShippingCity.trim() || 'Basavilbaso',
      shippingPostalCode: editShippingPostalCode.trim() || '3170',
      customerPhone: editCustomerPhone.trim(),
      notes: editNotes.trim() || null,
    };

    const res = await fetchApi<OrderDetailDto>(`/api/admin/orders/${selectedOrder.id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });

    if (res.success && res.data) {
      setSelectedOrder(res.data);
      setIsEditingDelivery(false);
      showToast(`Datos y observaciones de la orden #${selectedOrder.orderNumber} guardados.`);
      fetchOrders(page, search, statusFilter, paymentFilter);
    } else {
      setEditError(res.error || 'No se pudieron guardar los datos del pedido.');
    }

    setEditSaving(false);
  };

  // Contadores rápidos computados
  const stats = useMemo(() => {
    const items = ordersData?.items || [];
    const pendingTransfers = items.filter((o) => o.status === OrderStatus.PENDING_CONFIRMATION).length;
    const paidCount = items.filter((o) => o.status === OrderStatus.PAID || o.status === OrderStatus.PACKED).length;
    return {
      pendingTransfers,
      paidCount,
      totalLoaded: ordersData?.total || 0,
    };
  }, [ordersData]);

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-xl border border-slate-800 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold">{toastMessage}</span>
        </div>
      )}

      {/* Encabezado Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight">
            Gestión de Pedidos
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Supervisa las compras de la tienda, confirma transferencias bancarias y actualiza despachos.
          </p>
        </div>

        <button
          onClick={() => fetchOrders(page, search, statusFilter, paymentFilter)}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-brand-red' : 'text-slate-400'}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Tarjetas Resumen de Pedidos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-2xs flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-navy/10 text-brand-navy shrink-0">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
              Total de Pedidos
            </p>
            <h2 className="text-2xl font-black text-slate-800">{ordersData?.total ?? 0}</h2>
            <p className="text-[10px] text-slate-400">Registrados en el sistema</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50/40 via-white to-white shadow-2xs flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700 shrink-0">
            <Clock className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider">
                Por Confirmar Transferencia
              </p>
              {stats.pendingTransfers > 0 && (
                <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-ping" />
              )}
            </div>
            <h2 className="text-2xl font-black text-amber-900">{stats.pendingTransfers}</h2>
            <p className="text-[10px] text-amber-700/80">Requieren validar comprobante</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-2xs flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 shrink-0">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
              Pagados / En Curso
            </p>
            <h2 className="text-2xl font-black text-slate-800">{stats.paidCount}</h2>
            <p className="text-[10px] text-slate-400">Listos para empaquetar o enviar</p>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Buscador */}
          <div className="relative flex-grow">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar por orden (#PC-...), nombre, CUIL/CUIT, email o teléfono..."
              className="w-full pl-11 pr-4 py-2.5 rounded-2xl border border-slate-200 text-xs text-brand-black placeholder:text-slate-400 outline-none focus:border-brand-red/40 focus:ring-2 focus:ring-brand-red/10 transition-all font-sans"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Filtro Método de Pago */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 hidden sm:inline">
              Pago:
            </span>
            <select
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-700 outline-none focus:border-brand-red/40 cursor-pointer"
            >
              <option value="ALL">Todos los medios</option>
              <option value={PaymentMethod.TRANSFER}>Transferencia Bancaria</option>
              <option value={PaymentMethod.CARD}>Tarjeta de Crédito / Débito</option>
            </select>
          </div>
        </div>

        {/* Píldoras de Filtro por Estado */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
            Estado:
          </span>
          {[
            { key: 'ALL', label: 'Todos' },
            { key: OrderStatus.PENDING_CONFIRMATION, label: 'Pendiente Transferencia' },
            { key: OrderStatus.PENDING_GATEWAY, label: 'Esperando Pago' },
            { key: OrderStatus.PAID, label: 'Pagados' },
            { key: OrderStatus.PACKED, label: 'En Preparación' },
            { key: OrderStatus.SHIPPED, label: 'En Camino' },
            { key: OrderStatus.DELIVERED, label: 'Entregados' },
            { key: OrderStatus.CANCELLED, label: 'Cancelados' },
          ].map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-brand-navy text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Listado / Tabla de Pedidos */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 text-brand-red animate-spin" />
            <span className="text-xs font-semibold text-slate-400">Cargando pedidos...</span>
          </div>
        ) : !ordersData || ordersData.items.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <FileText className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-slate-700">No se encontraron pedidos</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              No hay compras que coincidan con los filtros o el término de búsqueda ingresado.
            </p>
          </div>
        ) : (
          <>
            {/* Vista Mobile y Tablet en Cards */}
            <div className="lg:hidden divide-y divide-slate-100">
              {ordersData.items.map((order) => {
                const statusInfo = STATUS_CONFIG[order.status] || {
                  label: order.status,
                  bg: 'bg-slate-100',
                  text: 'text-slate-700',
                  border: 'border-slate-300',
                  icon: Clock,
                };
                const StatusIcon = statusInfo.icon;
                const isTransferPending = order.status === OrderStatus.PENDING_CONFIRMATION;
                const nextAction = getNextStatusAction(order);
                const isQuickBusy = quickStatusLoadingId === order.id;

                return (
                  <article
                    key={order.id}
                    className={`p-4 space-y-3 ${isTransferPending ? 'bg-amber-50/30' : 'bg-white'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-extrabold text-slate-900 text-sm">
                          #{order.orderNumber}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <Calendar className="h-3 w-3 shrink-0" />
                          <span>{formatDate(order.createdAt)}</span>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold shrink-0 ${statusInfo.bg} ${statusInfo.text} ${statusInfo.border}`}
                      >
                        <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{statusInfo.label}</span>
                      </span>
                    </div>

                    <div className="rounded-2xl bg-slate-50/80 border border-slate-100 p-3 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-bold text-slate-800">{order.customerName}</span>
                        {order.customerCuilCuit && (
                          <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-600">
                            CUIL/CUIT: {order.customerCuilCuit}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 break-all">
                        <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                        <span>{order.customerEmail}</span>
                      </div>
                      {order.customerPhone && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                          <span>{order.customerPhone}</span>
                          <a
                            href={`https://wa.me/${order.customerPhone.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-600 font-semibold hover:underline ml-1"
                          >
                            <span>WhatsApp</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="space-y-0.5">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                          {order.paymentMethod === PaymentMethod.TRANSFER ? (
                            <>
                              <Landmark className="h-3.5 w-3.5 text-brand-navy" />
                              <span>Transferencia</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-3.5 w-3.5 text-brand-red" />
                              <span>Tarjeta</span>
                            </>
                          )}
                        </div>
                        {order.bankAccount && (
                          <p className="text-[10px] text-slate-400">
                            {order.bankAccount.bankName} ({order.bankAccount.alias})
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <div className="font-extrabold text-slate-900 text-base">
                          {formatCurrency(Number(order.total))}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {order.items?.length || 0}{' '}
                          {order.items?.length === 1 ? 'producto' : 'productos'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      {isTransferPending && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmTransferOrder(order);
                            if (order.bankAccount?.id) {
                              setSelectedBankId(order.bankAccount.id);
                            } else if (bankAccounts.length > 0) {
                              setSelectedBankId(bankAccounts[0].id);
                            }
                          }}
                          className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Confirmar Pago</span>
                        </button>
                      )}

                      {nextAction && (
                        <button
                          type="button"
                          disabled={isQuickBusy}
                          onClick={() => handleQuickStatusChange(order, nextAction.nextStatus)}
                          className={`flex-1 min-w-[120px] px-3 py-2 rounded-xl font-bold text-xs shadow-xs transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${nextAction.buttonClass}`}
                        >
                          {isQuickBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" />
                          )}
                          <span>{nextAction.label}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openOrderDetail(order)}
                        className="flex-1 min-w-[120px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Ver / Facturar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setStatusChangeOrder(order);
                          setNewStatus(order.status);
                          setCancelReason('');
                          setStatusError(null);
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-brand-red hover:bg-slate-50 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Cambiar estado del pedido"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Estado</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Vista Desktop en Tabla */}
            <div className="hidden lg:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-5 py-4">Orden</th>
                    <th className="px-5 py-4">Cliente</th>
                    <th className="px-5 py-4">Medio de Pago</th>
                    <th className="px-5 py-4">Estado</th>
                    <th className="px-5 py-4 text-right">Total</th>
                    <th className="px-5 py-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ordersData.items.map((order) => {
                    const statusInfo = STATUS_CONFIG[order.status] || {
                      label: order.status,
                      bg: 'bg-slate-100',
                      text: 'text-slate-700',
                      border: 'border-slate-300',
                      icon: Clock,
                    };
                    const StatusIcon = statusInfo.icon;
                    const isTransferPending = order.status === OrderStatus.PENDING_CONFIRMATION;

                    return (
                      <tr
                        key={order.id}
                        className={`hover:bg-slate-50/60 transition-colors ${
                          isTransferPending ? 'bg-amber-50/20' : ''
                        }`}
                      >
                        <td className="px-5 py-4">
                          <div className="font-mono font-extrabold text-slate-900 text-xs">
                            {order.orderNumber}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Calendar className="h-3 w-3" />
                            <span>{formatDate(order.createdAt)}</span>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <div className="font-bold text-slate-800">{order.customerName}</div>
                          {order.customerCuilCuit && (
                            <div className="text-[10px] font-mono font-semibold text-slate-500 mt-0.5">
                              CUIL/CUIT: {order.customerCuilCuit}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <Mail className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[180px]">{order.customerEmail}</span>
                          </div>
                          {order.customerPhone && (
                            <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Phone className="h-3 w-3 shrink-0" />
                              <span>{order.customerPhone}</span>
                              <a
                                href={`https://wa.me/${order.customerPhone.replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                title="Contactar por WhatsApp"
                                className="text-emerald-600 hover:text-emerald-700 ml-1"
                              >
                                <ExternalLink className="h-3 w-3 inline" />
                              </a>
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                            {order.paymentMethod === PaymentMethod.TRANSFER ? (
                              <>
                                <Landmark className="h-3.5 w-3.5 text-brand-navy" />
                                <span>Transferencia</span>
                              </>
                            ) : (
                              <>
                                <CreditCard className="h-3.5 w-3.5 text-brand-red" />
                                <span>Tarjeta</span>
                              </>
                            )}
                          </div>
                          {order.bankAccount && (
                            <p className="text-[10px] text-slate-400 mt-1 truncate max-w-[160px]">
                              {order.bankAccount.bankName} ({order.bankAccount.alias})
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold ${statusInfo.bg} ${statusInfo.text} ${statusInfo.border}`}
                          >
                            <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{statusInfo.label}</span>
                          </div>
                        </td>

                        <td className="px-5 py-4 text-right">
                          <div className="font-extrabold text-slate-900 text-sm font-sans">
                            {formatCurrency(Number(order.total))}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {order.items?.length || 0} {order.items?.length === 1 ? 'producto' : 'productos'}
                          </div>
                        </td>

                        <td className="px-5 py-4 text-center">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {isTransferPending && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmTransferOrder(order);
                                  if (order.bankAccount?.id) {
                                    setSelectedBankId(order.bankAccount.id);
                                  } else if (bankAccounts.length > 0) {
                                    setSelectedBankId(bankAccounts[0].id);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs hover:shadow-sm transition-all inline-flex items-center gap-1.5 cursor-pointer"
                                title="Validar y confirmar transferencia bancaria"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Confirmar Pago</span>
                              </button>
                            )}

                            {(() => {
                              const nextAction = getNextStatusAction(order);
                              if (!nextAction) return null;
                              const isQuickBusy = quickStatusLoadingId === order.id;
                              return (
                                <button
                                  type="button"
                                  disabled={isQuickBusy}
                                  onClick={() => handleQuickStatusChange(order, nextAction.nextStatus)}
                                  className={`px-3 py-1.5 rounded-xl font-bold text-xs shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${nextAction.buttonClass}`}
                                  title={`Avanzar pedido a ${STATUS_CONFIG[nextAction.nextStatus].label}`}
                                >
                                  {isQuickBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  )}
                                  <span className="hidden xl:inline">{nextAction.label}</span>
                                </button>
                              );
                            })()}

                            <button
                              type="button"
                              onClick={() => openOrderDetail(order)}
                              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-brand-navy hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Ver y gestionar detalle del pedido"
                            >
                              <Eye className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setStatusChangeOrder(order);
                                setNewStatus(order.status);
                                setCancelReason('');
                                setStatusError(null);
                              }}
                              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-brand-red hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Cambiar estado del pedido"
                            >
                              <RefreshCw className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Paginación */}
        {ordersData && ordersData.totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 flex justify-center">
            <Pagination
              currentPage={page}
              totalPages={ordersData.totalPages}
              totalItems={ordersData.total}
              itemLabel="pedidos"
              onPageChange={(p) => setPage(p)}
            />
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: DETALLE DE ORDEN COMPLETO */}
      {/* ======================================================== */}
      {isDetailOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-8 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-extrabold text-slate-900">
                    Orden #{selectedOrder.orderNumber}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      STATUS_CONFIG[selectedOrder.status]?.bg
                    } ${STATUS_CONFIG[selectedOrder.status]?.text} ${
                      STATUS_CONFIG[selectedOrder.status]?.border
                    }`}
                  >
                    {STATUS_CONFIG[selectedOrder.status]?.label || selectedOrder.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Emitida el {formatDate(selectedOrder.createdAt)}
                </p>
              </div>

              <button
                onClick={() => setIsDetailOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-grow text-xs">
              {/* Control Rápido de Estado (Seguimiento igual al cliente) */}
              <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Progreso del Pedido (Control de Estados)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusChangeOrder(selectedOrder);
                      setNewStatus(selectedOrder.status);
                      setCancelReason('');
                      setStatusError(null);
                    }}
                    className="text-[11px] font-bold text-brand-red hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Selector completo / Cancelar</span>
                  </button>
                </div>

                {selectedOrder.status === OrderStatus.CANCELLED ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                    <span>Este pedido está <strong>Cancelado</strong>. Podés reactivarlo desde el selector completo si fue un error.</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ORDER_FLOW_STEPS.map((step, idx) => {
                      const currentIdx = getFlowStepIndex(selectedOrder.status);
                      const stepIdx = idx + 1;
                      const isDone = stepIdx < currentIdx;
                      const isCurrent = stepIdx === currentIdx;
                      const StepIcon = step.icon;
                      const isQuickBusy = quickStatusLoadingId === selectedOrder.id;

                      return (
                        <button
                          key={step.status}
                          type="button"
                          disabled={isQuickBusy || isCurrent}
                          onClick={() => handleQuickStatusChange(selectedOrder, step.status)}
                          className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2 ${
                            isCurrent
                              ? 'border-brand-red bg-red-50/70 text-brand-red font-extrabold cursor-default'
                              : isDone
                              ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-100/70 font-bold cursor-pointer'
                              : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-brand-navy/40 hover:bg-white font-semibold cursor-pointer'
                          } disabled:opacity-70`}
                        >
                          <div
                            className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${
                              isCurrent
                                ? 'bg-brand-red text-white'
                                : isDone
                                ? 'bg-emerald-500 text-white'
                                : 'bg-white border border-slate-300 text-slate-400'
                            }`}
                          >
                            {isDone ? <Check className="h-3.5 w-3.5" /> : <StepIcon className="h-3.5 w-3.5" />}
                          </div>
                          <span className="truncate text-[11px]">{step.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Datos de Facturación del Cliente */}
              <div className="p-4 rounded-2xl border border-brand-navy/15 bg-brand-navy/[0.03] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-brand-navy uppercase tracking-wider inline-flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5" />
                    <span>Datos de Facturación (para cargar en sistema)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyText(formatBillingSummary(selectedOrder), 'billing-all')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedField === 'billing-all' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        <span className="text-emerald-700">Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 text-slate-400" />
                        <span>Copiar resumen</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Nombre / Razón Social
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 break-words">
                        {selectedOrder.customerName}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(selectedOrder.customerName, 'billing-name')}
                        className="p-1 rounded-md text-slate-400 hover:text-brand-navy hover:bg-slate-100 shrink-0 cursor-pointer"
                        title="Copiar nombre"
                      >
                        {copiedField === 'billing-name' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      CUIL / CUIT
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      {selectedOrder.customerCuilCuit || selectedOrder.customerBilling?.cuilCuit ? (
                        <>
                          <span className="font-mono font-extrabold text-slate-900 text-sm">
                            {selectedOrder.customerCuilCuit || selectedOrder.customerBilling?.cuilCuit}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                selectedOrder.customerCuilCuit ||
                                  selectedOrder.customerBilling?.cuilCuit ||
                                  '',
                                'billing-cuil'
                              )
                            }
                            className="p-1 rounded-md text-slate-400 hover:text-brand-navy hover:bg-slate-100 shrink-0 cursor-pointer"
                            title="Copiar CUIL/CUIT"
                          >
                            {copiedField === 'billing-cuil' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </>
                      ) : (
                        <span className="text-amber-700 font-semibold">
                          Sin CUIL/CUIT cargado en el perfil
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-1 sm:col-span-2">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Domicilio Fiscal (perfil del cliente)
                    </span>
                    {(() => {
                      const b = selectedOrder.customerBilling;
                      const parts = [
                        b?.address,
                        b?.city,
                        b?.province,
                        b?.postalCode ? `CP ${b.postalCode}` : null,
                      ].filter(Boolean);
                      const fullAddress = parts.join(', ');

                      if (!fullAddress) {
                        return (
                          <span className="text-slate-500">
                            Sin domicilio fiscal cargado (revisá la dirección de entrega abajo).
                          </span>
                        );
                      }

                      return (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 break-words">
                            {fullAddress}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(fullAddress, 'billing-addr')}
                            className="p-1 rounded-md text-slate-400 hover:text-brand-navy hover:bg-slate-100 shrink-0 cursor-pointer"
                            title="Copiar domicilio fiscal"
                          >
                            {copiedField === 'billing-addr' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Bloque 1: Datos del Comprador y Envío (Editables) */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Comprador y Datos de Entrega
                  </span>
                  {!isEditingDelivery && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditShippingType(selectedOrder.shippingType);
                        setEditShippingAddress(selectedOrder.shippingAddress || '');
                        setEditShippingCity(selectedOrder.shippingCity || '');
                        setEditShippingPostalCode(selectedOrder.shippingPostalCode || '');
                        setEditCustomerPhone(selectedOrder.customerPhone || '');
                        setEditNotes(selectedOrder.notes || '');
                        setEditError(null);
                        setIsEditingDelivery(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-navy hover:text-brand-red cursor-pointer"
                    >
                      <Edit2 className="h-3 w-3" />
                      <span>Editar entrega / notas</span>
                    </button>
                  )}
                </div>

                {!isEditingDelivery ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <p className="font-bold text-slate-900 text-sm">{selectedOrder.customerName}</p>
                      <p className="text-slate-600 flex items-center gap-1.5 break-all">
                        <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>{selectedOrder.customerEmail}</span>
                      </p>
                      {selectedOrder.customerPhone && (
                        <p className="text-slate-600 flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{selectedOrder.customerPhone}</span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-semibold text-slate-800 flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-brand-red shrink-0 mt-0.5" />
                        <span>
                          {selectedOrder.shippingAddress || 'Retiro en Sucursal / Local'}
                          {selectedOrder.shippingCity && `, ${selectedOrder.shippingCity}`}
                          {selectedOrder.shippingPostalCode && ` (CP: ${selectedOrder.shippingPostalCode})`}
                        </span>
                      </p>
                      <p className="text-slate-500 text-[11px]">
                        Tipo de envío:{' '}
                        <span className="font-semibold text-slate-700">
                          {selectedOrder.shippingType === ShippingType.LOCAL_FREE
                            ? 'Retiro en Sucursal (Gratis)'
                            : selectedOrder.shippingType === ShippingType.LOCAL_PAID
                            ? 'Envío Local'
                            : 'Envío a Convenir / Encomienda'}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSaveOrderDetails} className="space-y-3 pt-1">
                    {editError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{editError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="admin-edit-shipping-type" className="text-[10px] font-bold uppercase text-slate-500 block">
                          Modalidad de entrega
                        </label>
                        <select
                          id="admin-edit-shipping-type"
                          value={editShippingType}
                          onChange={(e) => setEditShippingType(e.target.value as ShippingType)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 font-semibold"
                        >
                          <option value={ShippingType.LOCAL_FREE}>Retiro en Sucursal (Gratis)</option>
                          <option value={ShippingType.LOCAL_PAID}>Envío Local</option>
                          <option value={ShippingType.REMOTE}>Envío a Convenir / Encomienda</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="admin-edit-phone" className="text-[10px] font-bold uppercase text-slate-500 block">
                          Teléfono de contacto
                        </label>
                        <input
                          id="admin-edit-phone"
                          type="text"
                          value={editCustomerPhone}
                          onChange={(e) => setEditCustomerPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label htmlFor="admin-edit-address" className="text-[10px] font-bold uppercase text-slate-500 block">
                          Dirección de entrega
                        </label>
                        <input
                          id="admin-edit-address"
                          type="text"
                          required
                          value={editShippingAddress}
                          onChange={(e) => setEditShippingAddress(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="admin-edit-city" className="text-[10px] font-bold uppercase text-slate-500 block">
                          Localidad / Ciudad
                        </label>
                        <input
                          id="admin-edit-city"
                          type="text"
                          required
                          value={editShippingCity}
                          onChange={(e) => setEditShippingCity(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="admin-edit-cp" className="text-[10px] font-bold uppercase text-slate-500 block">
                          Código Postal
                        </label>
                        <input
                          id="admin-edit-cp"
                          type="text"
                          required
                          value={editShippingPostalCode}
                          onChange={(e) => setEditShippingPostalCode(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label htmlFor="admin-edit-notes" className="text-[10px] font-bold uppercase text-slate-500 block">
                          Observaciones visibles para el cliente (ej. transporte, número de seguimiento, horario de retiro)
                        </label>
                        <textarea
                          id="admin-edit-notes"
                          rows={2}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Ej: Listo para retirar en sucursal o Despachado por transporte..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 resize-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        Al guardar cambios, se enviará un correo automático al cliente con la actualización.
                      </span>
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          disabled={editSaving}
                          onClick={() => setIsEditingDelivery(false)}
                          className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={editSaving}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-brand-red text-white text-xs font-bold hover:bg-brand-red-dark disabled:opacity-50 cursor-pointer"
                        >
                          {editSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                          <span>Guardar Cambios</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {/* Bloque 2: Información de Pago */}
              <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Información de Pago
                </span>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {selectedOrder.paymentMethod === PaymentMethod.TRANSFER ? (
                      <Landmark className="h-4 w-4 text-brand-navy" />
                    ) : (
                      <CreditCard className="h-4 w-4 text-brand-red" />
                    )}
                    <span className="font-bold text-slate-800">
                      {selectedOrder.paymentMethod === PaymentMethod.TRANSFER
                        ? 'Transferencia Bancaria'
                        : 'Tarjeta de Crédito / Débito'}
                    </span>
                  </div>
                </div>

                {selectedOrder.bankAccount && (
                  <div className="pt-2 text-[11px] text-slate-600 border-t border-slate-100 space-y-0.5">
                    <p>
                      <strong>Banco:</strong> {selectedOrder.bankAccount.bankName}
                    </p>
                    <p>
                      <strong>Alias:</strong> {selectedOrder.bankAccount.alias} |{' '}
                      <strong>CBU:</strong> {selectedOrder.bankAccount.cbu}
                    </p>
                    <p>
                      <strong>Titular:</strong> {selectedOrder.bankAccount.accountHolder}
                    </p>
                  </div>
                )}
              </div>

              {/* Bloque 3: Productos Solicitados */}
              <div className="space-y-3">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Productos ({selectedOrder.items?.length || 0})
                </span>
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
                  {selectedOrder.items?.map((item) => (
                    <div key={item.id} className="p-3.5 flex items-center justify-between gap-4 bg-white">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-11 w-11 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                          <img
                            src={item.imageUrl || '/images/logo/isotipo.svg'}
                            alt={item.productName}
                            className="max-h-full max-w-full object-contain"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = '/images/logo/isotipo.svg';
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 text-xs truncate">
                            {item.productName}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Código: {item.sku} | Cantidad: <strong className="text-slate-700">{item.quantity}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-bold text-slate-900 text-xs">
                          {formatCurrency(Number(item.total))}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatCurrency(Number(item.unitPrice))} c/u
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bloque 4: Resumen de Totales */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal productos:</span>
                  <span className="font-semibold">{formatCurrency(Number(selectedOrder.subtotal))}</span>
                </div>
                {Number(selectedOrder.bankDiscount) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Descuento bancario:</span>
                    <span className="font-semibold">
                      -{formatCurrency(Number(selectedOrder.bankDiscount))}
                    </span>
                  </div>
                )}
                {Number(selectedOrder.shippingCost) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Costo de envío:</span>
                    <span className="font-semibold">
                      +{formatCurrency(Number(selectedOrder.shippingCost))}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Final:</span>
                  <span className="text-brand-red">{formatCurrency(Number(selectedOrder.total))}</span>
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="p-3.5 bg-yellow-50/70 border border-yellow-200/80 rounded-2xl">
                  <span className="text-[10px] font-bold text-yellow-800 uppercase tracking-wider block mb-1">
                    Observaciones del Pedido (visibles para el cliente):
                  </span>
                  <p className="text-xs text-yellow-900 whitespace-pre-line">{selectedOrder.notes}</p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>Imprimir Comprobante</span>
              </button>

              <div className="flex items-center gap-2">
                {selectedOrder.status === OrderStatus.PENDING_CONFIRMATION && (
                  <button
                    onClick={() => {
                      setConfirmTransferOrder(selectedOrder);
                      if (selectedOrder.bankAccount?.id) {
                        setSelectedBankId(selectedOrder.bankAccount.id);
                      } else if (bankAccounts.length > 0) {
                        setSelectedBankId(bankAccounts[0].id);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Confirmar Transferencia</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsDetailOpen(false)}
                  className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: CONFIRMAR TRANSFERENCIA BANCARIA */}
      {/* ======================================================== */}
      {confirmTransferOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
              <div className="flex items-center gap-2 text-amber-800">
                <Landmark className="h-5 w-5" />
                <h3 className="text-base font-extrabold">Confirmar Transferencia</h3>
              </div>
              <button
                onClick={() => setConfirmTransferOrder(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmTransferSubmit} className="p-6 space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p>
                  Estás a punto de confirmar el pago de la orden{' '}
                  <strong className="font-mono">#{confirmTransferOrder.orderNumber}</strong>.
                </p>
                <p>
                  Monto a validar:{' '}
                  <strong className="text-sm font-black text-amber-950">
                    {formatCurrency(Number(confirmTransferOrder.total))}
                  </strong>
                </p>
                <p className="text-[11px] text-amber-700 pt-1">
                  Al confirmar, la orden pasará a estado <strong>PAGADO</strong> y se notificará automáticamente al comprador por correo.
                </p>
              </div>

              {confirmError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{confirmError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Cuenta bancaria donde ingresó el dinero:
                </label>
                {bankAccounts.length === 0 ? (
                  <p className="text-xs text-rose-500">
                    No hay cuentas bancarias activas cargadas.
                  </p>
                ) : (
                  <select
                    value={selectedBankId}
                    onChange={(e) => setSelectedBankId(e.target.value)}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 font-semibold outline-none focus:border-brand-red cursor-pointer"
                  >
                    {bankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} - Alias: {b.alias} (CBU: {b.cbu})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmTransferOrder(null)}
                  disabled={confirmLoading}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={confirmLoading || !selectedBankId}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {confirmLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>Aprobar Pago</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: CAMBIAR ESTADO DE LA ORDEN */}
      {/* ======================================================== */}
      {statusChangeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-800">
                Cambiar Estado del Pedido
              </h3>
              <button
                onClick={() => setStatusChangeOrder(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleStatusChangeSubmit} className="p-6 space-y-4">
              <div className="text-xs text-slate-600">
                Modificando el estado de la orden{' '}
                <strong className="font-mono text-slate-900">
                  #{statusChangeOrder.orderNumber}
                </strong>
                .
              </div>

              {statusError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{statusError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Selecciona el nuevo estado:
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as OrderStatus)}
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 font-semibold outline-none focus:border-brand-red cursor-pointer"
                >
                  <option value={OrderStatus.PENDING_GATEWAY}>Esperando Pago (Tarjeta)</option>
                  <option value={OrderStatus.PENDING_CONFIRMATION}>Pendiente de Transferencia</option>
                  <option value={OrderStatus.PENDING_PAYMENT}>Esperando Confirmación de Pago</option>
                  <option value={OrderStatus.PAID}>Pago Confirmado</option>
                  <option value={OrderStatus.PACKED}>En Preparación (Empaquetado)</option>
                  <option value={OrderStatus.SHIPPED}>En Camino (Despachado)</option>
                  <option value={OrderStatus.DELIVERED}>Entregado al Cliente</option>
                  <option value={OrderStatus.CANCELLED}>Cancelado</option>
                </select>
              </div>

              {statusChangeOrder.status === OrderStatus.CANCELLED &&
                newStatus !== '' &&
                newStatus !== OrderStatus.CANCELLED && (
                  <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 text-[11px] rounded-xl leading-relaxed flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Control de stock:</strong> Al reactivar un pedido cancelado, el sistema volverá a descontar automáticamente las unidades de los productos si hay stock disponible.
                    </span>
                  </div>
                )}

              {newStatus !== '' &&
                newStatus !== statusChangeOrder.status &&
                newStatus !== OrderStatus.CANCELLED && (
                  <div className="p-3 bg-blue-50 border border-blue-200 text-blue-900 text-[11px] rounded-xl leading-relaxed flex items-start gap-2">
                    <Mail className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>Aviso automático:</strong> Al guardar el nuevo estado, se enviará un correo al cliente informando la actualización de su pedido.
                    </span>
                  </div>
                )}

              {newStatus === OrderStatus.CANCELLED && (
                <div className="space-y-3">
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-[11px] rounded-xl leading-relaxed flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Atención:</strong> Al cancelar el pedido, los productos reservados serán devueltos automáticamente al stock disponible y se notificará al cliente por correo.
                    </span>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-cancel-reason" className="text-xs font-bold text-slate-700 block">
                      Motivo de cancelación (opcional, visible en el correo al cliente):
                    </label>
                    <textarea
                      id="admin-cancel-reason"
                      rows={2}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Ej: Cancelado a solicitud del cliente"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 resize-none"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusChangeOrder(null)}
                  disabled={statusLoading}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={statusLoading || !newStatus}
                  className="px-5 py-2 rounded-xl bg-brand-navy hover:bg-brand-navy-light text-white font-bold text-xs shadow-md shadow-brand-navy/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {statusLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  <span>Guardar Estado</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
