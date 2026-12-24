"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import api from "@/services/api";

export function useAssignedChapterId() {
    const { user } = useAuth();
    const [chapterId, setChapterId] = useState<string>();
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let isCurrent = true;

        const resolveChapter = async () => {
            if (!user) {
                setChapterId(undefined);
                setIsLoading(true);
                return;
            }

            if (user.systemRole !== "REGIONAL_ADMIN" && user.chapterId) {
                setChapterId(user.chapterId);
                setIsLoading(false);
                return;
            }

            if (user.systemRole !== "REGIONAL_ADMIN") {
                setChapterId(undefined);
                setIsLoading(false);
                return;
            }

            setIsLoading(true);
            try {
                const { data } = await api.get("/chapters/my-chapter");
                if (isCurrent) setChapterId(data.id);
            } catch {
                if (isCurrent) setChapterId(undefined);
            } finally {
                if (isCurrent) setIsLoading(false);
            }
        };

        void resolveChapter();
        return () => {
            isCurrent = false;
        };
    }, [user]);

    return { chapterId, isLoading };
}
