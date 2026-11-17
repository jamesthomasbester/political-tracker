"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminAllowed } from "@/lib/admin";
import { isClean, orderFromNumbers } from "@/lib/htv-preferences";
import { readPreferences, savePreferences } from "./store";

const back = (district: string, extra: Record<string, string> = {}) => `/admin/preferences?${new URLSearchParams({ district, ...extra })}`;

/** Saves one card: as read, or with the numbers typed from the card, reviewed or not. */
export async function saveCard(form: FormData) {
  if (!(await adminAllowed())) throw new Error("The editor only runs in local development.");
  const district = String(form.get("district"));
  const number = Number(form.get("number"));
  const names = form.getAll("name").map(String);
  const typed = form.getAll("box").map(String);
  const reviewed = form.get("intent") === "review";
  const card = readPreferences()?.cards.find((p) => p.district === district && p.number === number);
  if (!card) redirect(back(district, { error: `Card ${number} is no longer in the file.` }));

  if (typed.every((t) => !t.trim())) {
    // Nothing typed: the card gives no order for this district, or can't be read.
    savePreferences([{ ...card, order: null, status: card.status === "complete" || card.status === "first-only" ? "partial" : card.status, method: "manual", reviewed: false }]);
  } else {
    const result = orderFromNumbers(names, typed);
    if ("error" in result) redirect(back(district, { error: `Card ${number}: ${result.error}`, card: String(number) }));
    const same = card.order?.join("|") === result.order.join("|") && card.status === result.status;
    savePreferences([{ ...card, ...result, issues: same ? card.issues : [], method: same ? card.method : "manual", reviewed }]);
  }
  revalidatePath("/admin/preferences");
  redirect(`${back(district)}#card-${number}`);
}

/** Marks the clean readings as reviewed: in one district, or, with "all", in every district. */
export async function reviewClean(form: FormData) {
  if (!(await adminAllowed())) throw new Error("The editor only runs in local development.");
  const district = String(form.get("district"));
  const everywhere = form.get("scope") === "all";
  const cards = readPreferences()?.cards ?? [];
  savePreferences(cards.filter((p) => isClean(p) && (everywhere || p.district === district)).map((p) => ({ ...p, reviewed: true })));
  revalidatePath("/admin/preferences");
  redirect(back(district));
}
