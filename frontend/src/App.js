import React, { useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { GoogleOAuthProvider } from "@react-oauth/google";
import "./App.css";

import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { Toaster } from "./components/ui/toaster";
import { AdminAuthProvider } from "./api/AdminAuthContext";
import { MemberAuthProvider } from "./api/MemberAuthContext";
import { SiteSettingsProvider } from "./api/SiteSettingsContext";

import Home from "./pages/Home";
import AboutPage from "./pages/AboutPage";
import EventsPage from "./pages/EventsPage";
import EventPage from "./pages/EventPage";
import MembershipPage from "./pages/MembershipPage";
import ProgramsPage from "./pages/ProgramsPage";
import SponsorshipPage from "./pages/SponsorshipPage";
import ClassifiedPage from "./pages/ClassifiedPage";
import ClassifiedListingPage from "./pages/ClassifiedListingPage";
import ClassifiedPostPage from "./pages/ClassifiedPostPage";
import BusinessDirectoryPage from "./pages/BusinessDirectoryPage";
import BusinessPage from "./pages/BusinessPage";
import MagazinePage from "./pages/MagazinePage";
import MagazineFormPage from "./pages/MagazineFormPage";
import MagazineIssuePage from "./pages/MagazineIssuePage";
import MagazineArticlePage from "./pages/MagazineArticlePage";
import GalleryPage from "./pages/GalleryPage";
import ContactPage from "./pages/ContactPage";
import LoginPage from "./pages/LoginPage";
import MemberDashboardPage from "./pages/MemberDashboardPage";
import PaymentReturnPage from "./pages/PaymentReturnPage";
import AdminRoutes from "./admin/AdminRoutes";
import SiteMeta from "./components/SiteMeta";

const GOOGLE_CLIENT_ID =
  (typeof window !== "undefined" && window.__ICGD_GOOGLE_CLIENT_ID__) ||
  process.env.REACT_APP_GOOGLE_CLIENT_ID ||
  "";

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);
  return null;
};

const PublicShell = ({ children }) => (
  <>
    <Navbar />
    <main>{children}</main>
    <Footer />
  </>
);

import ErrorBoundary from "./components/ErrorBoundary";
import { ForgotPasswordPage, SetPasswordPage } from "./pages/PasswordPages";
import PageGuard from "./components/PageGuard";
import AskHost from "./components/AskDialog";

function AppRoutes() {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");
  if (isAdmin) {
    return (
      <ErrorBoundary resetKey={pathname}>
        <Routes>
          <Route path="/admin/*" element={<AdminRoutes />} />
        </Routes>
      </ErrorBoundary>
    );
  }
  return (
    <PublicShell>
      <ErrorBoundary resetKey={pathname}>
      <PageGuard>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/about/:sub" element={<AboutPage />} />
        <Route path="/membership" element={<MembershipPage />} />
        <Route path="/membership/:sub" element={<MembershipPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/:sub" element={<EventsPage />} />
        <Route path="/event/:slug" element={<EventPage />} />
        <Route path="/programs" element={<ProgramsPage />} />
        <Route path="/programs/:sub" element={<ProgramsPage />} />
        <Route path="/sponsorship" element={<SponsorshipPage />} />
        <Route path="/sponsorship/:sub" element={<SponsorshipPage />} />
        <Route path="/classified" element={<ClassifiedPage />} />
        <Route path="/classified/listing/:id" element={<ClassifiedListingPage />} />
        <Route path="/classified/edit/:id" element={<ClassifiedPostPage />} />
        <Route path="/classified/:sub" element={<ClassifiedPage />} />
        <Route path="/business-directory" element={<BusinessDirectoryPage />} />
        <Route path="/business/:slug" element={<BusinessPage />} />
        <Route path="/magazine" element={<MagazinePage />} />
        <Route path="/magazine/form/:kind" element={<MagazineFormPage />} />
        <Route path="/magazine/article/:slug" element={<MagazineArticlePage />} />
        <Route path="/magazine/:slug" element={<MagazineIssuePage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/set-password" element={<SetPasswordPage />} />
        <Route path="/member/dashboard" element={<MemberDashboardPage />} />
        <Route path="/payment/return" element={<PaymentReturnPage />} />
      </Routes>
      </PageGuard>
      </ErrorBoundary>
    </PublicShell>
  );
}

function App() {
  return (
    <div className="App">
      <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
        <BrowserRouter>
          <AdminAuthProvider>
            <MemberAuthProvider>
              <SiteSettingsProvider>
                <ScrollToTop />
                <SiteMeta />
                <AppRoutes />
                <Toaster />
                <AskHost />
              </SiteSettingsProvider>
            </MemberAuthProvider>
          </AdminAuthProvider>
        </BrowserRouter>
      </GoogleOAuthProvider>
    </div>
  );
}

export default App;
