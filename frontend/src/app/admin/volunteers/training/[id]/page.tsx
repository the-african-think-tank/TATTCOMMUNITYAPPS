"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ExternalLink, FileText, Loader2, Video } from "lucide-react";
import api from "@/services/api";
import toast from "react-hot-toast";

interface TrainingModule {
    id: string;
    title: string;
    content: string;
    mediaUrls: string[];
    items: { title: string; url: string }[];
}

export default function TrainingModuleDetailsPage() {
    const { id } = useParams<{ id: string }>();
    const [module, setModule] = useState<TrainingModule | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchModule = async () => {
            try {
                const { data } = await api.get<TrainingModule>(`/volunteers/admin/training/${id}`);
                setModule(data);
            } catch (error) {
                toast.error("Could not load this training module");
                console.error(error);
            } finally {
                setLoading(false);
            }
        };
        void fetchModule();
    }, [id]);

    return (
        <main className="mx-auto min-h-screen max-w-5xl space-y-8 px-4 py-8 text-foreground sm:px-8">
            <Link href="/admin/volunteers/training-stats" className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-tatt-lime hover:underline">
                <ArrowLeft size={14} /> Training modules
            </Link>
            {loading ? (
                <div className="flex justify-center py-24"><Loader2 className="animate-spin text-tatt-lime" size={40} /></div>
            ) : module ? (
                <>
                    <header className="space-y-3">
                        <p className="text-xs font-black uppercase tracking-widest text-tatt-lime">Module details</p>
                        <h1 className="text-3xl font-black uppercase italic tracking-tight">{module.title}</h1>
                    </header>
                    <section className="rounded-2xl border border-border bg-surface p-6">
                        <h2 className="mb-3 text-xs font-black uppercase tracking-widest text-tatt-gray">Module content</h2>
                        <p className="whitespace-pre-wrap text-sm leading-7 text-foreground/85">{module.content}</p>
                    </section>
                    {module.items?.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="text-xs font-black uppercase tracking-widest text-tatt-gray">Required module items</h2>
                            <div className="grid gap-3">
                                {module.items.map((item) => (
                                    <a key={item.url} href={item.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4 hover:border-tatt-lime">
                                        <span className="flex min-w-0 items-center gap-3">
                                            <FileText size={18} className="shrink-0 text-tatt-lime" />
                                            <span className="truncate text-sm font-bold">{item.title}</span>
                                        </span>
                                        <ExternalLink size={16} className="shrink-0 text-tatt-gray" />
                                    </a>
                                ))}
                            </div>
                        </section>
                    )}
                    {module.mediaUrls?.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="text-xs font-black uppercase tracking-widest text-tatt-gray">Linked assets</h2>
                            <div className="grid gap-3">
                                {module.mediaUrls.map((url) => (
                                    <a key={url} href={url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm font-bold hover:border-tatt-lime">
                                        <Video size={18} className="shrink-0 text-tatt-lime" />
                                        <span className="min-w-0 flex-1 truncate">{url}</span>
                                        <ExternalLink size={16} className="shrink-0 text-tatt-gray" />
                                    </a>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            ) : (
                <div className="rounded-2xl border border-border bg-surface p-8 text-sm text-tatt-gray">Training module not found.</div>
            )}
        </main>
    );
}
