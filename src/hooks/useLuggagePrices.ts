import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type LuggagePrice = { option_key: string; label: string; bags: number; price: number; sort_order: number; active: boolean };

export const FALLBACK_PRICES: LuggagePrice[] = [
  { option_key: "1", label: "1 Bag", bags: 1, price: 300, sort_order: 1, active: true },
  { option_key: "2", label: "2 Bags", bags: 2, price: 500, sort_order: 2, active: true },
  { option_key: "3", label: "3 Bags", bags: 3, price: 800, sort_order: 3, active: true },
  { option_key: "4", label: "4+ Bags", bags: 4, price: 1200, sort_order: 4, active: true },
  { option_key: "shopping", label: "Shopping Bag", bags: 1, price: 150, sort_order: 5, active: true },
];

export function useLuggagePrices() {
  return useQuery({
    queryKey: ["luggage-prices"],
    queryFn: async () => {
      const { data, error } = await supabase.from("luggage_prices").select("option_key,label,bags,price,sort_order,active").order("sort_order");
      if (error) throw error;
      return data as LuggagePrice[];
    },
  });
}
