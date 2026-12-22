'use client';

import React, { useState, useEffect } from 'react';
import EditorialHero from '../components/EditorialHero';
import FlyersCarousel from '../components/FlyersCarousel';
import CategoryGrid from '../components/CategoryGrid';
import FeaturedProducts from '../components/FeaturedProducts';
import WeeklyOffer from '../components/WeeklyOffer';
import OutletSection from '../components/OutletSection';
import BrandWall from '../components/BrandWall';
import PaymentMethods from '../components/PaymentMethods';
import AboutSection from '../components/AboutSection';
import FloatingWhatsApp from '../components/FloatingWhatsApp';
import {
  HomeHeroBannerDto,
  DEFAULT_HERO_BANNER,
  HomeCategoryCardDto,
  DEFAULT_CATEGORY_CARDS,
  HomeWeeklyOfferDto,
  DEFAULT_WEEKLY_OFFER,
  HomeOutletDto,
  DEFAULT_OUTLET_SECTION,
  HomeAboutDto,
  DEFAULT_ABOUT_SECTION,
  CatalogFamilyItem,
} from '@papes-confort/shared';
import { fetchApi } from '../lib/api';

export default function HomePage() {
  const [heroBanner, setHeroBanner] = useState<HomeHeroBannerDto>(DEFAULT_HERO_BANNER);
  const [categoryCards, setCategoryCards] = useState<HomeCategoryCardDto[]>(DEFAULT_CATEGORY_CARDS);
  const [weeklyOffer, setWeeklyOffer] = useState<HomeWeeklyOfferDto>(DEFAULT_WEEKLY_OFFER);
  const [outletConfig, setOutletConfig] = useState<HomeOutletDto>(DEFAULT_OUTLET_SECTION);
  const [aboutConfig, setAboutConfig] = useState<HomeAboutDto>(DEFAULT_ABOUT_SECTION);
  const [whatsappNumber, setWhatsappNumber] = useState<string>('');
  const [families, setFamilies] = useState<CatalogFamilyItem[]>([]);

  useEffect(() => {
    async function loadLandingSettings() {
      try {
        const [res, categoriesRes] = await Promise.all([
          fetchApi<Record<string, string>>('/api/settings/public'),
          fetchApi<CatalogFamilyItem[]>('/api/categories'),
        ]);

        if (categoriesRes.success && Array.isArray(categoriesRes.data)) {
          setFamilies(categoriesRes.data);
        }

        if (res.success && res.data) {
          if (res.data.whatsapp_number) {
            setWhatsappNumber(res.data.whatsapp_number);
          }

          // 1. Hero Banner
          if (res.data.home_hero_banner) {
            try {
              const parsed = JSON.parse(res.data.home_hero_banner);
              if (parsed && typeof parsed === 'object') {
                setHeroBanner((prev) => ({ ...prev, ...parsed }));
              }
            } catch (e) {
              console.error('Error al parsear home_hero_banner:', e);
            }
          }

          // 2. Category Cards
          if (res.data.home_category_cards) {
            try {
              const parsed = JSON.parse(res.data.home_category_cards);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setCategoryCards(parsed);
              }
            } catch (e) {
              console.error('Error al parsear home_category_cards:', e);
            }
          }

          // 3. Weekly Offer
          if (res.data.home_weekly_offer) {
            try {
              const parsed = JSON.parse(res.data.home_weekly_offer);
              if (parsed && typeof parsed === 'object') {
                setWeeklyOffer((prev) => ({ ...prev, ...parsed }));
              }
            } catch (e) {
              console.error('Error al parsear home_weekly_offer:', e);
            }
          }

          // 4. Outlet Section
          if (res.data.home_outlet_section) {
            try {
              const parsed = JSON.parse(res.data.home_outlet_section);
              if (parsed && typeof parsed === 'object') {
                setOutletConfig((prev) => ({ ...prev, ...parsed }));
              }
            } catch (e) {
              console.error('Error al parsear home_outlet_section:', e);
            }
          }

          // 5. About Section
          if (res.data.home_about) {
            try {
              const parsed = JSON.parse(res.data.home_about);
              if (parsed && typeof parsed === 'object') {
                setAboutConfig((prev) => ({ ...prev, ...parsed }));
              }
            } catch (e) {
              console.error('Error al parsear home_about:', e);
            }
          }
        }
      } catch (err) {
        console.error('Error al cargar configuraciones de la landing:', err);
      }
    }
    loadLandingSettings();
  }, []);

  return (
    <div className="w-full bg-slate-50/50 pb-8">
      {/* 1. Hero Editorial */}
      <EditorialHero bannerConfig={heroBanner} families={families} />

      {/* 3. Carrusel de Banners Promocionales (Flyers) */}
      <FlyersCarousel />

      {/* 4. Comprá por categoría */}
      <CategoryGrid cards={categoryCards} families={families} />

      {/* 5. Acceso directo al Rubro Outlet */}
      <OutletSection outletConfig={outletConfig} whatsappNumber={whatsappNumber} />

      {/* 6. Productos destacados */}
      <FeaturedProducts />

      {/* 6. Bloque de Ofertas de la Semana */}
      <WeeklyOffer offerConfig={weeklyOffer} families={families} />

      {/* 7. Muro de Marcas Oficiales */}
      <BrandWall />

      {/* 8. Medios de pago y financiación */}
      <PaymentMethods />

      {/* 9. Bloque Institucional: Historia, Edificio y Confianza */}
      <AboutSection aboutConfig={aboutConfig} />

      {/* 10. Botón flotante de contacto rápido por WhatsApp */}
      <FloatingWhatsApp />
    </div>
  );
}
