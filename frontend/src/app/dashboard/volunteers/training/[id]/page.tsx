"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ExternalLink, FileText, Loader2, Video } from "lucide-react";
import api from "@/services/api";

interface TrainingModule {
    id: string;
    title: string;
    content: string;
    mediaUrls?: string[];
    items?: { title: string; url: string }[];
    isCompleted: boolean;
}

export default function VolunteerTrainingModulePage() {
    const { id } = useParams<{ id: string }>();
    const [module, setModule] = useState<TrainingModule | null>(null);
    const [loading, setLoading] = useState(true);
    const [updating, setUpdating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const fetchModule = async () => {
            try {
                const { data } = await api.get<TrainingModule>(`/volunteers/training/${id}`);
                setModule(data);
            } catch {
                setError("Could not load this training module.");
            } finally {
                setLoading(false);
            }
        };
        void fetchModule();
    }, [id]);

    const markComplete = async () => {
        if (!module) return;
        setUpdating(true);
        setError(null);
        try {
            await api.patch(`/volunteers/training/${module.id}/complete`);
            setModule({ ...module, isCompleted: true });
        } catch {
            setError("Could not save your training progress. Please try again.");
        } finally {
            setUpdating(false);
        }
    };

    return (
        <main className="mx-auto min-h-screen max-w-5xl space-y-8 px-4 py-8 text-foreground sm:px-8">
            <Link href="/dashboard/volunteers" className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-tatt-lime hover:underline">
                <ArrowLeft size={14} /> Volunteer hub
            </Link>
            {loading ? (
                <div className="flex justify-center py-24"><Loader2 className="animate-spin text-tatt-lime" size={40} /></div>
            ) : module ? (
                <>
                    <header className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-2">
                            <p className="text-xs font-black uppercase tracking-widest text-tatt-lime">Training module</p>
                            <h1 className="text-3xl font-black uppercase italic tracking-tight">{module.title}</h1>
                        </div>
                        <button type="button" onClick={markComplete} disabled={module.isCompleted || updating} className="rounded-xl bg-tatt-lime px-5 py-3 text-xs font-black uppercase tracking-widest text-tatt-black disabled:opacity-50">
                            {module.isCompleted ? "Completed" : updating ? "Saving…" : "Mark complete"}
                        </button>
                    </header>
                    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                    <section className="rounded-2xl border border-border bg-surface p-6">
                        <h2 className="mb-3 text-xs font-black uppercase tracking-widest text-tatt-gray">Module content</h2>
                        <p className="whitespace-pre-wrap text-sm leading-7 text-foreground/85">{module.content}</p>
                    </section>
                    {module.items?.length ? (
                        <section className="space-y-3">
                            <div>
                                <h2 className="text-xs font-black uppercase tracking-widest text-tatt-gray">Required items</h2>
                                <p className="mt-1 text-xs text-tatt-gray">Open linked Google Drive documents here to review and sign where required.</p>
                            </div>
                            {module.items.map((item) => (
                                <a key={item.url} href={item.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4 hover:border-tatt-lime">
                                    <span className="flex min-w-0 items-center gap-3">
                                        <FileText size={18} className="shrink-0 text-tatt-lime" />
                                        <span className="truncate text-sm font-bold">{item.title} · Open / Sign</span>
                                    </span>
                                    <ExternalLink size={16} className="shrink-0 text-tatt-gray" />
                                </a>
                            ))}
                        </section>
                    ) : null}
                    {module.mediaUrls?.length ? (
                        <section className="space-y-3">
                            <h2 className="text-xs font-black uppercase tracking-widest text-tatt-gray">Videos and resources</h2>
                            {module.mediaUrls.map((url) => (
                                <a key={url} href={url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm font-bold hover:border-tatt-lime">
                                    <Video size={18} className="shrink-0 text-tatt-lime" />
                                    <span className="min-w-0 flex-1 truncate">{url}</span>
                                    <ExternalLink size={16} className="shrink-0 text-tatt-gray" />
                                </a>
                            ))}
                        </section>
                    ) : null}
                </>
            ) : (
                <div className="rounded-2xl border border-border bg-surface p-8 text-sm text-tatt-gray">{error || "Training module not found."}</div>
            )}
        </main>
    );
}
