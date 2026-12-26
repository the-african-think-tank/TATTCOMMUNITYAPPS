"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { 
    ArrowLeft,
    Loader2,
    ArrowRight
} from "lucide-react";
import api from "@/services/api";
import toast from "react-hot-toast";
import { useAuth } from "@/context/auth-context";
import { useAssignedChapterId } from "@/hooks/use-assigned-chapter-id";

interface Volunteer {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    createdAt: string;
    volunteerStat?: {
        status: string;
    };
}

export default function OnboardingPage() {
    const router = useRouter();
    const { user } = useAuth();
    const isRegionalAdmin = user?.systemRole === 'REGIONAL_ADMIN';
    const { chapterId: assignedChapterId, isLoading: isResolvingChapter } = useAssignedChapterId();

    const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchVolunteers = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !assignedChapterId))) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const { data } = await api.get(`/volunteers/admin/list`, {
                params: {
                    page: 1,
                    limit: 10,
                    status: 'TRAINING',
                    chapterId: isRegionalAdmin ? assignedChapterId : undefined
                }
            });
            setVolunteers(data.data);
        } catch (error) {
            toast.error("Failed to load onboarding pipeline");
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchVolunteers();
    }, [isRegionalAdmin, assignedChapterId, isResolvingChapter, user?.id]);

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
                <div className="space-y-1">
                    <Link href="/admin/volunteers" className="text-tatt-lime flex items-center gap-2 text-xs font-black uppercase tracking-widest hover:underline mb-2">
                        <ArrowLeft size={14} /> Back to Center
                    </Link>
                    <h3 className="text-3xl font-black tracking-tight text-foreground italic uppercase">Ongoing Onboarding Pipeline</h3>
                    <p className="text-tatt-gray font-medium">Monitoring training progress and agreement completion for newly approved agents.</p>
                </div>
            </div>

            {/* Pipeline Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {loading ? (
                    <div className="col-span-full py-20 flex flex-col items-center gap-4 bg-surface rounded-[2.5rem] border border-border">
                        <Loader2 className="animate-spin text-tatt-lime" size={48} />
                        <p className="text-[10px] font-black uppercase tracking-widest text-tatt-gray">Fetching Active Trainees...</p>
                    </div>
                ) : volunteers.length === 0 ? (
                    <div className="col-span-full py-20 text-center bg-surface rounded-[2.5rem] border border-border">
                        <p className="text-tatt-gray font-bold italic uppercase tracking-widest">No agents currently in onboarding sector</p>
                    </div>
                ) : (
                    volunteers.map((agent) => (
                        <article key={agent.id} className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-6 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-center gap-4">
                                <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-tatt-lime/10 text-sm font-black text-tatt-lime">
                                    {agent.firstName.charAt(0)}{agent.lastName.charAt(0)}
                                </div>
                                <div className="min-w-0">
                                    <h4 className="truncate font-bold text-foreground">{agent.firstName} {agent.lastName}</h4>
                                    <p className="truncate text-sm text-tatt-gray">{agent.email}</p>
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-4 sm:justify-end">
                                <span className="rounded-full border border-blue-500/20 bg-blue-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-blue-600">
                                    {agent.volunteerStat?.status || "TRAINING"}
                                </span>
                                <button
                                    onClick={() => router.push(`/admin/volunteers/${agent.id}`)}
                                    className="inline-flex items-center gap-2 rounded-xl bg-tatt-lime px-5 py-3 text-xs font-black uppercase tracking-widest text-tatt-black hover:brightness-105 cursor-pointer"
                                >
                                    View Profile <ArrowRight size={14} />
                                </button>
                            </div>
                        </article>
                    ))
                )}
            </div>
        </div>
    );
}
