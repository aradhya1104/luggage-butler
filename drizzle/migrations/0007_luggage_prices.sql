CREATE TABLE public.luggage_prices (
  option_key text PRIMARY KEY CHECK (option_key ~ '^[a-z0-9_]{1,30}$'),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  bags integer NOT NULL DEFAULT 1 CHECK (bags BETWEEN 1 AND 10),
  price integer NOT NULL CHECK (price BETWEEN 1 AND 100000),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.luggage_prices TO anon, authenticated;
GRANT INSERT, UPDATE ON public.luggage_prices TO authenticated;
GRANT ALL ON public.luggage_prices TO service_role;
ALTER TABLE public.luggage_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone views active prices" ON public.luggage_prices FOR SELECT TO anon, authenticated USING (active OR public.is_admin((auth.jwt()->>'sub')::uuid));
CREATE POLICY "Admins add prices" ON public.luggage_prices FOR INSERT TO authenticated WITH CHECK (public.is_admin((auth.jwt()->>'sub')::uuid));
CREATE POLICY "Admins update prices" ON public.luggage_prices FOR UPDATE TO authenticated USING (public.is_admin((auth.jwt()->>'sub')::uuid)) WITH CHECK (public.is_admin((auth.jwt()->>'sub')::uuid));
CREATE TRIGGER luggage_prices_updated_at BEFORE UPDATE ON public.luggage_prices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
INSERT INTO public.luggage_prices(option_key,label,bags,price,sort_order) VALUES
 ('1','1 Bag',1,300,1),('2','2 Bags',2,500,2),('3','3 Bags',3,800,3),('4','4+ Bags',4,1200,4),('shopping','Shopping Bag',1,150,5);
ALTER TABLE public.bookings ADD COLUMN luggage_option text;