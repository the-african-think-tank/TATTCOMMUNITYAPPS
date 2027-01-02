"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { Navbar, Footer } from "@/components/organisms";
import { VolunteerHeroBanner } from "@/components/volunteers/volunteer-hero-banner";
import { VolunteerFeatures } from "@/components/volunteers/volunteer-features";
import { ChevronLeft, ChevronRight, HeartHandshake } from "lucide-react";
import api from "@/services/api";
import { VolunteerRoleCard } from "@/components/volunteers/volunteer-role-card";
import type { VolunteerRole } from "@/types/volunteers";

const ROLE_PAGE_SIZE = 6;
type RolesPage = { data: VolunteerRole[]; totalPages: number; total: number; page: number };
const volunteerGallery = [
  { src: "/images/volunteer-hero.png", alt: "TATT volunteer community" },
  { src: "https://images.unsplash.com/photo-1559027615-cd4628902d4a?w=1400&auto=format&fit=crop", alt: "Community volunteers working together" },
  { src: "https://images.unsplash.com/photo-1531206715517-5c0ba140b2b8?w=1400&auto=format&fit=crop", alt: "Volunteers collaborating on a community project" },
];

export default function VolunteerPublicPage() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const router = useRouter();
  const [roles, setRoles] = useState<VolunteerRole[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [loadingMoreRoles, setLoadingMoreRoles] = useState(false);
  const [rolesUnavailable, setRolesUnavailable] = useState(false);
  const [rolesPage, setRolesPage] = useState(1);
  const [hasMoreRoles, setHasMoreRoles] = useState(false);
  const [legacyRoleList, setLegacyRoleList] = useState(false);
  const [visibleRoleCount, setVisibleRoleCount] = useState(ROLE_PAGE_SIZE);
  const [galleryIndex, setGalleryIndex] = useState(0);

  useEffect(() => {
    if (isLoading) return;
    if (isAuthenticated && user?.systemRole === "COMMUNITY_MEMBER") {
      router.replace("/dashboard/volunteers");
    }
  }, [isAuthenticated, isLoading, user?.systemRole, router]);

  useEffect(() => {
    let active = true;
    api.get<VolunteerRole[] | RolesPage>("/volunteers/public/roles", { params: { page: 1, limit: ROLE_PAGE_SIZE } })
      .then(({ data: result }) => {
        if (!active) return;
        if (Array.isArray(result)) {
          setLegacyRoleList(true);
          setRoles(result);
          setHasMoreRoles(result.length > ROLE_PAGE_SIZE);
        } else {
          setRoles(Array.isArray(result.data) ? result.data : []);
          setRolesPage(result.page || 1);
          setHasMoreRoles((result.page || 1) < (result.totalPages || 1));
        }
      })
      .catch(() => {
        if (active) setRolesUnavailable(true);
      })
      .finally(() => {
        if (active) setRolesLoading(false);
      });
    return () => { active = false; };
  }, []);

  const loadMoreRoles = async () => {
    if (legacyRoleList) {
      setVisibleRoleCount((count) => count + ROLE_PAGE_SIZE);
      setHasMoreRoles(roles.length > visibleRoleCount + ROLE_PAGE_SIZE);
      return;
    }
    if (loadingMoreRoles || !hasMoreRoles) return;
    setLoadingMoreRoles(true);
    try {
      const nextPage = rolesPage + 1;
      const { data: result } = await api.get<VolunteerRole[] | RolesPage>("/volunteers/public/roles", {
        params: { page: nextPage, limit: ROLE_PAGE_SIZE },
      });
      if (Array.isArray(result)) {
        setLegacyRoleList(true);
        setRoles(result);
        setVisibleRoleCount(Math.max(visibleRoleCount, ROLE_PAGE_SIZE));
        setHasMoreRoles(result.length > Math.max(visibleRoleCount, ROLE_PAGE_SIZE));
      } else {
        setRoles((current) => [...current, ...(Array.isArray(result.data) ? result.data : [])]);
        setRolesPage(result.page || nextPage);
        setHasMoreRoles((result.page || nextPage) < (result.totalPages || 1));
      }
    } catch {
      setRolesUnavailable(true);
    } finally {
      setLoadingMoreRoles(false);
    }
  };

  const activeGalleryImage = volunteerGallery[galleryIndex] ?? {
    src: "/images/volunteer-hero.png",
    alt: "TATT volunteer community",
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-tatt-lime border-t-transparent" />
      </div>
    );
  }

  if (isAuthenticated && user?.systemRole === "COMMUNITY_MEMBER") {
    return null;
  }

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground">
      <Navbar />

      <main className="flex-1 w-full">
        {/* Page header */}
        <div className="border-b border-border bg-surface px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          <div className="max-w-[1920px] mx-auto flex items-center gap-3">
            <div className="size-10 sm:size-12 rounded-xl bg-tatt-lime flex items-center justify-center text-tatt-black shrink-0">
              <HeartHandshake className="h-5 w-5 sm:h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                Volunteers
              </h1>
              <p className="text-tatt-gray text-sm mt-0.5">
                Shape the future through policy, research, and community action
              </p>
            </div>
          </div>
        </div>

        <div className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8">
          {/* Hero - same design as dashboard */}
          <section className="pt-6 sm:pt-8" aria-label="Volunteer hero">
            <VolunteerHeroBanner
              cta={
                <a
                  href="#roles-section"
                  className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 bg-tatt-lime text-tatt-black font-black rounded-lg text-sm hover:brightness-105 transition-all cursor-pointer uppercase tracking-wider"
                >
                  View Roles
                </a>
              }
            />
          </section>

          {/* Feature highlights */}
          <VolunteerFeatures />

          <section aria-label="Volunteer photo gallery" className="py-8 sm:py-12">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-foreground">Volunteers in Action</h2>
                <p className="mt-1 text-sm text-tatt-gray">Community service, collaboration, and shared impact.</p>
              </div>
              <div className="flex gap-2">
                <button type="button" aria-label="Previous volunteer photo" onClick={() => setGalleryIndex((index) => (index + volunteerGallery.length - 1) % volunteerGallery.length)} className="flex size-10 items-center justify-center rounded-full border border-border text-foreground hover:border-tatt-lime hover:text-tatt-lime">
                  <ChevronLeft size={18} />
                </button>
                <button type="button" aria-label="Next volunteer photo" onClick={() => setGalleryIndex((index) => (index + 1) % volunteerGallery.length)} className="flex size-10 items-center justify-center rounded-full border border-border text-foreground hover:border-tatt-lime hover:text-tatt-lime">
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-border bg-surface">
              <img src={activeGalleryImage.src} alt={activeGalleryImage.alt} className="h-[240px] w-full object-cover sm:h-[360px]" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/75 to-transparent p-5">
                <p className="text-sm font-bold text-white">{activeGalleryImage.alt}</p>
                <div className="flex gap-1.5" aria-label={`Photo ${galleryIndex + 1} of ${volunteerGallery.length}`}>
                  {volunteerGallery.map((image, index) => (
                    <button key={image.src} type="button" aria-label={`Show volunteer photo ${index + 1}`} onClick={() => setGalleryIndex(index)} className={`size-2.5 rounded-full ${galleryIndex === index ? "bg-tatt-lime" : "bg-white/60"}`} />
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section id="roles-section" className="scroll-mt-8 py-8 sm:py-12" aria-label="Volunteer roles">
            <div className="mb-6">
              <h2 className="text-xl sm:text-2xl font-bold text-foreground">Volunteer Roles</h2>
              <p className="text-tatt-gray text-sm mt-1">Explore ways to contribute your skills and time.</p>
            </div>
            {rolesLoading ? (
              <p className="py-8 text-center text-sm text-tatt-gray">Loading volunteer roles…</p>
            ) : roles.length > 0 ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {(legacyRoleList ? roles.slice(0, visibleRoleCount) : roles).map((role) => <li key={role.id}><VolunteerRoleCard role={role} /></li>)}
              </ul>
            ) : (
              <div className="p-6 rounded-xl border border-border bg-surface text-center">
                <p className="text-sm text-tatt-gray">
                  {rolesUnavailable
                    ? "Volunteer roles are temporarily unavailable. Please try again later."
                    : "There are no open volunteer roles right now. You can still submit a general application."}
                </p>
              </div>
            )}
            {hasMoreRoles && (
              <div className="flex justify-center mt-6">
                <button
                  type="button"
                  onClick={loadMoreRoles}
                  disabled={loadingMoreRoles}
                  className="min-h-11 rounded-lg border border-tatt-lime px-6 py-2 text-sm font-bold text-tatt-lime hover:bg-tatt-lime hover:text-tatt-black transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingMoreRoles ? "Loading…" : "Load More"}
                </button>
              </div>
            )}
          </section>

          {/* CTA: Join to apply (members only) */}
          <section
            id="apply-section"
            className="py-8 sm:py-12 md:py-16 scroll-mt-8"
            aria-label="Join to apply"
          >
            <div className="bg-surface rounded-xl border border-border p-6 sm:p-8 md:p-12 max-w-2xl mx-auto text-center">
              <h2 className="text-xl sm:text-2xl font-bold text-foreground mb-3">
                Join Our Mission
              </h2>
              <p className="text-tatt-gray text-sm sm:text-base mb-8">
                Create an account or sign in to submit an application for an
                open volunteer role.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                <Link
                  href="/signup"
                  className="inline-flex items-center justify-center min-h-[48px] px-8 py-3 bg-tatt-lime text-tatt-black font-bold rounded-lg text-sm hover:brightness-95 transition-colors touch-manipulation w-full sm:w-auto"
                >
                  Sign Up
                </Link>
                <Link
                  href="/"
                  className="inline-flex items-center justify-center min-h-[48px] px-8 py-3 border-2 border-tatt-lime text-tatt-lime font-bold rounded-lg text-sm hover:bg-tatt-lime hover:text-tatt-black transition-colors touch-manipulation w-full sm:w-auto"
                >
                  Log In
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
