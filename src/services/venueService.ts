import { supabase } from "../integrations/supabase/client";
import { vipLeadSchema, reservationSchema } from "../lib/securityValidation";
import { Venue, VENUES_DATA } from "../data/venues";

export interface VipLeadInput {
  venueId: string;
  venueName: string;
  userName: string;
  userWhatsapp: string;
  userRg?: string;
  guestsCount: number;
  eventDate?: string;
}

export interface ReservationInput {
  venueId: string;
  venueName: string;
  userName: string;
  userWhatsapp: string;
  reservationDate: string;
  reservationTime: string;
  partySize: number;
  hasKids: boolean;
  specialRequests?: string;
}

export interface NewVenueInput {
  category: "baladas" | "restaurantes" | "moteis";
  name: string;
  tagline: string;
  genre?: "pagode" | "sertanejo" | "funk" | "forro" | "rock" | "eletronica";
  cuisine?: "kids" | "japonesa" | "churrascaria" | "italiano" | "hamburgueria";
  motelStyle?: "hidro" | "piscina" | "design" | "tematica" | "economica";
  subType: string;
  subTypeEmoji: string;
  neighborhood: string;
  address: string;
  latitude: number;
  longitude: number;
  image: string;
  openHours: string;
  entryPrice: string;
  whatsapp: string;
  instagram?: string;
  highlight?: string;
  hasKidsSpace?: boolean;
  hasVipList?: boolean;
  isWomenFree?: boolean;
  hasParking?: boolean;
  hasHydro?: boolean;
  hasPool?: boolean;
  hasPrivateGarage?: boolean;
  tags?: string[];
  plan?: "mensal" | "semestral" | "anual";
  planPrice?: number;
}

function getCustomVenues(): Venue[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("baladaon_custom_venues");
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveCustomVenue(venue: Venue) {
  if (typeof window === "undefined") return;
  try {
    const existing = getCustomVenues();
    const updated = [venue, ...existing.filter((v) => v.id !== venue.id)];
    localStorage.setItem("baladaon_custom_venues", JSON.stringify(updated));
  } catch (e) {}
}

// 1. Fetch Venues with Supabase & Local Catalog Merge
export async function getVenues(): Promise<Venue[]> {
  const custom = getCustomVenues();

  try {
    // 1. Inicia o mapa com todos os 1.100 estabelecimentos reais do catálogo
    const venueMap = new Map<string, Venue>();
    VENUES_DATA.forEach((v) => venueMap.set(v.id, v));

    // 2. Busca do Supabase para sobrepor edições ou novos cadastros feitos via admin
    const { data, error } = await (supabase as any)
      .from("venues")
      .select("*")
      .order("rating", { ascending: false });

    if (!error && data && data.length > 0) {
      data.forEach((item: any) => {
        const mapped: Venue = {
          id: item.id,
          category: item.category,
          name: item.name,
          tagline: item.tagline || "",
          genre: item.genre,
          cuisine: item.cuisine,
          motelStyle: item.motel_style || item.motelStyle,
          subType: item.sub_type || item.subType || "Geral",
          subTypeEmoji: item.sub_type_emoji || item.subTypeEmoji || "✨",
          neighborhood: item.neighborhood,
          address: item.address,
          coordinates: {
            lat: item.latitude || item.coordinates?.lat || -23.55,
            lng: item.longitude || item.coordinates?.lng || -46.63,
          },
          image: item.image,
          gallery: item.gallery || [item.image],
          rating: Number(item.rating) || 4.8,
          reviewsCount: Number(item.reviews_count) || 120,
          openToday: Boolean(item.open_today),
          openHours: item.open_hours || "18:00 às 04:00",
          priceCategory: item.price_category || "medium",
          entryPrice: item.entry_price || "Consulte valores",
          priceDescription: item.price_description || "",
          hasVipList: Boolean(item.has_vip_list),
          allowsReservation: Boolean(item.allows_reservation),
          hasKidsSpace: Boolean(item.has_kids_space),
          isOpenBar: Boolean(item.is_open_bar),
          isWomenFree: Boolean(item.is_women_free),
          hasParking: Boolean(item.has_parking),
          hasHydro: Boolean(item.has_hydro),
          hasPool: Boolean(item.has_pool),
          hasPrivateGarage: Boolean(item.has_private_garage),
          periodHours: item.period_hours,
          isAfterHours: Boolean(item.is_after_hours),
          closesAt: item.closes_at,
          whatsapp: item.whatsapp,
          instagram: item.instagram || "",
          highlight: item.highlight || "",
          tags: item.tags || [],
          lineup: item.lineup || [],
          menuHighlights: item.menu_highlights || [],
          amenities: item.amenities || [],
          plan: item.plan,
          planPrice: item.plan_price,
        };
        venueMap.set(mapped.id, mapped);
      });
    }

    // 3. Adiciona cadastros locais customizados
    custom.forEach((v) => venueMap.set(v.id, v));

    let finalVenues = Array.from(venueMap.values());

    if (typeof window !== "undefined") {
      try {
        const deletedIds = new Set(JSON.parse(localStorage.getItem("baladaon_deleted_venue_ids") || "[]"));
        finalVenues = finalVenues.filter((v) => !deletedIds.has(v.id));
      } catch (e) {}
    }

    return finalVenues;
  } catch (err) {
    console.warn("Using offline catalog fallback:", err);
    const fallbackMap = new Map<string, Venue>();
    VENUES_DATA.forEach((v) => fallbackMap.set(v.id, v));
    custom.forEach((v) => fallbackMap.set(v.id, v));
    let fallback = Array.from(fallbackMap.values());
    if (typeof window !== "undefined") {
      try {
        const deletedIds = new Set(JSON.parse(localStorage.getItem("baladaon_deleted_venue_ids") || "[]"));
        fallback = fallback.filter((v) => !deletedIds.has(v.id));
      } catch (e) {}
    }
    return fallback;
  }
}

// 2. Submit VIP List Lead to Database
export async function submitVipListLead(input: VipLeadInput): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    // Validação estrita de entrada (OWASP ASVS V5 Input Validation)
    const parsed = vipLeadSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        message: parsed.error.issues[0]?.message || "Dados de entrada inválidos para Lista VIP.",
      };
    }
    const clean = parsed.data;

    const { error } = await (supabase as any).from("vip_list_leads").insert([
      {
        venue_id: clean.venueId,
        venue_name: clean.venueName,
        user_name: clean.userName,
        user_whatsapp: clean.userWhatsapp,
        user_rg: clean.userRg || null,
        guests_count: clean.guestsCount,
        event_date: clean.eventDate || new Date().toISOString().split("T")[0],
        status: "confirmed",
      },
    ]);

    if (error) {
      console.warn("Database lead registration notice:", error.message);
      return {
        success: false,
        message: "Não foi possível confirmar na Lista VIP no momento. Tente novamente.",
      };
    }

    return {
      success: true,
      message: "Nome confirmado na Lista VIP com sucesso!",
    };
  } catch (err) {
    console.error("Vip lead error:", err);
    return {
      success: false,
      message: "Erro ao processar confirmação na Lista VIP.",
    };
  }
}

// 3. Submit Table Reservation
export async function submitReservation(input: ReservationInput): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    // Validação estrita de entrada (OWASP ASVS V5 Input Validation)
    const parsed = reservationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        message: parsed.error.issues[0]?.message || "Dados de entrada inválidos para Reserva.",
      };
    }
    const clean = parsed.data;

    const { error } = await (supabase as any).from("reservations").insert([
      {
        venue_id: clean.venueId,
        venue_name: clean.venueName,
        user_name: clean.userName,
        user_whatsapp: clean.userWhatsapp,
        reservation_date: clean.reservationDate,
        reservation_time: clean.reservationTime,
        party_size: clean.partySize,
        has_kids: clean.hasKids,
        special_requests: clean.specialRequests || null,
        status: "pending",
      },
    ]);

    if (error) {
      console.warn("Reservation registration notice:", error.message);
      return {
        success: false,
        message: "Não foi possível enviar o pedido de reserva no momento.",
      };
    }

    return {
      success: true,
      message: "Pedido de reserva enviado com sucesso!",
    };
  } catch (err) {
    console.error("Reservation error:", err);
    return {
      success: false,
      message: "Erro ao enviar pedido de reserva.",
    };
  }
}

// 4. Register New Venue (Partner / Admin)
export async function registerVenue(input: NewVenueInput): Promise<{
  success: boolean;
  venue?: Venue;
  error?: string;
}> {
  try {
    const newId = `venue-${Date.now()}`;
    const dbPayload = {
      id: newId,
      category: input.category,
      name: input.name,
      tagline: input.tagline,
      genre: input.genre || null,
      cuisine: input.cuisine || null,
      sub_type: input.subType,
      sub_type_emoji: input.subTypeEmoji,
      neighborhood: input.neighborhood,
      address: input.address,
      latitude: input.latitude,
      longitude: input.longitude,
      image: input.image,
      open_hours: input.openHours,
      entry_price: input.entryPrice,
      motel_style: input.motelStyle || null,
      has_hydro: Boolean(input.hasHydro),
      has_pool: Boolean(input.hasPool),
      has_private_garage: Boolean(input.hasPrivateGarage),
      whatsapp: input.whatsapp,
      instagram: input.instagram || "",
      highlight: input.highlight || "",
      has_kids_space: Boolean(input.hasKidsSpace),
      has_vip_list: Boolean(input.hasVipList),
      is_women_free: Boolean(input.isWomenFree),
      has_parking: Boolean(input.hasParking),
      tags: input.tags || [],
      plan: input.plan || "semestral",
      plan_price: input.planPrice || 59,
    };

    const { error } = await (supabase as any).from("venues").insert([dbPayload]);

    if (error) {
      console.warn("Supabase insert note:", error.message);
    }

    const createdVenue: Venue = {
      id: newId,
      category: input.category,
      name: input.name,
      tagline: input.tagline,
      genre: input.genre,
      cuisine: input.cuisine,
      motelStyle: input.motelStyle,
      subType: input.subType,
      subTypeEmoji: input.subTypeEmoji,
      neighborhood: input.neighborhood,
      address: input.address,
      coordinates: { lat: input.latitude, lng: input.longitude },
      image: input.image,
      gallery: [input.image],
      rating: 5.0,
      reviewsCount: 1,
      openToday: true,
      openHours: input.openHours,
      priceCategory: "medium",
      entryPrice: input.entryPrice,
      priceDescription: "Cadastro recente",
      hasVipList: Boolean(input.hasVipList),
      allowsReservation: input.category === "restaurantes",
      hasKidsSpace: Boolean(input.hasKidsSpace),
      isWomenFree: Boolean(input.isWomenFree),
      hasParking: Boolean(input.hasParking),
      hasHydro: Boolean(input.hasHydro),
      hasPool: Boolean(input.hasPool),
      hasPrivateGarage: Boolean(input.hasPrivateGarage),
      whatsapp: input.whatsapp,
      instagram: input.instagram || "",
      highlight: input.highlight || "",
      tags: input.tags || [],
      plan: input.plan || "semestral",
      planPrice: input.planPrice || 59,
    };

    saveCustomVenue(createdVenue);

    return { success: true, venue: createdVenue };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao cadastrar local" };
  }
}

// 5. Record Event Attendance ("🔥 Eu Vou")
export async function recordEventAttendance(params: {
  venueId: string;
  eventId?: string;
  userName?: string;
  userWhatsapp?: string;
}): Promise<boolean> {
  try {
    const { error } = await (supabase as any).from("event_confirmations").insert([
      {
        venue_id: params.venueId,
        event_id: params.eventId || null,
        user_name: params.userName || "Anônimo",
        user_whatsapp: params.userWhatsapp || null,
      },
    ]);
    if (error) {
      console.warn("Could not save attendance to Supabase:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn("Attendance record fallback to local:", e);
    return false;
  }
}

// 6. Update Venue (Admin / Partner)
export async function updateVenue(id: string, updates: Partial<Venue>): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Update in local custom venues storage
    const custom = getCustomVenues();
    const existingIndex = custom.findIndex((v) => v.id === id);
    if (existingIndex !== -1) {
      custom[existingIndex] = { ...custom[existingIndex], ...updates };
      localStorage.setItem("baladaon_custom_venues", JSON.stringify(custom));
    } else {
      // Find from VENUES_DATA and save as custom override
      const original = VENUES_DATA.find((v) => v.id === id);
      if (original) {
        const overridden = { ...original, ...updates };
        saveCustomVenue(overridden);
      }
    }

    // 2. Update in Supabase if exists
    try {
      const dbPayload: any = {};
      if (updates.name !== undefined) dbPayload.name = updates.name;
      if (updates.tagline !== undefined) dbPayload.tagline = updates.tagline;
      if (updates.subType !== undefined) dbPayload.sub_type = updates.subType;
      if (updates.subTypeEmoji !== undefined) dbPayload.sub_type_emoji = updates.subTypeEmoji;
      if (updates.neighborhood !== undefined) dbPayload.neighborhood = updates.neighborhood;
      if (updates.address !== undefined) dbPayload.address = updates.address;
      if (updates.image !== undefined) dbPayload.image = updates.image;
      if (updates.openHours !== undefined) dbPayload.open_hours = updates.openHours;
      if (updates.entryPrice !== undefined) dbPayload.entry_price = updates.entryPrice;
      if (updates.whatsapp !== undefined) dbPayload.whatsapp = updates.whatsapp;
      if (updates.instagram !== undefined) dbPayload.instagram = updates.instagram;
      if (updates.plan !== undefined) dbPayload.plan = updates.plan;
      if (updates.planPrice !== undefined) dbPayload.plan_price = updates.planPrice;
      if (updates.hasVipList !== undefined) dbPayload.has_vip_list = updates.hasVipList;
      if (updates.rating !== undefined) dbPayload.rating = updates.rating;

      if (Object.keys(dbPayload).length > 0) {
        await (supabase as any).from("venues").update(dbPayload).eq("id", id);
      }
    } catch (e) {
      console.warn("Supabase update notice:", e);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao atualizar local" };
  }
}

// 7. Delete Venue (Admin)
export async function deleteVenue(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Remove from local storage
    const custom = getCustomVenues();
    const filtered = custom.filter((v) => v.id !== id);
    localStorage.setItem("baladaon_custom_venues", JSON.stringify(filtered));

    // Also mark as deleted in localStorage so catalog doesn't revive it
    try {
      const deletedIds = JSON.parse(localStorage.getItem("baladaon_deleted_venue_ids") || "[]");
      deletedIds.push(id);
      localStorage.setItem("baladaon_deleted_venue_ids", JSON.stringify(deletedIds));
    } catch (e) {}

    // 2. Remove from Supabase
    try {
      await (supabase as any).from("venues").delete().eq("id", id);
    } catch (e) {
      console.warn("Supabase delete notice:", e);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir local" };
  }
}

// 8. Update VIP Lead Check-in Status (Portaria / Partner)
export async function updateLeadStatus(
  leadId: string,
  newStatus: "confirmed" | "checked_in" | "cancelled"
): Promise<boolean> {
  try {
    const { error } = await (supabase as any)
      .from("vip_list_leads")
      .update({ status: newStatus })
      .eq("id", leadId);

    if (error) {
      console.warn("Supabase lead status update:", error.message);
    }
    return true;
  } catch (e) {
    return true;
  }
}

