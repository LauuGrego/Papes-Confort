import { prisma } from '@papes-confort/database';
import { CartDto, CartItemDto } from '@papes-confort/shared';
import { isProductOfferActive } from './product.service';

async function getSafetyStock(): Promise<number> {
  return 0; // Se desactiva el stock de seguridad para mostrar siempre el stock real
}

export async function getOrCreateCart(sessionId: string, customerId?: string | null) {
  // 1. Buscar primero por sessionId para priorizar el carrito activo en la sesión actual
  let cart = await prisma.cart.findUnique({
    where: { sessionId },
  });

  if (cart) {
    // Si el carrito de esta sesión ya fue cerrado (ORDERED / ABANDONED), vaciar ítems residuales y reactivarlo limpio
    if (cart.status !== 'ACTIVE') {
      await prisma.cartItem.deleteMany({
        where: { cartId: cart.id },
      });
      cart = await prisma.cart.update({
        where: { id: cart.id },
        data: {
          status: 'ACTIVE',
          ...(customerId ? { customerId } : {}),
        },
      });
      return cart;
    }

    if (customerId && !cart.customerId) {
      cart = await prisma.cart.update({
        where: { id: cart.id },
        data: { customerId },
      });
    }
    return cart;
  }

  // 2. Si no existe carrito para el sessionId actual y viene customerId, buscar carrito activo del cliente
  if (customerId) {
    const customerCart = await prisma.cart.findFirst({
      where: { customerId, status: 'ACTIVE' },
    });

    if (customerCart) {
      return customerCart;
    }
  }

  // 3. Crear carrito nuevo (con manejo de condición de carrera ante peticiones simultáneas)
  try {
    cart = await prisma.cart.create({
      data: {
        sessionId,
        customerId: customerId || null,
        status: 'ACTIVE',
      },
    });
  } catch (err) {
    const existing = await prisma.cart.findUnique({
      where: { sessionId },
    });
    if (existing) {
      return existing;
    }
    throw err;
  }

  return cart;
}

export async function getCartWithItems(cartId: string) {
  return prisma.cartItem.findMany({
    where: { cartId },
    include: {
      product: {
        include: {
          brand: true,
          productFamily: true,
          images: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
    },
  });
}

async function buildCartDto(cart: {
  id: string;
  sessionId: string;
  customerId?: string | null;
  status: any;
}): Promise<CartDto> {
  const cartItems = await getCartWithItems(cart.id);

  const itemDtos: CartItemDto[] = cartItems.map((item) => {
    const product = item.product;
    const primaryImage = product.images.find((img) => img.isPrimary) || product.images[0];
    const imageUrl = primaryImage ? primaryImage.url : null;
    const isOutlet =
      product.productType === 'OUTLET' ||
      product.productFamily?.slug === 'outlet' ||
      product.productFamily?.slug?.toLowerCase()?.includes('outlet') ||
      product.productFamily?.name?.toUpperCase()?.includes('OUTLET') ||
      (typeof product.specs === 'object' && product.specs !== null && String((product.specs as any).rubro || '').toLowerCase().includes('outlet'));
    const unitPrice = Number(item.unitPriceAtAdd);
    const basePrice = Number(product.basePrice) || unitPrice;
    const listPrice =
      product.listPrice !== null && product.listPrice !== undefined && Number(product.listPrice) > 0
        ? Number(product.listPrice)
        : (basePrice > 0 ? Math.round(basePrice * 1.25 * 100) / 100 : unitPrice);
    const discount = Number(product.discountPercent) || 0;
    const total = Math.round(unitPrice * item.quantity * 100) / 100;
    const listTotal = Math.round(listPrice * item.quantity * 100) / 100;

    return {
      productId: item.productId,
      productName: product.name,
      brand: product.brand.name,
      sku: product.sku,
      imageUrl,
      quantity: item.quantity,
      unitPrice,
      listPrice,
      discount,
      total,
      listTotal,
      isOutlet,
    };
  });

  const subtotal = Math.round(itemDtos.reduce((acc, item) => acc + item.total, 0) * 100) / 100;
  const listSubtotal = Math.round(itemDtos.reduce((acc, item) => acc + item.listTotal, 0) * 100) / 100;
  const totalItems = itemDtos.reduce((acc, item) => acc + item.quantity, 0);

  return {
    id: cart.id,
    sessionId: cart.sessionId,
    customerId: cart.customerId,
    status: cart.status,
    items: itemDtos,
    subtotal,
    listSubtotal,
    totalItems,
  };
}

export async function getCartDto(sessionId: string, customerId?: string | null): Promise<CartDto> {
  const cart = await getOrCreateCart(sessionId, customerId);
  return buildCartDto(cart);
}

export async function addItem(sessionId: string, productId: string, quantity: number, customerId?: string | null) {
  if (quantity <= 0) {
    throw new Error('La cantidad debe ser mayor a cero');
  }

  const cart = await getOrCreateCart(sessionId, customerId);

  const product = await prisma.product.findUnique({
    where: { id: productId, isActive: true, deletedAt: null },
    include: { productFamily: true },
  });

  if (!product) {
    throw new Error('Producto no encontrado o inactivo');
  }

  const safetyStock = await getSafetyStock();
  const stockVisible = Math.max(0, product.stock - safetyStock);

  const existingItem = await prisma.cartItem.findUnique({
    where: {
      cartId_productId: {
        cartId: cart.id,
        productId,
      },
    },
  });

  const currentQty = existingItem ? existingItem.quantity : 0;
  const newQty = currentQty + quantity;

  if (newQty > stockVisible) {
    throw new Error(`Stock insuficiente. Solo quedan ${stockVisible} unidades disponibles.`);
  }

  const basePrice = Number(product.basePrice);
  const listPrice =
    product.listPrice !== null && product.listPrice !== undefined && Number(product.listPrice) > 0
      ? Number(product.listPrice)
      : (basePrice > 0 ? Math.round(basePrice * 1.25 * 100) / 100 : basePrice);
  const isOffer = isProductOfferActive(product);
  const offerDiscount = isOffer ? (Number(product.discountPercent) || 0) : 0;

  const unitPrice = isOffer && basePrice < listPrice
    ? basePrice
    : (offerDiscount > 0 ? listPrice * (1 - offerDiscount / 100) : basePrice);

  await prisma.cartItem.upsert({
    where: {
      cartId_productId: {
        cartId: cart.id,
        productId,
      },
    },
    update: {
      quantity: newQty,
      unitPriceAtAdd: unitPrice,
    },
    create: {
      cartId: cart.id,
      productId,
      quantity: newQty,
      unitPriceAtAdd: unitPrice,
    },
  });

  return buildCartDto(cart);
}

export async function updateQuantity(sessionId: string, productId: string, quantity: number, customerId?: string | null) {
  const cart = await getOrCreateCart(sessionId, customerId);

  if (quantity <= 0) {
    return removeItem(sessionId, productId, customerId);
  }

  const product = await prisma.product.findUnique({
    where: { id: productId, isActive: true, deletedAt: null },
    include: { productFamily: true },
  });

  if (!product) {
    throw new Error('Producto no encontrado o inactivo');
  }

  const safetyStock = await getSafetyStock();
  const stockVisible = Math.max(0, product.stock - safetyStock);

  if (quantity > stockVisible) {
    throw new Error(`Stock insuficiente. Solo quedan ${stockVisible} unidades disponibles.`);
  }

  const basePrice = Number(product.basePrice);
  const listPrice =
    product.listPrice !== null && product.listPrice !== undefined && Number(product.listPrice) > 0
      ? Number(product.listPrice)
      : (basePrice > 0 ? Math.round(basePrice * 1.25 * 100) / 100 : basePrice);
  const isOffer = isProductOfferActive(product);
  const offerDiscount = isOffer ? (Number(product.discountPercent) || 0) : 0;

  const unitPrice = isOffer && basePrice < listPrice
    ? basePrice
    : (offerDiscount > 0 ? listPrice * (1 - offerDiscount / 100) : basePrice);

  await prisma.cartItem.update({
    where: {
      cartId_productId: {
        cartId: cart.id,
        productId,
      },
    },
    data: {
      quantity,
      unitPriceAtAdd: unitPrice,
    },
  });

  return buildCartDto(cart);
}

export async function removeItem(sessionId: string, productId: string, customerId?: string | null) {
  const cart = await getOrCreateCart(sessionId, customerId);

  try {
    await prisma.cartItem.delete({
      where: {
        cartId_productId: {
          cartId: cart.id,
          productId,
        },
      },
    });
  } catch (error) {
    // Si no existía, ignoramos el error
  }

  return buildCartDto(cart);
}

export async function clearCart(sessionId: string, customerId?: string | null) {
  const cart = await getOrCreateCart(sessionId, customerId);
  await prisma.cartItem.deleteMany({
    where: { cartId: cart.id },
  });
  return buildCartDto(cart);
}

/**
 * Fusiona los items de un carrito de sesión anónimo con el carrito persistente del cliente.
 */
export async function mergeCart(sessionId: string, customerId: string): Promise<CartDto> {
  // Carrito de la sesión anónima
  const sessionCart = await prisma.cart.findUnique({
    where: { sessionId },
    include: { items: { include: { product: true } } },
  });

  // Carrito propio del cliente
  let customerCart = await prisma.cart.findFirst({
    where: { customerId, status: 'ACTIVE' },
    include: { items: true },
  });

  // Si no hay carrito anónimo o no tiene items, devolver el del cliente
  if (!sessionCart || sessionCart.items.length === 0) {
    if (!customerCart) {
      customerCart = await prisma.cart.create({
        data: {
          sessionId,
          customerId,
          status: 'ACTIVE',
        },
        include: { items: true },
      });
    }
    return getCartDto(customerCart.sessionId, customerId);
  }

  // Si no existe carrito del cliente, asociar el carrito de sesión directamente al cliente
  if (!customerCart) {
    await prisma.cart.update({
      where: { id: sessionCart.id },
      data: { customerId },
    });
    return getCartDto(sessionCart.sessionId, customerId);
  }

  // Si ambos existen y son carritos distintos, fusionar los items
  if (sessionCart.id !== customerCart.id) {
    const safetyStock = await getSafetyStock();

    for (const sessionItem of sessionCart.items) {
      const existingCustomerItem = customerCart.items.find(
        (ci) => ci.productId === sessionItem.productId
      );

      const targetQty = (existingCustomerItem?.quantity || 0) + sessionItem.quantity;
      const stockVisible = Math.max(0, sessionItem.product.stock - safetyStock);
      const finalQty = Math.min(targetQty, stockVisible);

      if (finalQty > 0) {
        await prisma.cartItem.upsert({
          where: {
            cartId_productId: {
              cartId: customerCart.id,
              productId: sessionItem.productId,
            },
          },
          update: {
            quantity: finalQty,
          },
          create: {
            cartId: customerCart.id,
            productId: sessionItem.productId,
            quantity: finalQty,
            unitPriceAtAdd: sessionItem.unitPriceAtAdd,
          },
        });
      }
    }

    // Limpiar o marcar como abandonado el carrito de sesión
    await prisma.cart.delete({
      where: { id: sessionCart.id },
    }).catch(async () => {
      await prisma.cart.update({
        where: { id: sessionCart.id },
        data: { status: 'ABANDONED' },
      }).catch(() => {});
    });
  }

  return getCartDto(customerCart.sessionId, customerId);
}
