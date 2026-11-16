import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminAllowed } from "@/lib/admin";
import { readCandidates } from "./store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Candidate profiles", robots: { index: false, follow: false } };

const FILTERS = { all: "All", none: "No summary", draft: "Draft", reviewed: "Reviewed", photo: "With photo" } as const;
type Filter = keyof typeof FILTERS;

export default async function CandidatesAdminPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  if (!(await adminAllowed())) notFound();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const show: Filter = sp.show && sp.show in FILTERS ? (sp.show as Filter) : "all";

  const all = readCandidates();
  const rows = all.filter((c) => {
    if (q && !`${c.name} ${c.district} ${c.party}`.toLowerCase().includes(q)) return false;
    if (show === "none") return !c.bio;
    if (show === "draft") return !!c.bio && !c.reviewed;
    if (show === "reviewed") return !!c.bio && c.reviewed;
    if (show === "photo") return !!c.photo;
    return true;
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-4xl font-semibold">Candidate profiles</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          This editor only runs on your computer. Saves go to <code>data/vic/candidates.json</code> and <code>public/candidates/</code>. To publish them,
          commit and push. They appear on the live site after the next nightly ingest.
        </p>
      </header>
      <form className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-semibold">
          Name, district or party
          <input name="q" defaultValue={sp.q} className="field text-base font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Show
          <select name="show" defaultValue={show} className="field text-base font-normal">
            {Object.entries(FILTERS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </label>
        <button className="btn-primary">Filter</button>
      </form>
      <p className="text-ink-2" role="status">{rows.length} of {all.length} candidates</p>
      <table className="w-full text-left">
        <thead className="border-b border-rule text-sm">
          <tr><th className="py-2 pr-4">Candidate</th><th className="pr-4">District</th><th className="pr-4">Party</th><th className="pr-4">Summary</th><th>Photo</th></tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={`${c.district}|${c.name}`} className="border-b border-rule">
              <td className="py-2 pr-4">
                <Link className="link" href={`/admin/candidates/edit?${new URLSearchParams({ district: c.district, name: c.name })}`}>{c.name}</Link>
                {c.no_longer_listed && <span className="text-sm text-ink-2"> (no longer listed)</span>}
              </td>
              <td className="pr-4">{c.district}</td>
              <td className="pr-4">{c.party}</td>
              <td className="pr-4">{!c.bio ? "None" : c.reviewed ? "Reviewed" : "Draft"}</td>
              <td>{c.photo ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
