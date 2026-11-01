"use client";

import Link from "next/link";
import { useState } from "react";
import { PartyBadge } from "./viz";

type Voter = { id: number; first_name: string; last_name: string; party: string; electorate: string; vote: string };

const INITIAL = 30;

/** Aye and No member lists with a shared name/party/electorate filter. */
export function VoteLists({ ayes, noes }: { ayes: Voter[]; noes: Voter[] }) {
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState(false);
  const needle = q.trim().toLowerCase();
  const match = (v: Voter) =>
    !needle || `${v.first_name} ${v.last_name} ${v.party} ${v.electorate}`.toLowerCase().includes(needle);

  return (
    <div>
      <label className="flex max-w-sm flex-col gap-1 text-sm">
        <span className="text-ink-2">Find a member</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Name, party or electorate"
          className="rounded-md border border-line bg-page px-3 py-2 text-base"
        />
      </label>
      <div className="mt-5 grid gap-8 md:grid-cols-2">
        {[
          ["Aye", ayes],
          ["No", noes],
        ].map(([label, group]) => {
          const list = (group as Voter[]).filter(match);
          const shown = expanded || needle ? list : list.slice(0, INITIAL);
          return (
            <section key={label as string} aria-label={`${label} votes`}>
              <h3 className="border-b border-line pb-2 font-semibold">
                {label as string} <span className="font-normal text-ink-2 tabular">· {list.length}{needle ? ` of ${(group as Voter[]).length}` : ""}</span>
              </h3>
              {list.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{needle ? "No members match." : "Nobody voted this way."}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {shown.map((v) => (
                    <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
                      <Link href={`/members/${v.id}`} className="link">
                        {`${v.first_name} ${v.last_name}`}
                      </Link>
                      <span className="flex items-center gap-2 text-ink-2">
                        {v.electorate} · <PartyBadge name={v.party} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {!needle && !expanded && Math.max(ayes.length, noes.length) > INITIAL && (
        <button onClick={() => setExpanded(true)} className="mt-4 min-h-11 rounded-md border border-line px-4 text-sm hover:border-ink-2">
          Show all {ayes.length + noes.length} members
        </button>
      )}
    </div>
  );
}
