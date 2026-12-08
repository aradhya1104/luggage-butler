import { useCallback, useEffect, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

type Photo = { id: string; url: string | null; created_at: string };
const PICKED_UP = ["picked_up", "in_storage", "in_transit", "delivered", "completed"];

export default function LuggagePhotos({ bookingId, status, partnerId }: { bookingId: string; status: string; partnerId?: string | null }) {
  const { toast } = useToast();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const pickedUp = PICKED_UP.includes(status);

  const load = useCallback(async () => {
    const { data } = await supabase.from("luggage_photos").select("id,file_path,created_at").eq("booking_id", bookingId).order("created_at");
    const rows = data ?? [];
    const signed = rows.length
      ? (await supabase.storage.from("luggage-photos").createSignedUrls(rows.map((r) => r.file_path), 3600)).data ?? []
      : [];
    setPhotos(rows.map((r, i) => ({ id: r.id, created_at: r.created_at, url: signed[i]?.signedUrl ?? null })));
  }, [bookingId]);

  useEffect(() => { if (pickedUp) void load(); }, [pickedUp, load]);

  const upload = async (file: File) => {
    if (!partnerId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast({ title: "Choose a JPG, PNG or WebP photo up to 5 MB", variant: "destructive" });
      return;
    }
    setUploading(true);
    const path = `${bookingId}/${Date.now()}.${file.type.split("/")[1]}`;
    const up = await supabase.storage.from("luggage-photos").upload(path, file);
    const ins = up.error ? up : await supabase.from("luggage_photos").insert({ booking_id: bookingId, partner_id: partnerId, file_path: path });
    setUploading(false);
    if (ins.error) toast({ title: "Photo upload failed", description: ins.error.message, variant: "destructive" });
    else { toast({ title: "Luggage photo uploaded" }); void load(); }
  };

  if (!pickedUp) return null;
  const mustUpload = partnerId && status === "picked_up" && photos.length === 0;

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">Luggage photos</p>
      {mustUpload && <p className="text-xs text-accent">Pickup verified — please upload a photo of the luggage.</p>}
      {photos.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p) => p.url && (
            <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
              <img src={p.url} alt="Luggage at pickup" className="h-20 w-full rounded object-cover" />
            </a>
          ))}
        </div>
      ) : !partnerId && <p className="text-xs text-muted-foreground">No luggage photo uploaded yet.</p>}
      {partnerId && status === "picked_up" && (
        <Button variant="outline" size="sm" asChild disabled={uploading}>
          <label className="cursor-pointer">
            {uploading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Camera className="h-4 w-4 mr-1" />}
            {uploading ? "Uploading…" : photos.length ? "Add another photo" : "Upload luggage photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          </label>
        </Button>
      )}
    </div>
  );
}
