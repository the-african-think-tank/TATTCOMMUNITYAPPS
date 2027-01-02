"use client";

import { ActionDropdown } from "@/components/ui/action-dropdown";
import { useAuth } from "@/context/auth-context";
import { useAssignedChapterId } from "@/hooks/use-assigned-chapter-id";
import api from "@/services/api";
import {
    BookOpen,
    ChevronRight,
    Clock,
    Eye,
    Filter,
    GraduationCap,
    Loader2,
    PlusCircle,
    Search,
    Star,
    TrendingUp,
    Users
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState, Suspense } from "react";
import toast from "react-hot-toast";

interface VolunteerStat {
    rating: number;
    status: string;
    impactPoints: number;
    totalHours: number;
    grade: string;
}

interface Volunteer {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    createdAt: string;
    chapterId?: string;
    profilePicture?: string;
    chapter?: {
        name: string;
    };
    volunteerStat?: VolunteerStat;
}

interface Stats {
    totalVolunteers: number;
    activeVolunteers?: number;
    inactiveVolunteers?: number;
    pendingApplications: number;
    onboardingVolunteers: number;
    trainingCompletionRate: number;
}

interface VolunteerActivity {
    id: string;
    title: string;
    description: string;
    chapterId: string;
    dueDate: string;
    estimatedHours: number;
    impactPoints: number;
    status: string;
    assignedToId: string | null;
    volunteer?: Pick<Volunteer, "id" | "firstName" | "lastName" | "email">;
    chapter?: { id: string; name: string };
}

interface ActivityTemplate {
    id: string;
    title: string;
    description: string;
    chapterId: string;
    estimatedHours: number;
    impactPoints: number;
}

interface TrainingModule {
    id: string;
    title: string;
}

interface AdminVolunteerRole {
    id: string;
    name: string;
    chapterId?: string;
    chapter?: { name: string };
    workMode?: "REMOTE" | "IN_PERSON";
    weeklyHours: number;
    durationMonths: number;
    description: string;
    responsibilities: string[];
    requiredSkills: string[];
    isActive: boolean;
    isDraft: boolean;
    isAssigned?: boolean;
    applicationsCount?: number;
}

interface VolunteerApplication {
    id: string;
    status: string;
    createdAt: string;
    interestsAndSkills?: string[] | string;
    serviceAreaInterest?: string;
    user: { firstName: string; lastName: string; email: string; phone?: string };
    role?: { name: string } | null;
}

interface ChapterOption {
    id: string;
    name: string;
    location?: string;
}

const VOLUNTEER_TABS = ["registry", "activities", "roles", "applications"] as const;
type VolunteerTab = typeof VOLUNTEER_TABS[number];

function getApiErrorMessage(error: unknown): string | undefined {
    if (!error || typeof error !== "object" || !("response" in error)) return undefined;
    const response = error.response;
    if (!response || typeof response !== "object" || !("data" in response)) return undefined;
    const data = response.data;
    if (!data || typeof data !== "object" || !("message" in data)) return undefined;
    const message = data.message;
    if (typeof message === "string") return message;
    return Array.isArray(message) && typeof message[0] === "string" ? message[0] : undefined;
}

function VolunteerCenterContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user } = useAuth();
    const isRegionalAdmin = user?.systemRole === 'REGIONAL_ADMIN';
    const { chapterId: assignedChapterId, isLoading: isResolvingChapter } = useAssignedChapterId();

    const tabParam = searchParams.get('tab');
    const initialTab: VolunteerTab =
        VOLUNTEER_TABS.includes(tabParam as VolunteerTab) ? tabParam as VolunteerTab : "registry";

    const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [search, setSearch] = useState("");
    const [totalItems, setTotalItems] = useState(0);
    const [activeTab, setActiveTab] = useState<VolunteerTab>(initialTab);

    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab && ['registry', 'activities', 'roles', 'applications'].includes(tab)) {
            setActiveTab(tab as VolunteerTab);
        }
    }, [searchParams]);
    const [applications, setApplications] = useState<VolunteerApplication[]>([]);
    const [appsLoading, setAppsLoading] = useState(false);
    const [applicationStatus, setApplicationStatus] = useState("PENDING");
    const [selectedApplication, setSelectedApplication] = useState<VolunteerApplication | null>(null);
    const [chapters, setChapters] = useState<ChapterOption[]>([]);
    const [selectedChapter, setSelectedChapter] = useState<string>("all");
    const [activities, setActivities] = useState<VolunteerActivity[]>([]);
    const [activitiesLoading, setActivitiesLoading] = useState(false);
    const [activityTemplates, setActivityTemplates] = useState<ActivityTemplate[]>([]);
    const [trainingModules, setTrainingModules] = useState<TrainingModule[]>([]);
    const [activityAssignees, setActivityAssignees] = useState<Volunteer[]>([]);
    const [roles, setRoles] = useState<AdminVolunteerRole[]>([]);
    const [rolesLoading, setRolesLoading] = useState(false);
    const [previewRole, setPreviewRole] = useState<AdminVolunteerRole | null>(null);
    const [isChapterOpen, setIsChapterOpen] = useState(false);
    const [selectedActivity, setSelectedActivity] = useState<VolunteerActivity | null>(null);
    const [selectedTemplateId, setSelectedTemplateId] = useState("");
    const [activityForm, setActivityForm] = useState({
        title: "",
        description: "",
        dueDate: "",
        estimatedHours: 1,
        impactPoints: 20,
    });
    const [assignmentLoading, setAssignmentLoading] = useState(false);
    const [activityUpdateLoading, setActivityUpdateLoading] = useState(false);
    const [trainingUpdateLoading, setTrainingUpdateLoading] = useState(false);
    const [selectedTrainingId, setSelectedTrainingId] = useState("");
    const [activityModalOpen, setActivityModalOpen] = useState(false);
    const [activityAssigneeId, setActivityAssigneeId] = useState("");
    
    // Global Modal States
    const [assignActivityVol, setAssignActivityVol] = useState<Volunteer | null>(null);
    const [assignTrainingVol, setAssignTrainingVol] = useState<Volunteer | null>(null);

    const effectiveChapterId = isRegionalAdmin
        ? assignedChapterId
        : (selectedChapter !== 'all' ? selectedChapter : undefined);

    useEffect(() => {
        if (isRegionalAdmin && assignedChapterId && selectedChapter !== assignedChapterId) {
            setSelectedChapter(assignedChapterId);
        }
    }, [isRegionalAdmin, assignedChapterId, selectedChapter]);

    const fetchStats = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !effectiveChapterId))) return;
        try {
            const { data } = await api.get("/volunteers/admin/stats", {
                params: { chapterId: effectiveChapterId }
            });
            setStats(data);
        } catch (error) {
            console.error("Failed to fetch stats", error);
        }
    };

    const fetchVolunteers = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !effectiveChapterId))) return;
        setLoading(true);
        try {
            const { data } = await api.get(`/volunteers/admin/list`, {
                params: {
                    page,
                    limit: 10,
                    search: search || undefined,
                    chapterId: effectiveChapterId
                }
            });
            setVolunteers(data.data);
            setTotalPages(data.totalPages);
            setTotalItems(data.total);
        } catch (error) {
            toast.error("Failed to load volunteers");
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const fetchChapters = async () => {
        try {
            const { data } = await api.get("/chapters");
            const availableChapters = isRegionalAdmin 
                ? data.filter((c: any) => c.id === assignedChapterId)
                : data;
            setChapters(availableChapters);
            if (isRegionalAdmin && assignedChapterId) {
                setSelectedChapter(assignedChapterId);
            }
        } catch (error) {
            console.error("Failed to fetch chapters", error);
        }
    };

    const fetchAllActivities = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !effectiveChapterId))) return;
        setActivitiesLoading(true);
        try {
            const { data } = await api.get("/volunteers/admin/activities", {
                params: { chapterId: effectiveChapterId },
            });
            setActivities(data);
        } catch (error) {
            toast.error("Failed to fetch volunteer activities");
            console.error(error);
        } finally {
            setActivitiesLoading(false);
        }
    };

    const fetchActivityTemplates = async (chapterId?: string) => {
        try {
            const { data } = await api.get("/volunteers/admin/activity-templates", {
                params: { chapterId },
            });
            setActivityTemplates(data);
        } catch (error) {
            toast.error("Failed to load activity options");
            console.error(error);
        }
    };

    const fetchTrainingModules = async () => {
        try {
            const { data } = await api.get("/volunteers/admin/training-stats", {
                params: { chapterId: effectiveChapterId },
            });
            setTrainingModules(data.resources.map((resource: { id: string; title: string }) => ({
                id: resource.id,
                title: resource.title,
            })));
        } catch (error) {
            toast.error("Failed to load training modules");
            console.error(error);
        }
    };

    const fetchActivityAssignees = async (chapterId?: string) => {
        try {
            const { data } = await api.get("/volunteers/admin/list", {
                params: { page: 1, limit: 100, chapterId },
            });
            setActivityAssignees(data.data);
        } catch (error) {
            toast.error("Failed to load volunteers for activity assignment");
            console.error(error);
        }
    };

    const openActivityModal = (volunteer?: Volunteer) => {
        setAssignActivityVol(volunteer || null);
        setActivityAssigneeId(volunteer?.id || "");
        setSelectedTemplateId("");
        setActivityForm({
            title: "",
            description: "",
            dueDate: "",
            estimatedHours: 1,
            impactPoints: 20,
        });
        setActivityModalOpen(true);
        void fetchActivityTemplates(volunteer?.chapterId || effectiveChapterId);
        void fetchActivityAssignees(volunteer?.chapterId || effectiveChapterId);
    };

    const handleTemplateSelect = (templateId: string) => {
        setSelectedTemplateId(templateId);
        const template = activityTemplates.find((item) => item.id === templateId);
        if (template) {
            setActivityForm((current) => ({
                ...current,
                title: template.title,
                description: template.description,
                estimatedHours: template.estimatedHours,
                impactPoints: template.impactPoints,
            }));
        }
    };

    const handleAssignActivity = async () => {
        const volunteer = activityAssignees.find((item) => item.id === activityAssigneeId) || assignActivityVol;
        const chapterId = volunteer?.chapterId || effectiveChapterId;
        if (!volunteer?.id || !chapterId) {
            toast.error("Select a volunteer and chapter before assigning this activity");
            return;
        }
        if (!activityForm.title.trim() || !activityForm.description.trim() || !activityForm.dueDate) {
            toast.error("Activity title, description, and deadline are required");
            return;
        }
        if (activityForm.estimatedHours < 0 || activityForm.impactPoints < 0) {
            toast.error("Hours and impact points cannot be negative");
            return;
        }

        setAssignmentLoading(true);
        try {
            await api.post("/volunteers/activities", {
                ...activityForm,
                chapterId,
                assignedToId: volunteer.id,
                estimatedHours: Number(activityForm.estimatedHours),
                impactPoints: Number(activityForm.impactPoints),
            });
            toast.success("Activity assigned and volunteer notified");
            setActivityModalOpen(false);
            setAssignActivityVol(null);
            fetchAllActivities();
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Could not assign activity");
        } finally {
            setAssignmentLoading(false);
        }
    };

    const updateActivity = async (activityId: string, changes: Partial<VolunteerActivity>) => {
        setActivityUpdateLoading(true);
        try {
            await api.patch(`/volunteers/admin/activities/${activityId}`, changes);
            toast.success("Activity updated");
            setSelectedActivity(null);
            fetchAllActivities();
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Could not update activity");
        } finally {
            setActivityUpdateLoading(false);
        }
    };

    const deleteActivity = async (activityId: string) => {
        if (!window.confirm("Delete this activity?")) return;
        try {
            await api.delete(`/volunteers/admin/activities/${activityId}`);
            toast.success("Activity deleted");
            setSelectedActivity(null);
            fetchAllActivities();
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Could not delete activity");
        }
    };

    const handleAssignTraining = async () => {
        if (!assignTrainingVol || !selectedTrainingId) {
            toast.error("Select a training module to assign");
            return;
        }
        setTrainingUpdateLoading(true);
        try {
            await api.post(`/volunteers/admin/profile/${assignTrainingVol.id}/training`, {
                resourceId: selectedTrainingId,
            });
            toast.success("Training module assigned");
            setAssignTrainingVol(null);
            setSelectedTrainingId("");
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Could not assign training module");
        } finally {
            setTrainingUpdateLoading(false);
        }
    };

    const fetchRoles = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !effectiveChapterId))) return;
        setRolesLoading(true);
        try {
            const { data } = await api.get(`/volunteers/admin/roles`, {
                params: { chapterId: effectiveChapterId }
            });
            setRoles(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Failed to fetch roles", error);
        } finally {
            setRolesLoading(false);
        }
    };

    const handleRoleStatus = async (role: AdminVolunteerRole) => {
        const isDraft = Boolean(role.isDraft);
        const isActive = isDraft ? true : !role.isActive;
        try {
            await api.patch(`/volunteers/admin/roles/${role.id}/status`, {
                isDraft: false,
                isActive,
            });
            toast.success(isDraft ? "Role published" : `Role ${isActive ? "activated" : "deactivated"}`);
            fetchRoles();
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Could not update role status");
        }
    };

    const handleDeleteRole = async (roleId: string) => {
        if (!window.confirm("Delete this volunteer role? This cannot be undone.")) return;
        try {
            await api.delete(`/volunteers/admin/roles/${roleId}`);
            toast.success("Role deleted");
            fetchRoles();
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Could not delete role");
        }
    };

    const fetchApplications = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !effectiveChapterId))) return;
        setAppsLoading(true);
        try {
            const { data } = await api.get(`/volunteers/admin/applications`, {
                params: {
                    page,
                    limit: 10,
                    search: search || undefined,
                    status: applicationStatus === "ALL" ? undefined : applicationStatus,
                    chapterId: effectiveChapterId
                }
            });
            setApplications(data.data);
            setTotalPages(data.totalPages);
            setTotalItems(data.total);
        } catch (error) {
            console.error("Failed to fetch applications", error);
            toast.error("Failed to load application queue");
        } finally {
            setAppsLoading(false);
        }
    };

    const handleAppAction = async (id: string, action: 'approve' | 'reject') => {
        const loadingToast = toast.loading(`${action === 'approve' ? 'Approving' : 'Rejecting'} candidate...`);
        try {
            const status = action === 'approve' ? 'APPROVED' : 'REJECTED';
            await api.patch(`/volunteers/applications/${id}/status`, { status });
            toast.success(`Candidate ${action}d!`, { id: loadingToast });
            fetchApplications();
            fetchStats();
        } catch (error: unknown) {
            toast.error(getApiErrorMessage(error) || "Operation failed", { id: loadingToast });
        }
    };

    useEffect(() => {
        if (!user || (isRegionalAdmin && isResolvingChapter)) return;
        fetchChapters();
    }, [user?.id, isRegionalAdmin, assignedChapterId, isResolvingChapter]);

    useEffect(() => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !effectiveChapterId))) return;
        fetchStats();
        if (activeTab === 'registry') {
            fetchVolunteers();
        } else if (activeTab === 'activities') {
            fetchAllActivities();
        } else if (activeTab === 'roles') {
            fetchRoles();
        } else if (activeTab === 'applications') {
            fetchApplications();
        }
    }, [page, search, activeTab, selectedChapter, effectiveChapterId, applicationStatus, user?.id, isRegionalAdmin, isResolvingChapter]);

    const handleExport = () => {
        toast.success("Preparing CSV export for transmission...");
    };

    const renderStars = (rating: number = 5) => {
        return (
            <div className="flex gap-0.5 text-tatt-lime">
                {[...Array(5)].map((_, i) => (
                    <Star key={i} size={10} fill={i < rating ? "currentColor" : "none"} className={i < rating ? "" : "text-tatt-gray/30"} />
                ))}
            </div>
        );
    };

    const currentChapter = chapters.find(c => c.id === effectiveChapterId);
    const currentActivityAssignee = activityAssignees.find((volunteer) => volunteer.id === activityAssigneeId)
        || assignActivityVol;

    return (
        <main className="min-h-screen p-4 sm:p-6 md:p-10 lg:p-14 space-y-8 sm:space-y-12 max-w-[1600px] mx-auto animate-in fade-in duration-700 pb-16">
            {/* Header Section */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 sm:gap-6">
                <div className="space-y-1">
                    {isRegionalAdmin ? (
                        <>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-tatt-lime/10 border border-tatt-lime/20 text-tatt-lime text-xs font-bold uppercase tracking-wider mb-1">
                                <Users size={13} />
                                {currentChapter?.name || "Regional"} Hub
                            </div>
                            <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground italic uppercase">
                                Volunteer Center — {currentChapter?.name || "Localised"}
                            </h3>
                            <p className="text-tatt-gray text-xs sm:text-sm font-medium">
                                Monitor volunteer personnel, localized activities, and role applications for your chapter.
                            </p>
                        </>
                    ) : (
                        <>
                            <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground italic uppercase">Management Overview</h3>
                            <p className="text-tatt-gray text-xs sm:text-sm font-medium">Monitor community performance and application pipelines.</p>
                        </>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                    <button 
                        onClick={() => router.push('/admin/volunteers/create')}
                        className="px-5 py-2.5 rounded-xl bg-surface border border-border text-foreground font-bold text-xs uppercase tracking-widest hover:bg-background transition-all flex items-center gap-2 transform active:scale-95 cursor-pointer shadow-sm"
                    >
                        <PlusCircle size={18} className="text-tatt-lime" />
                        Create Role
                    </button>
                    {!isRegionalAdmin && (
                        <button 
                            onClick={() => router.push('/admin/volunteers/training/create')}
                            className="px-5 py-2.5 rounded-xl bg-tatt-lime text-tatt-black font-black text-xs uppercase tracking-widest hover:brightness-105 transition-all flex items-center gap-2 shadow-lg shadow-tatt-lime/20 cursor-pointer"
                        >
                            <BookOpen size={18} />
                            New Training
                        </button>
                    )}
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                <Link href="/admin/volunteers/active" className="block p-8 rounded-[2rem] bg-surface border border-border shadow-sm space-y-4 group hover:border-tatt-lime/30 transition-all hover:scale-[1.02] active:scale-[0.98]">
                    <div className="flex justify-between items-start">
                        <div className="size-14 rounded-2xl bg-tatt-lime/10 flex items-center justify-center text-tatt-lime">
                            <Users size={28} />
                        </div>
                    </div>
                    <div>
                        <p className="text-tatt-gray text-[10px] font-black uppercase tracking-widest">Total Volunteers</p>
                        <h4 className="text-4xl font-black italic tracking-tighter text-foreground">{stats?.totalVolunteers.toLocaleString() || "0"}</h4>
                    </div>
                    <div className="flex gap-4 text-[10px] font-black uppercase tracking-widest">
                        <span className="text-tatt-lime">Active {stats?.activeVolunteers ?? 0}</span>
                        <span className="text-tatt-gray">Inactive {stats?.inactiveVolunteers ?? 0}</span>
                    </div>
                </Link>

                <Link href="/admin/volunteers/applications" className="block p-8 rounded-[2rem] bg-surface border border-border shadow-sm space-y-4 group hover:border-amber-500/30 transition-all hover:scale-[1.02] active:scale-[0.98]">
                    <div className="flex justify-between items-start">
                        <div className="size-14 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-500">
                            <Clock size={28} />
                        </div>
                        <span className="text-amber-500 text-xs font-black flex items-center gap-1 bg-amber-500/10 px-2 py-1 rounded-full">
                            NEW APPLICATIONS
                        </span>
                    </div>
                    <div>
                        <p className="text-tatt-gray text-[10px] font-black uppercase tracking-widest">Pending Applications</p>
                        <h4 className="text-4xl font-black italic tracking-tighter text-foreground">{stats?.pendingApplications.toLocaleString() || "0"}</h4>
                    </div>
                </Link>

                <Link href="/admin/volunteers/onboarding" className="block p-8 rounded-[2rem] bg-surface border border-border shadow-sm space-y-4 group hover:border-blue-500/30 transition-all hover:scale-[1.02] active:scale-[0.98]">
                    <div className="flex justify-between items-start">
                        <div className="size-14 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-500">
                            <GraduationCap size={28} />
                        </div>
                    </div>
                    <div>
                        <p className="text-tatt-gray text-[10px] font-black uppercase tracking-widest">In-Training Hub</p>
                        <h4 className="text-4xl font-black italic tracking-tighter text-foreground">{stats?.onboardingVolunteers.toLocaleString() || "0"}</h4>
                    </div>
                </Link>

                <Link href="/admin/volunteers/training-stats" className="block p-8 rounded-[2rem] bg-surface border border-border shadow-sm space-y-4 group hover:border-blue-500/30 transition-all hover:scale-[1.02] active:scale-[0.98]">
                    <div className="flex justify-between items-start">
                        <div className="size-14 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-500">
                            <TrendingUp size={28} />
                        </div>
                    </div>
                    <div>
                        <p className="text-tatt-gray text-[10px] font-black uppercase tracking-widest">Global Training Completion</p>
                        <h4 className="text-4xl font-black italic tracking-tighter text-foreground">{stats?.trainingCompletionRate || 0}%</h4>
                    </div>
                    <div className="w-full h-1 bg-background rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500 transition-all duration-1000" style={{ width: `${stats?.trainingCompletionRate || 0}%` }}></div>
                    </div>
                </Link>
            </div>

            {/* Tab Navigation */}
            <div className="flex border-b border-border gap-8">
                <button 
                    onClick={() => { setActiveTab('registry'); setSelectedChapter('all'); }}
                    className={`pb-4 text-xs font-black uppercase tracking-[0.2em] transition-all relative ${
                        activeTab === 'registry' ? 'text-tatt-lime' : 'text-tatt-gray hover:text-foreground'
                    }`}
                >
                    Agent Registry
                    {activeTab === 'registry' && <div className="absolute bottom-0 left-0 w-full h-1 bg-tatt-lime rounded-full shadow-[0_0_10px_rgba(159,204,0,0.5)]"></div>}
                </button>
                <button 
                    onClick={() => { setActiveTab('activities'); setSelectedChapter('all'); }}
                    className={`pb-4 text-xs font-black uppercase tracking-[0.2em] transition-all relative ${
                        activeTab === 'activities' ? 'text-tatt-lime' : 'text-tatt-gray hover:text-foreground'
                    }`}
                >
                    Chapter Activities
                    {activeTab === 'activities' && <div className="absolute bottom-0 left-0 w-full h-1 bg-tatt-lime rounded-full shadow-[0_0_10px_rgba(159,204,0,0.5)]"></div>}
                </button>
                <button 
                    onClick={() => { setActiveTab('roles'); setSelectedChapter('all'); setPage(1); }}
                    className={`pb-4 text-xs font-black uppercase tracking-[0.2em] transition-all relative ${
                        activeTab === 'roles' ? 'text-tatt-lime' : 'text-tatt-gray hover:text-foreground'
                    }`}
                >
                    Volunteer Roles
                    {activeTab === 'roles' && <div className="absolute bottom-0 left-0 w-full h-1 bg-tatt-lime rounded-full shadow-[0_0_10px_rgba(159,204,0,0.5)]"></div>}
                </button>
                <button 
                    onClick={() => { setActiveTab('applications'); setSelectedChapter('all'); setPage(1); }}
                    className={`pb-4 text-xs font-black uppercase tracking-[0.2em] transition-all relative ${
                        activeTab === 'applications' ? 'text-tatt-lime' : 'text-tatt-gray hover:text-foreground'
                    }`}
                >
                    Application Queue
                    {activeTab === 'applications' && <div className="absolute bottom-0 left-0 w-full h-1 bg-tatt-lime rounded-full shadow-[0_0_10px_rgba(159,204,0,0.5)]"></div>}
                </button>
            </div>

            {activeTab === 'registry' ? (
                /* Agent Registry Content */
                <div className="bg-surface border border-border rounded-[2.5rem] shadow-xl shadow-black/5 animate-in fade-in duration-500">
                    <div className="p-8 border-b border-border flex flex-wrap gap-6 items-center justify-between bg-surface/50 backdrop-blur-sm rounded-t-[2.5rem]">
                        <div className="flex items-center gap-4">
                            <h5 className="text-xl font-black uppercase italic tracking-tighter text-foreground">Active Agent Registry</h5>
                            <div className="px-3 py-1 rounded-full bg-tatt-lime/10 text-tatt-lime text-[10px] font-black border border-tatt-lime/20 tracking-widest uppercase">SECURE DATA</div>
                        </div>
                        <div className="flex flex-1 max-w-md relative group">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-tatt-gray size-4 group-focus-within:text-tatt-lime transition-colors" />
                            <input 
                                type="text"
                                placeholder="Search agents by name..."
                                className="w-full bg-background border border-border rounded-xl pl-11 pr-4 py-3 text-xs font-bold focus:ring-2 focus:ring-tatt-lime outline-none transition-all placeholder:text-tatt-gray/40"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                        <div className="flex gap-3">
                            {isRegionalAdmin ? (
                                <div className="px-4 py-3 rounded-xl bg-tatt-lime/10 border border-tatt-lime/20 text-tatt-lime text-[10px] font-black uppercase tracking-widest flex items-center gap-2">
                                    <Users size={14} />
                                    <span>{currentChapter?.name || "Your Chapter Hub"}</span>
                                </div>
                            ) : (
                                <ActionDropdown
                                    ariaLabel="Filter Chapters"
                                    placement="bottom end"
                                    popoverClassName="bg-surface border border-border rounded-xl shadow-xl p-1 z-50 min-w-56 max-h-80 overflow-y-auto"
                                    trigger={
                                        <button className="px-4 py-3 rounded-xl border border-border text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-background transition-all cursor-pointer outline-none">
                                            <Filter size={14} className="text-tatt-lime" />
                                            <span>{selectedChapter === 'all' ? 'All Chapters' : chapters.find(c => c.id === selectedChapter)?.name}</span>
                                        </button>
                                    }
                                    items={[
                                        {
                                            key: "all",
                                            label: "All Chapters (Global)",
                                            onPress: () => setSelectedChapter('all')
                                        },
                                        ...chapters.map(c => ({
                                            key: c.id,
                                            label: c.name,
                                            onPress: () => setSelectedChapter(c.id)
                                        }))
                                    ]}
                                />
                            )}
                        </div>
                    </div>

                    <div className="overflow-x-auto rounded-b-[2.5rem]">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-border bg-background/30">
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Personnel</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Regional Hub</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic text-center">Engagement Rating</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr><td colSpan={4} className="px-8 py-20 text-center"><Loader2 className="animate-spin mx-auto text-tatt-lime" size={32} /></td></tr>
                                ) : (
                                    volunteers.map((v) => (
                                        <tr key={v.id} className="border-b border-border/50 hover:bg-background/20 transition-all group">
                                            <td className="px-8 py-5">
                                                <div className="flex items-center gap-4">
                                                    <div className="size-10 rounded-full bg-tatt-lime/10 border border-tatt-lime/20 flex items-center justify-center text-tatt-lime font-black text-xs shrink-0 overflow-hidden">
                                                        {v.profilePicture ? <img src={v.profilePicture} className="w-full h-full object-cover" alt="" /> : v.firstName[0]}
                                                    </div>
                                                    <div className="flex flex-col">
                                                        <span className="text-foreground font-black text-sm uppercase italic tracking-tight">{v.firstName} {v.lastName}</span>
                                                        <span className="text-tatt-gray text-[10px] font-bold lowercase">{v.email}</span>
                                                        {v.volunteerStat?.status && (
                                                            <span className={`mt-1 w-fit rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${
                                                                v.volunteerStat.status === "INACTIVE" || v.volunteerStat.status === "SUSPENDED"
                                                                    ? "border-red-500/20 bg-red-500/10 text-red-500"
                                                                    : v.volunteerStat.status === "TRAINING"
                                                                        ? "border-blue-500/20 bg-blue-500/10 text-blue-600"
                                                                        : "border-tatt-lime/20 bg-tatt-lime/10 text-tatt-lime"
                                                            }`}>
                                                                {v.volunteerStat.status === "SUSPENDED" ? "INACTIVE" : v.volunteerStat.status}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-8 py-5">
                                                <div className="flex flex-col">
                                                    <span className="text-foreground text-xs font-bold">{v.chapter?.name || "Global Deployment"}</span>
                                                    <span className="text-tatt-gray text-[9px] font-black uppercase tracking-widest">Enlisted {new Date(v.createdAt).toLocaleDateString()}</span>
                                                </div>
                                            </td>
                                            <td className="px-8 py-5">
                                                <div className="flex flex-col items-center gap-1">
                                                    {renderStars(v.volunteerStat?.rating)}
                                                    <span className="text-[9px] font-black text-tatt-gray uppercase tracking-widest">Efficiency Matrix</span>
                                                </div>
                                            </td>
                                             <td className="px-8 py-5 text-right relative" onClick={(e) => e.stopPropagation()}>
                                                 <ActionDropdown
                                                     ariaLabel="Volunteer Actions"
                                                     items={[
                                                         {
                                                             key: "edit",
                                                             label: "Edit Volunteer",
                                                             onPress: () => router.push(`/admin/volunteers/${v.id}`)
                                                         },
                                                         {
                                                             key: "assign-activity",
                                                             label: "Assign Activity",
                                                             onPress: () => openActivityModal(v)
                                                         },
                                                         {
                                                             key: "assign-training",
                                                             label: "Assign Training",
                                                             onPress: () => {
                                                                 setAssignTrainingVol(v);
                                                                 setSelectedTrainingId("");
                                                                 void fetchTrainingModules();
                                                             }
                                                         },
                                                         "divider",
                                                         {
                                                             key: "dismiss",
                                                             label: "Dismiss Volunteering",
                                                             isDanger: true,
                                                             onPress: () => {
                                                                 const loadingToast = toast.loading("Dismissing volunteer...");
                                                                 api.patch(`/volunteers/admin/profile/${v.id}/stats`, { status: "INACTIVE" })
                                                                     .then(() => {
                                                                         toast.success("Volunteer dismissed from program", { id: loadingToast });
                                                                         fetchVolunteers();
                                                                     })
                                                                     .catch(() => toast.error("Failed to dismiss volunteer", { id: loadingToast }));
                                                             }
                                                         }
                                                     ]}
                                                 />
                                             </td>
                                        </tr>

                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : activeTab === 'activities' ? (
                /* Assigned Volunteer Activities */
                <div className="space-y-6 animate-in slide-in-from-bottom-5 duration-500">
                    <div className="flex flex-wrap gap-4 items-center justify-between">
                        <div className="flex items-center gap-3 bg-surface border border-border px-4 py-2 rounded-2xl shadow-sm relative">
                            <Filter size={16} className="text-tatt-lime" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-tatt-gray">Regional Link:</span>
                            {isRegionalAdmin ? (
                                <span className="text-xs font-black uppercase tracking-widest text-tatt-lime">{currentChapter?.name || "Your Chapter Hub"}</span>
                            ) : (
                                <ActionDropdown
                                    ariaLabel="Regional Hub Filter"
                                    placement="bottom start"
                                    popoverClassName="bg-surface border border-border rounded-xl shadow-xl p-1 z-50 min-w-56 max-h-80 overflow-y-auto"
                                    trigger={
                                        <button className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-foreground cursor-pointer outline-none">
                                            <span>{selectedChapter === 'all' ? 'All Active Hubs' : chapters.find(c => c.id === selectedChapter)?.name}</span>
                                            <ChevronRight size={14} />
                                        </button>
                                    }
                                    items={[
                                        {
                                            key: "all",
                                            label: "All Hubs",
                                            onPress: () => setSelectedChapter('all')
                                        },
                                        ...chapters.map(c => ({
                                            key: c.id,
                                            label: c.name,
                                            onPress: () => setSelectedChapter(c.id)
                                        }))
                                    ]}
                                />
                            )}
                        </div>
                        <button
                            onClick={() => openActivityModal()}
                            className="inline-flex items-center gap-2 rounded-xl bg-tatt-lime px-5 py-3 text-xs font-black uppercase tracking-widest text-tatt-black hover:bg-tatt-lime-vibrant"
                        >
                            <PlusCircle size={16} /> Create Activity
                        </button>
                    </div>

                    <div className="overflow-x-auto rounded-3xl border border-border bg-surface">
                        {activitiesLoading ? (
                            <div className="py-20 flex justify-center"><Loader2 className="animate-spin text-tatt-lime" size={40} /></div>
                        ) : activities.length === 0 ? (
                            <div className="py-20 text-center text-tatt-gray font-bold italic">No volunteer activities found.</div>
                        ) : (
                            <table className="w-full min-w-[760px] text-left">
                                <thead>
                                    <tr className="border-b border-border bg-background/40">
                                        <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-tatt-gray">Activity</th>
                                        <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-tatt-gray">Volunteer</th>
                                        <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-tatt-gray">Chapter</th>
                                        <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-tatt-gray">Deadline</th>
                                        <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-tatt-gray">Status</th>
                                        <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-tatt-gray">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {activities.map((activity) => (
                                        <tr key={activity.id} className="border-b border-border/50 last:border-0">
                                            <td className="px-6 py-4">
                                                <button onClick={() => {
                                                    setSelectedActivity(activity);
                                                    void fetchActivityAssignees(activity.chapterId);
                                                }} className="text-left font-bold text-foreground hover:text-tatt-lime">
                                                    {activity.title}
                                                </button>
                                                <p className="mt-1 max-w-md truncate text-xs text-tatt-gray">{activity.description}</p>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-foreground">
                                                {activity.volunteer ? `${activity.volunteer.firstName} ${activity.volunteer.lastName}` : "Unassigned"}
                                            </td>
                                            <td className="px-6 py-4 text-sm text-tatt-gray">{activity.chapter?.name || chapters.find((chapter) => chapter.id === activity.chapterId)?.name || "—"}</td>
                                            <td className="px-6 py-4 text-sm text-tatt-gray">{new Date(activity.dueDate).toLocaleDateString()}</td>
                                            <td className="px-6 py-4">
                                                <span className={`rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-widest ${activity.status === "COMPLETED" ? "bg-green-500/10 text-green-600" : activity.status === "CANCELLED" ? "bg-red-500/10 text-red-500" : "bg-blue-500/10 text-blue-600"}`}>
                                                    {activity.status}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="inline-flex gap-2">
                                                    <button
                                                        onClick={() => updateActivity(activity.id, { status: activity.status === "COMPLETED" ? "ASSIGNED" : "COMPLETED" })}
                                                        disabled={activityUpdateLoading || !activity.assignedToId || activity.status === "CANCELLED"}
                                                        className="rounded-lg border border-border px-3 py-2 text-[10px] font-black uppercase tracking-widest text-foreground hover:border-tatt-lime disabled:opacity-40"
                                                    >
                                                        {activity.status === "COMPLETED" ? "Reopen" : "Complete"}
                                                    </button>
                                                    <button onClick={() => setSelectedActivity(activity)} className="rounded-lg border border-border px-3 py-2 text-[10px] font-black uppercase tracking-widest text-tatt-gray hover:text-tatt-lime">
                                                        Details
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            ) : activeTab === 'roles' ? (
                /* Volunteer Roles Section */
                <div className="bg-surface border border-border rounded-[2.5rem] shadow-xl shadow-black/5 animate-in fade-in duration-500">
                    <div className="p-8 border-b border-border flex flex-wrap gap-6 items-center justify-between bg-surface/50 backdrop-blur-sm rounded-t-[2.5rem]">
                        <div className="flex items-center gap-4">
                            <h5 className="text-xl font-black uppercase italic tracking-tighter text-foreground">Volunteer Role Management</h5>
                            <div className="px-3 py-1 rounded-full bg-tatt-lime/10 text-tatt-lime text-[10px] font-black border border-tatt-lime/20 tracking-widest uppercase">Pipeline</div>
                        </div>
                        <div className="flex items-center gap-3 bg-background border border-border px-4 py-2 rounded-2xl shadow-sm relative">
                            <Filter size={16} className="text-tatt-lime" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-tatt-gray">Filter Hub:</span>
                            {isRegionalAdmin ? (
                                <span className="text-xs font-black uppercase tracking-widest text-tatt-lime">{currentChapter?.name || "Your Chapter Hub"}</span>
                            ) : (
                                <ActionDropdown
                                    ariaLabel="Role Chapter Filter"
                                    placement="bottom end"
                                    popoverClassName="bg-surface border border-border rounded-xl shadow-xl p-1 z-50 min-w-56 max-h-80 overflow-y-auto"
                                    trigger={
                                        <button className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-foreground cursor-pointer outline-none">
                                            <span>{selectedChapter === 'all' ? 'All Roles' : chapters.find(c => c.id === selectedChapter)?.name}</span>
                                            <ChevronRight size={14} />
                                        </button>
                                    }
                                    items={[
                                        {
                                            key: "all",
                                            label: "All Hub Roles",
                                            onPress: () => setSelectedChapter('all')
                                        },
                                        ...chapters.map(c => ({
                                            key: c.id,
                                            label: c.name,
                                            onPress: () => setSelectedChapter(c.id)
                                        }))
                                    ]}
                                />
                            )}
                        </div>
                    </div>

                    <div className="overflow-x-auto rounded-b-[2.5rem]">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-border bg-background/30">
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Role Designation</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Regional Hub</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Status</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Applicants</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rolesLoading ? (
                                    <tr><td colSpan={5} className="px-8 py-20 text-center"><Loader2 className="animate-spin mx-auto text-tatt-lime" size={32} /></td></tr>
                                ) : roles.length === 0 ? (
                                    <tr><td colSpan={5} className="px-8 py-20 text-center text-tatt-gray font-bold italic">No roles defined for this hub.</td></tr>
                                ) : (
                                    roles.map((r) => (
                                        <tr key={r.id} className="border-b border-border/50 hover:bg-background/20 transition-all group">
                                            <td className="px-8 py-5">
                                                <div className="flex flex-col">
                                                    <span className="text-foreground font-black text-sm uppercase italic tracking-tight">{r.name}</span>
                                                    <span className="text-tatt-gray text-[10px] font-bold">{r.weeklyHours}h/wk Commitment</span>
                                                </div>
                                            </td>
                                            <td className="px-8 py-5">
                                                <span className="text-foreground text-xs font-bold">{r.chapter?.name || "Global"}</span>
                                            </td>
                                            <td className="px-8 py-5">
                                                <span className={`px-2 py-1 rounded border text-[9px] font-black tracking-widest uppercase ${r.isActive ? 'text-tatt-lime border-tatt-lime/20 bg-tatt-lime/5' : 'text-tatt-yellow border-tatt-yellow/20 bg-tatt-yellow/5'}`}>
                                                    {r.isDraft ? 'Draft' : r.isAssigned ? 'Assigned' : r.isActive ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>
                                            <td className="px-8 py-5">
                                                <div className="flex items-center gap-2">
                                                    <span className="size-6 rounded-full bg-tatt-lime/10 text-tatt-lime flex items-center justify-center text-[10px] font-black">{r.applicationsCount || 0}</span>
                                                    <span className="text-[10px] font-bold text-tatt-gray uppercase tracking-widest">Candidates</span>
                                                </div>
                                            </td>
                                            <td className="px-8 py-5 text-right flex items-center justify-end gap-3">
                                                <button 
                                                    onClick={() => setPreviewRole(r)}
                                                    className="p-2.5 rounded-xl border border-border text-tatt-gray hover:text-tatt-lime hover:border-tatt-lime transition-all transform active:scale-95 shadow-sm bg-surface"
                                                    title="Preview role"
                                                >
                                                    <Eye size={18} />
                                                </button>
                                                <button
                                                    onClick={() => router.push(`/admin/volunteers/create?edit=${r.id}`)}
                                                    className="px-3 py-2 bg-background text-foreground text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-tatt-lime/10 transition-all"
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    onClick={() => handleRoleStatus(r)}
                                                    className="px-3 py-2 border border-border text-tatt-gray text-[10px] font-black uppercase tracking-widest rounded-lg hover:border-tatt-lime hover:text-tatt-lime transition-all"
                                                >
                                                    {r.isDraft ? "Publish" : r.isActive ? "Deactivate" : "Activate"}
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteRole(r.id)}
                                                    className="px-3 py-2 border border-red-500/20 text-red-500 text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-red-500 hover:text-white transition-all"
                                                >
                                                    Delete
                                                </button>
                                                <button 
                                                    onClick={() => router.push(`/admin/volunteers/roles/${r.id}/applicants`)}
                                                    className="px-4 py-2 bg-foreground text-surface text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-tatt-lime hover:text-tatt-black transition-all transform active:scale-95 shadow-sm"
                                                >
                                                    View Pipeline
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                /* Application Queue Section */
                <div className="bg-surface border border-border rounded-[2.5rem] shadow-xl shadow-black/5 animate-in fade-in duration-500">
                    <div className="p-8 border-b border-border flex flex-wrap gap-6 items-center justify-between bg-surface/50 backdrop-blur-sm rounded-t-[2.5rem]">
                        <div className="flex items-center gap-4">
                            <h5 className="text-xl font-black uppercase italic tracking-tighter text-foreground">Volunteer Applications</h5>
                        </div>
                        <label className="flex items-center gap-3 text-xs font-bold text-tatt-gray">
                            Status
                            <select value={applicationStatus} onChange={(event) => setApplicationStatus(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                                <option value="PENDING">Pending</option>
                                <option value="REJECTED">Rejected</option>
                                <option value="APPROVED">Approved</option>
                                <option value="ALL">All applications</option>
                            </select>
                        </label>
                    </div>

                    <div className="overflow-x-auto rounded-b-[2.5rem]">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-border bg-background/30">
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Candidate</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Target Role</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic">Applied On</th>
                                    <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-tatt-gray italic text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {appsLoading ? (
                                    <tr><td colSpan={4} className="px-8 py-20 text-center"><Loader2 className="animate-spin mx-auto text-tatt-lime" size={32} /></td></tr>
                                ) : applications.length === 0 ? (
                                    <tr><td colSpan={4} className="px-8 py-20 text-center text-tatt-gray font-bold italic uppercase tracking-widest">No {applicationStatus === "ALL" ? "" : applicationStatus.toLowerCase()} applications found.</td></tr>
                                ) : (
                                    applications.map((app) => (
                                        <tr key={app.id} onClick={() => setSelectedApplication(app)} className="cursor-pointer border-b border-border/50 hover:bg-background/20 transition-all group">
                                            <td className="px-8 py-5">
                                                <div className="flex flex-col">
                                                    <span className="text-foreground font-black text-sm uppercase italic tracking-tight">{app.user.firstName} {app.user.lastName}</span>
                                                    <span className="text-tatt-gray text-[10px] font-bold lowercase">{app.user.email}</span>
                                                </div>
                                            </td>
                                            <td className="px-8 py-5">
                                                <span className="text-foreground text-xs font-bold uppercase">{app.role?.name || "General Deployment"}</span>
                                            </td>
                                            <td className="px-8 py-5">
                                                <span className="text-tatt-gray text-xs font-bold">{new Date(app.createdAt).toLocaleDateString()}</span>
                                            </td>
                                            <td className="px-8 py-5 text-right flex items-center justify-end gap-3">
                                                {app.status === "PENDING" && (
                                                    <>
                                                        <button
                                                            onClick={(event) => { event.stopPropagation(); handleAppAction(app.id, 'reject'); }}
                                                            className="px-3 py-1.5 rounded-lg border border-red-500/20 text-red-500 text-[10px] font-black uppercase tracking-widest hover:bg-red-500 hover:text-white transition-all shadow-sm"
                                                        >
                                                            Reject
                                                        </button>
                                                        <button
                                                            onClick={(event) => { event.stopPropagation(); handleAppAction(app.id, 'approve'); }}
                                                            className="px-3 py-1.5 rounded-lg bg-tatt-lime text-tatt-black text-[10px] font-black uppercase tracking-widest hover:brightness-105 transition-all shadow-sm"
                                                        >
                                                            Approve
                                                        </button>
                                                    </>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Global Modals */}
            {activityModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={() => setActivityModalOpen(false)}>
                    <section role="dialog" aria-modal="true" aria-labelledby="create-volunteer-activity-title" className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
                        <h3 id="create-volunteer-activity-title" className="text-xl font-black uppercase italic text-foreground">Create and Assign Activity</h3>
                        <p className="mt-2 text-sm text-tatt-gray">New assignments notify the volunteer by email and in-app notification.</p>
                        <div className="mt-6 space-y-4">
                            {!assignActivityVol && (
                                <label className="block space-y-2">
                                    <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Volunteer</span>
                                    <select value={activityAssigneeId} onChange={(event) => setActivityAssigneeId(event.target.value)} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground">
                                        <option value="">Select a volunteer</option>
                                        {activityAssignees.map((volunteer) => <option key={volunteer.id} value={volunteer.id}>{volunteer.firstName} {volunteer.lastName}{volunteer.chapter?.name ? ` — ${volunteer.chapter.name}` : ""}</option>)}
                                    </select>
                                </label>
                            )}
                            {assignActivityVol && (
                                <div className="rounded-xl border border-border bg-background p-3 text-sm font-bold text-foreground">
                                    Assigned to {assignActivityVol.firstName} {assignActivityVol.lastName}
                                </div>
                            )}
                            <label className="block space-y-2">
                                <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Start from activity option (optional)</span>
                                <select value={selectedTemplateId} onChange={(event) => handleTemplateSelect(event.target.value)} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground">
                                    <option value="">Create a custom activity</option>
                                    {activityTemplates.filter((template) => !currentActivityAssignee?.chapterId || template.chapterId === currentActivityAssignee.chapterId).map((template) => (
                                        <option key={template.id} value={template.id}>{template.title}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="block space-y-2">
                                <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Activity title</span>
                                <input value={activityForm.title} onChange={(event) => setActivityForm({ ...activityForm, title: event.target.value })} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground" />
                            </label>
                            <label className="block space-y-2">
                                <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Description</span>
                                <textarea value={activityForm.description} onChange={(event) => setActivityForm({ ...activityForm, description: event.target.value })} rows={4} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground" />
                            </label>
                            <div className="grid gap-4 sm:grid-cols-3">
                                <label className="block space-y-2">
                                    <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Deadline</span>
                                    <input type="date" value={activityForm.dueDate} onChange={(event) => setActivityForm({ ...activityForm, dueDate: event.target.value })} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground" />
                                </label>
                                <label className="block space-y-2">
                                    <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Estimated hours</span>
                                    <input type="number" min={0} value={activityForm.estimatedHours} onChange={(event) => setActivityForm({ ...activityForm, estimatedHours: Number(event.target.value) })} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground" />
                                </label>
                                <label className="block space-y-2">
                                    <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Impact points</span>
                                    <input type="number" min={0} value={activityForm.impactPoints} onChange={(event) => setActivityForm({ ...activityForm, impactPoints: Number(event.target.value) })} className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground" />
                                </label>
                            </div>
                        </div>
                        <div className="mt-6 flex justify-end gap-3">
                            <button onClick={() => { setActivityModalOpen(false); setAssignActivityVol(null); }} className="rounded-lg px-4 py-2 text-xs font-black uppercase tracking-widest text-tatt-gray">Cancel</button>
                            <button disabled={assignmentLoading} onClick={handleAssignActivity} className="rounded-lg bg-tatt-lime px-5 py-2 text-xs font-black uppercase tracking-widest text-tatt-black disabled:opacity-50">
                                {assignmentLoading ? "Assigning..." : "Create and assign"}
                            </button>
                        </div>
                    </section>
                </div>
            )}

            {assignTrainingVol && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={() => setAssignTrainingVol(null)}>
                    <section role="dialog" aria-modal="true" aria-labelledby="assign-volunteer-training-title" className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
                        <h3 id="assign-volunteer-training-title" className="text-xl font-black uppercase italic text-foreground">Assign Training</h3>
                        <p className="mt-2 text-sm text-tatt-gray">Choose a module for {assignTrainingVol.firstName} {assignTrainingVol.lastName}.</p>
                        <select value={selectedTrainingId} onChange={(event) => setSelectedTrainingId(event.target.value)} className="mt-6 w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground">
                            <option value="">Select a training module</option>
                            {trainingModules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}
                        </select>
                        {trainingModules.length === 0 && <Link href="/admin/volunteers/training/create" className="mt-3 inline-block text-sm font-bold text-tatt-lime hover:underline">Create a training module</Link>}
                        <div className="mt-6 flex justify-end gap-3">
                            <button onClick={() => setAssignTrainingVol(null)} className="rounded-lg px-4 py-2 text-xs font-black uppercase tracking-widest text-tatt-gray">Cancel</button>
                            <button disabled={trainingUpdateLoading || !selectedTrainingId} onClick={handleAssignTraining} className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-black uppercase tracking-widest text-white disabled:opacity-50">
                                {trainingUpdateLoading ? "Assigning..." : "Assign module"}
                            </button>
                        </div>
                    </section>
                </div>
            )}

            {selectedActivity && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={() => setSelectedActivity(null)}>
                    <section role="dialog" aria-modal="true" aria-labelledby="volunteer-activity-details-title" className="w-full max-w-2xl rounded-3xl border border-border bg-surface p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <h3 id="volunteer-activity-details-title" className="text-xl font-black text-foreground">{selectedActivity.title}</h3>
                                <p className="mt-1 text-xs font-bold uppercase tracking-widest text-tatt-gray">{selectedActivity.chapter?.name || "Chapter"} · {selectedActivity.status}</p>
                            </div>
                            <button onClick={() => setSelectedActivity(null)} className="text-sm font-bold text-tatt-gray hover:text-foreground">Close</button>
                        </div>
                        <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-foreground/80">{selectedActivity.description}</p>
                        <div className="mt-5 grid gap-3 rounded-xl bg-background p-4 text-sm sm:grid-cols-3">
                            <p><span className="block text-xs font-black uppercase tracking-widest text-tatt-gray">Deadline</span>{new Date(selectedActivity.dueDate).toLocaleDateString()}</p>
                            <p><span className="block text-xs font-black uppercase tracking-widest text-tatt-gray">Estimated hours</span>{selectedActivity.estimatedHours}</p>
                            <p><span className="block text-xs font-black uppercase tracking-widest text-tatt-gray">Impact points</span>{selectedActivity.impactPoints}</p>
                        </div>
                        <label className="mt-5 block space-y-2">
                            <span className="text-xs font-black uppercase tracking-widest text-tatt-gray">Assigned volunteer</span>
                            <select
                                value={selectedActivity.assignedToId || ""}
                                onChange={(event) => {
                                    if (event.target.value) void updateActivity(selectedActivity.id, { assignedToId: event.target.value });
                                }}
                                disabled={activityUpdateLoading || selectedActivity.status === "COMPLETED"}
                                className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground disabled:opacity-50"
                            >
                                <option value="">Unassigned</option>
                                {activityAssignees.map((volunteer) => <option key={volunteer.id} value={volunteer.id}>{volunteer.firstName} {volunteer.lastName}</option>)}
                            </select>
                        </label>
                        <div className="mt-6 flex flex-wrap justify-between gap-3">
                            <button onClick={() => void deleteActivity(selectedActivity.id)} className="rounded-lg border border-red-500/30 px-4 py-2 text-xs font-black uppercase tracking-widest text-red-500">Delete</button>
                            <div className="flex flex-wrap gap-3">
                                {selectedActivity.assignedToId && selectedActivity.status !== "COMPLETED" && (
                                    <button
                                        disabled={activityUpdateLoading}
                                        onClick={() => void updateActivity(selectedActivity.id, { assignedToId: null })}
                                        className="rounded-lg border border-border px-4 py-2 text-xs font-black uppercase tracking-widest text-tatt-gray disabled:opacity-50"
                                    >
                                        Unassign
                                    </button>
                                )}
                                {selectedActivity.assignedToId && selectedActivity.status !== "CANCELLED" && (
                                    <button
                                        disabled={activityUpdateLoading}
                                        onClick={() => void updateActivity(selectedActivity.id, { status: selectedActivity.status === "COMPLETED" ? "ASSIGNED" : "COMPLETED" })}
                                        className="rounded-lg bg-tatt-lime px-4 py-2 text-xs font-black uppercase tracking-widest text-tatt-black disabled:opacity-50"
                                    >
                                        {selectedActivity.status === "COMPLETED" ? "Reopen" : "Mark complete"}
                                    </button>
                                )}
                            </div>
                        </div>
                    </section>
                </div>
            )}

            {selectedApplication && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={() => setSelectedApplication(null)}>
                    <section role="dialog" aria-modal="true" aria-labelledby="volunteer-application-title" className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <h3 id="volunteer-application-title" className="text-xl font-black uppercase italic text-foreground">Application details</h3>
                                <p className="mt-1 text-sm text-tatt-gray">{selectedApplication.user?.firstName} {selectedApplication.user?.lastName} · {selectedApplication.user?.email}</p>
                            </div>
                            <button onClick={() => setSelectedApplication(null)} className="text-sm font-bold text-tatt-gray hover:text-foreground">Close</button>
                        </div>
                        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                            <div className="rounded-xl bg-background p-4">
                                <dt className="text-xs font-black uppercase tracking-widest text-tatt-gray">Role</dt>
                                <dd className="mt-1 text-sm font-bold text-foreground">{selectedApplication.role?.name || "General volunteer"}</dd>
                            </div>
                            <div className="rounded-xl bg-background p-4">
                                <dt className="text-xs font-black uppercase tracking-widest text-tatt-gray">Status</dt>
                                <dd className="mt-1 text-sm font-bold text-foreground">{selectedApplication.status}</dd>
                            </div>
                            <div className="rounded-xl bg-background p-4">
                                <dt className="text-xs font-black uppercase tracking-widest text-tatt-gray">Applied</dt>
                                <dd className="mt-1 text-sm font-bold text-foreground">{new Date(selectedApplication.createdAt).toLocaleDateString()}</dd>
                            </div>
                            {selectedApplication.user?.phone && (
                                <div className="rounded-xl bg-background p-4">
                                    <dt className="text-xs font-black uppercase tracking-widest text-tatt-gray">Phone</dt>
                                    <dd className="mt-1 text-sm font-bold text-foreground">{selectedApplication.user.phone}</dd>
                                </div>
                            )}
                        </dl>
                        <div className="mt-5 rounded-xl bg-background p-4">
                            <h4 className="text-xs font-black uppercase tracking-widest text-tatt-gray">Interests and skills</h4>
                            <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">
                                {Array.isArray(selectedApplication.interestsAndSkills)
                                    ? selectedApplication.interestsAndSkills.join(", ")
                                    : selectedApplication.interestsAndSkills || "Not provided"}
                            </p>
                        </div>
                        {selectedApplication.serviceAreaInterest && (
                            <div className="mt-4 rounded-xl bg-background p-4">
                                <h4 className="text-xs font-black uppercase tracking-widest text-tatt-gray">Preferred service area</h4>
                                <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{selectedApplication.serviceAreaInterest}</p>
                            </div>
                        )}
                    </section>
                </div>
            )}

            {previewRole && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={() => setPreviewRole(null)}>
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-role-preview-title"
                        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-border bg-surface p-6 sm:p-8 shadow-2xl"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-4 mb-6">
                            <div>
                                <p className="text-xs font-black uppercase tracking-widest text-tatt-lime">Volunteer Role Preview</p>
                                <h2 id="admin-role-preview-title" className="mt-2 text-2xl font-black text-foreground">{previewRole.name}</h2>
                            </div>
                            <button onClick={() => setPreviewRole(null)} className="rounded-lg px-3 py-2 text-sm font-bold text-tatt-gray hover:bg-background cursor-pointer">Close</button>
                        </div>
                        <div className="flex flex-wrap gap-2 mb-6 text-xs font-bold">
                            <span className="rounded-full bg-tatt-lime/10 px-3 py-1 text-tatt-lime">{previewRole.workMode === "REMOTE" ? "Remote" : "In person"}</span>
                            <span className="rounded-full bg-background px-3 py-1 text-tatt-gray">{previewRole.chapter?.name || "Chapter"}</span>
                            <span className="rounded-full bg-background px-3 py-1 text-tatt-gray">{previewRole.weeklyHours} hrs/week</span>
                            <span className="rounded-full bg-background px-3 py-1 text-tatt-gray">{previewRole.durationMonths} months</span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-6 text-foreground/80">{previewRole.description}</p>
                        {previewRole.responsibilities?.length > 0 && (
                            <div className="mt-6">
                                <h3 className="font-bold text-foreground mb-2">Responsibilities</h3>
                                <ul className="list-disc space-y-1 pl-5 text-sm text-tatt-gray">{previewRole.responsibilities.map((item: string, index: number) => <li key={`${item}-${index}`}>{item}</li>)}</ul>
                            </div>
                        )}
                        {previewRole.requiredSkills?.length > 0 && (
                            <div className="mt-6">
                                <h3 className="font-bold text-foreground mb-2">Required skills</h3>
                                <p className="text-sm text-tatt-gray">{previewRole.requiredSkills.join(", ")}</p>
                            </div>
                        )}
                    </section>
                </div>
            )}

        </main>
    );
}

export default function VolunteerCenterPage() {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-tatt-lime size-8" /></div>}>
            <VolunteerCenterContent />
        </Suspense>
    );
}
