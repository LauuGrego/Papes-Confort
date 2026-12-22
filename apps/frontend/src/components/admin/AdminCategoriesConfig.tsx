'use client';

import React, { useState, useEffect } from 'react';
import {
  Save,
  Loader2,
  CheckCircle,
  AlertCircle,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  HomeCategoryCardDto,
  DEFAULT_CATEGORY_CARDS,
  CatalogFamilyItem,
  resolveCategoryCardTarget,
  buildCatalogCategoryHref,
  formatRubroDisplayName,
} from '@papes-confort/shared';
import { fetchApi } from '../../lib/api';

interface AdminCategoriesConfigProps {
  initialCards?: HomeCategoryCardDto[];
  onSaved?: (cards: HomeCategoryCardDto[]) => void;
}

export default function AdminCategoriesConfig({
  initialCards,
  onSaved,
}: AdminCategoriesConfigProps) {
  const [cards, setCards] = useState<HomeCategoryCardDto[]>(
    initialCards && initialCards.length > 0 ? initialCards : DEFAULT_CATEGORY_CARDS
  );
  const [families, setFamilies] = useState<CatalogFamilyItem[]>([]);
  const [loadingFamilies, setLoadingFamilies] = useState(true);

  useEffect(() => {
    if (initialCards && initialCards.length > 0) {
      setCards(initialCards);
    }
  }, [initialCards]);

  useEffect(() => {
    async function loadFamilies() {
      try {
        const res = await fetchApi<CatalogFamilyItem[]>('/api/categories', { cache: 'no-store' });
        if (res.success && Array.isArray(res.data)) {
          setFamilies(res.data);
        }
      } catch (err) {
        console.error('Error al cargar rubros del catálogo:', err);
      } finally {
        setLoadingFamilies(false);
      }
    }
    loadFamilies();
  }, []);

  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCardChange = (index: number, field: keyof HomeCategoryCardDto, value: any) => {
    setCards((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleFamilySelect = (index: number, familySlug: string) => {
    setCards((prev) => {
      const copy = [...prev];
      const current = copy[index];
      const matchedFamily = families.find((f) => f.slug === familySlug);
      const nextName = matchedFamily
        ? formatRubroDisplayName(matchedFamily.name)
        : familySlug === 'outlet'
        ? 'Outlet'
        : current.name;

      copy[index] = {
        ...current,
        name: nextName,
        familySlug: familySlug || undefined,
        href: familySlug ? buildCatalogCategoryHref(familySlug) : '/catalogo',
      };
      return copy;
    });
  };

  const handleImageUpload = (index: number, file: File) => {
    setUploadingIdx(index);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Data = reader.result as string;
        const res = await fetchApi<{ url: string }>('/api/admin/settings/upload-image', {
          method: 'POST',
          body: JSON.stringify({ image: base64Data, folder: 'papes-confort/landing/categories' }),
        });

        if (res.success && res.data?.url) {
          handleCardChange(index, 'image', res.data.url);
        } else {
          alert(res.error || 'Error al subir la imagen.');
        }
        setUploadingIdx(null);
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      console.error('Error al subir imagen a Cloudinary:', err);
      setUploadingIdx(null);
    }
  };

  const handleAddNewCard = () => {
    const newId = `cat-${Date.now()}`;
    const firstFamily = families[0];
    const newCard: HomeCategoryCardDto = {
      id: newId,
      name: firstFamily ? formatRubroDisplayName(firstFamily.name) : 'Nuevo Rubro',
      description: 'Productos destacados para el hogar',
      image: 'https://res.cloudinary.com/dotxvd5dc/image/upload/v1789184610/papes-confort/landing/cat_heladeras.jpg',
      familySlug: firstFamily?.slug,
      href: firstFamily ? buildCatalogCategoryHref(firstFamily.slug) : '/catalogo',
      isActive: true,
      sortOrder: cards.length + 1,
      objectFit: 'cover',
    };
    setCards((prev) => [...prev, newCard]);
  };

  const handleRemoveCard = (index: number) => {
    if (cards.length <= 1) {
      alert('Debe haber al menos una categoría en la portada.');
      return;
    }
    setCards((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async () => {
    setSaveLoading(true);
    setSuccessMsg(null);
    setErrorMsg(null);

    const safeCards = (cards.length > 0 ? cards : DEFAULT_CATEGORY_CARDS).map((card, i) => {
      const resolved = resolveCategoryCardTarget(card, families);
      return {
        ...card,
        name:
          resolved.shouldUseFamilyName && resolved.familyName
            ? formatRubroDisplayName(resolved.familyName)
            : card.name,
        familySlug: resolved.familySlug,
        href: resolved.href,
        image: card.image?.trim() || DEFAULT_CATEGORY_CARDS[i % DEFAULT_CATEGORY_CARDS.length].image,
      };
    });

    const res = await fetchApi<Record<string, string>>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        home_category_cards: JSON.stringify(safeCards),
      }),
    });

    if (res.success) {
      setCards(safeCards);
      setSuccessMsg('Tarjetas de categorías guardadas correctamente.');
      if (onSaved) onSaved(safeCards);
    } else {
      setErrorMsg(res.error || 'Error al guardar tarjetas de categorías.');
    }
    setSaveLoading(false);
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-extrabold text-slate-800">
            Cards de Categorías de la Portada
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Personalizá los rubros destacados que se muestran en la portada con sus fotos, títulos, descripciones y enlaces al catálogo.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleAddNewCard}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Plus className="h-4 w-4 text-brand-red" />
            <span>Agregar Categoría</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saveLoading}
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-brand-red text-white text-xs font-bold hover:bg-brand-red-dark transition-all shadow-md shadow-brand-red/20 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {saveLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Guardar Categorías</span>
              </>
            )}
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3.5 text-xs font-semibold text-emerald-700">
          <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200/80 p-3.5 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Grilla de 8 tarjetas editables */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card, idx) => (
          <div
            key={card.id || idx}
            className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
              card.isActive !== false
                ? 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                : 'bg-slate-100/50 border-slate-200 opacity-60'
            }`}
          >
            {/* Cabecera de la card: Switch Activo */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Rubro #{idx + 1}
              </span>
              <button
                type="button"
                onClick={() => handleCardChange(idx, 'isActive', card.isActive === false ? true : false)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors cursor-pointer ${
                  card.isActive !== false
                    ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                    : 'bg-slate-200 text-slate-500 hover:bg-slate-300'
                }`}
              >
                {card.isActive !== false ? (
                  <>
                    <Eye className="h-3 w-3" />
                    <span>Visible</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3" />
                    <span>Oculto</span>
                  </>
                )}
              </button>
            </div>

            {/* Previsualización de imagen */}
            <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-200 border border-slate-200/80 mb-3">
              {card.objectFit === 'contain' && (
                <div
                  className="absolute inset-0 bg-cover bg-center filter blur-xl opacity-35 scale-110 pointer-events-none"
                  style={{ backgroundImage: `url(${card.image})` }}
                />
              )}
              <img
                src={card.image}
                alt={card.name}
                className={`w-full h-full relative z-10 ${
                  card.objectFit === 'contain' ? 'object-contain mx-auto p-2' : 'object-cover'
                }`}
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/images/hero_home_ambience.jpg';
                }}
              />
            </div>

            {/* Barra de acción: Reemplazar foto o Quitar tarjeta */}
            <div className="flex items-center gap-1.5 mb-2.5">
              <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer transition-all shadow-xs">
                {uploadingIdx === idx ? (
                  <Loader2 className="h-3 w-3 animate-spin text-brand-red" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                <span>{uploadingIdx === idx ? 'Subiendo...' : (card.image ? 'Reemplazar imagen' : 'Subir imagen')}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingIdx === idx}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImageUpload(idx, file);
                  }}
                />
              </label>

              {cards.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveCard(idx)}
                  className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                  title="Eliminar este rubro"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Modo de ajuste de imagen */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Ajuste de foto</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleCardChange(idx, 'objectFit', 'contain')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
                    card.objectFit === 'contain'
                      ? 'bg-brand-red text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Completa
                </button>
                <button
                  type="button"
                  onClick={() => handleCardChange(idx, 'objectFit', 'cover')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
                    card.objectFit !== 'contain'
                      ? 'bg-brand-red text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Llenar
                </button>
              </div>
            </div>

            {/* Campos de texto y Rubro del catálogo */}
            {(() => {
              const resolved = resolveCategoryCardTarget(card, families);
              const selectedFamilySlug =
                (card.familySlug && families.some((f) => f.slug === card.familySlug)
                  ? card.familySlug
                  : resolved.matched
                  ? resolved.familySlug
                  : card.familySlug) || '';
              const selectedFamily = families.find(
                (f) => f.slug.toLowerCase() === selectedFamilySlug.toLowerCase()
              );
              const hasOutletInFamilies = families.some((f) => f.slug.toLowerCase() === 'outlet');

              return (
                <div className="space-y-2.5 mt-2.5">
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                      Rubro del Catálogo
                    </label>
                    <select
                      value={selectedFamily ? selectedFamily.slug : selectedFamilySlug === 'outlet' ? 'outlet' : ''}
                      disabled={loadingFamilies}
                      onChange={(e) => handleFamilySelect(idx, e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-brand-red focus:ring-2 focus:ring-brand-red/10 cursor-pointer disabled:opacity-60"
                    >
                      <option value="">
                        {loadingFamilies ? 'Cargando rubros...' : '— Seleccionar rubro —'}
                      </option>
                      {families.map((fam) => (
                        <option key={fam.id} value={fam.slug}>
                          {fam.name} ({fam.productCount || 0})
                        </option>
                      ))}
                      {!hasOutletInFamilies && <option value="outlet">Outlet</option>}
                    </select>
                    {!loadingFamilies && !selectedFamily && selectedFamilySlug !== 'outlet' && (
                      <p className="text-[10px] text-amber-600 font-medium mt-1">
                        Seleccioná el rubro real del catálogo para esta tarjeta.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                      Nombre del Rubro
                    </label>
                    <input
                      type="text"
                      value={card.name}
                      onChange={(e) => handleCardChange(idx, 'name', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-brand-red focus:ring-2 focus:ring-brand-red/10"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                      Descripción
                    </label>
                    <input
                      type="text"
                      value={card.description}
                      onChange={(e) => handleCardChange(idx, 'description', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-600 outline-none focus:border-brand-red focus:ring-2 focus:ring-brand-red/10"
                    />
                  </div>
                </div>
              );
            })()}
          </div>
        ))}
      </div>
    </div>
  );
}
