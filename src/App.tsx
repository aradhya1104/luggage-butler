import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Booking from "./pages/Booking";
import Receipt from "./pages/Receipt";
import Track from "./pages/Track";
import Profile from "./pages/Profile";
import AdminLogin from "./pages/AdminLogin";
import MyBookings from "./pages/MyBookings";
import NotFound from "./pages/NotFound";
import PartnerPortal from "./pages/PartnerPortal";
import PostAuthRedirect from "@/components/PostAuthRedirect";
import AdminLayout from "@/components/admin/AdminLayout";
import AdminOverview from "./pages/admin/Overview";
import AdminBookingsPage from "./pages/admin/Bookings";
import AdminPartnersPage from "./pages/admin/Partners";
import AdminStoragePage from "./pages/admin/Storage";
import AdminPricingPage from "./pages/admin/Pricing";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <PostAuthRedirect />
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/booking" element={<Booking />} />
          <Route path="/receipt/:bookingId" element={<Receipt />} />
          <Route path="/track" element={<Track />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-bookings" element={<MyBookings />} />
          <Route path="/admin" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            <Route path="bookings" element={<AdminBookingsPage />} />
            <Route path="partners" element={<AdminPartnersPage />} />
            <Route path="storage" element={<AdminStoragePage />} />
            <Route path="pricing" element={<AdminPricingPage />} />
          </Route>
          <Route path="/partner" element={<PartnerPortal />} />
          <Route path="/partner/login" element={<Auth portal="partner" />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
