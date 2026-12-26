"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { 
    ArrowLeft,
    Loader2,
    FileText,
    Video,
    Users,
    ChevronRight,
    Search,
    Plus
} from "lucide-react";
import api from "@/services/api";
import toast from "react-hot-toast";
import { useAuth } from "@/context/auth-context";
import { useAssignedChapterId } from "@/hooks/use-assigned-chapter-id";

interface TrainingStat {
    id: string;
    title: string;
    completions: number;
    mediaCount: number;
    itemCount?: number;
}

export default function TrainingStatsPage() {
    const { user } = useAuth();
    const isRegionalAdmin = user?.systemRole === "REGIONAL_ADMIN";
    const { chapterId, isLoading: isResolvingChapter } = useAssignedChapterId();
    const [stats, setStats] = useState<TrainingStat[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");

    const fetchStats = async () => {
        if (!user || (isRegionalAdmin && (isResolvingChapter || !chapterId))) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const { data } = await api.get(`/volunteers/admin/training-stats`, {
                params: { chapterId: isRegionalAdmin ? chapterId : undefined },
            });
            setStats(data.resources);
        } catch (error) {
            toast.error("Failed to load training analytics");
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
    }, [user?.id, isRegionalAdmin, chapterId, isResolvingChapter]);

    const filteredStats = stats.filter(s => s.title.toLowerCase().includes(search.toLowerCase()));

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
                <div className="space-y-1">
                    <Link href="/admin/volunteers" className="text-tatt-lime flex items-center gap-2 text-xs font-black uppercase tracking-widest hover:underline mb-2">
                        <ArrowLeft size={14} /> Back to Center
                    </Link>
                    <h3 className="text-3xl font-black tracking-tight text-foreground italic uppercase">Training Modules</h3>
                    <p className="text-tatt-gray font-medium">Create and manage volunteer training modules.</p>
                </div>
                <div className="flex gap-3 w-full md:w-auto">
                    <div className="relative flex-1 md:w-64">
                         <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-tatt-gray size-4" />
                         <input 
                            type="text" 
                            placeholder="Find module..."
                            className="w-full bg-surface border border-border rounded-xl pl-10 pr-4 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-tatt-lime"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                         />
                    </div>
                    <Link href="/admin/volunteers/training/create" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-tatt-lime px-4 py-2 text-xs font-black uppercase tracking-wider text-tatt-black hover:bg-tatt-lime-vibrant">
                        <Plus size={14} /> Create Module
                    </Link>
                </div>
            </div>

            {/* List Section */}
            <div className="bg-surface border border-border rounded-[2.5rem] p-4">
                {loading ? (
                    <div className="py-20 flex flex-col items-center gap-4">
                        <Loader2 className="animate-spin text-tatt-lime" size={40} />
                        <p className="text-[10px] font-black uppercase tracking-widest text-tatt-gray">Calculating Module Metrics...</p>
                    </div>
                ) : filteredStats.length === 0 ? (
                    <div className="py-20 text-center">
                        <p className="text-tatt-gray font-bold italic uppercase tracking-widest">No curriculum modules found</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {filteredStats.map((module) => (
                            <Link href={`/admin/volunteers/training/${module.id}`} key={module.id} className="p-6 rounded-3xl bg-background border border-border hover:border-tatt-lime/40 transition-all flex flex-wrap items-center justify-between gap-6 group">
                                <div className="flex items-center gap-4">
                                    <div className="size-14 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-500 border border-blue-500/20">
                                        {module.mediaCount > 0 ? <Video size={24} /> : <FileText size={24} />}
                                    </div>
                                    <div>
                                        <h5 className="font-black text-lg text-foreground uppercase italic tracking-tighter group-hover:text-tatt-lime transition-colors">
                                            {module.title}
                                        </h5>
                                        <div className="flex gap-4 mt-1">
                                            <span className="text-[10px] font-bold text-tatt-gray uppercase tracking-widest flex items-center gap-1.5">
                                                <Users size={12} className="text-tatt-lime" />
                                                {module.completions} Successful Completions
                                            </span>
                                            <span className="text-[10px] font-bold text-tatt-gray uppercase tracking-widest flex items-center gap-1.5">
                                                <FileText size={12} />
                                                {module.mediaCount} Assets Attached
                                            </span>
                                            {module.itemCount !== undefined && (
                                                <span className="text-[10px] font-bold text-tatt-gray uppercase tracking-widest">
                                                    {module.itemCount} Module Items
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center">
                                    <span className="flex size-12 items-center justify-center rounded-2xl border border-border bg-surface text-tatt-gray transition-all group-hover:border-tatt-lime group-hover:text-tatt-lime">
                                        <ChevronRight size={24} />
                                    </span>
                                </div>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
