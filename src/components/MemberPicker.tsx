"use client";

import { useRouter, useSearchParams } from "next/navigation";

type Option = { id: number; label: string };

/** Select that writes the chosen member id into the URL query string. */
export function MemberPicker({ param, label, options, value }: { param: string; label: string; options: Option[]; value?: number }) {
  const router = useRouter();
  const search = useSearchParams();

  return (
    <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-sm">
      <span className="text-ink-2">{label}</span>
      <select
        value={value ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(search.toString());
          if (e.target.value) next.set(param, e.target.value);
          else next.delete(param);
          router.push(`?${next.toString()}`);
        }}
        className="w-full min-w-0 rounded-md border border-line bg-page px-3 py-2 text-base"
      >
        <option value="">Choose a member…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
