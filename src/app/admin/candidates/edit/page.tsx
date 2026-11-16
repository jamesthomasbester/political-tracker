import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminAllowed } from "@/lib/admin";
import { formatSources } from "@/lib/candidate-edit";
import { slugify } from "@/lib/format";
import { listStateElections } from "@/lib/state";
import { readCandidates } from "../store";
import { ProfileForm } from "./ProfileForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit candidate", robots: { index: false, follow: false } };

export default async function EditCandidatePage({ searchParams }: { searchParams: Promise<{ district?: string; name?: string }> }) {
  if (!(await adminAllowed())) notFound();
  const { district, name } = await searchParams;
  const candidate = readCandidates().find((c) => c.district === district && c.name === name);
  if (!candidate) notFound();
  const election = listStateElections()[0];

  return (
    <div className="space-y-6">
      <header>
        <Link className="link text-sm" href="/admin/candidates">All candidates</Link>
        <h1 className="serif mt-2 text-4xl font-semibold">{candidate.name}</h1>
        <p className="text-ink-2">
          {candidate.party} · {candidate.district}
          {election && (
            <>
              {" · "}
              <a className="link" href={`/elections/${election.id}/${slugify(candidate.district)}`} target="_blank" rel="noopener">View their district page</a>
            </>
          )}
        </p>
      </header>
      <ProfileForm
        district={candidate.district}
        name={candidate.name}
        website={candidate.website ?? ""}
        bio={candidate.bio ?? ""}
        sources={formatSources(candidate.sources)}
        reviewed={candidate.reviewed}
        photo={candidate.photo ? { file: candidate.photo.file, credit: candidate.photo.credit, ...candidate.photo.permission } : null}
      />
    </div>
  );
}
