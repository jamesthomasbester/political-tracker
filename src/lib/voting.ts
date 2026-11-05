import { slugify } from "./format";

export type SourcedNote = { text: string; source: { label: string; url: string } };

/**
 * Practical voting information for a state election: data/vic/election.json, under "voting".
 * Every text and link lives there rather than in the page, with the date a person last checked
 * them against the electoral commission, so one edit updates all 88 district pages. Anything left
 * null isn't shown: the page never guesses a link or paraphrases voting instructions.
 */
export type VotingInfo = {
  /** When a person last checked everything below against the VEC; null until someone has. */
  checked: string | null;
  /** The VEC's guide to filling in both ballot papers. Always linked. */
  ballot_guide_url: string;
  /** The VEC's own words for each ballot paper, quoted exactly; null until copied from the guide. */
  assembly_instructions: string | null;
  council_instructions: string | null;
  /** Early, postal and election-day voting. */
  voting_options_url: string;
  /** Voting centres and registered how-to-vote cards. "{slug}" becomes the district's slug ("albert-park"). */
  voting_centres_url: string | null;
  how_to_vote_cards_url: string | null;
  notes: SourcedNote[];
};

/** A link for one district from a template such as "https://…/how-to-vote-cards/{slug}-district". */
export function districtUrl(template: string | null | undefined, district: string): string | null {
  return template ? template.replaceAll("{slug}", slugify(district)) : null;
}
