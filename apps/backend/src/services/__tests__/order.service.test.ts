import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  mapOrderToDetailDto,
  applyPaymentResult,
  restoreStockAndCancel,
  updateAdminOrderStatus,
  updateAdminOrderDetails,
  createOrderFromCart,
} from '../order.service';
import { OrderStatus, PaymentMethod, PaymentResult, ShippingType } from '@papes-confort/shared';
import { prisma } from '@papes-confort/database';
import { sendCustomerOrderUpdatedEmail } from '../email.service';
import { getOrCreateCart, getCartWithItems } from '../cart.service';
import { createMobbexCheckout } from '../mobbex.service';

vi.mock('../cart.service', () => ({
  getOrCreateCart: vi.fn(),
  getCartWithItems: vi.fn(),
}));

vi.mock('../mobbex.service', () => ({
  createMobbexCheckout: vi.fn(),
}));

vi.mock('../../config/env', () => ({
  env: {
    MOBBEX_API_KEY: 'test-api-key',
    MOBBEX_ACCESS_TOKEN: 'test-access-token',
    MOBBEX_TIMEOUT_MINUTES: 15,
    CORS_ORIGIN: 'https://papesconfort.com.ar',
    PORT: 4000,
  },
}));

vi.mock('@papes-confort/database', () => ({
  prisma: {
    order: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    product: {
      updateMany: vi.fn(),
    },
    cart: {
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(),
    },
    cartItem: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
    bankAccount: {
      findFirst: vi.fn(),
    },
    setting: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('../email.service', () => ({
  sendCustomerOrderCreatedEmail: vi.fn().mockResolvedValue(undefined),
  sendCustomerPaymentApprovedEmail: vi.fn().mockResolvedValue(undefined),
  sendCustomerTransferPendingEmail: vi.fn().mockResolvedValue(undefined),
  sendCustomerOrderCancelledEmail: vi.fn().mockResolvedValue(undefined),
  sendAdminNewPaidOrderNotificationEmail: vi.fn().mockResolvedValue(undefined),
  sendCustomerOrderShippedEmail: vi.fn().mockResolvedValue(undefined),
  sendCustomerOrderUpdatedEmail: vi.fn().mockResolvedValue(undefined),
}));

describe('Order Service', () => {
  describe('mapOrderToDetailDto', () => {
    it('should correctly transform Prisma Order, items, and customer billing into OrderDetailDto', () => {
      const rawOrder = {
        id: 'ord-123',
        orderNumber: 'PC-20260924-1111',
        status: OrderStatus.PENDING_GATEWAY,
        paymentMethod: PaymentMethod.CARD,
        shippingType: ShippingType.LOCAL_PAID,
        subtotal: 50000,
        shippingCost: 2500,
        bankDiscount: 0,
        total: 52500,
        customerEmail: 'cliente@test.com',
        customerName: 'Martin Gomez',
        customerPhone: '1122334455',
        customer: {
          cuilCuit: '20-34567890-1',
          address: 'Urquiza 450',
          city: 'Basavilbaso',
          province: 'Entre Ríos',
          postalCode: '3170',
        },
        shippingAddress: 'Av. Libertador 123',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        notes: 'Dejar en recepción',
        gatewayCheckoutId: 'chk-abc',
        installmentsCount: 3,
        paymentStatus: '200',
        createdAt: new Date('2026-09-24T10:00:00Z'),
        updatedAt: new Date('2026-09-24T10:05:00Z'),
      };

      const rawItems = [
        {
          id: 'item-1',
          productId: 'prod-1',
          productNameSnapshot: 'Sommier Queen',
          skuSnapshot: 'SOM-001',
          quantity: 1,
          unitPrice: 50000,
          discount: 0,
          total: 50000,
          product: {
            images: [{ url: 'https://images.com/sommier.jpg', isPrimary: true }],
          },
        },
      ];

      const dto = mapOrderToDetailDto(rawOrder, rawItems);

      expect(dto.id).toBe('ord-123');
      expect(dto.orderNumber).toBe('PC-20260924-1111');
      expect(dto.total).toBe(52500);
      expect(dto.gatewayCheckoutId).toBe('chk-abc');
      expect(dto.installmentsCount).toBe(3);
      expect(dto.customerCuilCuit).toBe('20-34567890-1');
      expect(dto.customerBilling).toEqual({
        cuilCuit: '20-34567890-1',
        address: 'Urquiza 450',
        city: 'Basavilbaso',
        province: 'Entre Ríos',
        postalCode: '3170',
      });
      expect(dto.items).toHaveLength(1);
      expect(dto.items[0].imageUrl).toBe('https://images.com/sommier.jpg');
      expect(dto.items[0].productName).toBe('Sommier Queen');
    });
  });

  describe('restoreStockAndCancel', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should restore stock atomically when cancelling a PAID or PACKED order', async () => {
      const paidOrder: any = {
        id: 'ord-paid-cancel',
        orderNumber: 'PC-20261207-0010',
        status: OrderStatus.PAID,
        customerName: 'Ana Perez',
        customerEmail: 'ana@test.com',
        notes: null,
        items: [
          { productId: 'prod-1', quantity: 2, productNameSnapshot: 'Heladera' },
          { productId: 'prod-2', quantity: 1, productNameSnapshot: 'Microondas' },
        ],
      };

      const cancelledOrder = { ...paidOrder, status: OrderStatus.CANCELLED };
      const txOrderUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
      const txProductUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
      const txOrderFindUniqueOrThrow = vi.fn().mockResolvedValue(cancelledOrder);

      (prisma.order.findUnique as any).mockResolvedValue(paidOrder);
      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          order: {
            updateMany: txOrderUpdateMany,
            findUniqueOrThrow: txOrderFindUniqueOrThrow,
          },
          product: {
            updateMany: txProductUpdateMany,
          },
        })
      );

      const res = await restoreStockAndCancel('ord-paid-cancel', 'Cliente solicitó baja');

      expect(res.status).toBe(OrderStatus.CANCELLED);
      expect(txOrderUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ord-paid-cancel', status: { not: OrderStatus.CANCELLED } },
        })
      );
      expect(txProductUpdateMany).toHaveBeenCalledTimes(2);
      expect(txProductUpdateMany).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { stock: { increment: 2 } },
      });
      expect(txProductUpdateMany).toHaveBeenCalledWith({
        where: { id: 'prod-2' },
        data: { stock: { increment: 1 } },
      });
    });

    it('should not double-restore stock if a concurrent transaction already cancelled the order', async () => {
      const pendingOrder: any = {
        id: 'ord-race',
        orderNumber: 'PC-20261207-0011',
        status: OrderStatus.PENDING_GATEWAY,
        customerName: 'Juan',
        customerEmail: 'juan@test.com',
        notes: null,
        items: [{ productId: 'prod-1', quantity: 3, productNameSnapshot: 'TV' }],
      };

      const alreadyCancelled = { ...pendingOrder, status: OrderStatus.CANCELLED };
      const txOrderUpdateMany = vi.fn().mockResolvedValue({ count: 0 });
      const txProductUpdateMany = vi.fn();
      const txOrderFindUniqueOrThrow = vi.fn().mockResolvedValue(alreadyCancelled);

      (prisma.order.findUnique as any).mockResolvedValue(pendingOrder);
      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          order: {
            updateMany: txOrderUpdateMany,
            findUniqueOrThrow: txOrderFindUniqueOrThrow,
          },
          product: {
            updateMany: txProductUpdateMany,
          },
        })
      );

      const res = await restoreStockAndCancel('ord-race', 'Expiración');

      expect(res.status).toBe(OrderStatus.CANCELLED);
      expect(txProductUpdateMany).not.toHaveBeenCalled();
    });
  });

  describe('applyPaymentResult idempotency and refunds', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should ignore and return order immediately if order is already PAID and APPROVED arrives again', async () => {
      const existingPaidOrder: any = {
        id: 'ord-paid',
        orderNumber: 'PC-PAID-001',
        status: OrderStatus.PAID,
        gatewayPaymentId: 'pay-existing',
      };

      (prisma.order.findFirst as any).mockResolvedValue(existingPaidOrder);

      const res = await applyPaymentResult('PC-PAID-001', PaymentResult.APPROVED, {
        paymentId: 'pay-existing',
      });

      expect(res).toBe(existingPaidOrder);
      expect(prisma.order.update).not.toHaveBeenCalled();
    });

    it('should cancel and restore stock if a PAID order receives a refund/void status code (601)', async () => {
      const existingPaidOrder: any = {
        id: 'ord-paid-refund',
        orderNumber: 'PC-PAID-002',
        status: OrderStatus.PAID,
        customerName: 'Carlos',
        customerEmail: 'carlos@test.com',
        gatewayPaymentId: 'pay-1',
        notes: null,
        items: [{ productId: 'prod-9', quantity: 1, productNameSnapshot: 'Lavarropas' }],
      };
      const cancelledOrder = { ...existingPaidOrder, status: OrderStatus.CANCELLED };
      const txProductUpdateMany = vi.fn().mockResolvedValue({ count: 1 });

      (prisma.order.findFirst as any).mockResolvedValue(existingPaidOrder);
      (prisma.order.findUnique as any).mockResolvedValue(existingPaidOrder);
      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          order: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: vi.fn().mockResolvedValue(cancelledOrder),
          },
          product: {
            updateMany: txProductUpdateMany,
          },
        })
      );
      (prisma.order.update as any).mockResolvedValue({ ...cancelledOrder, paymentStatus: '601' });

      const res = await applyPaymentResult('PC-PAID-002', PaymentResult.REJECTED, {
        paymentId: 'pay-1',
        paymentStatus: '601',
      });

      expect(res.status).toBe(OrderStatus.CANCELLED);
      expect(txProductUpdateMany).toHaveBeenCalledWith({
        where: { id: 'prod-9' },
        data: { stock: { increment: 1 } },
      });
    });

    it('should update status to PAID when payment is APPROVED', async () => {
      const pendingOrder: any = {
        id: 'ord-pending',
        orderNumber: 'PC-PENDING-001',
        status: OrderStatus.PENDING_GATEWAY,
        total: 10000,
        customerName: 'Laura',
        customerEmail: 'laura@test.com',
        items: [],
      };

      const updatedPaidOrder: any = {
        ...pendingOrder,
        status: OrderStatus.PAID,
        gatewayPaymentId: 'pay-new',
        paymentStatus: '200',
      };

      (prisma.order.findFirst as any).mockResolvedValue(pendingOrder);
      (prisma.order.update as any).mockResolvedValue(updatedPaidOrder);

      const res = await applyPaymentResult('PC-PENDING-001', PaymentResult.APPROVED, {
        paymentId: 'pay-new',
        paymentStatus: '200',
      });

      expect(res.status).toBe(OrderStatus.PAID);
      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ord-pending' },
          data: expect.objectContaining({
            status: OrderStatus.PAID,
            gatewayPaymentId: 'pay-new',
          }),
        })
      );
    });
  });

  describe('updateAdminOrderStatus reactivation stock control', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should re-decrement stock atomically when reactivating a CANCELLED order', async () => {
      const cancelledOrder: any = {
        id: 'ord-reactivate',
        orderNumber: 'PC-20261207-0020',
        status: OrderStatus.CANCELLED,
        paymentMethod: PaymentMethod.TRANSFER,
        shippingType: ShippingType.PICKUP,
        subtotal: 20000,
        shippingCost: 0,
        bankDiscount: 0,
        total: 20000,
        customerName: 'Luis',
        customerEmail: 'luis@test.com',
        customerPhone: '3445111222',
        shippingAddress: 'Retiro en Sucursal',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        notes: null,
        customer: { cuilCuit: '20-11223344-5', address: null, city: null, province: null, postalCode: null },
        bankAccount: null,
        items: [
          {
            id: 'it-1',
            productId: 'prod-5',
            productNameSnapshot: 'Aire Acondicionado',
            skuSnapshot: 'AA-01',
            quantity: 2,
            unitPrice: 10000,
            discount: 0,
            total: 20000,
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const reactivated = { ...cancelledOrder, status: OrderStatus.PAID };
      const txProductUpdateMany = vi.fn().mockResolvedValue({ count: 1 });

      (prisma.order.findUnique as any).mockResolvedValue(cancelledOrder);
      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          order: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: vi.fn().mockResolvedValue(reactivated),
          },
          product: {
            updateMany: txProductUpdateMany,
          },
        })
      );

      const dto = await updateAdminOrderStatus('ord-reactivate', OrderStatus.PAID, 'admin-1');

      expect(dto.status).toBe(OrderStatus.PAID);
      expect(txProductUpdateMany).toHaveBeenCalledWith({
        where: { id: 'prod-5', stock: { gte: 2 } },
        data: { stock: { decrement: 2 } },
      });
    });

    it('should reject reactivating a CANCELLED order with 409 if stock is insufficient', async () => {
      const cancelledOrder: any = {
        id: 'ord-nostock',
        orderNumber: 'PC-20261207-0021',
        status: OrderStatus.CANCELLED,
        items: [{ productId: 'prod-5', productNameSnapshot: 'Aire Acondicionado', quantity: 2 }],
      };

      (prisma.order.findUnique as any).mockResolvedValue(cancelledOrder);
      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          order: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          product: {
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          },
        })
      );

      await expect(
        updateAdminOrderStatus('ord-nostock', OrderStatus.PAID, 'admin-1')
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('should email the customer when status changes to PACKED or DELIVERED', async () => {
      const paidOrder: any = {
        id: 'ord-pack',
        orderNumber: 'PC-20261207-0030',
        status: OrderStatus.PAID,
        paymentMethod: PaymentMethod.CARD,
        shippingType: ShippingType.LOCAL_FREE,
        subtotal: 15000,
        shippingCost: 0,
        bankDiscount: 0,
        total: 15000,
        customerName: 'Sofia Lopez',
        customerEmail: 'sofia@test.com',
        customerPhone: '3445000111',
        shippingAddress: 'Retiro en Sucursal',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        notes: null,
        customer: null,
        bankAccount: null,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const packedOrder = { ...paidOrder, status: OrderStatus.PACKED };

      (prisma.order.findUnique as any).mockResolvedValue(paidOrder);
      (prisma.order.update as any).mockResolvedValue(packedOrder);

      await updateAdminOrderStatus('ord-pack', OrderStatus.PACKED, 'admin-1');

      expect(sendCustomerOrderUpdatedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'sofia@test.com',
          orderNumber: 'PC-20261207-0030',
          status: OrderStatus.PACKED,
          statusChanged: true,
        })
      );
    });
  });

  describe('updateAdminOrderDetails customer email notifications', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should email the customer with changed fields when delivery details or notes are updated', async () => {
      const existing: any = {
        id: 'ord-edit',
        orderNumber: 'PC-20261207-0040',
        status: OrderStatus.PACKED,
        paymentMethod: PaymentMethod.TRANSFER,
        shippingType: ShippingType.LOCAL_FREE,
        subtotal: 30000,
        shippingCost: 0,
        bankDiscount: 0,
        total: 30000,
        customerName: 'Diego',
        customerEmail: 'diego@test.com',
        customerPhone: '3445111000',
        shippingAddress: 'Retiro en Sucursal',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        notes: null,
        customer: null,
        bankAccount: null,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const updated = {
        ...existing,
        shippingAddress: 'San Martin 250',
        notes: 'Listo para retirar de 9 a 12 hs',
      };

      (prisma.order.findUnique as any).mockResolvedValue(existing);
      (prisma.order.update as any).mockResolvedValue(updated);

      await updateAdminOrderDetails('ord-edit', {
        shippingAddress: 'San Martin 250',
        notes: 'Listo para retirar de 9 a 12 hs',
      });

      expect(sendCustomerOrderUpdatedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'diego@test.com',
          orderNumber: 'PC-20261207-0040',
          statusChanged: false,
          changes: expect.arrayContaining([
            expect.objectContaining({ label: 'Dirección de entrega' }),
            expect.objectContaining({ label: 'Observaciones', value: 'Listo para retirar de 9 a 12 hs' }),
          ]),
        })
      );
    });

    it('should not email the customer if no order details actually changed', async () => {
      const existing: any = {
        id: 'ord-nochange',
        orderNumber: 'PC-20261207-0041',
        status: OrderStatus.PAID,
        paymentMethod: PaymentMethod.CARD,
        shippingType: ShippingType.LOCAL_FREE,
        subtotal: 10000,
        shippingCost: 0,
        bankDiscount: 0,
        total: 10000,
        customerName: 'Diego',
        customerEmail: 'diego@test.com',
        customerPhone: '3445111000',
        shippingAddress: 'Retiro en Sucursal',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        notes: 'Misma nota',
        customer: null,
        bankAccount: null,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.order.findUnique as any).mockResolvedValue(existing);
      (prisma.order.update as any).mockResolvedValue(existing);

      await updateAdminOrderDetails('ord-nochange', {
        shippingAddress: 'Retiro en Sucursal',
        notes: 'Misma nota',
      });

      expect(sendCustomerOrderUpdatedEmail).not.toHaveBeenCalled();
    });
  });

  describe('createOrderFromCart payment method pricing', () => {
    const mockCustomer: any = {
      id: 'cust-1',
      name: 'Juan Perez',
      email: 'juan@test.com',
      phone: '3445123456',
      cuilCuit: '20-12345678-9',
    };

    const mockCartItems: any[] = [
      {
        productId: 'prod-1',
        quantity: 2,
        unitPriceAtAdd: 100000,
        product: {
          id: 'prod-1',
          name: 'Heladera Inverter',
          sku: 'HEL-001',
          basePrice: 100000,
          listPrice: 125000,
          discountPercent: 0,
          productType: 'NORMAL',
          stock: 5,
          isActive: true,
          deletedAt: null,
          specs: {},
          productFamily: { slug: 'heladeras', name: 'Heladeras' },
          images: [],
        },
      },
    ];

    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getOrCreateCart).mockResolvedValue({ id: 'cart-1' } as any);
      vi.mocked(getCartWithItems).mockResolvedValue(mockCartItems);
      (prisma.setting.findUnique as any).mockResolvedValue(null);
      (prisma.bankAccount.findFirst as any).mockResolvedValue(null);
    });

    it('should charge listPrice (precio tachado) when paying with CARD (debit/credit)', async () => {
      let capturedOrderData: any = null;
      let capturedItemsData: any = null;

      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          product: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          order: {
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              capturedOrderData = data;
              return { id: 'ord-card-1', ...data, createdAt: new Date(), updatedAt: new Date() };
            }),
          },
          orderItem: {
            createMany: vi.fn().mockImplementation(async ({ data }: any) => {
              capturedItemsData = data;
              return { count: data.length };
            }),
            findMany: vi.fn().mockImplementation(async () =>
              capturedItemsData.map((it: any, idx: number) => ({ id: `oi-${idx}`, ...it }))
            ),
          },
          cartItem: { deleteMany: vi.fn() },
          cart: { update: vi.fn() },
        })
      );

      vi.mocked(createMobbexCheckout).mockResolvedValue({
        checkoutId: 'chk-1',
        url: 'https://mobbex.com/p/checkout/chk-1',
      });
      (prisma.order.update as any).mockImplementation(async ({ data }: any) => ({
        id: 'ord-card-1',
        ...capturedOrderData,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const res = await createOrderFromCart(mockCustomer, 'sess-1', {
        paymentMethod: PaymentMethod.CARD,
        shippingType: ShippingType.LOCAL_FREE,
        shippingAddress: 'Retiro en Sucursal',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        customerPhone: '3445123456',
      });

      expect(Number(capturedOrderData.subtotal)).toBe(250000); // 125000 * 2 (listPrice)
      expect(Number(capturedOrderData.total)).toBe(250000);
      expect(Number(capturedItemsData[0].unitPrice)).toBe(125000);
      expect(res.order.total).toBe(250000);
      expect(createMobbexCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          order: expect.objectContaining({ total: capturedOrderData.total }),
        })
      );
    });

    it('should charge cash/transfer price (basePrice) when paying with TRANSFER', async () => {
      let capturedOrderData: any = null;
      let capturedItemsData: any = null;

      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          product: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          order: {
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              capturedOrderData = data;
              return { id: 'ord-trf-1', ...data, createdAt: new Date(), updatedAt: new Date() };
            }),
          },
          orderItem: {
            createMany: vi.fn().mockImplementation(async ({ data }: any) => {
              capturedItemsData = data;
              return { count: data.length };
            }),
            findMany: vi.fn().mockImplementation(async () =>
              capturedItemsData.map((it: any, idx: number) => ({ id: `oi-${idx}`, ...it }))
            ),
          },
          cartItem: { deleteMany: vi.fn() },
          cart: { update: vi.fn() },
        })
      );

      const res = await createOrderFromCart(mockCustomer, 'sess-1', {
        paymentMethod: PaymentMethod.TRANSFER,
        shippingType: ShippingType.LOCAL_FREE,
        shippingAddress: 'Retiro en Sucursal',
        shippingCity: 'Basavilbaso',
        shippingPostalCode: '3170',
        customerPhone: '3445123456',
      });

      expect(Number(capturedOrderData.subtotal)).toBe(200000); // 100000 * 2 (basePrice)
      expect(Number(capturedOrderData.total)).toBe(200000);
      expect(Number(capturedItemsData[0].unitPrice)).toBe(100000);
      expect(res.order.total).toBe(200000);
    });
  });
});
