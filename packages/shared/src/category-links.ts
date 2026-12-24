import type { HomeCategoryCardDto } from './types';

export interface CatalogCategoryItem {
  id: string;
  name: string;
  slug: string;
  productCount?: number;
}

export interface CatalogFamilyItem {
  id: string;
  name: string;
  slug: string;
  productCount?: number;
  categories?: CatalogCategoryItem[];
}

export interface ResolvedCategoryTarget {
  familySlug?: string;
  familyName?: string;
  href: string;
  matched: boolean;
  /** True si el nombre de la tarjeta difiere conceptualmente del rubro real (ej. venía de un subrubro o término genérico) */
  shouldUseFamilyName?: boolean;
}

export function normalizeRubroText(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugifyRubroText(value: string | null | undefined): string {
  return normalizeRubroText(value).replace(/\s+/g, '-');
}

export function tokenizeRubroText(value: string | null | undefined): string[] {
  const normalized = normalizeRubroText(value);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

const STOP_WORDS = new Set(['y', 'e', 'de', 'del', 'la', 'las', 'el', 'los', 'para', 'con', 'en', 'a']);

/**
 * Formatea un nombre de rubro en MAYÚSCULAS proveniente de GesCom a formato legible
 * (conservando siglas como TV/LED) cuando se muestra en la portada.
 */
export function formatRubroDisplayName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  const isAllUpper = trimmed === trimmed.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(trimmed);
  if (!isAllUpper) return trimmed;

  const acronyms = new Set(['TV', 'LED', 'LCD', 'HD', 'UHD', '4K', 'USB', 'PC', 'AC']);
  const lowerConnectors = new Set(['y', 'e', 'de', 'del', 'la', 'las', 'el', 'los', 'para', 'con', 'en', 'a']);

  return trimmed
    .split(/\s+/)
    .map((word, index) => {
      const upper = word.toUpperCase();
      if (acronyms.has(upper)) return upper;
      const lower = word.toLowerCase();
      if (index > 0 && lowerConnectors.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Grupos de alias semánticos para asociar tarjetas/etiquetas de la portada
 * con los nombres reales de rubros sincronizados desde GesCom.
 * La coincidencia siempre se evalúa por palabras/frases completas (nunca subcadenas
 * como "tv" dentro de "atv").
 */
const RUBRO_CONCEPT_GROUPS: string[][] = [
  ['heladeras', 'heladera', 'refrigeracion', 'freezers', 'freezer', 'frigobar', 'frigobares'],
  ['lavarropas', 'lavarropa', 'lavado', 'secarropas', 'secarropa', 'lavavajillas', 'lavado y secado'],
  ['television', 'televisores', 'televisor', 'tv', 'smart tv', 'tv led', 'tv y video', 'audio y video', 'video', 'imagen y sonido'],
  ['climatizacion', 'aire acondicionado', 'aires acondicionados', 'aires', 'aire', 'calefaccion', 'ventilacion', 'estufas'],
  ['colchones', 'colchon', 'sommiers', 'sommier', 'descanso', 'colchones y sommiers', 'almohadas'],
  ['cocinas', 'cocina', 'hornos', 'horno', 'anafes', 'anafe', 'coccion', 'microondas'],
  ['pequenos electro', 'pequenos electrodomesticos', 'peq electro', 'pequenos', 'electrodomesticos', 'electro', 'pequenos electrodomestico'],
  ['hogar y confort', 'hogar', 'bazar', 'muebles', 'confort', 'cuidado del hogar'],
  ['outlet', 'liquidacion'],
];

function stripSimplePlural(word: string): string {
  if (word.length >= 6 && /(?:[rlndsz])es$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.length >= 5 && word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

function wordsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const stemA = stripSimplePlural(a);
  const stemB = stripSimplePlural(b);
  if (stemA === stemB) return true;
  // Evita falsos positivos con abreviaturas cortas (ej: "tv" vs "atv")
  if (stemA.length >= 5 && stemB.length >= 5) {
    if (stemA.startsWith(stemB) || stemB.startsWith(stemA)) {
      return true;
    }
  }
  return false;
}

function textMatchesPhrase(targetNormalized: string, targetTokens: string[], phrase: string): boolean {
  const normPhrase = normalizeRubroText(phrase);
  if (!normPhrase) return false;
  if (targetNormalized === normPhrase) return true;

  const phraseTokens = tokenizeRubroText(normPhrase).filter((t) => !STOP_WORDS.has(t));
  if (phraseTokens.length === 0) return false;

  const significantTargetTokens = targetTokens.filter((t) => !STOP_WORDS.has(t));
  if (significantTargetTokens.length === 0) return false;

  return phraseTokens.every((pToken) =>
    significantTargetTokens.some((tToken) => wordsMatch(tToken, pToken))
  );
}

function expandConceptAliases(rawTerms: string[]): { primary: string[]; aliases: string[] } {
  const primarySet = new Set<string>();
  const aliasSet = new Set<string>();

  for (const term of rawTerms) {
    const norm = normalizeRubroText(term);
    if (!norm) continue;
    primarySet.add(norm);

    const tokens = tokenizeRubroText(norm);
    for (const group of RUBRO_CONCEPT_GROUPS) {
      const matchesGroup = group.some((entry) => {
        const normEntry = normalizeRubroText(entry);
        if (norm === normEntry) return true;
        return textMatchesPhrase(norm, tokens, normEntry);
      });
      if (matchesGroup) {
        for (const entry of group) {
          const normEntry = normalizeRubroText(entry);
          if (normEntry && !primarySet.has(normEntry)) {
            aliasSet.add(normEntry);
          }
        }
      }
    }
  }

  return {
    primary: Array.from(primarySet),
    aliases: Array.from(aliasSet),
  };
}

export function buildCatalogCategoryHref(familySlug: string): string {
  const params = new URLSearchParams();
  params.set('type', familySlug);
  return `/catalogo?${params.toString()}`;
}

export function parseCatalogHref(href: string | null | undefined): {
  pathname: string;
  type?: string;
  search?: string;
  offer?: string;
  productType?: string;
  brandId?: string;
  hasOtherFilters: boolean;
} {
  if (!href) {
    return { pathname: '/catalogo', hasOtherFilters: false };
  }

  const trimmed = href.trim();
  const qIndex = trimmed.indexOf('?');
  const pathname = qIndex >= 0 ? trimmed.slice(0, qIndex) : trimmed;
  const queryString = qIndex >= 0 ? trimmed.slice(qIndex + 1) : '';
  const params = new URLSearchParams(queryString);

  const type = params.get('type') || undefined;
  const search = params.get('search') || undefined;
  const offer = params.get('offer') || undefined;
  const productType = params.get('productType') || undefined;
  const brandId = params.get('brandId') || undefined;

  const hasOtherFilters = Boolean(offer || productType || brandId);

  return {
    pathname,
    type,
    search,
    offer,
    productType,
    brandId,
    hasOtherFilters,
  };
}

function findBestFamilyMatch(
  rawTerms: string[],
  families: CatalogFamilyItem[]
): { family: CatalogFamilyItem; score: number; matchedDirectlyOnFamilyName: boolean } | null {
  if (!families || families.length === 0) return null;

  const { primary, aliases } = expandConceptAliases(rawTerms);
  if (primary.length === 0 && aliases.length === 0) return null;

  let best: {
    family: CatalogFamilyItem;
    score: number;
    count: number;
    matchedDirectlyOnFamilyName: boolean;
  } | null = null;

  const consider = (
    family: CatalogFamilyItem,
    score: number,
    count: number,
    matchedDirectlyOnFamilyName: boolean
  ) => {
    if (score <= 0) return;
    if (!best || score > best.score || (score === best.score && count > best.count)) {
      best = { family, score, count, matchedDirectlyOnFamilyName };
    }
  };

  for (const fam of families) {
    const famNorm = normalizeRubroText(fam.name);
    const famSlugNorm = normalizeRubroText(fam.slug);
    const famTokens = tokenizeRubroText(fam.name);
    const famCount = fam.productCount || 0;

    // 1. Coincidencia directa sobre el Rubro (ProductFamily)
    if (primary.some((p) => p === famNorm || p === famSlugNorm)) {
      consider(fam, 100, famCount, true);
    } else if (primary.some((p) => textMatchesPhrase(famNorm, famTokens, p))) {
      consider(fam, 94, famCount, true);
    } else if (aliases.some((a) => a === famNorm || a === famSlugNorm)) {
      consider(fam, 88, famCount, false);
    } else if (aliases.some((a) => textMatchesPhrase(famNorm, famTokens, a))) {
      consider(fam, 78, famCount, false);
    }

    // 2. Si el término coincide con un subrubro interno, resolver siempre hacia su Rubro padre
    for (const cat of fam.categories || []) {
      const catNorm = normalizeRubroText(cat.name);
      const catTokens = tokenizeRubroText(cat.name);
      const catCount = cat.productCount || 0;

      if (primary.some((p) => p === catNorm)) {
        consider(fam, 85, catCount, false);
      } else if (primary.some((p) => textMatchesPhrase(catNorm, catTokens, p))) {
        consider(fam, 80, catCount, false);
      } else if (aliases.some((a) => a === catNorm)) {
        consider(fam, 74, catCount, false);
      } else if (aliases.some((a) => textMatchesPhrase(catNorm, catTokens, a))) {
        consider(fam, 65, catCount, false);
      }
    }
  }

  if (!best) return null;
  const resolved = best as {
    family: CatalogFamilyItem;
    score: number;
    matchedDirectlyOnFamilyName: boolean;
  };
  return {
    family: resolved.family,
    score: resolved.score,
    matchedDirectlyOnFamilyName: resolved.matchedDirectlyOnFamilyName,
  };
}

/**
 * Resuelve un término (por ejemplo una tendencia de portada o un enlace rápido)
 * contra los rubros reales del catálogo (siempre a nivel de rubro, nunca subrubro).
 * Si no hay coincidencia, retorna null para que el caller decida el fallback.
 */
export function resolveRubroFromTerm(
  term: string,
  families: CatalogFamilyItem[]
): ResolvedCategoryTarget | null {
  const norm = normalizeRubroText(term);
  if (!norm) return null;

  if (norm === 'outlet') {
    return {
      familySlug: 'outlet',
      familyName: 'Outlet',
      href: buildCatalogCategoryHref('outlet'),
      matched: true,
      shouldUseFamilyName: false,
    };
  }

  const match = findBestFamilyMatch([term], families);
  if (!match) return null;

  return {
    familySlug: match.family.slug,
    familyName: match.family.name,
    href: buildCatalogCategoryHref(match.family.slug),
    matched: true,
    shouldUseFamilyName: !match.matchedDirectlyOnFamilyName,
  };
}

/**
 * Resuelve el destino de una tarjeta de "Comprá por categoría" de la landing
 * para que SIEMPRE aplique filtro de rubro (?type=...), NUNCA subrubro (?categoryId=...)
 * ni búsqueda por texto (?search=...).
 */
export function resolveCategoryCardTarget(
  card: Pick<HomeCategoryCardDto, 'id' | 'name' | 'href' | 'familySlug'>,
  families: CatalogFamilyItem[] = []
): ResolvedCategoryTarget {
  const parsed = parseCatalogHref(card.href);

  const explicitFamilySlug = card.familySlug?.trim() || parsed.type?.trim() || undefined;

  // Preservar filtros explícitos del catálogo que no son búsqueda por texto ni rubro (ej: ?offer=all)
  if (!explicitFamilySlug && !parsed.search && parsed.hasOtherFilters && card.href) {
    return {
      href: card.href,
      matched: true,
      shouldUseFamilyName: false,
    };
  }

  // Caso especial virtual del rubro Outlet
  if (explicitFamilySlug && explicitFamilySlug.toLowerCase() === 'outlet') {
    return {
      familySlug: 'outlet',
      familyName: 'Outlet',
      href: buildCatalogCategoryHref('outlet'),
      matched: true,
      shouldUseFamilyName: false,
    };
  }

  // 1. Si hay un rubro explícito configurado, validar contra los rubros reales si ya están cargados
  if (explicitFamilySlug) {
    if (families.length === 0) {
      return {
        familySlug: explicitFamilySlug,
        href: buildCatalogCategoryHref(explicitFamilySlug),
        matched: false,
        shouldUseFamilyName: false,
      };
    }

    const directFamily = families.find(
      (f) =>
        f.slug.toLowerCase() === explicitFamilySlug.toLowerCase() ||
        f.id === explicitFamilySlug
    );

    if (directFamily) {
      return {
        familySlug: directFamily.slug,
        familyName: directFamily.name,
        href: buildCatalogCategoryHref(directFamily.slug),
        matched: true,
        shouldUseFamilyName: false,
      };
    }
  }

  // 2. Resolver contra los rubros reales de GesCom usando nombre, id, slug o término legacy
  const candidateTerms = [
    card.name,
    explicitFamilySlug || '',
    parsed.search || '',
    card.id && !card.id.startsWith('cat-') ? card.id : '',
  ].filter(Boolean);

  if (candidateTerms.some((t) => normalizeRubroText(t) === 'outlet')) {
    return {
      familySlug: 'outlet',
      familyName: 'Outlet',
      href: buildCatalogCategoryHref('outlet'),
      matched: true,
      shouldUseFamilyName: false,
    };
  }

  const bestMatch = findBestFamilyMatch(candidateTerms, families);
  if (bestMatch) {
    return {
      familySlug: bestMatch.family.slug,
      familyName: bestMatch.family.name,
      href: buildCatalogCategoryHref(bestMatch.family.slug),
      matched: true,
      shouldUseFamilyName: !bestMatch.matchedDirectlyOnFamilyName,
    };
  }

  // 3. Fallback sin búsqueda por texto: usar slug del rubro explícito o derivado del nombre
  const fallbackSlug = explicitFamilySlug || slugifyRubroText(card.name || card.id);
  if (fallbackSlug) {
    return {
      familySlug: fallbackSlug,
      href: buildCatalogCategoryHref(fallbackSlug),
      matched: false,
      shouldUseFamilyName: false,
    };
  }

  return {
    href: '/catalogo',
    matched: false,
    shouldUseFamilyName: false,
  };
}
