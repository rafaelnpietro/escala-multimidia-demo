import { createHash } from "node:crypto";
import { dateKey, type Section } from "./calendar";

export type VolunteerFields = {
  name: string;
  email: string;
  consent: boolean;
  active: boolean;
  sections: Section[];
  unavailable: string[];
};

export type VolunteerDraft = VolunteerFields & { id: string; version: string };

export function volunteerDraft(person: {
  id: string; name: string; email: string | null; active: boolean; consentAt: Date | null;
  sections: { section: Section }[]; unavailable: { date: Date }[];
}, today: string): VolunteerDraft {
  const fields = {
    name: person.name,
    email: person.email ?? "",
    consent: !!person.consentAt,
    active: person.active,
    sections: person.sections.map(row => row.section).sort(),
    unavailable: person.unavailable.map(row => dateKey(row.date)).filter(date => date >= today).sort(),
  };
  const version = createHash("sha256").update(JSON.stringify(fields)).digest("hex");
  return { id: person.id, version, ...fields };
}
