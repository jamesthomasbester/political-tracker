import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import fs from "node:fs";
import path from "node:path";
import { adminAllowed } from "@/lib/admin";
import type { HtvCardsFile } from "@/lib/htv-cards";
import { isClean, type HtvPreference } from "@/lib/htv-preferences";
import { readPreferences } from "./store";
import { reviewClean, saveCard } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Card preferences", robots: { index: false, follow: false } };

const STATUS: Record<HtvPreference["status"], string> = {
  complete: "Full order read",
  "first-only": "Only a 1",
  partial: "Partly read",
  unreadable: "Numbers are images",
  "not-on-card": "District's candidates not found",
};

type Ballot = { district: string; name: string; party: string; status: string; ballot_position: number | null };
const readJson = <T,>(f: string): T => JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.resolve(/*turbopackIgnore: true*/ "data/vic", f), "utf8"));

const needsWork = (p: HtvPreference) => !p.reviewed && (p.status !== "not-on-card" || p.method === "manual");

export default async function PreferencesAdminPage({ searchParams }: { searchParams: Promise<{ district?: string; error?: string; show?: string }> }) {
  if (!(await adminAllowed())) notFound();
  const sp = await searchParams;
  const file = readPreferences();
  if (!file) {
    return <p>No readings yet. Run <code>npx tsx scripts/vic/extract-htv-preferences.ts</code> first.</p>;
  }
  const cards = readJson<HtvCardsFile>("how-to-vote-cards.json").cards;
  const by = new Map(cards.map((c) => [`${c.district}|${c.number}`, c]));
  const districts = [...new Set(file.cards.map((p) => p.district))].sort();
  const district = sp.district && districts.includes(sp.district) ? sp.district : districts[0];
  const ballot = readJson<Ballot[]>("candidates.json")
    .filter((c) => c.status === "nominated" && c.district === district)
    .sort((a, b) => (a.ballot_position ?? 99) - (b.ballot_position ?? 99));
  const showAll = sp.show === "all";
  const here = file.cards.filter((p) => p.district === district && (showAll || p.status !== "not-on-card" || p.method === "manual"));
  const clean = here.filter(isClean).length;
  const cleanAll = file.cards.filter(isClean).length;
  const total = { reviewed: file.cards.filter((p) => p.reviewed).length, todo: file.cards.filter(needsWork).length };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-4xl font-semibold">How-to-vote card preferences</h1>
        <p className="mt-2 max-w-3xl text-ink-2">
          This editor only runs on your computer. Open each card, check the numbers against it, and mark it reviewed; only reviewed orders are published.
          Saves go to <code>data/vic/htv-preferences.json</code>. To publish, run <code>npm run ingest:vic</code> locally or commit and push for the nightly
          ingest. {total.reviewed} reviewed, {total.todo} still to check across all districts.
        </p>
        {sp.error && <p role="alert" className="mt-3 rounded-md border border-rule bg-surface-2 p-3 font-semibold">{sp.error}</p>}
      </header>

      <form className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          District
          <select name="district" defaultValue={district} className="field text-base font-normal">
            {districts.map((d) => {
              const todo = file.cards.filter((p) => p.district === d && needsWork(p)).length;
              return <option key={d} value={d}>{d}{todo ? ` (${todo} to check)` : ""}</option>;
            })}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="show" value="all" defaultChecked={showAll} /> Include cards that don&apos;t name this district&apos;s candidates
        </label>
        <button className="btn-primary">Show</button>
      </form>

      {cleanAll === 0 && (
        <p role="status" className="border-y border-rule py-3 text-sm text-ink-2">
          Every clean full order is marked reviewed. The cards below still need reading by hand: they were partly read, have numbers as images, or were flagged.
        </p>
      )}
      {cleanAll > 0 && (
        <form action={reviewClean} className="flex flex-wrap items-center gap-3 border-y border-rule py-3">
          <input type="hidden" name="district" value={district} />
          <p className="text-sm text-ink-2">
            Full orders read with nothing flagged: {clean} in {district}, {cleanAll} across all districts.
          </p>
          {clean > 0 && <button name="scope" value="district" className="btn-primary">Mark {district}&apos;s {clean} reviewed</button>}
          <button name="scope" value="all" className="link text-sm">Mark all {cleanAll} clean orders reviewed</button>
        </form>
      )}

      <ol className="space-y-6">
        {here.map((p) => {
          const card = by.get(`${p.district}|${p.number}`);
          const place = (name: string) => (p.order ? p.order.indexOf(name) + 1 || "" : "");
          return (
            <li key={p.number} id={`card-${p.number}`} className="border-t border-rule pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="font-semibold">
                  Card {p.number} · {card?.registered_by ?? "no longer listed"} <span className="font-normal text-ink-2">({card?.type ?? "?"})</span>
                </h2>
                <a className="link text-sm" href={p.url} target="_blank" rel="noreferrer">Open the card ↗</a>
              </div>
              <p className="text-sm text-ink-2">
                {STATUS[p.status]} · {p.method === "manual" ? "entered by hand" : "read from the PDF's text"} · {p.reviewed ? "Reviewed" : "Not reviewed"}
                {p.candidate ? ` · ${p.candidate}'s card` : ""}
              </p>
              {p.issues.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {p.issues.map((i) => <li key={i}>{i}</li>)}
                </ul>
              )}
              <form action={saveCard} className="mt-3">
                <input type="hidden" name="district" value={p.district} />
                <input type="hidden" name="number" value={p.number} />
                <table className="text-sm">
                  <tbody>
                    {ballot.map((c) => (
                      <tr key={c.name}>
                        <td className="py-0.5 pr-2">
                          <input type="hidden" name="name" value={c.name} />
                          <input name="box" defaultValue={String(place(c.name))} inputMode="numeric" aria-label={`Number for ${c.name}`} className="field w-14 text-center tabular" />
                        </td>
                        <td className="pr-4">{c.name}</td>
                        <td className="text-ink-2">{c.party}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-2 flex flex-wrap gap-3">
                  <button name="intent" value="review" className="btn-primary">Save and mark reviewed</button>
                  <button name="intent" value="save" className="link text-sm">Save without reviewing</button>
                </div>
                <p className="mt-1 text-xs text-ink-2">Number every box, or give only the 1. Clear every box if the card gives no order for {p.district}.</p>
              </form>
            </li>
          );
        })}
      </ol>
      {!here.length && <p className="text-ink-2">No cards to check in {district}. <Link className="link" href={`?district=${encodeURIComponent(district)}&show=all`}>Show every card</Link>.</p>}
    </div>
  );
}
