"use client";

import { useAuth } from "@/context/auth-context";
import api from "@/services/api";
import { type FormEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
    Loader2, HeartHandshake,
    Clock, CheckCircle2, XCircle, CalendarClock, RotateCcw,
    PartyPopper, Megaphone, Info, MapPin, X, BriefcaseBusiness,
    BookOpen, Activity, ExternalLink
} from "lucide-react";
import { Suspense } from "react";
import { VolunteerHeroBanner } from "@/components/volunteers/volunteer-hero-banner";
import { VolunteerFeatures } from "@/components/volunteers/volunteer-features";
import { VolunteerRoleCard } from "@/components/volunteers/volunteer-role-card";
import type { VolunteerRole } from "@/types/volunteers";

// Application status display helpers
const STATUS_META: Record<string, { label: string; color: string; Icon: React.ElementType }> = {
    PENDING:              { label: "Pending Review",       color: "text-tatt-yellow bg-tatt-yellow/10 border-tatt-yellow/30",     Icon: Clock },
    INTERVIEW_SCHEDULED:  { label: "Interview Scheduled",  color: "text-tatt-lime-dark bg-tatt-lime/10 border-tatt-lime/30",       Icon: CalendarClock },
    APPROVED:             { label: "Approved",             color: "text-tatt-lime-dark bg-tatt-lime/10 border-tatt-lime/30",       Icon: CheckCircle2 },
    REJECTED:             { label: "Not Selected",         color: "text-tatt-gray bg-tatt-gray/10 border-tatt-gray/20",            Icon: XCircle },
    WITHDRAWN:            { label: "Withdrawn",            color: "text-tatt-gray bg-tatt-gray/10 border-tatt-gray/20",            Icon: RotateCcw },
};

interface MyApplication {
    id: string;
    status: string;
    createdAt: string;
    interestsAndSkills: string[];
    role?: { id?: string; name: string; location: string; chapter?: { name?: string } } | null;
}

interface AssignedActivity {
    id: string;
    title: string;
    description: string;
    dueDate: string;
    estimatedHours: number;
    status: string;
}

interface VolunteerHourLog {
    id: string;
    hours: number;
    description: string;
    workedOn: string;
}

interface TrainingResource {
    id: string;
    title: string;
    content: string;
    mediaUrls?: string[];
    items?: { title: string; url: string }[];
    isCompleted?: boolean;
    isAssigned?: boolean;
}

interface VolunteerBriefing {
    id: string;
    type: string;
    title: string;
    content: string;
    eventDate?: string | null;
    eventLocation?: string | null;
}

const DEFAULT_STATUS_META = {
    label: "Pending Review",
    color: "text-tatt-yellow bg-tatt-yellow/10 border-tatt-yellow/30",
    Icon: Clock,
};
const ROLE_PAGE_SIZE = 6;
type RolesPage = { data: VolunteerRole[]; totalPages: number; total: number; page: number };

function VolunteersContent() {
    const { user } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    const justApplied = searchParams?.get("justApplied") === "true";

    const [roles, setRoles] = useState<VolunteerRole[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMoreRoles, setLoadingMoreRoles] = useState(false);
    const [rolesPage, setRolesPage] = useState(1);
    const [hasMoreRoles, setHasMoreRoles] = useState(false);
    const [legacyRoleList, setLegacyRoleList] = useState(false);
    const [visibleRoleCount, setVisibleRoleCount] = useState(ROLE_PAGE_SIZE);
    const [error, setError] = useState<string | null>(null);

    const [myApplications, setMyApplications] = useState<MyApplication[]>([]);
    const [appsLoading, setAppsLoading] = useState(true);
    const [applicationsOpen, setApplicationsOpen] = useState(false);
    const [assignedActivities, setAssignedActivities] = useState<AssignedActivity[]>([]);
    const [assignedActivitiesLoading, setAssignedActivitiesLoading] = useState(false);
    const [trainingResources, setTrainingResources] = useState<TrainingResource[]>([]);
    const [trainingLoading, setTrainingLoading] = useState(false);
    const [trainingBeingUpdated, setTrainingBeingUpdated] = useState<string | null>(null);
    const [trainingError, setTrainingError] = useState<string | null>(null);
    const [hourLogs, setHourLogs] = useState<VolunteerHourLog[]>([]);
    const [totalVolunteerHours, setTotalVolunteerHours] = useState(0);
    const [hoursLoading, setHoursLoading] = useState(false);
    const [hoursSaving, setHoursSaving] = useState(false);
    const [hoursMessage, setHoursMessage] = useState<string | null>(null);
    const [hoursError, setHoursError] = useState<string | null>(null);
    const [hourForm, setHourForm] = useState({
        hours: "",
        description: "",
        workedOn: new Date().toISOString().slice(0, 10),
    });
    const [activityBeingUpdated, setActivityBeingUpdated] = useState<string | null>(null);
    const [activityError, setActivityError] = useState<string | null>(null);
    const [activities, setActivities] = useState<VolunteerBriefing[]>([]);
    const [activitiesLoading, setActivitiesLoading] = useState(true);
    const isVolunteer = user?.flags?.includes("VOLUNTEER") ?? false;

    const fetchApplications = async () => {
        if (!user?.id) { setAppsLoading(false); return; }
        try {
            const { data } = await api.get<MyApplication[]>("/volunteers/my-applications");
            setMyApplications(Array.isArray(data) ? data : []);
        } catch {
            setMyApplications([]);
        } finally {
            setAppsLoading(false);
        }
    };

    const fetchActivities = async () => {
        if (!user?.chapterId || !isVolunteer) {
            setActivitiesLoading(false);
            return;
        }
        try {
            setActivitiesLoading(true);
            const { data } = await api.get<{ data: VolunteerBriefing[] }>(`/chapters/${user.chapterId}/activities?visibility=VOLUNTEERS_ONLY&limit=5`);
            setActivities(Array.isArray(data.data) ? data.data : []);
        } catch {
            setActivities([]);
        } finally {
            setActivitiesLoading(false);
        }
    };

    const fetchVolunteerHub = async () => {
        if (!isVolunteer) {
            setAssignedActivities([]);
            setTrainingResources([]);
            return;
        }
        setAssignedActivitiesLoading(true);
        setTrainingLoading(true);
        setHoursLoading(true);
        const [activitiesResult, trainingResult, hoursResult] = await Promise.allSettled([
            api.get<AssignedActivity[]>("/volunteers/my-activities"),
            api.get<TrainingResource[]>("/volunteers/training"),
            api.get<{ logs: VolunteerHourLog[]; totalHours: number }>("/volunteers/my-hours"),
        ]);
        if (activitiesResult.status === "fulfilled") {
            setAssignedActivities(Array.isArray(activitiesResult.value.data) ? activitiesResult.value.data : []);
        } else {
            setAssignedActivities([]);
        }
        if (trainingResult.status === "fulfilled") {
            setTrainingResources(Array.isArray(trainingResult.value.data) ? trainingResult.value.data : []);
        } else {
            setTrainingResources([]);
        }
        if (hoursResult.status === "fulfilled") {
            setHourLogs(hoursResult.value.data.logs);
            setTotalVolunteerHours(hoursResult.value.data.totalHours);
            setHoursError(null);
        } else {
            setHourLogs([]);
            setHoursError("Could not load your logged hours.");
        }
        setAssignedActivitiesLoading(false);
        setTrainingLoading(false);
        setHoursLoading(false);
    };

    useEffect(() => {
        if (!user?.id) return;
        const fetchRoles = async () => {
            setLoading(true);
            setError(null);
            try {
                const { data: result } = await api.get<VolunteerRole[] | RolesPage>("/volunteers/roles", {
                    params: { page: 1, limit: ROLE_PAGE_SIZE },
                });
                if (Array.isArray(result)) {
                    setLegacyRoleList(true);
                    setRoles(result);
                    setHasMoreRoles(result.length > ROLE_PAGE_SIZE);
                } else {
                    setLegacyRoleList(false);
                    setRoles(Array.isArray(result.data) ? result.data : []);
                    setRolesPage(result.page || 1);
                    setHasMoreRoles((result.page || 1) < (result.totalPages || 1));
                }
            } catch (err: unknown) {
                const res = err && typeof err === "object" && "response" in err
                    ? (err as { response?: { data?: { message?: string | string[] }; status?: number } }).response
                    : undefined;
                const msg = res?.data?.message;
                const fallback = res?.status === 500 ? "Server error loading volunteer roles." : "Failed to load volunteer roles.";
                setError((Array.isArray(msg) ? msg[0] : msg) || fallback);
                setRoles([]);
            } finally {
                setLoading(false);
            }
        };
        void Promise.resolve().then(() => {
            fetchRoles();
            fetchApplications();
            fetchActivities();
            fetchVolunteerHub();
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, user?.chapterId, isVolunteer]);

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
            const { data: result } = await api.get<VolunteerRole[] | RolesPage>("/volunteers/roles", {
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
            setError("Could not load more volunteer roles. Please try again.");
        } finally {
            setLoadingMoreRoles(false);
        }
    };

    const completeAssignedActivity = async (activity: AssignedActivity) => {
        setActivityBeingUpdated(activity.id);
        setActivityError(null);
        try {
            await api.patch(`/volunteers/activities/${activity.id}/status`, { status: "COMPLETED" });
            setAssignedActivities((current) => current.map((item) =>
                item.id === activity.id ? { ...item, status: "COMPLETED" } : item
            ));
            try {
                const { data } = await api.get<{ logs: VolunteerHourLog[]; totalHours: number }>("/volunteers/my-hours");
                setHourLogs(data.logs);
                setTotalVolunteerHours(data.totalHours);
            } catch {
                setHoursError("Activity was completed, but your total hours could not be refreshed.");
            }
        } catch {
            setActivityError("Could not update this activity. Please try again.");
        } finally {
            setActivityBeingUpdated(null);
        }
    };

    const submitVolunteerHours = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setHoursError(null);
        setHoursMessage(null);
        const hours = Number(hourForm.hours);
        if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
            setHoursError("Enter a value between 0.01 and 24 hours.");
            return;
        }
        if (hourForm.description.trim().length < 3 || !hourForm.workedOn) {
            setHoursError("Describe the volunteer work and select the date.");
            return;
        }

        setHoursSaving(true);
        try {
            const { data } = await api.post<{ log: VolunteerHourLog; totalHours: number }>("/volunteers/my-hours", {
                hours,
                description: hourForm.description.trim(),
                workedOn: hourForm.workedOn,
            });
            setHourLogs((current) => [data.log, ...current]);
            setTotalVolunteerHours(data.totalHours);
            setHourForm({ hours: "", description: "", workedOn: new Date().toISOString().slice(0, 10) });
            setHoursMessage("Volunteer hours recorded.");
        } catch {
            setHoursError("Could not record your hours. Please try again.");
        } finally {
            setHoursSaving(false);
        }
    };

    const completeTrainingModule = async (resourceId: string) => {
        setTrainingBeingUpdated(resourceId);
        setTrainingError(null);
        try {
            await api.patch(`/volunteers/training/${resourceId}/complete`);
            setTrainingResources((current) => current.map((resource) =>
                resource.id === resourceId ? { ...resource, isCompleted: true } : resource
            ));
        } catch {
            setTrainingError("Could not update training progress. Please try again.");
        } finally {
            setTrainingBeingUpdated(null);
        }
    };

    const handleApplyNow = () => {
        router.push("/dashboard/volunteers/apply");
    };

    return (
        <div className="min-h-screen w-full bg-background text-foreground">
            {/* Page header */}
            <div className="border-b border-border bg-surface px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
                <div className="max-w-[1920px] mx-auto flex items-center gap-3 min-w-0">
                    <div className="size-10 sm:size-12 rounded-xl bg-tatt-lime flex items-center justify-center text-tatt-black shrink-0">
                        <HeartHandshake className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-foreground tracking-tight truncate">Volunteers</h1>
                        <p className="text-tatt-gray text-xs sm:text-sm mt-0.5">Shape the future through policy, research, and community action</p>
                    </div>
                </div>
            </div>

            <div className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 pb-24 lg:pb-12">
                {justApplied && (
                    <div className="mt-6 p-4 rounded-2xl bg-tatt-lime/10 border border-tatt-lime/30 flex items-center gap-4 animate-in fade-in slide-in-from-top-4 duration-500">
                        <div className="size-10 rounded-xl bg-tatt-lime flex items-center justify-center text-tatt-black shrink-0">
                            <PartyPopper className="h-5 w-5" />
                        </div>
                        <div>
                            <p className="text-foreground font-bold">Application Submitted!</p>
                            <p className="text-tatt-gray text-sm">Thank you for applying. You can track your status below.</p>
                        </div>
                    </div>
                )}

                {error && (
                    <div className="mt-6 p-4 rounded-xl bg-tatt-lime/10 border border-tatt-lime/30 text-foreground font-medium">{error}</div>
                )}

                {/* Hero section */}
                <section className="pt-6 sm:pt-8" aria-label="Volunteer hero">
                    <VolunteerHeroBanner
                        cta={
                            <button
                                onClick={() => document.getElementById("roles-section")?.scrollIntoView({ behavior: "smooth" })}
                                className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[48px] px-5 sm:px-6 py-2.5 sm:py-3 bg-tatt-lime text-tatt-black font-black rounded-lg text-sm hover:brightness-105 transition-all cursor-pointer shadow-md uppercase tracking-wider"
                            >
                                View Roles
                            </button>
                        }
                    />
                </section>

                {/* Feature highlights */}
                <VolunteerFeatures />

                <section className="pt-8 pb-4" aria-label="Volunteer member hub">
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                        <article className="bg-surface rounded-2xl border border-tatt-lime/40 p-5 shadow-sm md:col-span-2">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <div className="flex items-center gap-2 mb-2">
                                        <BriefcaseBusiness className="h-5 w-5 text-tatt-lime" />
                                        <h2 className="text-lg font-bold text-foreground">My Applications</h2>
                                    </div>
                                    <p className="text-sm text-tatt-gray">
                                        {appsLoading ? "Loading your applications…" : `${myApplications.length} application${myApplications.length === 1 ? "" : "s"} submitted`}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setApplicationsOpen(true)}
                                    disabled={appsLoading}
                                    className="shrink-0 rounded-lg bg-tatt-lime px-4 py-2 text-xs font-black text-tatt-black hover:brightness-105 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    View all
                                </button>
                            </div>
                            {!appsLoading && myApplications.length > 0 && (
                                <div className="mt-4 flex flex-wrap gap-2">
                                    {Object.entries(myApplications.reduce<Record<string, number>>((counts, app) => {
                                        counts[app.status] = (counts[app.status] ?? 0) + 1;
                                        return counts;
                                    }, {})).map(([status, count]) => (
                                        <span key={status} className="rounded-full border border-border px-3 py-1 text-[11px] font-bold text-tatt-gray">
                                            {count} {STATUS_META[status]?.label ?? status}
                                        </span>
                                    ))}
                                </div>
                            )}
                            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs font-bold">
                                <button type="button" onClick={handleApplyNow} className="text-tatt-lime hover:underline cursor-pointer">General application</button>
                                <button type="button" onClick={() => document.getElementById("roles-section")?.scrollIntoView({ behavior: "smooth" })} className="text-tatt-lime hover:underline cursor-pointer">Browse roles</button>
                            </div>
                        </article>

                        <article className="bg-surface rounded-2xl border border-border p-5 shadow-sm">
                            <div className="flex items-center gap-2 mb-2">
                                <Activity className="h-5 w-5 text-tatt-lime" />
                                <h2 className="text-base font-bold text-foreground">Assigned role &amp; activity</h2>
                            </div>
                            {myApplications.some((app) => app.status === "APPROVED" && app.role) ? (
                                <div className="space-y-1 text-sm">
                                    {myApplications.filter((app) => app.status === "APPROVED" && app.role).map((app) => (
                                        <p key={app.id} className="font-semibold text-foreground">{app.role?.name}</p>
                                    ))}
                                    <p className="text-xs text-tatt-gray">{assignedActivities.length} assigned activities</p>
                                </div>
                            ) : (
                                <p className="text-xs text-tatt-gray">An approved application will appear here with your assigned activities.</p>
                            )}
                        </article>

                        <article className="bg-surface rounded-2xl border border-border p-5 shadow-sm">
                            <div className="flex items-center gap-2 mb-2">
                                <Clock className="h-5 w-5 text-tatt-lime" />
                                <h2 className="text-base font-bold text-foreground">Log volunteer hours</h2>
                            </div>
                            <p className="text-xs text-tatt-gray mb-3">
                                {hoursLoading ? "Loading your hours…" : `${totalVolunteerHours} total volunteer hours`}
                            </p>
                            <a href="#log-hours" className="text-xs font-bold text-tatt-lime hover:underline">
                                Log your service hours
                            </a>
                        </article>

                        <article className="bg-surface rounded-2xl border border-border p-5 shadow-sm md:col-span-2 xl:col-span-1">
                            <div className="flex items-center gap-2 mb-2">
                                <BookOpen className="h-5 w-5 text-tatt-lime" />
                                <h2 className="text-base font-bold text-foreground">Training resources</h2>
                            </div>
                            <p className="text-xs text-tatt-gray mb-3">
                                {trainingLoading ? "Loading resources…" : `${trainingResources.length} resource${trainingResources.length === 1 ? "" : "s"} available`}
                            </p>
                            <a href="#training-resources" className="text-xs font-bold text-tatt-lime hover:underline">
                                Explore training
                            </a>
                        </article>
                    </div>
                </section>

                {isVolunteer && (
                    <>
                        <section id="my-activities" className="pt-6 pb-4 scroll-mt-6" aria-label="Assigned volunteer activities">
                            <h2 className="text-lg font-bold text-foreground mb-3">Assigned Activities</h2>
                            {activityError && <p role="alert" className="text-sm text-red-600 mb-3">{activityError}</p>}
                            {assignedActivitiesLoading ? (
                                <p className="text-sm text-tatt-gray">Loading assigned activities…</p>
                            ) : assignedActivities.length === 0 ? (
                                <div className="rounded-xl border border-border bg-surface p-5 text-sm text-tatt-gray">
                                    No assigned activities yet.
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {assignedActivities.map((activity) => (
                                        <article key={activity.id} className="rounded-xl border border-border bg-surface p-4">
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <h3 className="font-bold text-foreground">{activity.title}</h3>
                                                    <p className="text-xs text-tatt-gray mt-1">{activity.estimatedHours} estimated hours · Due {new Date(activity.dueDate).toLocaleDateString()}</p>
                                                </div>
                                                <span className="text-[10px] font-black uppercase text-tatt-gray">{activity.status.replaceAll("_", " ")}</span>
                                            </div>
                                            {activity.description && <p className="text-sm text-tatt-gray mt-3">{activity.description}</p>}
                                            {activity.status === "ASSIGNED" && (
                                                <button
                                                    type="button"
                                                    onClick={() => completeAssignedActivity(activity)}
                                                    disabled={activityBeingUpdated === activity.id}
                                                    className="mt-3 rounded-lg bg-tatt-lime px-4 py-2 text-xs font-black text-tatt-black hover:brightness-105 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    {activityBeingUpdated === activity.id ? "Updating…" : "Mark complete & record hours"}
                                                </button>
                                            )}
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section id="log-hours" className="pt-4 pb-6 scroll-mt-6" aria-label="Log volunteer hours">
                            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                                <div>
                                    <h2 className="text-lg font-bold text-foreground">Log Volunteer Hours</h2>
                                    <p className="text-sm text-tatt-gray">Current total: {totalVolunteerHours} hours</p>
                                    <p className="text-xs text-tatt-gray">Log service hours not already recorded by completing an assigned activity.</p>
                                </div>
                            </div>
                            {hoursError && <p role="alert" className="mb-3 text-sm text-red-600">{hoursError}</p>}
                            {hoursMessage && <p role="status" className="mb-3 text-sm text-green-700">{hoursMessage}</p>}
                            <form onSubmit={submitVolunteerHours} className="grid gap-3 rounded-xl border border-border bg-surface p-4 md:grid-cols-[1fr_1.5fr_1fr_auto]">
                                <label className="space-y-1">
                                    <span className="text-xs font-bold text-tatt-gray">Hours</span>
                                    <input type="number" min="0.01" max="24" step="0.01" required value={hourForm.hours} onChange={(event) => setHourForm({ ...hourForm, hours: event.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
                                </label>
                                <label className="space-y-1">
                                    <span className="text-xs font-bold text-tatt-gray">What did you work on?</span>
                                    <input type="text" minLength={3} required value={hourForm.description} onChange={(event) => setHourForm({ ...hourForm, description: event.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
                                </label>
                                <label className="space-y-1">
                                    <span className="text-xs font-bold text-tatt-gray">Date worked</span>
                                    <input type="date" required value={hourForm.workedOn} onChange={(event) => setHourForm({ ...hourForm, workedOn: event.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
                                </label>
                                <button type="submit" disabled={hoursSaving} className="self-end rounded-lg bg-tatt-lime px-4 py-2 text-xs font-black uppercase tracking-widest text-tatt-black disabled:opacity-50">
                                    {hoursSaving ? "Saving…" : "Log hours"}
                                </button>
                            </form>
                            {hourLogs.length > 0 && (
                                <div className="mt-4 space-y-2">
                                    {hourLogs.slice(0, 5).map((log) => (
                                        <article key={log.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
                                            <span className="text-foreground">{log.description}</span>
                                            <span className="font-bold text-tatt-gray">{log.hours} hrs · {new Date(`${log.workedOn}T00:00:00`).toLocaleDateString()}</span>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section id="training-resources" className="pt-4 pb-6 scroll-mt-6" aria-label="Volunteer training resources">
                            <h2 className="text-lg font-bold text-foreground mb-3">Training Resources</h2>
                            {trainingError && <p role="alert" className="mb-3 text-sm text-red-600">{trainingError}</p>}
                            {trainingLoading ? (
                                <p className="text-sm text-tatt-gray">Loading training…</p>
                            ) : trainingResources.length === 0 ? (
                                <p className="text-sm text-tatt-gray">No training resources are available right now.</p>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {trainingResources.map((resource) => (
                                        <article key={resource.id} className="rounded-xl border border-border bg-surface p-4">
                                            <div className="flex items-start justify-between gap-3">
                                                <h3 className="font-bold text-foreground">{resource.title}</h3>
                                                <span className="rounded-full bg-background px-2 py-1 text-[9px] font-black uppercase tracking-widest text-tatt-gray">
                                                    {resource.isAssigned ? "Assigned" : "Available"}
                                                </span>
                                            </div>
                                            <p className="text-sm text-tatt-gray mt-2 whitespace-pre-line">{resource.content}</p>
                                            {resource.mediaUrls?.map((url) => (
                                                <a key={url} href={url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-tatt-lime hover:underline">
                                                    Open resource <ExternalLink className="h-3 w-3" />
                                                </a>
                                            ))}
                                            {resource.items?.length ? <p className="mt-3 text-xs text-tatt-gray">{resource.items.length} required module items</p> : null}
                                            <div className="mt-4 flex flex-wrap gap-2">
                                                <button type="button" onClick={() => router.push(`/dashboard/volunteers/training/${resource.id}`)} className="rounded-lg border border-border px-3 py-2 text-xs font-bold text-foreground hover:border-tatt-lime">
                                                    Open module
                                                </button>
                                                <button type="button" onClick={() => completeTrainingModule(resource.id)} disabled={resource.isCompleted || trainingBeingUpdated === resource.id} className="rounded-lg bg-tatt-lime px-3 py-2 text-xs font-bold text-tatt-black disabled:opacity-50">
                                                    {resource.isCompleted ? "Completed" : trainingBeingUpdated === resource.id ? "Updating…" : "Mark complete"}
                                                </button>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>
                    </>
                )}
                {/* ── Volunteer Exclusive Activities ────────────────────────── */}
                {user?.flags?.includes('VOLUNTEER') && (
                    <section className="pt-8 pb-4" aria-label="Volunteer activities">
                        <div className="flex items-center gap-2 mb-4">
                            <Megaphone className="h-5 w-5 text-tatt-lime" />
                            <h2 className="text-lg sm:text-xl font-bold text-foreground">Volunteer Briefings & Actions</h2>
                        </div>
                        
                        {activitiesLoading ? (
                            <div className="flex items-center gap-2 text-tatt-gray py-4">
                                <Loader2 className="h-5 w-5 animate-spin" /> Loading briefings...
                            </div>
                        ) : activities.length === 0 ? (
                            <div className="p-8 rounded-2xl border border-border bg-surface text-center">
                                <Info className="h-8 w-8 mx-auto text-tatt-gray opacity-30 mb-2" />
                                <p className="text-sm text-tatt-gray font-medium">No active volunteer briefings for your chapter.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {activities.map((act) => (
                                    <div key={act.id} className="bg-surface rounded-2xl border border-border p-6 shadow-sm hover:border-tatt-lime/40 transition-all group">
                                        <div className="flex justify-between items-start mb-4">
                                            <span className="px-2 py-1 rounded bg-tatt-lime/10 text-tatt-lime text-[10px] font-black uppercase tracking-widest border border-tatt-lime/20">
                                                {act.type.replace('_', ' ')}
                                            </span>
                                            {act.eventDate && (
                                                <div className="flex items-center gap-1.5 text-[10px] font-bold text-tatt-gray bg-background px-2 py-1 rounded border border-border">
                                                    <Clock className="h-3 w-3" />
                                                    {new Date(act.eventDate).toLocaleDateString()}
                                                </div>
                                            )}
                                        </div>
                                        <h3 className="font-bold text-foreground mb-2 group-hover:text-tatt-lime transition-colors">{act.title}</h3>
                                        <p className="text-sm text-tatt-gray line-clamp-3 mb-4 leading-relaxed">{act.content}</p>
                                        
                                        {(act.eventLocation) && (
                                            <div className="flex items-center gap-2 text-xs font-medium text-tatt-gray mt-auto pt-4 border-t border-border/50">
                                                <MapPin className="h-3.5 w-3.5 text-tatt-lime" />
                                                <span className="truncate">{act.eventLocation}</span>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {/* Open Volunteer Roles */}
                <section className="py-8 sm:py-12" id="roles-section" aria-label="Open volunteer roles">
                    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
                        <div>
                            <h2 className="text-xl sm:text-2xl font-bold text-foreground">Open Volunteer Roles</h2>
                            <p className="text-tatt-gray text-sm mt-1">Apply for positions that match your skills and passion.</p>
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-20">
                            <Loader2 className="h-10 w-10 animate-spin text-tatt-lime mb-4" />
                            <p className="text-tatt-gray font-medium">Loading volunteer roles...</p>
                        </div>
                    ) : roles.length === 0 ? (
                        <div className="py-16 text-center">
                            <HeartHandshake className="h-14 w-14 mx-auto text-tatt-gray opacity-50 mb-4" />
                            <h2 className="text-xl font-bold text-foreground mb-2">No open roles yet</h2>
                            <p className="text-tatt-gray max-w-md mx-auto">
                                Check back soon. You can still submit a general application using the Apply Now button.
                            </p>
                        </div>
                    ) : (
                        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 min-w-0">
                            {(legacyRoleList ? roles.slice(0, visibleRoleCount) : roles).map((role) => (
                                <li key={role.id} className="min-w-0">
                                    <VolunteerRoleCard role={role} />
                                </li>
                            ))}
                        </ul>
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


                {/* ── Apply CTA — only shown if user has no applications yet ── */}
                {!appsLoading && myApplications.length === 0 && (
                <section id="apply-section" className="scroll-mt-8 pb-12" aria-label="Apply to volunteer">
                    {/* Compact CTA card */}
                    <div className="bg-surface rounded-3xl border border-border p-8 sm:p-12 max-w-3xl mx-auto text-center shadow-xl relative overflow-hidden group">
                         <div className="absolute -top-24 -right-24 size-48 bg-tatt-lime/10 rounded-full blur-3xl group-hover:bg-tatt-lime/20 transition-all duration-500" />
                        <h2 className="text-2xl sm:text-3xl font-black text-foreground mb-4">Ready to make an impact?</h2>
                        <p className="text-tatt-gray text-base mb-8 max-w-xl mx-auto">
                            Submit a general application to join our volunteer network. We&apos;ll match you with roles that fit your skills and passion for change.
                        </p>
                        <button
                            onClick={handleApplyNow}
                            className="inline-flex items-center gap-3 bg-tatt-lime text-tatt-black font-black px-8 py-4 rounded-2xl text-base uppercase tracking-widest hover:brightness-105 hover:-translate-y-1 transition-all cursor-pointer shadow-lg active:scale-95"
                        >
                            <HeartHandshake className="h-5 w-5" />
                            Start Your Application
                        </button>
                    </div>
                </section>
                )}
            </div>
            {applicationsOpen && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
                    onClick={() => setApplicationsOpen(false)}
                >
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="applications-dialog-title"
                        className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border border-border bg-background p-5 sm:p-7 shadow-2xl"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-4 mb-5">
                            <div>
                                <h2 id="applications-dialog-title" className="text-xl font-black text-foreground">My Applications</h2>
                                <p className="text-sm text-tatt-gray mt-1">Review every application and its latest status.</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setApplicationsOpen(false)}
                                aria-label="Close applications"
                                className="rounded-lg p-2 text-tatt-gray hover:bg-surface hover:text-foreground transition-colors cursor-pointer"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        {myApplications.length === 0 ? (
                            <div className="rounded-xl border border-border bg-surface p-6 text-center">
                                <p className="text-sm text-tatt-gray mb-4">You haven&apos;t submitted an application yet.</p>
                                <button
                                    type="button"
                                    onClick={() => { setApplicationsOpen(false); handleApplyNow(); }}
                                    className="rounded-lg bg-tatt-lime px-5 py-3 text-sm font-black text-tatt-black cursor-pointer hover:brightness-105 transition-all"
                                >
                                    Start a general application
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {myApplications.map((app) => {
                                    const meta = STATUS_META[app.status] ?? DEFAULT_STATUS_META;
                                    const Icon = meta.Icon;
                                    return (
                                        <article key={app.id} className="rounded-xl border border-border bg-surface p-4">
                                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                                <div>
                                                    <h3 className="font-bold text-foreground">{app.role?.name ?? "General Application"}</h3>
                                                    {app.role?.location && <p className="text-xs text-tatt-gray mt-1">{app.role.location}</p>}
                                                    {app.role?.chapter?.name && <p className="text-xs text-tatt-gray">{app.role.chapter.name} chapter</p>}
                                                </div>
                                                <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${meta.color}`}>
                                                    <Icon className="h-3 w-3" />{meta.label}
                                                </span>
                                            </div>
                                            {app.interestsAndSkills?.length > 0 && (
                                                <p className="text-xs text-tatt-gray mt-3">{app.interestsAndSkills.join(" · ")}</p>
                                            )}
                                            <p className="text-[11px] text-tatt-gray mt-3">
                                                Applied {new Date(app.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                                            </p>
                                            {app.role?.id && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setApplicationsOpen(false); router.push(`/dashboard/volunteers/${app.role?.id}`); }}
                                                    className="mt-3 text-xs font-bold text-tatt-lime hover:underline cursor-pointer"
                                                >
                                                    View role
                                                </button>
                                            )}
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}

export default function VolunteersPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen w-full flex items-center justify-center bg-background">
                <Loader2 className="h-10 w-10 animate-spin text-tatt-lime" />
            </div>
        }>
            <VolunteersContent />
        </Suspense>
    );
}
