"use server";

import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { adminAllowed } from "@/lib/admin";
import { applyProfile, parsePermission, photoFileName, type Candidate } from "@/lib/candidate-edit";
import { PHOTO_DIR, readCandidates, saveCandidate } from "./store";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const PHOTO_SIZE = 256;

export type SaveState = {
  error?: string;
  saved?: boolean;
  /** What was typed, so a refused save doesn't lose it. */
  values?: { website: string; bio: string; sources: string; reviewed: boolean; credit: string; from: string; date: string; note: string };
};

const removePhotoFile = (photo: Candidate["photo"]) => {
  if (photo) fs.rmSync(/*turbopackIgnore: true*/ path.join(PHOTO_DIR, path.basename(photo.file)), { force: true });
};

export async function saveProfile(_previous: SaveState, form: FormData): Promise<SaveState> {
  if (!(await adminAllowed())) return { error: "The editor only runs in local development." };

  const text = (key: string) => String(form.get(key) ?? "");
  const values = {
    website: text("website"),
    bio: text("bio"),
    sources: text("sources"),
    reviewed: form.get("reviewed") === "on",
    credit: text("credit"),
    from: text("from"),
    date: text("date"),
    note: text("note"),
  };
  const refuse = (error: string): SaveState => ({ error, values });

  const candidate = readCandidates().find((c) => c.district === text("district") && c.name === text("name"));
  if (!candidate) return refuse("That candidate is no longer in the file.");

  const result = applyProfile(candidate, values);
  if (!result.candidate) return refuse(result.error);
  const updated = result.candidate;

  const upload = form.get("photo");
  const hasUpload = upload instanceof File && upload.size > 0;
  const removing = form.get("removePhoto") === "on";
  if (hasUpload && removing) return refuse("Choose either a new photo or removing the photo, not both.");

  if (hasUpload) {
    if (upload.size > MAX_UPLOAD_BYTES) return refuse("That photo is over 5 MB.");
    const permission = parsePermission(values);
    if (!permission.permission) return refuse(permission.error);
    const credit = values.credit.trim();
    if (!credit) return refuse("A photo needs a credit to show on the site, such as “Supplied by the candidate”.");

    // Re-encoding also strips metadata from the original, such as where it was taken.
    const sharp = (await import("sharp")).default;
    let image: Buffer;
    try {
      image = await sharp(Buffer.from(await upload.arrayBuffer()))
        .rotate()
        .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: "cover", position: "top" })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      return refuse("That file couldn't be read as an image. Use a JPEG, PNG or WebP.");
    }
    const name = photoFileName(candidate.district, candidate.name, createHash("sha256").update(image).digest("hex"));
    fs.mkdirSync(/*turbopackIgnore: true*/ PHOTO_DIR, { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ path.join(PHOTO_DIR, name), image);
    if (candidate.photo && path.basename(candidate.photo.file) !== name) removePhotoFile(candidate.photo);
    updated.photo = { file: `/candidates/${name}`, credit, permission: permission.permission };
  } else if (removing) {
    removePhotoFile(candidate.photo);
    delete updated.photo;
  } else if (candidate.photo) {
    const credit = values.credit.trim();
    if (!credit) return refuse("A photo needs a credit to show on the site.");
    const permission = parsePermission(values);
    if (!permission.permission) return refuse(permission.error);
    updated.photo = { ...candidate.photo, credit, permission: permission.permission };
  }

  saveCandidate(updated);
  // Sends the form what's now stored, so the next save can't put old values back.
  revalidatePath("/admin/candidates/edit");
  return { saved: true };
}
