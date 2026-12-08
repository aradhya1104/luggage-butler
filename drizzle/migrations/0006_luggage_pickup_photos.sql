CREATE TABLE public.luggage_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  partner_id uuid NOT NULL REFERENCES public.delivery_partners(id),
  file_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.luggage_photos TO authenticated;
GRANT ALL ON public.luggage_photos TO service_role;
ALTER TABLE public.luggage_photos ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_assigned_partner(_booking uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.bookings b JOIN public.delivery_partners p ON p.id = b.assigned_partner_id
    WHERE b.id = _booking AND p.user_id = (auth.jwt()->>'sub')::uuid AND p.account_status = 'active')
$$;
CREATE OR REPLACE FUNCTION public.can_upload_luggage_photo(_booking uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_assigned_partner(_booking) AND EXISTS (SELECT 1 FROM public.booking_handovers
    WHERE booking_id = _booking AND stage = 'pickup' AND verified_at IS NOT NULL)
$$;
REVOKE EXECUTE ON FUNCTION public.is_assigned_partner(uuid), public.can_upload_luggage_photo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_assigned_partner(uuid), public.can_upload_luggage_photo(uuid) TO authenticated;

CREATE POLICY "Admins and assigned partner view luggage photos" ON public.luggage_photos FOR SELECT TO authenticated
  USING (public.is_admin((auth.jwt()->>'sub')::uuid) OR public.is_assigned_partner(booking_id));
CREATE POLICY "Assigned partner adds luggage photos after pickup" ON public.luggage_photos FOR INSERT TO authenticated
  WITH CHECK (public.can_upload_luggage_photo(booking_id)
    AND partner_id = (SELECT assigned_partner_id FROM public.bookings WHERE id = booking_id));

CREATE POLICY "Admins and assigned partner read luggage files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'luggage-photos' AND (public.is_admin((auth.jwt()->>'sub')::uuid)
    OR public.is_assigned_partner(((storage.foldername(name))[1])::uuid)));
CREATE POLICY "Assigned partner uploads luggage files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'luggage-photos' AND public.can_upload_luggage_photo(((storage.foldername(name))[1])::uuid));