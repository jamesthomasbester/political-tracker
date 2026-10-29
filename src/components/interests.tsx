import { holderLabel } from "@/lib/format";

export function HolderTag({ holder }: { holder: string }) {
  const label = holderLabel(holder);
  if (!label) return null;
  return (
    <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-xs whitespace-nowrap text-ink-2">{label}</span>
  );
}

/** Shown whenever a statement was transcribed from a handwritten scan and not yet checked by a person. */
export function UnverifiedNotice({ sourceUrl }: { sourceUrl: string | null }) {
  return (
    <div role="note" className="card flex gap-3 border-l-4 p-4 text-sm" style={{ borderLeftColor: "var(--axis)" }}>
      <span aria-hidden className="text-lg leading-none">⚠</span>
      <div>
        <strong>Not yet verified.</strong> This member lodged a handwritten statement. It was transcribed automatically
        and hasn&apos;t been checked against the original by a person yet, so some entries may be wrong.{" "}
        {sourceUrl && (
          <>
            <a className="link" href={sourceUrl}>
              Check the original document
            </a>
            .
          </>
        )}
      </div>
    </div>
  );
}

export const INTERESTS_CREDIT = (
  <>
    Register data from{" "}
    <a className="link" href="https://anucybernetics.github.io/peculiar-interests/">
      Peculiar Interests
    </a>{" "}
    (ANU Cybernetic Studio, CC BY 4.0), extracted from the official House and Senate registers.
  </>
);
