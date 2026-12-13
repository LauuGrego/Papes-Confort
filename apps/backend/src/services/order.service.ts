import { prisma } from '@papes-confort/database';
import {
  CreateOrderPayload,
  OrderDetailDto,
  OrderItemDetailDto,
  PaymentResult,
  AdminOrderFilters,
  PaginatedResponse,
  DEFAULT_SETTINGS,
  BankAccountDto,
  OrderStatus,
  UpdateAdminOrderPayload,
} from '@papes-confort/shared';
import { Customer, Order, OrderItem, Prisma } from '@prisma/client';
import { env } from '../config/env';
import { getOrCreateCart, getCartWithItems } from './cart.service';
import { isProductOfferActive } from './product.service';
import { createMobbexCheckout } from './mobbex.service';
import {
  sendCustomerPaymentApprovedEmail,
  sendCustomerTransferPendingEmail,
  sendCustomerOrderCancelledEmail,
  sendAdminNewPaidOrderNotificationEmail,
  sendCustomerOrderShippedEmail,
  sendCustomerOrderUpdatedEmail,
} from './email.service';

/**
 * Calcula la fecha de expiración para pagos por transferencia considerando horas hábiles.
 * 72 horas hábiles = 3 días hábiles completos (Lunes a Sábado), excluyendo Domingos.
 */
export function calculateBusinessHoursExpiration(startDate: Date, businessHours: number = 72): Date {
  const date = new Date(startDate);
  let remainingHours = businessHours;

  while (remainingHours > 0) {
    const step = Math.min(remainingHours, 24);
    date.setTime(date.getTime() + step * 60 * 60 * 1000);
    remainingHours -= step;

    // Si el día resultante es Domingo (day === 0), saltar 24 hs adicionales para computar solo días hábiles
    if (date.getDay() === 0) {
      date.setDate(date.getDate() + 1);
    }
  }

  return date;
}

const CUSTOMER_BILLING_SELECT = {
  cuilCuit: true,
  address: true,
  city: true,
  province: true,
  postalCode: true,
} as const;

// Mapeo de orden a DTO
export function mapOrderToDetailDto(
  order: any,
  items?: any[],
  bankAccount?: any
): OrderDetailDto {
  const rawItems = items || order.items || [];
  const itemDtos: OrderItemDetailDto[] = rawItems.map((item: any) => {
    let imageUrl: string | null = null;
    if (item.product?.images && item.product.images.length > 0) {
      const primary = item.product.images.find((img: any) => img.isPrimary) || item.product.images[0];
      imageUrl = primary?.url || null;
    }

    return {
      id: item.id,
      productId: item.productId,
      productName: item.productNameSnapshot || item.product?.name || 'Producto',
      sku: item.skuSnapshot || item.product?.sku || '',
      imageUrl,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      discount: Number(item.discount),
      total: Number(item.total),
    };
  });

  const rawBankAccount = bankAccount || order.bankAccount;
  const bankAccountDto: BankAccountDto | null = rawBankAccount
    ? {
      id: rawBankAccount.id,
      alias: rawBankAccount.alias,
      cbu: rawBankAccount.cbu,
      bankName: rawBankAccount.bankName,
      accountHolder: rawBankAccount.accountHolder,
      isActive: rawBankAccount.isActive,
    }
    : null;

  const customerBilling = order.customer
    ? {
      cuilCuit: order.customer.cuilCuit ?? null,
      address: order.customer.address ?? null,
      city: order.customer.city ?? null,
      province: order.customer.province ?? null,
      postalCode: order.customer.postalCode ?? null,
    }
    : null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    shippingType: order.shippingType,
    subtotal: Number(order.subtotal),
    shippingCost: Number(order.shippingCost),
    bankDiscount: Number(order.bankDiscount),
    total: Number(order.total),
    customerEmail: order.customerEmail,
    customerName: order.customerName,
    customerPhone: order.customerPhone || '',
    customerCuilCuit: order.customer?.cuilCuit ?? null,
    customerBilling,
    shippingAddress: order.shippingAddress,
    shippingCity: order.shippingCity,
    shippingPostalCode: order.shippingPostalCode,
    notes: order.notes,
    gatewayCheckoutId: order.gatewayCheckoutId,
    installmentsCount: order.installmentsCount,
    paymentStatus: order.paymentStatus,
    bankAccount: bankAccountDto,
    items: itemDtos,
    createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : order.createdAt,
    updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : order.updatedAt,
  };
}

/**
 * Genera un número de orden único con formato PC-YYYYMMDD-XXXX
 */
function generateOrderNumber(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `PC-${dateStr}-${randomSuffix}`;
}

/**
 * Obtiene el valor numérico de un setting de base de datos o el valor por defecto
 */
async function getSettingNumber(key: string, defaultValue: number): Promise<number> {
  try {
    const setting = await prisma.setting.findUnique({ where: { key } });
    if (setting?.value) {
      const val = parseFloat(setting.value);
      if (!isNaN(val)) return val;
    }
  } catch { }
  return defaultValue;
}

/**
 * Obtiene el valor string de un setting de base de datos o el valor por defecto
 */
async function getSettingString(key: string, defaultValue: string): Promise<string> {
  try {
    const setting = await prisma.setting.findUnique({ where: { key } });
    if (setting?.value) return setting.value;
  } catch { }
  return defaultValue;
}

/**
 * 1. Crear Orden desde el Carrito del Cliente
 */
export async function createOrderFromCart(
  customer: Customer,
  sessionId: string,
  payload: CreateOrderPayload,
  originUrl?: string
): Promise<{ order: OrderDetailDto; paymentUrl: string | null; bankAccount?: BankAccountDto }> {
  // 1. Obtener carrito activo del cliente o sesión
  const cart = await getOrCreateCart(sessionId, customer.id);
  const cartItems = await getCartWithItems(cart.id);

  if (!cartItems || cartItems.length === 0) {
    const error: any = new Error('El carrito de compras está vacío.');
    error.statusCode = 400;
    throw error;
  }

  // 1.1 Validar restricción comercial de Outlet (solo Transferencia Bancaria)
  const hasOutletProduct = cartItems.some(
    (item) =>
      item.product.productType === 'OUTLET' ||
      item.product.productFamily?.slug === 'outlet' ||
      item.product.productFamily?.slug?.toLowerCase()?.includes('outlet') ||
      item.product.productFamily?.name?.toUpperCase()?.includes('OUTLET') ||
      (typeof item.product.specs === 'object' && item.product.specs !== null && String((item.product.specs as any).rubro || '').toLowerCase().includes('outlet'))
  );

  if (hasOutletProduct && payload.paymentMethod !== 'TRANSFER') {
    const error: any = new Error(
      'El pedido contiene artículos del rubro Outlet. Por política de liquidación y oportunidad, únicamente admiten pago mediante Transferencia Bancaria.'
    );
    error.statusCode = 400;
    throw error;
  }

  // 2. Revalidar precio y stock de cada ítem
  let calculatedSubtotal = 0;
  const verifiedItems: Array<{
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    discountPercent: number;
    total: number;
    product: any;
  }> = [];

  for (const item of cartItems) {
    const product = item.product;
    if (!product || !product.isActive || product.deletedAt) {
      const error: any = new Error(`El producto "${product?.name || 'seleccionado'}" ya no se encuentra disponible.`);
      error.statusCode = 409;
      throw error;
    }

    if (item.quantity > product.stock) {
      const error: any = new Error(
        `Stock insuficiente para "${product.name}". Solicitadas: ${item.quantity}, disponibles: ${product.stock}.`
      );
      error.statusCode = 409;
      throw error;
    }

    const basePrice = Number(product.basePrice);
    const listPrice =
      product.listPrice !== null && product.listPrice !== undefined && Number(product.listPrice) > 0
        ? Number(product.listPrice)
        : (basePrice > 0 ? Math.round(basePrice * 1.25 * 100) / 100 : basePrice);
    const isOffer = isProductOfferActive(product);
    const offerDiscount = isOffer ? (Number(product.discountPercent) || 0) : 0;

    // Transferencia usa precio contado/oferta; tarjeta (débito o crédito) usa precio de lista (tachado)
    const transferUnitPrice =
      isOffer && basePrice < listPrice
        ? basePrice
        : (offerDiscount > 0 ? listPrice * (1 - offerDiscount / 100) : basePrice);
    const isCardPayment = payload.paymentMethod === 'CARD';
    const unitPrice = isCardPayment ? listPrice : transferUnitPrice;
    const appliedDiscountPercent = isCardPayment ? 0 : offerDiscount;
    const itemTotal = Math.round(unitPrice * item.quantity * 100) / 100;
    calculatedSubtotal = Math.round((calculatedSubtotal + itemTotal) * 100) / 100;

    verifiedItems.push({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      quantity: item.quantity,
      unitPrice,
      discountPercent: appliedDiscountPercent,
      total: itemTotal,
      product,
    });
  }

  // 3. Costo de envío según shippingType
  let shippingCost = 0;
  if (payload.shippingType === 'LOCAL_PAID') {
    shippingCost = await getSettingNumber('local_shipping_cost', DEFAULT_SETTINGS.local_shipping_cost);
  }

  const calculatedTotal = calculatedSubtotal + shippingCost;

  // 4. Expiración de reserva según método de pago
  const now = new Date();
  let gatewayExpiresAt: Date;
  let reservationMinutes = 15;

  if (payload.paymentMethod === 'CARD') {
    reservationMinutes = await getSettingNumber(
      'gateway_reservation_minutes',
      env.MOBBEX_TIMEOUT_MINUTES || DEFAULT_SETTINGS.gateway_reservation_minutes
    );
    gatewayExpiresAt = new Date(now.getTime() + reservationMinutes * 60 * 1000);
  } else {
    const transferHours = await getSettingNumber(
      'transfer_expiration_hours',
      DEFAULT_SETTINGS.transfer_expiration_hours
    );
    gatewayExpiresAt = calculateBusinessHoursExpiration(now, transferHours);
  }

  // 5. Transacción atómica: descontar stock, crear Order y OrderItems, y cerrar carrito
  let createdOrder: Order;
  let createdOrderItems: OrderItem[];

  try {
    const result = await prisma.$transaction(async (tx) => {
      // a. Descontar stock atómicamente con condición gte
      for (const item of verifiedItems) {
        const updateRes = await tx.product.updateMany({
          where: {
            id: item.productId,
            stock: { gte: item.quantity },
          },
          data: {
            stock: { decrement: item.quantity },
          },
        });

        if (updateRes.count === 0) {
          const err: any = new Error(
            `No hay suficiente stock para completar la compra de "${item.productName}".`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      // b. Crear orden
      const initialStatus =
        payload.paymentMethod === 'CARD' ? OrderStatus.PENDING_GATEWAY : OrderStatus.PENDING_CONFIRMATION;

      const orderNumber = generateOrderNumber();

      const order = await tx.order.create({
        data: {
          orderNumber,
          customerId: customer.id,
          status: initialStatus,
          paymentMethod: payload.paymentMethod,
          shippingType: payload.shippingType,
          subtotal: new Prisma.Decimal(calculatedSubtotal.toFixed(2)),
          shippingCost: new Prisma.Decimal(shippingCost.toFixed(2)),
          bankDiscount: new Prisma.Decimal(0),
          total: new Prisma.Decimal(calculatedTotal.toFixed(2)),
          customerEmail: customer.email,
          customerName: customer.name,
          customerPhone: payload.customerPhone || customer.phone || '',
          shippingAddress: payload.shippingAddress,
          shippingCity: payload.shippingCity,
          shippingPostalCode: payload.shippingPostalCode,
          notes: payload.notes || null,
          gatewayExpiresAt,
        },
      });

      // c. Crear OrderItems con snapshots
      const itemsToCreate = verifiedItems.map((item) => ({
        orderId: order.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(2)),
        discount: new Prisma.Decimal(item.discountPercent.toFixed(2)),
        total: new Prisma.Decimal(item.total.toFixed(2)),
        productNameSnapshot: item.productName,
        skuSnapshot: item.sku,
      }));

      await tx.orderItem.createMany({
        data: itemsToCreate,
      });

      const orderItems = await tx.orderItem.findMany({
        where: { orderId: order.id },
      });

      // d. Si es TRANSFER, vaciar ítems y marcar carrito como ORDERED de inmediato.
      // Si es CARD, conservar el carrito intacto hasta que se apruebe el pago (así si se declina o cancela, no pierde sus productos).
      if (payload.paymentMethod === 'TRANSFER') {
        await tx.cartItem.deleteMany({
          where: { cartId: cart.id },
        });
        await tx.cart.update({
          where: { id: cart.id },
          data: { status: 'ORDERED' },
        });
      }

      return { order, orderItems };
    });

    createdOrder = result.order;
    createdOrderItems = result.orderItems;
  } catch (txError: any) {
    throw txError;
  }

  // 6. Si es con TARJETA (Mobbex): Crear Checkout en pasarela
  if (payload.paymentMethod === 'CARD') {
    if (!env.MOBBEX_API_KEY || !env.MOBBEX_ACCESS_TOKEN) {
      await restoreStockAndCancel(createdOrder.id, 'Pagos con tarjeta en proceso de habilitación');
      const err: any = new Error(
        'Los pagos con tarjeta se encuentran en proceso de habilitación comercial. Por favor selecciona Transferencia Bancaria.'
      );
      err.statusCode = 400;
      throw err;
    }

    const frontendBase = originUrl || env.CORS_ORIGIN || 'http://localhost:3000';
    const returnUrl = `${frontendBase}/pedido/resultado?orderNumber=${encodeURIComponent(createdOrder.orderNumber)}`;

    // Determinar URL de webhook
    const backendBase = env.MOBBEX_WEBHOOK_URL || `${frontendBase.replace(':3000', `:${env.PORT}`)}/api/webhooks/mobbex`;
    const webhookUrl = env.MOBBEX_WEBHOOK_URL || `${backendBase}`;

    try {
      const mobbexRes = await createMobbexCheckout({
        order: createdOrder,
        items: createdOrderItems,
        returnUrl,
        webhookUrl,
        customerIdentification: customer.cuilCuit,
        timeoutMinutes: reservationMinutes,
      });

      // Guardar gatewayCheckoutId y paymentUrl en la orden
      const updatedOrder = await prisma.order.update({
        where: { id: createdOrder.id },
        data: {
          gatewayCheckoutId: mobbexRes.checkoutId,
          paymentUrl: mobbexRes.url,
        },
      });

      const itemsWithProduct = verifiedItems.map((vi, index) => ({
        ...createdOrderItems[index],
        product: vi.product,
      }));

      return {
        order: mapOrderToDetailDto(updatedOrder, itemsWithProduct),
        paymentUrl: mobbexRes.url,
        bankAccount: undefined,
      };
    } catch (mobbexErr: any) {
      console.error('[order.service] Fallo al iniciar checkout con tarjeta:', mobbexErr?.message || mobbexErr);
      await restoreStockAndCancel(createdOrder.id, 'No se pudo iniciar el proceso de pago con tarjeta.');
      const err: any = new Error(
        'No pudimos iniciar el proceso de pago con tarjeta en este momento. Por favor intentalo nuevamente en unos minutos o elegí Transferencia Bancaria.'
      );
      err.statusCode = 502;
      throw err;
    }
  }

  // 7. Si es TRANSFERENCIA: buscar cuenta bancaria activa
  let bankAccountDto: BankAccountDto | undefined;
  const activeBank = await prisma.bankAccount.findFirst({
    where: { isActive: true },
  });

  if (activeBank) {
    await prisma.order.update({
      where: { id: createdOrder.id },
      data: { bankAccountId: activeBank.id },
    });

    bankAccountDto = {
      id: activeBank.id,
      alias: activeBank.alias,
      cbu: activeBank.cbu,
      bankName: activeBank.bankName,
      accountHolder: activeBank.accountHolder,
      isActive: activeBank.isActive,
    };
  }

  const transferInstructions = await getSettingString(
    'bank_transfer_instructions',
    DEFAULT_SETTINGS.bank_transfer_instructions
  );

  // Enviar correo con los datos para la transferencia
  sendCustomerTransferPendingEmail({
    name: customer.name,
    email: customer.email,
    orderNumber: createdOrder.orderNumber,
    total: Number(createdOrder.total),
    bank: bankAccountDto,
    instructions: transferInstructions,
  }).catch(() => { });

  const itemsWithProduct = verifiedItems.map((vi, index) => ({
    ...createdOrderItems[index],
    product: vi.product,
  }));

  return {
    order: mapOrderToDetailDto(createdOrder, itemsWithProduct, bankAccountDto),
    paymentUrl: null,
    bankAccount: bankAccountDto,
  };
}

// Restauración de stock y cancelación atómica
export async function restoreStockAndCancel(orderId: string, reason: string): Promise<Order> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order) {
    throw new Error(`Orden con ID ${orderId} no encontrada`);
  }

  if (order.status === OrderStatus.CANCELLED) {
    return order;
  }

  const currentNotes = order.notes ? `${order.notes} | Cancelación: ${reason}` : `Cancelación: ${reason}`;

  const { updatedOrder, cancelledNow } = await prisma.$transaction(async (tx) => {
    const guard = await tx.order.updateMany({
      where: {
        id: order.id,
        status: { not: OrderStatus.CANCELLED },
      },
      data: {
        status: OrderStatus.CANCELLED,
        cancelledAt: new Date(),
        notes: currentNotes,
        gatewayExpiresAt: null,
      },
    });

    if (guard.count === 0) {
      const existing = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
      return { updatedOrder: existing, cancelledNow: false };
    }

    for (const item of order.items) {
      await tx.product.updateMany({
        where: { id: item.productId },
        data: {
          stock: { increment: item.quantity },
        },
      });
    }

    const fresh = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
    return { updatedOrder: fresh, cancelledNow: true };
  });

  if (cancelledNow) {
    sendCustomerOrderCancelledEmail({
      name: order.customerName,
      email: order.customerEmail,
      orderNumber: order.orderNumber,
      reason,
    }).catch(() => { });
  }

  return updatedOrder;
}

// Aplicación de resultado de pago
export async function applyPaymentResult(
  referenceOrOrderNumber: string,
  result: PaymentResult,
  meta?: {
    paymentId?: string;
    installments?: number;
    cardBrand?: string;
    paymentStatus?: string;
  }
): Promise<Order> {
  const order = await prisma.order.findFirst({
    where: {
      OR: [
        { orderNumber: referenceOrOrderNumber },
        { gatewayCheckoutId: referenceOrOrderNumber },
      ],
    },
    include: { items: true },
  });

  if (!order) {
    throw new Error(`Orden no encontrada con referencia: ${referenceOrOrderNumber}`);
  }

  const isRefundOrVoidCode = /^6\d{2}$/.test(String(meta?.paymentStatus || ''));
  const paidFlowStatuses: OrderStatus[] = [
    OrderStatus.PAID,
    OrderStatus.PACKED,
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED,
  ];
  const isPaidFlow = paidFlowStatuses.includes(order.status as OrderStatus);

  if (isPaidFlow) {
    if (result === PaymentResult.REJECTED && isRefundOrVoidCode) {
      const cancelled = await restoreStockAndCancel(
        order.id,
        'El pago fue anulado o devuelto.'
      );

      return prisma.order.update({
        where: { id: cancelled.id },
        data: {
          paymentStatus: meta?.paymentStatus || '601',
          gatewayPaymentId: meta?.paymentId || order.gatewayPaymentId,
        },
      });
    }
    return order;
  }

  if (order.status === OrderStatus.CANCELLED && result === PaymentResult.REJECTED) {
    return order;
  }

  if (result === PaymentResult.APPROVED) {
    let updated: Order;

    if (order.status === OrderStatus.CANCELLED) {
      updated = await prisma.$transaction(async (tx) => {
        const insufficientItems: string[] = [];

        for (const item of order.items) {
          const dec = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (dec.count === 0) {
            insufficientItems.push(`${item.productNameSnapshot} (x${item.quantity})`);
          }
        }

        const lateNote =
          insufficientItems.length > 0
            ? `Pago acreditado tras vencimiento de reserva — verificar stock de: ${insufficientItems.join(', ')}`
            : null;
        const mergedNotes = lateNote
          ? order.notes
            ? `${order.notes} | ${lateNote}`
            : lateNote
          : order.notes;

        return tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.PAID,
            cancelledAt: null,
            gatewayExpiresAt: null,
            gatewayPaymentId: meta?.paymentId || order.gatewayPaymentId,
            installmentsCount: meta?.installments ?? order.installmentsCount,
            paymentStatus: meta?.paymentStatus || '200',
            notes: mergedNotes,
          },
        });
      });
    } else {
      updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.PAID,
          gatewayExpiresAt: null,
          gatewayPaymentId: meta?.paymentId || order.gatewayPaymentId,
          installmentsCount: meta?.installments ?? order.installmentsCount,
          paymentStatus: meta?.paymentStatus || '200',
        },
      });
    }

    if (order.customerId) {
      const activeCarts = await prisma.cart.findMany({
        where: { customerId: order.customerId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (activeCarts.length > 0) {
        const cartIds = activeCarts.map((c) => c.id);
        await prisma.cartItem.deleteMany({ where: { cartId: { in: cartIds } } }).catch(() => {});
        await prisma.cart
          .updateMany({ where: { id: { in: cartIds } }, data: { status: 'ORDERED' } })
          .catch(() => {});
      }
    }

    sendCustomerPaymentApprovedEmail({
      name: order.customerName,
      email: order.customerEmail,
      orderNumber: order.orderNumber,
      total: Number(order.total),
    }).catch(() => { });

    notifyAdminOrderPaid(order.id).catch(() => { });

    return updated;
  }

  if (result === PaymentResult.REJECTED) {
    const cancelled = await restoreStockAndCancel(
      order.id,
      'El pago con tarjeta no pudo ser aprobado.'
    );

    return prisma.order.update({
      where: { id: cancelled.id },
      data: {
        paymentStatus: meta?.paymentStatus || '400',
        gatewayPaymentId: meta?.paymentId || order.gatewayPaymentId,
      },
    });
  }

  return prisma.order.update({
    where: { id: order.id },
    data: {
      status: OrderStatus.PENDING_PAYMENT,
      paymentStatus: meta?.paymentStatus || '302',
    },
  });
}

// Confirmación de transferencia bancaria
export async function confirmTransfer(
  orderId: string,
  adminId: string,
  bankAccountId: string
): Promise<OrderDetailDto> {
  const bankAccount = await prisma.bankAccount.findUnique({
    where: { id: bankAccountId },
  });

  if (!bankAccount) {
    const err: any = new Error('La cuenta bancaria seleccionada no existe.');
    err.statusCode = 400;
    throw err;
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      customer: { select: CUSTOMER_BILLING_SELECT },
      items: {
        include: {
          product: {
            include: { images: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      },
    },
  });

  if (!order) {
    const err: any = new Error('Orden no encontrada');
    err.statusCode = 404;
    throw err;
  }

  if (order.status === OrderStatus.CANCELLED) {
    const err: any = new Error(
      'Este pedido está cancelado y su stock fue devuelto. Para reactivarlo, primero cambiá su estado desde el detalle del pedido.'
    );
    err.statusCode = 409;
    throw err;
  }

  if (order.status === OrderStatus.PAID) {
    return mapOrderToDetailDto(order, order.items, bankAccount);
  }

  const updatedOrder = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: OrderStatus.PAID,
      bankAccountId: bankAccount.id,
      transferConfirmedAt: new Date(),
      transferConfirmedById: adminId,
      gatewayExpiresAt: null,
    },
    include: {
      customer: { select: CUSTOMER_BILLING_SELECT },
      items: {
        include: {
          product: {
            include: { images: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      },
    },
  });

  sendCustomerPaymentApprovedEmail({
    name: order.customerName,
    email: order.customerEmail,
    orderNumber: order.orderNumber,
    total: Number(order.total),
  }).catch(() => { });

  notifyAdminOrderPaid(order.id).catch(() => { });

  return mapOrderToDetailDto(updatedOrder, updatedOrder.items, bankAccount);
}

/**
 * 5. Obtener Detalle de Orden para Cliente (con validación de ownership)
 */
export async function getOrderForCustomer(
  orderNumber: string,
  customerId: string,
  customerEmail: string
): Promise<OrderDetailDto> {
  const order = await prisma.order.findFirst({
    where: {
      orderNumber,
      deletedAt: null,
      OR: [{ customerId }, { customerEmail }],
    },
    include: {
      bankAccount: true,
      items: {
        include: {
          product: {
            include: {
              images: { orderBy: { sortOrder: 'asc' } },
            },
          },
        },
      },
    },
  });

  if (!order) {
    const err: any = new Error('Pedido no encontrado o no tiene permisos para visualizarlo.');
    err.statusCode = 404;
    throw err;
  }

  return mapOrderToDetailDto(order, order.items, order.bankAccount);
}

/**
 * 6. Listado de Órdenes para el Panel de Administrador con Filtros
 */
export async function getAdminOrders(
  filters: AdminOrderFilters
): Promise<PaginatedResponse<OrderDetailDto>> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.max(1, Math.min(100, filters.pageSize || 10));
  const skip = (page - 1) * pageSize;

  const where: Prisma.OrderWhereInput = {
    deletedAt: null,
  };

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.paymentMethod) {
    where.paymentMethod = filters.paymentMethod;
  }

  if (filters.search && filters.search.trim()) {
    const s = filters.search.trim();
    where.OR = [
      { orderNumber: { contains: s, mode: 'insensitive' } },
      { customerName: { contains: s, mode: 'insensitive' } },
      { customerEmail: { contains: s, mode: 'insensitive' } },
      { customerPhone: { contains: s, mode: 'insensitive' } },
      { gatewayCheckoutId: { contains: s, mode: 'insensitive' } },
      { customer: { cuilCuit: { contains: s, mode: 'insensitive' } } },
    ];
  }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: { createdAt: 'desc' },
      include: {
        bankAccount: true,
        customer: { select: CUSTOMER_BILLING_SELECT },
        items: {
          include: {
            product: {
              include: {
                images: { orderBy: { sortOrder: 'asc' } },
              },
            },
          },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  const items = orders.map((o) => mapOrderToDetailDto(o, o.items, o.bankAccount));

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

// Actualización de estado de la orden por administrador
export async function updateAdminOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  _adminId: string,
  reason?: string
): Promise<OrderDetailDto> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      bankAccount: true,
      customer: { select: CUSTOMER_BILLING_SELECT },
      items: {
        include: {
          product: {
            include: { images: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      },
    },
  });

  if (!order) {
    const err: any = new Error('Orden no encontrada');
    err.statusCode = 404;
    throw err;
  }

  if (newStatus === OrderStatus.CANCELLED) {
    const cancelReason = reason?.trim() || 'Cancelado manualmente por administración';
    const cancelled = await restoreStockAndCancel(order.id, cancelReason);
    return mapOrderToDetailDto(
      { ...cancelled, customer: order.customer },
      order.items,
      order.bankAccount
    );
  }

  let updated: typeof order;

  if (order.status === OrderStatus.CANCELLED) {
    updated = await prisma.$transaction(async (tx) => {
      const guard = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.CANCELLED },
        data: {
          status: newStatus,
          cancelledAt: null,
          ...(newStatus === OrderStatus.PAID ? { gatewayExpiresAt: null } : {}),
        },
      });

      if (guard.count === 0) {
        const err: any = new Error('El estado del pedido cambió recientemente. Actualizá la vista e intentá de nuevo.');
        err.statusCode = 409;
        throw err;
      }

      for (const item of order.items) {
        const dec = await tx.product.updateMany({
          where: { id: item.productId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (dec.count === 0) {
          const err: any = new Error(
            `No hay stock suficiente de "${item.productNameSnapshot}" para reactivar este pedido.`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: {
          bankAccount: true,
          customer: { select: CUSTOMER_BILLING_SELECT },
          items: {
            include: {
              product: {
                include: { images: { orderBy: { sortOrder: 'asc' } } },
              },
            },
          },
        },
      });
    });
  } else {
    updated = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: newStatus,
        ...(newStatus === OrderStatus.PAID ? { gatewayExpiresAt: null } : {}),
      },
      include: {
        bankAccount: true,
        customer: { select: CUSTOMER_BILLING_SELECT },
        items: {
          include: {
            product: {
              include: { images: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
      },
    });
  }

  const wasAlreadyPaidFlow = ['PAID', 'PACKED', 'SHIPPED', 'DELIVERED'].includes(order.status);
  const statusChanged = newStatus !== order.status;
  let customerNotified = false;

  if (newStatus === OrderStatus.PAID && !wasAlreadyPaidFlow) {
    if (order.customerId) {
      const activeCarts = await prisma.cart.findMany({
        where: { customerId: order.customerId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (activeCarts.length > 0) {
        const cartIds = activeCarts.map((c) => c.id);
        await prisma.cartItem.deleteMany({ where: { cartId: { in: cartIds } } }).catch(() => {});
        await prisma.cart
          .updateMany({ where: { id: { in: cartIds } }, data: { status: 'ORDERED' } })
          .catch(() => {});
      }
    }

    sendCustomerPaymentApprovedEmail({
      name: updated.customerName,
      email: updated.customerEmail,
      orderNumber: updated.orderNumber,
      total: Number(updated.total),
    }).catch(() => {});
    customerNotified = true;

    notifyAdminOrderPaid(order.id).catch(() => {});
  }

  if (newStatus === OrderStatus.SHIPPED && statusChanged) {
    sendCustomerOrderShippedEmail({
      name: updated.customerName,
      email: updated.customerEmail,
      orderNumber: updated.orderNumber,
      shippingType: updated.shippingType,
      shippingAddress: updated.shippingAddress,
      shippingCity: updated.shippingCity,
      shippingPostalCode: updated.shippingPostalCode,
      customerPhone: updated.customerPhone,
      items: updated.items.map((i) => ({
        name: i.productNameSnapshot,
        sku: i.skuSnapshot,
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
        total: Number(i.total),
      })),
      total: Number(updated.total),
      notes: updated.notes,
    }).catch((err) => {
      console.warn(`[order.service] No se pudo enviar email de despacho para orden #${updated.orderNumber}:`, err?.message || err);
    });
    customerNotified = true;
  }

  if (statusChanged && !customerNotified) {
    sendCustomerOrderUpdatedEmail({
      name: updated.customerName,
      email: updated.customerEmail,
      orderNumber: updated.orderNumber,
      status: updated.status,
      statusChanged: true,
      shippingType: updated.shippingType,
      shippingAddress: updated.shippingAddress,
      shippingCity: updated.shippingCity,
      shippingPostalCode: updated.shippingPostalCode,
      customerPhone: updated.customerPhone,
      notes: updated.notes,
    }).catch((err) => {
      console.warn(`[order.service] No se pudo enviar email de actualización para orden #${updated.orderNumber}:`, err?.message || err);
    });
  }

  return mapOrderToDetailDto(updated, updated.items, updated.bankAccount);
}

// Actualización de datos de entrega y observaciones por administrador
export async function updateAdminOrderDetails(
  orderId: string,
  payload: UpdateAdminOrderPayload
): Promise<OrderDetailDto> {
  const existing = await prisma.order.findUnique({ where: { id: orderId } });

  if (!existing) {
    const err: any = new Error('Orden no encontrada');
    err.statusCode = 404;
    throw err;
  }

  const nextShippingType = payload.shippingType ?? existing.shippingType;
  const nextShippingAddress =
    payload.shippingAddress !== undefined ? payload.shippingAddress.trim() : existing.shippingAddress;
  const nextShippingCity =
    payload.shippingCity !== undefined ? payload.shippingCity.trim() : existing.shippingCity;
  const nextShippingPostalCode =
    payload.shippingPostalCode !== undefined ? payload.shippingPostalCode.trim() : existing.shippingPostalCode;
  const nextCustomerPhone =
    payload.customerPhone !== undefined ? payload.customerPhone.trim() : existing.customerPhone;
  const nextNotes =
    payload.notes !== undefined
      ? payload.notes && payload.notes.trim()
        ? payload.notes.trim()
        : null
      : existing.notes;

  const updated = await prisma.order.update({
    where: { id: orderId },
    data: {
      ...(payload.shippingType !== undefined ? { shippingType: nextShippingType } : {}),
      ...(payload.shippingAddress !== undefined ? { shippingAddress: nextShippingAddress } : {}),
      ...(payload.shippingCity !== undefined ? { shippingCity: nextShippingCity } : {}),
      ...(payload.shippingPostalCode !== undefined ? { shippingPostalCode: nextShippingPostalCode } : {}),
      ...(payload.customerPhone !== undefined ? { customerPhone: nextCustomerPhone } : {}),
      ...(payload.notes !== undefined ? { notes: nextNotes } : {}),
    },
    include: {
      bankAccount: true,
      customer: { select: CUSTOMER_BILLING_SELECT },
      items: {
        include: {
          product: {
            include: { images: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      },
    },
  });

  const formatShippingLabel = (type: string) =>
    type === 'LOCAL_FREE'
      ? 'Retiro en Sucursal (Gratis)'
      : type === 'LOCAL_PAID'
      ? 'Envío Local a Domicilio'
      : 'Envío a Convenir / Encomienda';

  const changes: Array<{ label: string; value: string }> = [];

  if (nextShippingType !== existing.shippingType) {
    changes.push({ label: 'Modalidad de entrega', value: formatShippingLabel(nextShippingType) });
  }

  if (
    nextShippingAddress !== existing.shippingAddress ||
    nextShippingCity !== existing.shippingCity ||
    nextShippingPostalCode !== existing.shippingPostalCode
  ) {
    changes.push({
      label: 'Dirección de entrega',
      value: `${nextShippingAddress}, ${nextShippingCity} (CP ${nextShippingPostalCode})`,
    });
  }

  if (nextCustomerPhone !== existing.customerPhone) {
    changes.push({
      label: 'Teléfono de contacto',
      value: nextCustomerPhone || 'Sin especificar',
    });
  }

  if (nextNotes !== existing.notes) {
    changes.push({
      label: 'Observaciones',
      value: nextNotes || 'Se quitaron las observaciones anteriores',
    });
  }

  if (changes.length > 0) {
    sendCustomerOrderUpdatedEmail({
      name: updated.customerName,
      email: updated.customerEmail,
      orderNumber: updated.orderNumber,
      status: updated.status,
      statusChanged: false,
      changes,
      shippingType: updated.shippingType,
      shippingAddress: updated.shippingAddress,
      shippingCity: updated.shippingCity,
      shippingPostalCode: updated.shippingPostalCode,
      customerPhone: updated.customerPhone,
      notes: updated.notes,
    }).catch((err) => {
      console.warn(`[order.service] No se pudo enviar email de edición para orden #${updated.orderNumber}:`, err?.message || err);
    });
  }

  return mapOrderToDetailDto(updated, updated.items, updated.bankAccount);
}

/**
 * Notifica al administrador (Ale) con el detalle completo del pedido para facturar manualmente en GesCom
 */
export async function notifyAdminOrderPaid(orderId: string): Promise<void> {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        customer: true,
        items: true,
      },
    });

    if (!order) return;

    let adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || process.env.ADMIN_EMAIL;
    if (!adminEmail) {
      const adminUser = await prisma.user.findFirst({
        where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true },
        select: { email: true },
        orderBy: { createdAt: 'asc' },
      });
      adminEmail = adminUser?.email || 'papesconfort@gmail.com';
    }

    await sendAdminNewPaidOrderNotificationEmail({
      to: adminEmail,
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      customerCuilCuit: order.customer?.cuilCuit,
      shippingType: order.shippingType,
      shippingAddress: order.shippingAddress,
      shippingCity: order.shippingCity,
      shippingPostalCode: order.shippingPostalCode,
      paymentMethod: order.paymentMethod,
      installmentsCount: order.installmentsCount,
      subtotal: Number(order.subtotal),
      shippingCost: Number(order.shippingCost),
      bankDiscount: Number(order.bankDiscount),
      total: Number(order.total),
      notes: order.notes,
      items: order.items.map((i) => ({
        sku: i.skuSnapshot,
        name: i.productNameSnapshot,
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
        total: Number(i.total),
      })),
    });

    if (!order.notificationSentAt) {
      await prisma.order.update({
        where: { id: order.id },
        data: { notificationSentAt: new Date() },
      });
    }
  } catch (err: any) {
    console.warn(`[order.service] No se pudo enviar notificación de nuevo pedido a administración:`, err?.message || err);
  }
}

