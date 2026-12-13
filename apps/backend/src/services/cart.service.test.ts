import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as cartService from './cart.service';
import { prisma } from '@papes-confort/database';

vi.mock('@papes-confort/database', () => ({
  prisma: {
    setting: {
      findUnique: vi.fn(),
    },
    cart: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    cartItem: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    product: {
      findUnique: vi.fn(),
    },
  },
}));

describe('CartService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getOrCreateCart', () => {
    it('debería retornar el carrito existente si ya existe', async () => {
      const mockCart = { id: 'cart-1', sessionId: 'session-123', status: 'ACTIVE' };
      vi.mocked(prisma.cart.findUnique).mockResolvedValue(mockCart as any);

      const result = await cartService.getOrCreateCart('session-123');

      expect(prisma.cart.findUnique).toHaveBeenCalledWith({ where: { sessionId: 'session-123' } });
      expect(prisma.cart.create).not.toHaveBeenCalled();
      expect(result).toEqual(mockCart);
    });

    it('debería crear y retornar un carrito nuevo si no existe', async () => {
      const mockCart = { id: 'cart-new', sessionId: 'session-456', status: 'ACTIVE' };
      vi.mocked(prisma.cart.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.cart.create).mockResolvedValue(mockCart as any);

      const result = await cartService.getOrCreateCart('session-456');

      expect(prisma.cart.findUnique).toHaveBeenCalledWith({ where: { sessionId: 'session-456' } });
      expect(prisma.cart.create).toHaveBeenCalledWith({
        data: { sessionId: 'session-456', customerId: null, status: 'ACTIVE' },
      });
      expect(result).toEqual(mockCart);
    });

    it('debería vaciar ítems residuales y reactivar el carrito si estaba en estado ORDERED', async () => {
      const orderedCart = { id: 'cart-old', sessionId: 'session-789', status: 'ORDERED' };
      const reactivatedCart = { id: 'cart-old', sessionId: 'session-789', status: 'ACTIVE' };
      vi.mocked(prisma.cart.findUnique).mockResolvedValue(orderedCart as any);
      vi.mocked(prisma.cart.update).mockResolvedValue(reactivatedCart as any);

      const result = await cartService.getOrCreateCart('session-789');

      expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({ where: { cartId: 'cart-old' } });
      expect(prisma.cart.update).toHaveBeenCalledWith({
        where: { id: 'cart-old' },
        data: { status: 'ACTIVE' },
      });
      expect(result).toEqual(reactivatedCart);
    });
  });

  describe('addItem', () => {
    it('debería lanzar un error si la cantidad es menor o igual a cero', async () => {
      await expect(cartService.addItem('session-123', 'prod-1', 0)).rejects.toThrow(
        'La cantidad debe ser mayor a cero'
      );
    });

    it('debería lanzar un error si el producto no existe o está inactivo', async () => {
      const mockCart = { id: 'cart-1', sessionId: 'session-123', status: 'ACTIVE' };
      vi.mocked(prisma.cart.findUnique).mockResolvedValue(mockCart as any);
      vi.mocked(prisma.product.findUnique).mockResolvedValue(null);

      await expect(cartService.addItem('session-123', 'prod-1', 1)).rejects.toThrow(
        'Producto no encontrado o inactivo'
      );
    });

    it('debería lanzar un error si no hay stock disponible suficiente', async () => {
      const mockCart = { id: 'cart-1', sessionId: 'session-123', status: 'ACTIVE' };
      const mockProduct = {
        id: 'prod-1',
        stock: 3,
        isActive: true,
        deletedAt: null,
      };

      vi.mocked(prisma.cart.findUnique).mockResolvedValue(mockCart as any);
      vi.mocked(prisma.product.findUnique).mockResolvedValue(mockProduct as any);
      
      // Item ya existente en el carrito con cantidad 2. Sumado a la cantidad a agregar 2 = 4 (supera el stock real de 3)
      vi.mocked(prisma.cartItem.findUnique).mockResolvedValue({ quantity: 2 } as any);

      await expect(cartService.addItem('session-123', 'prod-1', 2)).rejects.toThrow(
        'Stock insuficiente. Solo quedan 3 unidades disponibles.'
      );
    });

    it('debería hacer upsert del item en el carrito si hay suficiente stock disponible', async () => {
      const mockCart = { id: 'cart-1', sessionId: 'session-123', status: 'ACTIVE' };
      const mockProduct = {
        id: 'prod-1',
        name: 'Papel Higiénico',
        sku: '123',
        basePrice: 100,
        discountPercent: 0,
        stock: 10,
        isActive: true,
        deletedAt: null,
        brand: { name: 'Papes' },
        images: [],
      };
      vi.mocked(prisma.cart.findUnique).mockResolvedValue(mockCart as any);
      vi.mocked(prisma.product.findUnique).mockResolvedValue(mockProduct as any);
      vi.mocked(prisma.cartItem.findUnique).mockResolvedValue(null); // No existía el item previamente
      vi.mocked(prisma.cartItem.findMany).mockResolvedValue([]); // Mock de retorno para getCartDto

      await cartService.addItem('session-123', 'prod-1', 3);

      expect(prisma.cartItem.upsert).toHaveBeenCalledWith({
        where: {
          cartId_productId: {
            cartId: 'cart-1',
            productId: 'prod-1',
          },
        },
        update: {
          quantity: 3,
          unitPriceAtAdd: 100,
        },
        create: {
          cartId: 'cart-1',
          productId: 'prod-1',
          quantity: 3,
          unitPriceAtAdd: 100,
        },
      });
    });
  });

  describe('getCartDto', () => {
    it('debería retornar el DTO completo con los campos computados correctamente', async () => {
      const mockCart = { id: 'cart-1', sessionId: 'session-123', status: 'ACTIVE' };
      const mockCartItems = [
        {
          productId: 'prod-1',
          quantity: 2,
          unitPriceAtAdd: 1000,
          product: {
            id: 'prod-1',
            name: 'Papel Premium',
            sku: 'SKU1',
            basePrice: 1000,
            listPrice: 1250,
            discountPercent: 10,
            brand: { name: 'Confort' },
            images: [{ isPrimary: true, url: 'http://img1' }],
          },
        },
        {
          productId: 'prod-2',
          quantity: 1,
          unitPriceAtAdd: 2000,
          product: {
            id: 'prod-2',
            name: 'Rollo Cocina',
            sku: 'SKU2',
            basePrice: 2000,
            listPrice: 2500,
            discountPercent: 0,
            brand: { name: 'Confort' },
            images: [],
          },
        },
      ];

      vi.mocked(prisma.cart.findUnique).mockResolvedValue(mockCart as any);
      vi.mocked(prisma.cartItem.findMany).mockResolvedValue(mockCartItems as any);

      const result = await cartService.getCartDto('session-123');

      expect(result.subtotal).toBe(4000); // (1000 * 2) + (2000 * 1) = 4000
      expect(result.listSubtotal).toBe(5000); // (1250 * 2) + (2500 * 1) = 5000
      expect(result.totalItems).toBe(3);  // 2 + 1 = 3
      expect(result.items[0]).toEqual({
        productId: 'prod-1',
        productName: 'Papel Premium',
        brand: 'Confort',
        sku: 'SKU1',
        imageUrl: 'http://img1',
        quantity: 2,
        unitPrice: 1000,
        listPrice: 1250,
        discount: 10,
        total: 2000,
        listTotal: 2500,
        isOutlet: false,
      });
    });

    it('debería mantener discount y setear isOutlet a true para productos outlet', async () => {
      const mockCart = { id: 'cart-1', sessionId: 'session-123', customerId: null, status: 'ACTIVE' };
      const mockCartItems = [
        {
          productId: 'prod-outlet',
          quantity: 1,
          unitPriceAtAdd: 5000,
          product: {
            id: 'prod-outlet',
            name: 'Producto Outlet',
            sku: 'SKU-OUTLET',
            discountPercent: 20,
            productType: 'OUTLET',
            productFamily: { slug: 'outlet', name: 'Outlet' },
            brand: { name: 'Confort' },
            images: [],
          },
        },
      ];

      vi.mocked(prisma.cart.findUnique).mockResolvedValue(mockCart as any);
      vi.mocked(prisma.cartItem.findMany).mockResolvedValue(mockCartItems as any);

      const result = await cartService.getCartDto('session-123');

      expect(result.items[0].isOutlet).toBe(true);
      expect(result.items[0].discount).toBe(20);
      expect(result.items[0].unitPrice).toBe(5000);
      expect(result.items[0].total).toBe(5000);
    });
  });
});
