import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getProducts, isProductOfferActive } from '../product.service';
import { prisma } from '@papes-confort/database';

vi.mock('@papes-confort/database', () => ({
  prisma: {
    product: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

describe('ProductService - isProductOfferActive', () => {
  it('retorna false si el producto es nulo o indefinido', () => {
    expect(isProductOfferActive(null as any)).toBe(false);
    expect(isProductOfferActive(undefined as any)).toBe(false);
  });

  it('retorna false si el producto es de tipo OUTLET o rubro outlet', () => {
    expect(isProductOfferActive({
      productType: 'OUTLET',
      discountPercent: 20,
      specs: { offerEndDate: '2099-12-31' },
    })).toBe(false);

    expect(isProductOfferActive({
      productType: 'OFFER',
      isOutlet: true,
      discountPercent: 20,
      specs: { offerEndDate: '2099-12-31' },
    })).toBe(false);

    expect(isProductOfferActive({
      productType: 'OFFER',
      productFamily: { slug: 'outlet' },
      discountPercent: 20,
      specs: { offerEndDate: '2099-12-31' },
    })).toBe(false);
  });

  it('retorna false si productType no es OFFER', () => {
    expect(isProductOfferActive({
      productType: 'NORMAL',
      discountPercent: 30,
      specs: { offerEndDate: '2099-12-31' },
    })).toBe(false);
  });

  it('retorna false si discountPercent es 0 o negativo', () => {
    expect(isProductOfferActive({
      productType: 'OFFER',
      discountPercent: 0,
      specs: { offerEndDate: '2099-12-31' },
    })).toBe(false);
  });

  it('retorna false si offerEndDate no está presente o expiró', () => {
    // Sin offerEndDate
    expect(isProductOfferActive({
      productType: 'OFFER',
      discountPercent: 25,
      specs: {},
    })).toBe(false);

    // Fecha expirada en el pasado
    expect(isProductOfferActive({
      productType: 'OFFER',
      discountPercent: 25,
      specs: { offerEndDate: '2020-01-01' },
    })).toBe(false);
  });

  it('retorna true cuando el producto cumple estrictamente todas las condiciones de stock_prexsuc', () => {
    expect(isProductOfferActive({
      productType: 'OFFER',
      discountPercent: 25,
      specs: { offerEndDate: '2099-12-31' },
    })).toBe(true);
  });
});

describe('ProductService - getProducts sorting and offer filters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.product.count).mockResolvedValue(0);
    vi.mocked(prisma.product.findMany).mockResolvedValue([]);
  });

  it('filtra estrictamente por ofertas vigentes de stock_prexsuc cuando se solicita offer=all o productType=OFFER', async () => {
    await getProducts({ offerSlug: 'all' });

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              productType: 'OFFER',
              discountPercent: { gt: 0 },
              specs: expect.objectContaining({
                path: ['offerEndDate'],
              }),
            }),
          ]),
        }),
      })
    );
  });

  it('debería ordenar por defecto alfabéticamente A-Z (name: asc) cuando no se pasa sort', async () => {
    await getProducts({});

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { name: 'asc' },
      })
    );
  });

  it('debería ordenar alfabéticamente A-Z cuando sort es name_asc o relevance', async () => {
    await getProducts({ sort: 'name_asc' });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { name: 'asc' },
      })
    );

    await getProducts({ sort: 'relevance' });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { name: 'asc' },
      })
    );
  });

  it('debería ordenar alfabéticamente Z-A cuando sort es name_desc', async () => {
    await getProducts({ sort: 'name_desc' });

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { name: 'desc' },
      })
    );
  });

  it('debería mantener los demás ordenamientos cuando se solicitan explícitamente', async () => {
    await getProducts({ sort: 'price_asc' });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { basePrice: 'asc' },
      })
    );

    await getProducts({ sort: 'price_desc' });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { basePrice: 'desc' },
      })
    );

    await getProducts({ sort: 'recent' });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { createdAt: 'desc' },
      })
    );

    await getProducts({ sort: 'offers' });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { discountPercent: 'desc' },
      })
    );
  });

  it('no incluye description en la búsqueda principal cuando existen coincidencias en nombre/categoría y ordena por relevancia', async () => {
    const turboProduct: any = {
      id: 'p-turbo',
      sku: '0201360',
      gescomId: 1,
      barcode: null,
      gescomName: 'TURBO 12" DIF AIRE ROTATIVO',
      name: 'TURBO 12" DIF AIRE ROTATIVO',
      slug: 'turbo-12',
      description: 'Turbo compacto',
      basePrice: 44900,
      listPrice: 56125,
      discountPercent: 0,
      productType: 'NORMAL',
      stock: 5,
      isActive: true,
      warrantyMonths: null,
      weightKg: null,
      dimensions: null,
      specs: {},
      brand: { id: 'b-1', name: 'CEGESA', slug: 'cegesa' },
      productFamily: { id: 'f-1', name: 'VENTILACION', slug: 'ventilacion' },
      productCategory: { id: 'c-1', name: 'VENTILADORES', slug: 'ventiladores', productFamilyId: 'f-1' },
      images: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const ventiladorPie: any = {
      ...turboProduct,
      id: 'p-vent',
      sku: '0201361',
      name: 'VENTILADOR DE PIE 20" METALICO',
      gescomName: 'VENTILADOR DE PIE 20" METALICO',
      slug: 'ventilador-de-pie-20',
    };

    vi.mocked(prisma.product.findMany).mockResolvedValueOnce([turboProduct, ventiladorPie]);

    const res = await getProducts({ search: 'ventiladores' });

    const firstCallArgs = vi.mocked(prisma.product.findMany).mock.calls[0][0] as any;
    const orClauses = firstCallArgs.where.AND[0].OR as any[];

    expect(orClauses.some((c) => 'description' in c)).toBe(false);
    expect(orClauses.some((c) => c.name?.contains === 'ventilador')).toBe(true);
    expect(prisma.product.findMany).toHaveBeenCalledTimes(1);
    expect(res.items.map((i) => i.id)).toEqual(['p-vent', 'p-turbo']);
  });

  it('usa description como respaldo solo cuando la búsqueda principal no arroja resultados', async () => {
    vi.mocked(prisma.product.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    await getProducts({ search: 'bolillero' });

    expect(prisma.product.findMany).toHaveBeenCalledTimes(2);
    const secondCallArgs = vi.mocked(prisma.product.findMany).mock.calls[1][0] as any;
    const orClauses = secondCallArgs.where.AND[0].OR as any[];
    expect(orClauses.some((c) => 'description' in c)).toBe(true);
  });

  it('filtra estrictamente por rubro (productFamily.slug insensible a mayúsculas) cuando se pasa typeSlug', async () => {
    await getProducts({ typeSlug: 'Televisores' });

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          productFamily: {
            slug: { equals: 'Televisores', mode: 'insensitive' },
          },
        }),
      })
    );
  });
});
