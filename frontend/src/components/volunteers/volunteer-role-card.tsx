"use client";

import Link from "next/link";
import type { VolunteerRole } from "@/types/volunteers";

type VolunteerRoleCardProps = {
  role: VolunteerRole;
};

export function VolunteerRoleCard({ role }: VolunteerRoleCardProps) {
  const workMode = role.workMode;
  const location = role.location?.toLowerCase() ?? "";
  const badge = workMode === "REMOTE"
    ? "REMOTE"
    : workMode === "IN_PERSON"
      ? "IN-PERSON"
      : location.includes("remote")
        ? "REMOTE"
        : location.includes("hybrid")
          ? "HYBRID"
          : "IN-PERSON";

  return (
    <article className="bg-surface rounded-xl border border-border overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col h-full">
      <div className="p-4 sm:p-5 flex flex-col flex-1">
        <div className="flex items-center justify-between gap-3 mb-4">
          <span className="bg-tatt-lime text-tatt-black text-xs font-bold px-2.5 py-1 rounded">
            {badge}
          </span>
          {role.chapter?.name && (
            <span className="text-xs font-semibold text-tatt-gray truncate">{role.chapter.name}</span>
          )}
        </div>
        <h3 className="text-base sm:text-lg font-bold text-foreground leading-tight mb-3 line-clamp-2">
          {role.name}
        </h3>
        <p className="text-sm text-tatt-gray line-clamp-3 flex-1 mb-4">
          {role.description}
        </p>
        <Link
          href={`/dashboard/volunteers/${role.id}`}
          className="inline-flex items-center justify-center min-h-[44px] py-2.5 px-4 border-2 border-tatt-lime text-tatt-lime font-bold rounded-lg text-sm hover:bg-tatt-lime hover:text-tatt-black transition-colors touch-manipulation"
        >
          Learn More
        </Link>
      </div>
    </article>
  );
}
