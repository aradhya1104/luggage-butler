import { useLuggagePrices, FALLBACK_PRICES } from "@/hooks/useLuggagePrices";
import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ArrowLeft, MapPin, Calendar, Briefcase, CreditCard, Loader2, User, Phone, Mail, Banknote } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import Header from "@/components/Header";
import LocationInput from "@/components/LocationInput";
import { validCoordinates, type Coordinates } from "@/lib/location";
import type { User as SupabaseUser } from "@supabase/supabase-js";

interface UserProfile {
  full_name: string | null;
  phone: string | null;
  email: string;
}

declare global {
  interface Window {
    Razorpay: any;
  }
}


const Booking = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [deliveryCoordinates] = useState<Coordinates | null>(() => validCoordinates(location.state?.deliveryCoordinates) ? location.state.deliveryCoordinates : null);
  const [pickupCoordinates, setPickupCoordinates] = useState<Coordinates | null>(() => validCoordinates(location.state?.pickupCoordinates) ? location.state.pickupCoordinates : null);
  const { toast } = useToast();
  
  const [isLoading, setIsLoading] = useState(false);
  const [isCodLoading, setIsCodLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [phoneInput, setPhoneInput] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);
  // Guards against double-submits and keeps one idempotency key per attempt.
  const paymentInFlight = useRef(false);
  const attemptKeyRef = useRef<string | null>(null);

  const [pickupLocation, setPickupLocation] = useState(searchParams.get("pickup") || "");
  const deliveryLocation = searchParams.get("delivery") || "";
  const dropOffDate = searchParams.get("dropOff") || "";
  const pickupDate = searchParams.get("pickupDate") || "";
  const { data: prices } = useLuggagePrices();
  const luggageOption = searchParams.get("option") || String(Math.min(Math.max(parseInt(searchParams.get("bags") || "1") || 1, 1), 4));
  const selectedPrice = (prices ?? FALLBACK_PRICES).find((p) => p.option_key === luggageOption) ?? FALLBACK_PRICES[0];
  const numberOfBags = selectedPrice.bags;
  const luggageLabel = selectedPrice.label;
  const pickupTime = searchParams.get("pickupTime") || "";
  const deliveryTime = searchParams.get("deliveryTime") || "";

  const amount = selectedPrice.price;

  const profileReady = !checkingAuth && !loadingProfile;
  const hasPhone = !!(userProfile?.phone?.trim());

  const loadUserProfile = async (user: SupabaseUser) => {
    setLoadingProfile(true);
    try {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('full_name, phone')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) {
        console.error("Error loading booking profile:", error);
      }

      const fullName = profile?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || null;
      const phone = profile?.phone || user.phone || null;

      setUserProfile({
        full_name: fullName,
        phone,
        email: user.email || '',
      });
      setPhoneInput(phone || "");
    } finally {
      setLoadingProfile(false);
    }
  };

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setIsAuthenticated(!!session);
      setCheckingAuth(false);
      
      if (session?.user) {
        await loadUserProfile(session.user);
      } else {
        setLoadingProfile(false);
      }
    };
    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setIsAuthenticated(!!session);
      if (session?.user) {
        window.setTimeout(() => {
          void loadUserProfile(session.user);
        }, 0);
      } else {
        setUserProfile(null);
        setPhoneInput("");
        setLoadingProfile(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    // Load Razorpay script
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, []);

  const handleSavePhone = async () => {
    const trimmed = phoneInput.trim();
    if (!trimmed || trimmed.length < 10) {
      toast({
        title: "Invalid Phone",
        description: "Please enter a valid phone number (at least 10 digits)",
        variant: "destructive",
      });
      return;
    }

    setSavingPhone(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      setSavingPhone(false);
      return;
    }

    const { error } = await supabase
      .from('profiles')
      .upsert({
        user_id: session.user.id,
        full_name: userProfile?.full_name || session.user.user_metadata?.full_name || session.user.user_metadata?.name || null,
        phone: trimmed,
      }, { onConflict: 'user_id' });

    if (error) {
      toast({
        title: "Error",
        description: "Failed to save phone number",
        variant: "destructive",
      });
    } else {
      setUserProfile(prev => ({
        full_name: prev?.full_name || session.user.user_metadata?.full_name || session.user.user_metadata?.name || null,
        phone: trimmed,
        email: prev?.email || session.user.email || '',
      }));
      toast({
        title: "Saved",
        description: "Phone number saved successfully",
      });
    }
    setSavingPhone(false);
  };

  const openWhatsAppConfirmation = (trackingId: string) => {
    const phone = userProfile?.phone || phoneInput.trim();
    if (!phone) return;

    // Clean phone number - remove spaces, dashes, and add country code if needed
    let cleanPhone = phone.replace(/[\s\-\(\)]/g, '');
    if (!cleanPhone.startsWith('+')) {
      cleanPhone = '91' + cleanPhone; // Default to India country code
    } else {
      cleanPhone = cleanPhone.substring(1); // Remove the +
    }

    const message = encodeURIComponent(
      `✅ *Luggo Booking Confirmed!*\n\n` +
      `📦 Tracking ID: ${trackingId}\n` +
      `📍 Pickup: ${pickupLocation}\n` +
      `${deliveryLocation ? `🏠 Delivery: ${deliveryLocation}\n` : ''}` +
      `📅 Drop-off: ${dropOffDate}\n` +
      `📅 Pickup: ${pickupDate}\n` +
      `${pickupTime ? `🕐 Pickup Time: ${pickupTime}\n` : ''}` +
      `${deliveryTime ? `🕐 Delivery Time: ${deliveryTime}\n` : ''}` +
      `🧳 Bags: ${numberOfBags}\n` +
      `💰 Amount: ₹${amount}\n\n` +
      `Track your luggage at: ${window.location.origin}/track?id=${trackingId}`
    );

    window.open(`https://wa.me/${cleanPhone}?text=${message}`, '_blank');
  };

  const validateBeforePayment = () => {
    if (!profileReady) {
      toast({
        title: "Loading Profile",
        description: "Please wait while we load your saved contact details.",
      });
      return false;
    }

    if (!isAuthenticated) {
      toast({
        title: "Login Required",
        description: "Please login to continue with booking",
        variant: "destructive",
      });
      navigate("/auth");
      return false;
    }

    if (!hasPhone) {
      toast({
        title: "Phone Required",
        description: "Please add your phone number to proceed",
        variant: "destructive",
      });
      return false;
    }

    if (!pickupLocation || !dropOffDate || !pickupDate) {
      toast({
        title: "Missing Details",
        description: "Please go back and fill all required details",
        variant: "destructive",
      });
      return false;
    }

    return true;
  };

  const handleCOD = async () => {
    if (!validateBeforePayment()) return;

    setIsCodLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-cod-booking", {
        body: {
          pickupLocation,
          pickupLatitude: pickupCoordinates?.latitude ?? null,
          pickupLongitude: pickupCoordinates?.longitude ?? null,
          deliveryLatitude: deliveryLocation && deliveryCoordinates ? deliveryCoordinates.latitude : null,
          deliveryLongitude: deliveryLocation && deliveryCoordinates ? deliveryCoordinates.longitude : null,
          deliveryLocation,
          dropOffDate,
          pickupDate,
          numberOfBags,
          luggageOption,
          pickupTime: pickupTime || null,
          deliveryTime: deliveryTime || null,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({
        title: "Booking Confirmed (COD)",
        description: `Pay ₹${data.amount} at the time of pickup. Tracking ID: ${data.trackingId}`,
      });

      openWhatsAppConfirmation(data.trackingId);
      navigate(`/receipt/${data.booking.id}`);
    } catch (error) {
      console.error("COD booking error:", error);
      toast({
        title: "Error",
        description: "Failed to create booking. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsCodLoading(false);
    }
  };

  const reportFailure = (orderId: string, reason: string) => {
    supabase.functions
      .invoke("create-razorpay-order", {
        body: {
          action: "payment-failed",
          razorpayOrderId: orderId,
          reason: reason.slice(0, 200),
        },
      })
      .catch(() => {});
  };

  const handlePayment = async () => {
    if (!validateBeforePayment()) return;
    // Frontend guard (server-side idempotency is the real protection).
    if (isLoading || paymentInFlight.current) return;
    paymentInFlight.current = true;

    setIsLoading(true);

    // One key per checkout attempt: repeated clicks reuse the same booking/order.
    if (!attemptKeyRef.current) {
      attemptKeyRef.current =
        (crypto as any)?.randomUUID?.() ??
        `att-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    try {
      const { data, error } = await supabase.functions.invoke("create-razorpay-order", {
        body: {
          action: "create-order",
          pickupLocation,
          pickupLatitude: pickupCoordinates?.latitude ?? null,
          pickupLongitude: pickupCoordinates?.longitude ?? null,
          deliveryLatitude: deliveryLocation && deliveryCoordinates ? deliveryCoordinates.latitude : null,
          deliveryLongitude: deliveryLocation && deliveryCoordinates ? deliveryCoordinates.longitude : null,
          deliveryLocation,
          dropOffDate,
          pickupDate,
          numberOfBags,
          luggageOption,
          pickupTime: pickupTime || null,
          deliveryTime: deliveryTime || null,
          idempotencyKey: attemptKeyRef.current,
        },
      });

      if (error) throw error;

      // Already paid for this attempt — go straight to the receipt.
      if (data?.alreadyPaid) {
        toast({ title: "Already Paid", description: "This booking is already confirmed." });
        setIsLoading(false);
        paymentInFlight.current = false;
        navigate(`/receipt/${data.bookingId}`);
        return;
      }

      const settle = () => {
        setIsLoading(false);
        paymentInFlight.current = false;
      };

      const options = {
        key: data.keyId,
        amount: data.amount * 100,
        currency: data.currency,
        name: "Luggo",
        description: `Luggage Storage - ${numberOfBags} bag(s)`,
        order_id: data.orderId,
        // Razorpay closes checkout after this many seconds of inactivity;
        // ondismiss then records the attempt as failed.
        timeout: 900,
        handler: async (response: any) => {
          try {
            const verifyResult = await supabase.functions.invoke("create-razorpay-order", {
              body: {
                action: "verify-payment",
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              },
            });

            if (verifyResult.error) throw verifyResult.error;

            // Attempt completed — a new checkout gets a fresh key.
            attemptKeyRef.current = null;
            settle();

            toast({
              title: "Payment Successful!",
              description: "Your booking has been confirmed",
            });

            const { data: bookingData } = await supabase
              .from('bookings')
              .select('tracking_id')
              .eq('id', data.bookingId)
              .single();

            if (bookingData?.tracking_id) {
              openWhatsAppConfirmation(bookingData.tracking_id);
            }

            navigate(`/receipt/${data.bookingId}`);
          } catch (err) {
            console.error("Verification error:", err);
            settle();
            toast({
              title: "Payment Verification Pending",
              description:
                "We received your payment but couldn't confirm it instantly. It will be confirmed automatically — check My Orders in a minute.",
              variant: "destructive",
            });
          }
        },
        prefill: {
          email: userProfile?.email || "",
          contact: userProfile?.phone || "",
        },
        theme: {
          color: "#F97316",
        },
        modal: {
          ondismiss: () => {
            settle();
            reportFailure(data.orderId, "cancelled_by_user");
            toast({
              title: "Payment Cancelled",
              description: "Your booking is saved as unpaid. You can try paying again.",
            });
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp: any) => {
        settle();
        reportFailure(
          resp?.error?.metadata?.order_id || data.orderId,
          String(resp?.error?.description || "payment_failed"),
        );
        toast({
          title: "Payment Failed",
          description: resp?.error?.description || "Your payment could not be completed. Please try again.",
          variant: "destructive",
        });
      });
      rzp.open();
      // NOTE: isLoading stays true while checkout is open so the Pay button
      // cannot be clicked again; settle() clears it on every outcome.
    } catch (error) {
      console.error("Payment error:", error);
      setIsLoading(false);
      paymentInFlight.current = false;
      toast({
        title: "Error",
        description: "Failed to initiate payment. Please try again.",
        variant: "destructive",
      });
    }
  };


  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 py-24">
        <Button
          variant="ghost"
          onClick={() => navigate("/")}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Home
        </Button>

        <div className="max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold text-foreground mb-2">Booking Summary</h1>
          <p className="text-muted-foreground mb-8">Review your booking details before payment</p>

          {/* Customer Details Card */}
          {loadingProfile && isAuthenticated && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>Customer Details</CardTitle>
                <CardDescription>Loading your saved contact information</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading profile...
              </CardContent>
            </Card>
          )}

          {userProfile && !loadingProfile && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>Customer Details</CardTitle>
                <CardDescription>Your contact information</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-start gap-3">
                  <User className="w-5 h-5 text-primary mt-0.5" />
                  <div>
                    <p className="text-sm text-muted-foreground">Full Name</p>
                    <p className="font-medium">{userProfile.full_name || "Not provided"}</p>
                  </div>
                </div>

                {hasPhone ? (
                  <div className="flex items-start gap-3">
                    <Phone className="w-5 h-5 text-primary mt-0.5" />
                    <div>
                      <p className="text-sm text-muted-foreground">Phone Number</p>
                      <p className="font-medium">{userProfile.phone}</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <Phone className="w-5 h-5 text-destructive mt-0.5" />
                    <div className="flex-1 space-y-2">
                      <Label htmlFor="phone" className="text-sm text-destructive font-medium">
                        Phone Number (Required)
                      </Label>
                      <div className="flex gap-2">
                        <Input
                          id="phone"
                          type="tel"
                          placeholder="Enter your phone number"
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          className="w-full sm:max-w-[250px]"
                          maxLength={15}
                        />
                        <Button
                          size="sm"
                          onClick={handleSavePhone}
                          disabled={savingPhone || !phoneInput.trim()}
                        >
                          {savingPhone ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Required to proceed. You'll receive booking confirmation on WhatsApp.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-primary mt-0.5" />
                  <div>
                    <p className="text-sm text-muted-foreground">Email</p>
                    <p className="font-medium">{userProfile.email}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Booking Details</CardTitle>
              <CardDescription>Your luggage storage reservation</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <LocationInput label="Pickup Location" placeholder="Enter pickup address" value={pickupLocation} onChange={setPickupLocation} coordinates={pickupCoordinates} onCoordinatesChange={point => { setPickupCoordinates(point); attemptKeyRef.current = null; }} showCurrentLocationButton />

              {deliveryLocation && (
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-accent mt-0.5" />
                  <div>
                    <p className="text-sm text-muted-foreground">Delivery Location</p>
                    <p className="font-medium">{deliveryLocation}</p>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-3">
                <Calendar className="w-5 h-5 text-primary mt-0.5" />
                <div className="flex-1">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Pickup Date</p>
                      <p className="font-medium">
                        {pickupDate || "Not specified"}
                        {pickupTime ? `, ${pickupTime}` : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Drop-off Date</p>
                      <p className="font-medium">
                        {dropOffDate || "Not specified"}
                        {deliveryTime ? `, ${deliveryTime}` : ""}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Briefcase className="w-5 h-5 text-primary mt-0.5" />
                <div>
                  <p className="text-sm text-muted-foreground">Luggage</p>
                  <p className="font-medium">{luggageLabel}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Price Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    Storage ({luggageLabel})
                  </span>
                  <span>₹{amount}</span>
                </div>
                <div className="border-t pt-3 flex justify-between font-semibold text-lg">
                  <span>Total Amount</span>
                  <span className="text-primary">₹{amount}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Choose Payment Method</CardTitle>
              <CardDescription>Pay online or cash on delivery</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                variant="hero"
                size="xl"
                className="w-full"
                onClick={handlePayment}
                disabled={isLoading || isCodLoading || !profileReady || !hasPhone}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <CreditCard className="w-5 h-5" />
                    Pay ₹{amount} Online
                  </>
                )}
              </Button>

              <div className="relative flex items-center justify-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border" />
                </div>
                <span className="relative bg-card px-3 text-sm text-muted-foreground">OR</span>
              </div>

              <Button
                variant="outline"
                size="xl"
                className="w-full"
                onClick={handleCOD}
                disabled={isLoading || isCodLoading || !profileReady || !hasPhone}
              >
                {isCodLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Banknote className="w-5 h-5" />
                    Cash on Delivery - ₹{amount}
                  </>
                )}
              </Button>

              {profileReady && !hasPhone && (
                <p className="text-center text-sm text-destructive mt-2">
                  Please add your phone number above to proceed
                </p>
              )}
              <p className="text-center text-sm text-muted-foreground mt-4">
                Online: UPI, Cards, Net Banking via Razorpay. COD: Pay when your luggage is picked up.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Booking;
