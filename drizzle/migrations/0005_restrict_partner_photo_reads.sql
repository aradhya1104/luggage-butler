DROP POLICY IF EXISTS "Signed-in users view partner photos" ON storage.objects;
CREATE POLICY "Partner photos visible to owner, admins and assigned customers" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'partner-photos' AND (
    (storage.foldername(name))[1] = (auth.jwt()->>'sub')
    OR public.is_admin((auth.jwt()->>'sub')::uuid)
    OR EXISTS (
      SELECT 1 FROM public.bookings b JOIN public.delivery_partners p ON p.id = b.assigned_partner_id
      WHERE b.user_id = (auth.jwt()->>'sub')::uuid AND p.user_id::text = (storage.foldername(name))[1]
    )
  )
);