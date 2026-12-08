import { createClient } from "npm:@supabase/supabase-js@2";
import { resolveLuggagePrice } from "../_shared/luggage-pricing.ts";
import { z } from "npm:zod@3.22.4";
import { pickupCoordinateFields, deliveryCoordinateFields } from "../_shared/pickup-coordinates.ts";
import { validateBookingDates } from "../_shared/booking-dates.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GOOGLE_SCRIPT_URL = Deno.env.get('GOOGLE_SHEET_WEBHOOK_URL') ?? '';

const schema = z.object({
  pickupLatitude: z.number().min(-90).max(90).optional().nullable(),
  pickupLongitude: z.number().min(-180).max(180).optional().nullable(),
  pickupLocation: z.string().trim().min(1).max(500),
  deliveryLocation: z.string().trim().max(500).optional().nullable(),
  dropOffDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pickupDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  numberOfBags: z.number().int().min(1).max(10),
  luggageOption: z.string().max(30).optional().nullable(),
  pickupTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  deliveryTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
});


function generateTrackingId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = 'LUG-';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return new Response(JSON.stringify({ error: 'Invalid input', details: parsed.error.errors.map(e => e.message).join(', ') }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { pickupLocation, deliveryLocation, dropOffDate, pickupDate, numberOfBags: requestedBags, luggageOption, pickupTime, deliveryTime } = parsed.data;

    let coordinateFields;
    try { coordinateFields = { ...pickupCoordinateFields(body.pickupLatitude, body.pickupLongitude), ...deliveryCoordinateFields(body.deliveryLatitude, body.deliveryLongitude) }; }
    catch { return new Response(JSON.stringify({ error: "Invalid location coordinates" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }); }

    const dateValidation = validateBookingDates(dropOffDate, pickupDate);
    if (!dateValidation.valid) {
      return new Response(JSON.stringify({ error: dateValidation.error }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const priced = await resolveLuggagePrice(supabaseClient, luggageOption, requestedBags);
      if (!priced) return new Response(JSON.stringify({ error: "This luggage option is not available" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const amount = priced.amount;
      const numberOfBags = priced.bags;
    const trackingId = generateTrackingId();

    const { data: booking, error: bookingError } = await supabaseClient
      .from('bookings')
      .insert({
        user_id: user.id,
        ...coordinateFields,
        pickup_location: pickupLocation,
        delivery_location: deliveryLocation || null,
        drop_off_date: dropOffDate,
        pickup_date: pickupDate,
        number_of_bags: numberOfBags,
            luggage_option: priced.option,
        pickup_time: pickupTime || null,
        delivery_time: deliveryTime || null,
        amount,
        tracking_id: trackingId,
        status: 'cod_pending',
      })
      .select()
      .single();

    if (bookingError) {
      console.error('Booking insert error:', bookingError);
      return new Response(JSON.stringify({ error: 'Failed to create booking' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Best-effort sheet log (server-side; URL never reaches client)
    if (GOOGLE_SCRIPT_URL) {
      const { data: profile } = await supabaseClient
        .from('profiles')
        .select('full_name, phone')
        .eq('user_id', user.id)
        .single();
      fetch(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        body: JSON.stringify({
          orderId: trackingId,
          name: profile?.full_name || '',
          phone: profile?.phone || '',
          email: user.email || '',
          pickup: pickupLocation,
          drop: deliveryLocation || '',
          bags: String(numberOfBags),
          amount: String(amount),
          time: new Date().toISOString(),
          paymentMethod: 'COD',
        }),
      }).catch(err => console.error('Sheet log failed:', err));
    }

    return new Response(JSON.stringify({ booking, trackingId, amount }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error('Error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});