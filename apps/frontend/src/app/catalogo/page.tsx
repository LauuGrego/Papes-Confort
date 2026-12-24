'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  Loader2,
  PackageOpen,
  Tag,
  Sparkles,
  RotateCcw,
  Check,
} from 'lucide-react';
import { fetchApi } from '../../lib/api';
import {
  ProductDto,
  PaginatedResponse,
  OfferDto,
  resolveCategoryCardTarget,
  buildCatalogCategoryHref,
} from '@papes-confort/shared';
import ProductCard from '../../components/products/ProductCard';
import Pagination from '../../components/Pagination';
import ProductFiltersSidebar, { FilterState } from '../../components/products/ProductFiltersSidebar';

const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Nombre (A-Z)' },
  { value: 'name_desc', label: 'Nombre (Z-A)' },
  { value: 'price_asc', label: 'Menor precio' },
  { value: 'price_desc', label: 'Mayor precio' },
  { value: 'recent', label: 'Más recientes' },
  { value: 'offers', label: 'Mayor descuento' },
];

function CatalogoContent() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [productsData, setProductsData] = useState<PaginatedResponse<ProductDto> | null>(null);
  const [families, setFamilies] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [offers, setOffers] = useState<OfferDto[]>([]);

  // Search & Sorting
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('name_asc');
  const [page, setPage] = useState(1);
  const [initialLoaded, setInitialLoaded] = useState(false);

  // Mobile drawer state
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);



  // Filter State
  const [filters, setFilters] = useState<FilterState>({
    selectedFamily: null,
    selectedCategory: null,
    selectedBrand: null,
    selectedProductType: null,
    selectedOffer: null,
    minPrice: '',
    maxPrice: '',
  });

  // Quick Chips Scroll State & Logic
  const chipsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = chipsScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 2);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = chipsScrollRef.current;
    if (!el) return;

    updateScrollButtons();
    el.addEventListener('scroll', updateScrollButtons, { passive: true });
    window.addEventListener('resize', updateScrollButtons);

    const timer = setTimeout(updateScrollButtons, 100);

    return () => {
      el.removeEventListener('scroll', updateScrollButtons);
      window.removeEventListener('resize', updateScrollButtons);
      clearTimeout(timer);
    };
  }, [updateScrollButtons, filters, sort]);

  const scrollChips = (direction: 'left' | 'right') => {
    const el = chipsScrollRef.current;
    if (!el) return;
    const offset = direction === 'left' ? -130 : 130;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  // 1. Read URL params
  useEffect(() => {
    const pageParam = searchParams.get('page');
    const searchParam = searchParams.get('search');
    const sortParam = searchParams.get('sort');
    const familyParam = searchParams.get('type');
    const categoryParam = searchParams.get('categoryId');
    const productTypeParam = searchParams.get('productType');
    const offerParam = searchParams.get('offer');
    const brandParam = searchParams.get('brandId');
    const minPriceParam = searchParams.get('minPrice');
    const maxPriceParam = searchParams.get('maxPrice');

    setPage(pageParam ? Number(pageParam) : 1);
    setSearch(searchParam || '');
    setSort(sortParam === 'relevance' ? 'name_asc' : (sortParam || 'name_asc'));

    const isInitialOffer = Boolean(offerParam) || productTypeParam === 'OFFER';
    const isInitialOutlet = productTypeParam === 'OUTLET' || familyParam?.toLowerCase() === 'outlet';

    let initialOffer = offerParam || (productTypeParam === 'OFFER' ? 'all' : null);
    let initialProductType = productTypeParam === 'OFFER' ? null : (productTypeParam || null);
    let initialFamily = familyParam || null;

    if (isInitialOffer && isInitialOutlet) {
      initialProductType = null;
      if (initialFamily?.toLowerCase() === 'outlet') {
        initialFamily = null;
      }
    }

    setFilters({
      selectedFamily: initialFamily,
      selectedCategory: categoryParam || null,
      selectedBrand: brandParam || null,
      selectedProductType: initialProductType,
      selectedOffer: initialOffer,
      minPrice: minPriceParam || '',
      maxPrice: maxPriceParam || '',
    });

    setInitialLoaded(true);
  }, [searchParams]);

  // 2. Load metadata (families, brands & offers)
  useEffect(() => {
    async function loadMetadata() {
      const [categoriesRes, brandsRes, offersRes] = await Promise.all([
        fetchApi<any[]>('/api/categories'),
        fetchApi<any[]>('/api/brands'),
        fetchApi<OfferDto[]>('/api/offers'),
      ]);
      if (categoriesRes.success && categoriesRes.data) {
        setFamilies(categoriesRes.data);
      }
      if (brandsRes.success && brandsRes.data) {
        setBrands(brandsRes.data);
      }
      if (offersRes.success && offersRes.data) {
        setOffers(offersRes.data);
      }
    }
    loadMetadata();
  }, []);

  // 2b. Si el parámetro ?type= vino con un slug genérico (ej: click rápido antes de cargar rubros),
  // resolverlo contra el rubro real de GesCom
  useEffect(() => {
    if (families.length === 0 || !filters.selectedFamily) return;
    if (filters.selectedFamily.toLowerCase() === 'outlet') return;

    const exactFamily = families.find(
      (f) =>
        f.slug?.toLowerCase() === filters.selectedFamily?.toLowerCase() ||
        f.id === filters.selectedFamily
    );
    if (exactFamily) return;

    const resolved = resolveCategoryCardTarget(
      {
        id: filters.selectedFamily,
        name: filters.selectedFamily,
        href: buildCatalogCategoryHref(filters.selectedFamily),
        familySlug: filters.selectedFamily,
      },
      families
    );

    if (resolved.matched && resolved.familySlug && resolved.familySlug !== filters.selectedFamily) {
      setFilters((prev) => ({
        ...prev,
        selectedFamily: resolved.familySlug || null,
      }));
    }
  }, [families, filters.selectedFamily]);

  // 3. Fetch products function
  const fetchProducts = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', '20');

    if (search) params.set('search', search);
    if (sort && sort !== 'name_asc') params.set('sort', sort);
    if (filters.selectedFamily) params.set('type', filters.selectedFamily);
    if (filters.selectedCategory) params.set('categoryId', filters.selectedCategory);
    if (filters.selectedBrand) params.set('brandId', filters.selectedBrand);
    if (filters.selectedProductType) params.set('productType', filters.selectedProductType);
    if (filters.selectedOffer) params.set('offer', filters.selectedOffer);
    if (filters.minPrice) params.set('minPrice', filters.minPrice);
    if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);

    const res = await fetchApi<PaginatedResponse<ProductDto>>(`/api/products?${params.toString()}`);
    if (res.success && res.data) {
      setProductsData(res.data);
    }
    setLoading(false);
  }, [page, search, sort, filters]);

  // 4. Trigger fetch
  useEffect(() => {
    if (initialLoaded) {
      fetchProducts();
    }
  }, [fetchProducts, initialLoaded]);

  // 5. Sync to URL
  useEffect(() => {
    if (!initialLoaded) return;
    const params = new URLSearchParams();

    if (page > 1) params.set('page', String(page));
    if (search) params.set('search', search);
    if (sort && sort !== 'name_asc') params.set('sort', sort);
    if (filters.selectedFamily) params.set('type', filters.selectedFamily);
    if (filters.selectedCategory) params.set('categoryId', filters.selectedCategory);
    if (filters.selectedBrand) params.set('brandId', filters.selectedBrand);
    if (filters.selectedProductType) params.set('productType', filters.selectedProductType);
    if (filters.selectedOffer) params.set('offer', filters.selectedOffer);
    if (filters.minPrice) params.set('minPrice', filters.minPrice);
    if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);

    const qs = params.toString();
    const newUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', newUrl);
    window.dispatchEvent(new CustomEvent('papes:catalog-search-sync', { detail: search }));
  }, [page, search, sort, filters, initialLoaded]);


  const handleFilterChange = (newFilters: Partial<FilterState>) => {
    setFilters((prev) => {
      const updated = { ...prev, ...newFilters };

      // Regla de negocio: Outlet y Ofertas son mutuamente excluyentes (uno u otro o ninguno)
      if (newFilters.selectedOffer) {
        if (updated.selectedProductType === 'OUTLET') {
          updated.selectedProductType = null;
        }
        if (updated.selectedFamily?.toLowerCase() === 'outlet') {
          updated.selectedFamily = null;
          updated.selectedCategory = null;
        }
      } else if (
        newFilters.selectedProductType === 'OUTLET' ||
        newFilters.selectedFamily?.toLowerCase() === 'outlet'
      ) {
        updated.selectedOffer = null;
      }

      return updated;
    });
    setPage(1);
  };

  const handleClearAll = () => {
    setFilters({
      selectedFamily: null,
      selectedCategory: null,
      selectedBrand: null,
      selectedProductType: null,
      selectedOffer: null,
      minPrice: '',
      maxPrice: '',
    });
    setSearch('');
    setSort('name_asc');
    setPage(1);
  };

  // Resolution helpers
  const selectedFamilyObj = families.find(
    (f) => f.slug === filters.selectedFamily || f.id === filters.selectedFamily
  );

  const selectedCategoryObj = families
    .flatMap((f) => f.categories || [])
    .find((c) => c.id === filters.selectedCategory || c.slug === filters.selectedCategory);

  const selectedBrandObj = brands.find((b) => b.id === filters.selectedBrand);

  const isAllOffers = filters.selectedOffer === 'all' || filters.selectedOffer === 'todas';

  const selectedOfferObj = isAllOffers
    ? ({ id: 'all', name: 'Todas las promociones', slug: 'all', discountPercent: 0, isActive: true } as unknown as OfferDto)
    : offers.find((o) => o.slug === filters.selectedOffer || o.id === filters.selectedOffer);

  const hasActiveFilters = Boolean(
    filters.selectedFamily ||
    filters.selectedCategory ||
    filters.selectedBrand ||
    filters.selectedProductType ||
    filters.selectedOffer ||
    filters.minPrice ||
    filters.maxPrice ||
    search
  );

  const activeFiltersCount = [
    Boolean(filters.selectedFamily),
    Boolean(filters.selectedCategory),
    Boolean(filters.selectedBrand),
    Boolean(filters.selectedProductType),
    Boolean(filters.selectedOffer),
    Boolean(filters.minPrice || filters.maxPrice),
    Boolean(search),
  ].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 md:py-10">
      {/* A. Encabezado del catálogo con Breadcrumb contextual */}
      <nav className="flex items-center gap-1.5 text-xs text-slate-400 mb-4" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-slate-700 transition-colors">
          Inicio
        </Link>
        <ChevronRight className="h-3 w-3 shrink-0" />
        <Link href="/catalogo" className="hover:text-slate-700 transition-colors">
          Catálogo
        </Link>
        {selectedFamilyObj && (
          <>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="text-slate-700 font-semibold">{selectedFamilyObj.name}</span>
          </>
        )}
        {selectedCategoryObj && (
          <>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="text-brand-red font-semibold">{selectedCategoryObj.name}</span>
          </>
        )}
        {selectedOfferObj && (
          <>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="text-brand-red font-semibold">
              {isAllOffers ? 'Promociones' : selectedOfferObj.name}
            </span>
          </>
        )}
      </nav>

      <div className="mb-6 space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-black tracking-tight">
          {search
            ? `Resultados para "${search}"`
            : isAllOffers
            ? 'Ofertas y Promociones'
            : selectedOfferObj
            ? `Oferta: ${selectedOfferObj.name}`
            : filters.selectedFamily?.toLowerCase() === 'outlet'
            ? 'Outlet · Oportunidades Únicas'
            : selectedCategoryObj
            ? selectedCategoryObj.name
            : selectedFamilyObj
            ? selectedFamilyObj.name
            : 'Encontrá lo que necesitás para tu hogar'}
        </h1>

        {/* Contador de resultados */}
        <p className="text-xs text-slate-500 font-medium">
          {productsData ? `${productsData.total} productos encontrados` : 'Buscando productos...'}
        </p>
      </div>

      {/* Banner exclusivo cuando se navega el rubro Outlet */}
      {filters.selectedFamily?.toLowerCase() === 'outlet' && (
        <div className="mb-6 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 font-black shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <span>Sección Outlet · Papes Confort</span>
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-500/30">
                  Stock Limitado
                </span>
              </p>
              <p className="text-[11px] sm:text-xs text-slate-600 font-normal">
                Artículos seleccionados de última serie y liquidación con garantía oficial y entrega inmediata.
              </p>
            </div>
          </div>
          <a
            href="https://wa.me/5493447400000?text=Hola%20Papes%20Confort,%20quisiera%20consultar%20por%20los%20productos%20disponibles%20en%20el%20rubro%20Outlet"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 shrink-0 rounded-full bg-white border border-amber-500/30 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-50 hover:border-amber-500/50 transition-colors shadow-2xs cursor-pointer self-start sm:self-auto"
          >
            <span>Consultar por WhatsApp</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* Barra de Controles Adhesiva (Sticky Mobile + Quick Filters) */}
      <div className="sticky top-16 z-30 bg-white/95 backdrop-blur-md border-y border-slate-200/80 -mx-4 px-4 sm:mx-0 sm:px-0 py-2.5 mb-5 shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between gap-2 w-full">
          {/* Botón Mobile Filtrar + Contador numérico + Botón rápido Limpiar */}
          <div className="lg:hidden flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                activeFiltersCount > 0
                  ? 'bg-brand-red text-white hover:bg-brand-red-dark shadow-brand-red/20'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span>Filtrar</span>
              {activeFiltersCount > 0 && (
                <span className="flex items-center justify-center h-4.5 min-w-4.5 px-1 rounded-full bg-white text-brand-red text-[10px] font-black leading-none">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-brand-red text-xs font-semibold transition-colors cursor-pointer shrink-0"
                title="Limpiar todos los filtros"
                aria-label="Limpiar todos los filtros"
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                <span className="text-[11px] hidden sm:inline">Limpiar</span>
              </button>
            )}
          </div>

          {/* Selector de Ordenamiento */}
          <div className="flex items-center gap-1.5 min-w-0 justify-end ml-auto">
            <span className="text-xs font-medium text-slate-500 hidden sm:inline shrink-0">Ordenar por:</span>
            <div className="relative min-w-0 max-w-[155px] sm:max-w-none">
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                className="w-full appearance-none bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl pl-2.5 pr-7 py-1.5 text-xs font-bold text-slate-700 outline-none cursor-pointer focus:border-brand-red/40 transition-colors truncate"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ArrowUpDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Fila de Filtros Rápidos con Botones Flotantes de Desplazamiento e Indicadores */}
        <div className="relative pt-2 mt-2 border-t border-slate-100">
          {/* Botón flotante izquierdo */}
          {canScrollLeft && (
            <div className="absolute left-0 top-2 bottom-0 z-10 flex items-center pr-3 bg-gradient-to-r from-white via-white/95 to-transparent">
              <button
                type="button"
                onClick={() => scrollChips('left')}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 shadow-xs hover:bg-slate-50 transition-transform active:scale-90 cursor-pointer"
                aria-label="Desplazar a la izquierda"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Chips contenedor */}
          <div
            ref={chipsScrollRef}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth text-xs"
          >
            {/* Chip Ofertas */}
            <button
              type="button"
              onClick={() => {
                const nextOffer = filters.selectedOffer === 'all' ? null : 'all';
                handleFilterChange({
                  selectedOffer: nextOffer,
                  ...(nextOffer ? { selectedProductType: null } : {}),
                });
              }}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filters.selectedOffer === 'all'
                  ? 'bg-brand-red text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200/60'
              }`}
            >
              <Tag className="h-3 w-3" />
              <span>Ofertas</span>
              {filters.selectedOffer === 'all' && <Check className="h-3 w-3 ml-0.5" />}
            </button>

            {/* Chip Outlet */}
            <button
              type="button"
              onClick={() => {
                const nextOutlet = filters.selectedProductType === 'OUTLET' ? null : 'OUTLET';
                handleFilterChange({
                  selectedProductType: nextOutlet,
                  ...(nextOutlet ? { selectedOffer: null } : {}),
                });
              }}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filters.selectedProductType === 'OUTLET'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-300/60'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Outlet</span>
              {filters.selectedProductType === 'OUTLET' && <Check className="h-3 w-3 ml-0.5" />}
            </button>

            {/* Chip Menor Precio */}
            <button
              type="button"
              onClick={() => {
                setSort(sort === 'price_asc' ? 'name_asc' : 'price_asc');
                setPage(1);
              }}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
                sort === 'price_asc'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200/60'
              }`}
            >
              <span>Menor precio</span>
              {sort === 'price_asc' && <Check className="h-3 w-3 ml-0.5" />}
            </button>
          </div>

          {/* Botón flotante derecho */}
          {canScrollRight && (
            <div className="absolute right-0 top-2 bottom-0 z-10 flex items-center pl-3 bg-gradient-to-l from-white via-white/95 to-transparent">
              <button
                type="button"
                onClick={() => scrollChips('right')}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 shadow-xs hover:bg-slate-50 transition-transform active:scale-90 cursor-pointer"
                aria-label="Desplazar a la derecha"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Chips de Filtros Activos */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Filtros:
          </span>

          {filters.selectedFamily && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <span>Rubro: {selectedFamilyObj?.name || filters.selectedFamily}</span>
              <button
                type="button"
                onClick={() => handleFilterChange({ selectedFamily: null, selectedCategory: null })}
                className="text-slate-400 hover:text-red-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {filters.selectedCategory && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <span>Categoría: {selectedCategoryObj?.name || filters.selectedCategory}</span>
              <button
                type="button"
                onClick={() => handleFilterChange({ selectedCategory: null })}
                className="text-slate-400 hover:text-red-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {filters.selectedBrand && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <span>Marca: {selectedBrandObj?.name || 'Seleccionada'}</span>
              <button
                type="button"
                onClick={() => handleFilterChange({ selectedBrand: null })}
                className="text-slate-400 hover:text-red-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {filters.selectedProductType && filters.selectedProductType !== 'OFFER' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-300/60 text-xs font-semibold">
              <Sparkles className="h-3 w-3" />
              <span>Outlet</span>
              <button
                type="button"
                onClick={() => handleFilterChange({ selectedProductType: null })}
                className="text-amber-800 hover:text-red-500 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {filters.selectedOffer && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-red/10 text-brand-red text-xs font-bold border border-brand-red/20">
              <Tag className="h-3 w-3" />
              <span>
                {isAllOffers
                  ? 'Todos los productos en oferta'
                  : `Oferta: ${selectedOfferObj?.name || filters.selectedOffer}`}
              </span>
              <button
                type="button"
                onClick={() => handleFilterChange({ selectedOffer: null })}
                className="text-brand-red hover:text-red-700 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {(filters.minPrice || filters.maxPrice) && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <span>
                Precio: ${filters.minPrice || '0'} - ${filters.maxPrice || '∞'}
              </span>
              <button
                type="button"
                onClick={() => handleFilterChange({ minPrice: '', maxPrice: '' })}
                className="text-slate-400 hover:text-red-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}


          {search && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <span>Búsqueda: &quot;{search}&quot;</span>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                }}
                className="text-slate-400 hover:text-red-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          <button
            type="button"
            onClick={handleClearAll}
            className="text-xs font-bold text-brand-red hover:underline ml-2"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {/* B. Layout Principal: 25% Sidebar Filtros + 75% Productos */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
        {/* Sidebar Desktop (25%) */}
        <aside className="hidden lg:block lg:col-span-1 sticky top-20 bg-white rounded-2xl p-5 border border-slate-100 shadow-2xs max-h-[calc(100vh-6rem)] overflow-y-auto custom-scrollbar">
          <ProductFiltersSidebar
            families={families}
            brands={brands}
            offers={offers}
            filters={filters}
            onFilterChange={handleFilterChange}
            onClearAll={handleClearAll}
          />
        </aside>

        {/* Grilla de Productos (75%) */}
        <main className="lg:col-span-3 space-y-8">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <Loader2 className="h-8 w-8 text-brand-red animate-spin" />
              <span className="text-xs font-semibold text-slate-400">Cargando productos...</span>
            </div>
          ) : productsData && productsData.items.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-3 gap-3 sm:gap-4 md:gap-5">
              {productsData.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-12 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-slate-100 text-slate-400 shadow-2xs">
                <PackageOpen className="h-6 w-6" />
              </div>
              <h3 className="font-bold text-sm text-slate-800">No encontramos productos</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Prueba cambiando los filtros seleccionados o ingresando otro término de búsqueda.
              </p>
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-800 text-white text-xs font-bold hover:bg-black transition-colors cursor-pointer"
              >
                Limpiar todos los filtros
              </button>
            </div>
          )}

          {productsData && productsData.totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={productsData.totalPages}
              onPageChange={(newPage) => {
                setPage(newPage);
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
              }}
            />
          )}
        </main>
      </div>

      {/* Drawer Modal de Filtros en Mobile */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="relative z-10 w-full max-w-xs bg-white h-full p-5 overflow-y-auto shadow-2xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                  Filtros
                </h3>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <ProductFiltersSidebar
                families={families}
                brands={brands}
                offers={offers}
                filters={filters}
                onFilterChange={handleFilterChange}
                onClearAll={handleClearAll}
              />
            </div>

            <div className="pt-4 border-t border-slate-100 mt-6 sticky bottom-0 bg-white">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="w-full py-3 rounded-full bg-brand-red text-white text-xs font-bold uppercase tracking-wider shadow-sm hover:bg-brand-red-dark transition-colors cursor-pointer"
              >
                Ver resultados ({productsData?.total || 0})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CatalogoPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="h-8 w-8 text-brand-red animate-spin" />
          <span className="text-xs font-semibold text-slate-400">Cargando catálogo...</span>
        </div>
      }
    >
      <CatalogoContent />
    </Suspense>
  );
}
