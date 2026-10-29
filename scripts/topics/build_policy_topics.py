"""
Drafts data/policy-topics.json: a topic for each They Vote For You policy, so
long policy lists can be grouped. TVFY has no topic taxonomy, so this is a
transparent keyword draft, not a reviewed classification:

- rules are ordered and the first match wins;
- anything no rule matches is left uncategorised;
- the output is marked "draft" and the site labels it as such.

    python3 scripts/topics/build_policy_topics.py

Review the printed groups, move policies by editing "overrides", and set
"status" to "reviewed" only once a person has checked every assignment.
"""
import json
import re
import sqlite3
from pathlib import Path

OUT = Path("data/policy-topics.json")

RULES = [
    ("Parliamentary procedure", r"\(procedural\)"),
    ("First Nations", r"aboriginal|indigenous|uluru|native title|closing the gap|intervention in the northern territory|australia day|voice to parliament"),
    ("Immigration and asylum", r"asylum|refugee|immigration detention|manus|nauru|offshore processing|regional processing|\bboats?\b|visas?\b|citizenship|travel ban|family reunification|medical transfers"),
    ("Defence and security", r"defence|military|afghanistan|iraq war|submarine|cluster munitions|foreign interference|intelligence services|surveillance|encryption|telecommunications|terrorism|detention orders|supervision orders|exclusion orders"),
    ("Climate, energy and environment", r"climate|carbon|emission|renewable|\bcoal\b|fossil|\bgas\b|net zero|global warming|paris climate|\barena\b|nuclear|uranium|oil mining|great barrier reef|marine conservation|whales|forest|logging|timber|biodiversity|extinction|air pollution|waste in|fresh water|murray|environment|fishing|liverpool plains|galilee|vehicle efficiency"),
    ("Health", r"medic|dental|abortion|tobacco|vapes|pill testing|euthanasia|stem cell|gender affirming|covid vaccine|private health|cannabis|sanitary|quarantine"),
    ("Education", r"universit|hecs|student|school|tafe|chaplaincy|humanities|apprentice|postgraduate|placements"),
    ("Housing", r"housing|build to rent|homeless"),
    ("Welfare and social services", r"welfare|newstart|youth allowance|age pension|cashless debit|income management|\bndis\b|childcare|paid parental leave|jobkeeper|youth jobs path|gold travel pass"),
    ("Work and industrial relations", r"workplace|union|wage|pay secrecy|penalty rates|gig workers|\babcc\b|cfmeu|gender pay gap"),
    ("Integrity and democracy", r"corruption|transparen|donations to political|entitlements|electoral reform|freedom of information|whistleblower|lobbying|eligibility|deepfake|political communication|parliamentary scrutiny|government data|governor-general|local government in the constitution|self-governance of the territories|christian porter|queensland government administration|research funding grants|procedural fairness"),
    ("Justice and rights", r"gun control|mandatory minimum|hate speech|hate symbols|privacy|breach of data|scrutiny of intelligence|revenge porn|declared area|pepper spray|legal aid|family court|digital id|same-sex|lgbti|transgender|couples|religious freedom|18c|multiculturalism|reproductive|protected attribute"),
    ("Economy, tax and trade", r"\btax|debt limit|privatis|competition|price gouging|foreign ownership|free trade|trans-pacific|trade agreements|franchisees|consumer protection|rent tax|industry|dairy|shipping|film and tv|bulk wheat|natural resource wealth|passenger movement|import|financial return|big business|china-australia"),
]

def main():
    existing = json.loads(OUT.read_text()) if OUT.exists() else {}
    overrides = existing.get("overrides", {})
    db = sqlite3.connect("file:data/tracker.db?mode=ro", uri=True)
    policies = db.execute("SELECT id, name FROM policies ORDER BY name").fetchall()

    assignments, groups, uncategorised = {}, {}, []
    for pid, name in policies:
        topic = overrides.get(str(pid)) or next((t for t, rx in RULES if re.search(rx, name, re.I)), None)
        if topic:
            assignments[str(pid)] = topic
            groups.setdefault(topic, []).append(name)
        else:
            uncategorised.append(name)

    OUT.write_text(json.dumps({
        "status": existing.get("status", "draft"),
        "method": "Keyword rules in scripts/topics/build_policy_topics.py; first matching rule wins; unmatched policies are uncategorised. Edit 'overrides' to move a policy.",
        "topics": [t for t, _ in RULES],
        "overrides": overrides,
        "assignments": assignments,
    }, indent=1, ensure_ascii=False) + "\n")
    for t, names in groups.items():
        print(f"\n## {t} ({len(names)})\n  " + "\n  ".join(names))
    print(f"\n## Uncategorised ({len(uncategorised)})\n  " + "\n  ".join(uncategorised))

if __name__ == "__main__":
    main()
