import { prisma } from '@papes-confort/database';
import { ProductDto, BrandDto, ProductTypeDto, ProductCategoryDto, ProductImageDto } from '@papes-confort/shared';

/**
 * Valida de forma estricta si un producto posee una oferta activa y vigente sincronizada desde GesCom (stock_prexsuc).
 * Reglas de negocio:
 * 1. Los productos de Outlet NUNCA son ofertas.
 * 2. Debe poseer productType === 'OFFER' (asignado en la sincronización desde stock_prexsuc).
 * 3. Debe poseer un porcentaje de descuento > 0.
 * 4. Debe tener fecha de vigencia (offerEndDate) y dicha fecha debe ser >= hoy en zona horaria de Argentina.
 */
export function isProductOfferActive(product: {
  productType?: string;
  discountPercent?: any;
  specs?: any;
  productFamily?: any;
  isOutlet?: boolean;
}): boolean {
  if (!product) return false;

  const isOutlet =
    product.isOutlet ||
    product.productType === 'OUTLET' ||
    product.productFamily?.slug === 'outlet' ||
    product.productFamily?.slug?.toLowerCase()?.includes('outlet') ||
    product.productFamily?.name?.toUpperCase()?.includes('OUTLET') ||
    (typeof product.specs === 'object' &&
      product.specs !== null &&
      String((product.specs as any).rubro || '').toLowerCase().includes('outlet'));

  if (isOutlet) return false;

  if (product.productType !== 'OFFER') return false;

  const discount = Number(product.discountPercent) || 0;
  if (discount <= 0) return false;

  const specs = typeof product.specs === 'object' && product.specs !== null ? (product.specs as any) : {};
  const offerEndDate = specs.offerEndDate ? String(specs.offerEndDate).trim() : null;
  if (!offerEndDate) return false;

  const todayInArgentina = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  if (offerEndDate < todayInArgentina) {
    return false;
  }

  return true;
}

export async function mapProductToDto(product: any, safetyStock?: number): Promise<ProductDto> {
  safetyStock = 0; // Se desactiva el stock de seguridad para mostrar siempre el stock real

  const isOutlet =
    product.productType === 'OUTLET' ||
    product.productFamily?.slug === 'outlet' ||
    product.productFamily?.slug?.toLowerCase()?.includes('outlet') ||
    product.productFamily?.name?.toUpperCase()?.includes('OUTLET') ||
    (typeof product.specs === 'object' && product.specs !== null && String((product.specs as any).rubro || '').toLowerCase().includes('outlet'));

  const basePriceNum = Number(product.basePrice);
  const listPriceNum =
    product.listPrice !== null && product.listPrice !== undefined && Number(product.listPrice) > 0
      ? Number(product.listPrice)
      : (basePriceNum > 0 ? Math.round(basePriceNum * 1.25 * 100) / 100 : basePriceNum);

  const isOffer = isProductOfferActive(product);
  const offerDiscount = isOffer ? (Number(product.discountPercent) || 0) : 0;

  // Para ofertas válidas de GesCom (stock_prexsuc), el precio final es el precio base (PPRELIS de GesCom)
  const finalPriceNum = offerDiscount > 0
    ? (basePriceNum < listPriceNum ? basePriceNum : listPriceNum * (1 - offerDiscount / 100))
    : basePriceNum;

  const discountPercentNum = offerDiscount > 0 ? offerDiscount : 0;

  const brandDto: BrandDto = {
    id: product.brand.id,
    name: product.brand.name,
    slug: product.brand.slug,
  };

  const productTypeDto: ProductTypeDto = {
    id: product.productFamily.id,
    name: product.productFamily.name,
    slug: product.productFamily.slug,
  };

  const productCategoryDto: ProductCategoryDto = product.productCategory ? {
    id: product.productCategory.id,
    name: product.productCategory.name,
    slug: product.productCategory.slug,
    productTypeId: product.productCategory.productFamilyId,
  } : {
    id: '',
    name: 'Sin Categoría',
    slug: 'sin-categoria',
    productTypeId: product.productFamily.id,
  };

  const imageDtos: ProductImageDto[] = (product.images || []).map((img: any) => ({
    id: img.id,
    url: img.url,
    alt: img.alt,
    isPrimary: img.isPrimary,
    sortOrder: img.sortOrder,
  }));

  let dimensionsStr: string | null = null;
  if (product.dimensions && typeof product.dimensions === 'object') {
    const dims = product.dimensions as Record<string, any>;
    if (dims.alto || dims.ancho || dims.prof) {
      dimensionsStr = `${dims.alto || 0}x${dims.ancho || 0}x${dims.prof || 0}`;
    }
  }

  return {
    id: product.id,
    sku: product.sku,
    gescomId: product.gescomId,
    barcode: product.barcode,
    gescomName: product.gescomName,
    name: product.name,
    slug: product.slug,
    description: product.description,
    basePrice: basePriceNum,
    listPrice: listPriceNum,
    finalPrice: finalPriceNum,
    discountPercent: discountPercentNum,
    stock: product.stock,
    stockVisible: Math.max(0, product.stock - safetyStock),
    brand: brandDto,
    productType: productTypeDto,
    productCategory: productCategoryDto,
    images: imageDtos,
    isOutlet,
    isActive: product.isActive,
    warrantyMonths: product.warrantyMonths ?? null,
    weightKg: product.weightKg ? Number(product.weightKg) : null,
    dimensions: dimensionsStr,
    specs: (product.specs as Record<string, any>) || {},
    offerEndDate: isOffer && (product.specs as any)?.offerEndDate ? String((product.specs as any).offerEndDate) : null,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

// Normalización y relevancia de búsqueda
function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getSearchTermVariants(rawToken: string): string[] {
  const token = rawToken.trim().toLowerCase();
  if (!token) return [];
  const variants = new Set<string>([token]);

  if (token.length >= 6 && /(?:[rlndsz])es$/i.test(token)) {
    variants.add(token.slice(0, -2));
  } else if (token.length >= 5 && token.endsWith('s') && !token.endsWith('ss')) {
    variants.add(token.slice(0, -1));
  }

  return Array.from(variants);
}

function buildSearchConditions(rawSearch: string, includeDescription: boolean): any[] {
  const tokens = rawSearch
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return tokens.map((token) => {
    const variants = getSearchTermVariants(token);
    const fieldMatches: any[] = [];

    for (const variant of variants) {
      fieldMatches.push(
        { name: { contains: variant, mode: 'insensitive' } },
        { sku: { contains: variant, mode: 'insensitive' } },
        { brand: { name: { contains: variant, mode: 'insensitive' } } },
        { productFamily: { name: { contains: variant, mode: 'insensitive' } } },
        { productCategory: { name: { contains: variant, mode: 'insensitive' } } }
      );
      if (includeDescription) {
        fieldMatches.push({ description: { contains: variant, mode: 'insensitive' } });
      }
    }

    return { OR: fieldMatches };
  });
}

function computeSearchRelevanceScore(product: any, rawSearch: string): number {
  const fullQuery = normalizeSearchText(rawSearch);
  const tokens = rawSearch
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => getSearchTermVariants(t).map(normalizeSearchText));

  const name = normalizeSearchText(product.name || '');
  const sku = normalizeSearchText(product.sku || '');
  const brand = normalizeSearchText(product.brand?.name || '');
  const family = normalizeSearchText(product.productFamily?.name || '');
  const category = normalizeSearchText(product.productCategory?.name || '');

  let score = 0;

  if (sku === fullQuery) score += 200;
  else if (sku.startsWith(fullQuery)) score += 120;

  if (name === fullQuery) score += 180;
  else if (name.startsWith(fullQuery)) score += 120;
  else if (name.includes(fullQuery)) score += 80;

  let allTokensInName = tokens.length > 0;
  for (const variants of tokens) {
    const inName = variants.some((v) => name.includes(v));
    const startsName = variants.some((v) => name.startsWith(v) || name.includes(` ${v}`));
    const inCategory = variants.some((v) => category.includes(v));
    const inFamily = variants.some((v) => family.includes(v));
    const inBrand = variants.some((v) => brand.includes(v));
    const inSku = variants.some((v) => sku.includes(v));

    if (!inName) allTokensInName = false;
    if (startsName) score += 50;
    else if (inName) score += 35;

    if (inCategory) score += 25;
    if (inFamily) score += 20;
    if (inBrand) score += 15;
    if (inSku) score += 30;
  }

  if (allTokensInName) score += 40;

  return score;
}

export async function getProducts(params: {
  page?: number;
  limit?: number;
  search?: string;
  brandId?: string;
  categoryId?: string;
  typeSlug?: string;
  productType?: string;
  offerId?: string;
  offerSlug?: string;
  sort?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
}) {
  const page = params.page || 1;
  const limit = params.limit || 10;
  const skip = (page - 1) * limit;

  const safetyStock = 0; // Se desactiva el stock de seguridad para mostrar siempre el stock real

  const baseWhere: any = {
    isActive: true,
    deletedAt: null,
    stock: { gt: safetyStock },
  };

  if (params.brandId) {
    baseWhere.brandId = params.brandId;
  }

  if (params.categoryId) {
    baseWhere.productCategoryId = params.categoryId;
  }

  const baseAndConditions: any[] = [];

  if (params.typeSlug) {
    if (params.typeSlug.toLowerCase() === 'outlet') {
      baseAndConditions.push({
        OR: [
          { productFamily: { slug: 'outlet' } },
          { productFamily: { name: { equals: 'OUTLET', mode: 'insensitive' } } },
          { productType: 'OUTLET' },
        ],
      });
    } else {
      baseWhere.productFamily = {
        slug: { equals: params.typeSlug, mode: 'insensitive' },
      };
    }
  }

  const isOfferQuery =
    params.productType === 'OFFER' ||
    params.offerSlug === 'all' ||
    params.offerSlug === 'todas';

  if (isOfferQuery) {
    const todayInArgentina = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    baseAndConditions.push({
      productType: 'OFFER',
      discountPercent: { gt: 0 },
      specs: {
        path: ['offerEndDate'],
        gte: todayInArgentina,
      },
      NOT: [
        { productFamily: { slug: 'outlet' } },
        { productFamily: { name: { equals: 'OUTLET', mode: 'insensitive' } } },
      ],
    });
  } else {
    if (params.productType) {
      baseWhere.productType = params.productType;
    }

    if (params.offerId) {
      baseWhere.offers = { some: { offerId: params.offerId } };
    } else if (params.offerSlug) {
      baseWhere.offers = { some: { offer: { slug: params.offerSlug } } };
    }
  }

  if (params.minPrice !== undefined && !isNaN(params.minPrice)) {
    baseWhere.basePrice = { ...(baseWhere.basePrice || {}), gte: params.minPrice };
  }

  if (params.maxPrice !== undefined && !isNaN(params.maxPrice)) {
    baseWhere.basePrice = { ...(baseWhere.basePrice || {}), lte: params.maxPrice };
  }

  if (params.inStock) {
    baseWhere.stock = { gt: 0 };
  }

  const trimmedSearch = params.search?.trim() || '';
  const shouldRankByRelevance = Boolean(trimmedSearch) && (!params.sort || params.sort === 'relevance');

  const buildWhere = (includeDescription: boolean) => {
    const andConditions = [...baseAndConditions];
    if (trimmedSearch) {
      andConditions.push(...buildSearchConditions(trimmedSearch, includeDescription));
    }
    return andConditions.length > 0 ? { ...baseWhere, AND: andConditions } : { ...baseWhere };
  };

  let orderBy: any = { name: 'asc' };
  if (params.sort === 'price_asc') {
    orderBy = { basePrice: 'asc' };
  } else if (params.sort === 'price_desc') {
    orderBy = { basePrice: 'desc' };
  } else if (params.sort === 'recent') {
    orderBy = { createdAt: 'desc' };
  } else if (params.sort === 'offers') {
    orderBy = { discountPercent: 'desc' };
  } else if (params.sort === 'name_desc') {
    orderBy = { name: 'desc' };
  } else {
    orderBy = { name: 'asc' };
  }

  const includeRelations = {
    brand: true,
    productFamily: true,
    productCategory: true,
    images: {
      orderBy: { sortOrder: 'asc' as const },
    },
  };

  let items: any[] = [];
  let total = 0;

  if (shouldRankByRelevance) {
    let candidates = await prisma.product.findMany({
      where: buildWhere(false),
      include: includeRelations,
      orderBy: { name: 'asc' },
    });

    if (candidates.length === 0) {
      candidates = await prisma.product.findMany({
        where: buildWhere(true),
        include: includeRelations,
        orderBy: { name: 'asc' },
      });
    }

    candidates.sort((a, b) => {
      const scoreDiff =
        computeSearchRelevanceScore(b, trimmedSearch) - computeSearchRelevanceScore(a, trimmedSearch);
      if (scoreDiff !== 0) return scoreDiff;
      return String(a.name || '').localeCompare(String(b.name || ''), 'es');
    });

    total = candidates.length;
    items = candidates.slice(skip, skip + limit);
  } else {
    let where = buildWhere(false);
    [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: includeRelations,
        skip,
        take: limit,
        orderBy,
      }),
      prisma.product.count({ where }),
    ]);

    if (trimmedSearch && total === 0) {
      where = buildWhere(true);
      [items, total] = await Promise.all([
        prisma.product.findMany({
          where,
          include: includeRelations,
          skip,
          take: limit,
          orderBy,
        }),
        prisma.product.count({ where }),
      ]);
    }
  }

  const dtos = await Promise.all(items.map(item => mapProductToDto(item, safetyStock)));

  return {
    items: dtos,
    total,
    page,
    pageSize: limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getProductBySlug(slug: string): Promise<ProductDto | null> {
  const safetyStock = 0; // Se desactiva el stock de seguridad para mostrar siempre el stock real

  const product = await prisma.product.findFirst({
    where: {
      slug,
      isActive: true,
      deletedAt: null,
      stock: { gt: safetyStock },
    },
    include: {
      brand: true,
      productFamily: true,
      productCategory: true,
      images: {
        orderBy: { sortOrder: 'asc' },
      },
    },
  });

  if (!product) return null;
  return mapProductToDto(product, safetyStock);
}

export async function getAdminProducts(params: {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}) {
  const page = params.page || 1;
  const limit = params.limit || 15;
  const skip = (page - 1) * limit;

  const where: any = {
    deletedAt: null,
  };

  const andConditions: any[] = [];

  if (params.isActive !== undefined) {
    if (params.isActive) {
      andConditions.push({ isActive: true });
      andConditions.push({ stock: { gt: 0 } });
    } else {
      andConditions.push({
        OR: [
          { isActive: false },
          { stock: { lte: 0 } },
        ],
      });
    }
  }

  if (params.search) {
    const searchTerm = params.search.toLowerCase();
    andConditions.push({
      OR: [
        { name: { contains: searchTerm, mode: 'insensitive' } },
        { sku: { contains: searchTerm, mode: 'insensitive' } },
        { gescomName: { contains: searchTerm, mode: 'insensitive' } },
      ],
    });
  }

  if (andConditions.length > 0) {
    where.AND = andConditions;
  }

  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        brand: true,
        productFamily: true,
        productCategory: true,
        images: {
          orderBy: { sortOrder: 'asc' },
        },
      },
      skip,
      take: limit,
      orderBy: { sku: 'asc' },
    }),
    prisma.product.count({ where }),
  ]);

  const dtos = await Promise.all(items.map(item => mapProductToDto(item)));

  return {
    items: dtos,
    total,
    page,
    pageSize: limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getAdminProductById(id: string): Promise<ProductDto | null> {
  const product = await prisma.product.findFirst({
    where: { id, deletedAt: null },
    include: {
      brand: true,
      productFamily: true,
      productCategory: true,
      images: {
        orderBy: { sortOrder: 'asc' },
      },
    },
  });

  if (!product) return null;
  return mapProductToDto(product);
}

export async function updateProduct(id: string, data: {
  name?: string;
  description?: string;
  productCategoryId?: string;
  productType?: any;
  discountPercent?: number;
  warrantyMonths?: number | null;
  weightKg?: number;
  dimensions?: { alto?: number; ancho?: number; prof?: number; } | string;
  specs?: Record<string, any>;
  isActive?: boolean;
}): Promise<ProductDto> {
  // Convert dimensions to JSON if string "alto x ancho x prof" is passed in
  let dimensionsJson: any = undefined;
  if (data.dimensions === null) {
    dimensionsJson = null;
  } else if (data.dimensions) {
    if (typeof data.dimensions === 'string') {
      const parts = data.dimensions.split('x');
      if (parts.length === 3) {
        dimensionsJson = {
          alto: parseFloat(parts[0]) || 0,
          ancho: parseFloat(parts[1]) || 0,
          prof: parseFloat(parts[2]) || 0,
        };
      }
    } else {
      dimensionsJson = data.dimensions;
    }
  }

  const updated = await prisma.product.update({
    where: { id },
    data: {
      name: data.name,
      description: data.description,
      productCategoryId: data.productCategoryId || undefined,
      productType: data.productType,
      discountPercent: data.discountPercent !== undefined ? Number(data.discountPercent) : undefined,
      warrantyMonths: data.warrantyMonths,
      weightKg: data.weightKg === null ? null : (data.weightKg !== undefined ? Number(data.weightKg) : undefined),
      dimensions: dimensionsJson !== undefined ? dimensionsJson : undefined,
      specs: data.specs,
      isActive: data.isActive,
    },
    include: {
      brand: true,
      productFamily: true,
      productCategory: true,
      images: {
        orderBy: { sortOrder: 'asc' },
      },
    },
  });

  return mapProductToDto(updated);
}
