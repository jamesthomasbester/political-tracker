"use client";

import { useActionState } from "react";
import { saveProfile, type SaveState } from "../actions";
import { MAX_BIO_LENGTH } from "@/lib/candidate-edit";

type Props = {
  district: string;
  name: string;
  website: string;
  bio: string;
  sources: string;
  reviewed: boolean;
  photo: { file: string; credit: string; from: string; date: string; note: string } | null;
};

export function ProfileForm(props: Props) {
  const [state, action, saving] = useActionState<SaveState, FormData>(saveProfile, {});
  const v = state.values;
  const photo = props.photo;

  return (
    // Remounting after each save or refusal shows what's now stored, or what was typed.
    <form key={JSON.stringify(state)} action={action} className="max-w-2xl space-y-6">
      <input type="hidden" name="district" value={props.district} />
      <input type="hidden" name="name" value={props.name} />

      {state.error && <p role="alert" className="rounded-md border border-rule bg-surface-2 p-3 font-semibold">{state.error}</p>}
      {state.saved && <p role="status" className="rounded-md border border-rule bg-surface-2 p-3 font-semibold">Saved. It&apos;s on your local site now, and goes live after you commit, push and the next ingest runs.</p>}

      <label className="block space-y-1">
        <span className="font-semibold">Campaign website</span>
        <input name="website" type="url" defaultValue={v?.website ?? props.website} placeholder="https://" className="field w-full" />
        <span className="block text-sm text-ink-2">Leave empty to remove the link.</span>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold">Summary</span>
        <textarea name="bio" rows={5} maxLength={MAX_BIO_LENGTH} defaultValue={v?.bio ?? props.bio} className="field w-full py-2" />
        <span className="block text-sm text-ink-2">Factual and in our own words, up to {MAX_BIO_LENGTH} characters.</span>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold">Sources</span>
        <textarea name="sources" rows={4} defaultValue={v?.sources ?? props.sources} placeholder="VEC: Moonee Valley councillors | https://www.vec.vic.gov.au/..." className="field w-full py-2 font-mono text-sm" />
        <span className="block text-sm text-ink-2">One per line, as a label, then |, then the web address. A summary needs at least one.</span>
      </label>

      <label className="flex items-start gap-2">
        <input name="reviewed" type="checkbox" defaultChecked={v?.reviewed ?? props.reviewed} className="mt-1.5" />
        <span>
          <span className="font-semibold">I&apos;ve checked this summary against its sources</span>
          <span className="block text-sm text-ink-2">Until this is ticked, the site labels it a draft.</span>
        </span>
      </label>

      <fieldset className="space-y-4 border-t border-rule pt-5">
        <legend className="serif text-2xl font-semibold">Photo</legend>
        <p className="text-ink-2">Only add a photo the candidate has given permission to use. It&apos;s cropped to a square and its metadata is removed.</p>
        {photo && (
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
            <img src={photo.file} alt="Current photo" width={96} height={96} className="rounded-md" />
            <label className="flex items-center gap-2">
              <input name="removePhoto" type="checkbox" />
              Remove this photo
            </label>
          </div>
        )}
        <label className="block space-y-1">
          <span className="font-semibold">{photo ? "Replace with" : "Upload"}</span>
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="block w-full" />
          <span className="block text-sm text-ink-2">JPEG, PNG or WebP, up to 5 MB.</span>
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">Credit shown on the site</span>
          <input name="credit" defaultValue={v?.credit ?? photo?.credit ?? "Supplied by the candidate"} className="field w-full" />
        </label>
        <p className="font-semibold">Record of permission (not shown on the site)</p>
        <label className="block space-y-1">
          <span>Who gave permission</span>
          <input name="from" defaultValue={v?.from ?? photo?.from ?? ""} className="field w-full" />
        </label>
        <label className="block space-y-1">
          <span>Date given</span>
          <input name="date" type="date" defaultValue={v?.date ?? photo?.date ?? ""} className="field" />
        </label>
        <label className="block space-y-1">
          <span>How it was given</span>
          <input name="note" defaultValue={v?.note ?? photo?.note ?? ""} placeholder="e.g. Email from the campaign office to support@" className="field w-full" />
        </label>
      </fieldset>

      <button disabled={saving} className="btn-primary">{saving ? "Saving…" : "Save profile"}</button>
    </form>
  );
}
