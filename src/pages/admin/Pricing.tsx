import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useLuggagePrices, type LuggagePrice } from "@/hooks/useLuggagePrices";
import { AdminPageHeader } from "./shared";

const Pricing = () => {
  const { data, isLoading, error } = useLuggagePrices();
  const [rows, setRows] = useState<LuggagePrice[]>([]);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => { if (data) setRows(data); }, [data]);

  const update = (key: string, patch: Partial<LuggagePrice>) =>
    setRows((r) => r.map((row) => (row.option_key === key ? { ...row, ...patch } : row)));

  const save = async () => {
    const bad = rows.find((r) => !r.label.trim() || !Number.isInteger(r.price) || r.price < 1 || r.price > 100000);
    if (bad) return toast({ title: "Each option needs a name and a price between ₹1 and ₹1,00,000", variant: "destructive" });
    setSaving(true);
    const results = await Promise.all(rows.map((r) =>
      supabase.from("luggage_prices").update({ label: r.label.trim(), price: r.price, active: r.active }).eq("option_key", r.option_key)));
    setSaving(false);
    const failed = results.find((r) => r.error);
    if (failed?.error) return toast({ title: "Could not save prices", description: failed.error.message, variant: "destructive" });
    await qc.invalidateQueries({ queryKey: ["luggage-prices"] });
    toast({ title: "Prices updated" });
  };

  return (
    <div>
      <AdminPageHeader eyebrow="Settings" title="Luggage Pricing" />
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm max-w-2xl">
        {isLoading ? <Loader2 className="h-6 w-6 animate-spin text-accent" /> : error ? <p className="text-destructive">Could not load prices.</p> : (
          <div className="space-y-4">
            <div className="grid grid-cols-[1fr_120px_70px] gap-3 text-xs font-semibold uppercase text-muted-foreground">
              <span>Option shown to customers</span><span>Price (₹)</span><span>Shown</span>
            </div>
            {rows.map((r) => (
              <div key={r.option_key} className="grid grid-cols-[1fr_120px_70px] items-center gap-3">
                <Input aria-label={`${r.label} name`} value={r.label} maxLength={60} onChange={(e) => update(r.option_key, { label: e.target.value })} />
                <Input aria-label={`${r.label} price`} type="number" min={1} value={r.price} onChange={(e) => update(r.option_key, { price: Number(e.target.value) })} />
                <Switch aria-label={`Show ${r.label}`} checked={r.active} onCheckedChange={(v) => update(r.option_key, { active: v })} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">New prices apply to new bookings right away. Existing bookings keep the price they were booked at.</p>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save prices</Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Pricing;
