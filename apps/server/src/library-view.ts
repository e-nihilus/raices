import { aliasInfo } from "./alias-info.ts";
import {
  familySegments,
  overlapsAssistant,
  citationIssue,
  identityIndex,
  indexIdentityChoices,
  normalizeName,
  readMarks,
  uniqueFamilyLinks,
  type Library,
  type Person,
} from "@raices/shared";
import { proposeSummary } from "./branch-evidence.ts";
import type { Row } from "./db.ts";
import { documentCandidates, documentClaimError } from "./document-review.ts";
import { selectHighlights } from "./highlights.ts";
import type { LibraryRows } from "./library-query.ts";

export const personFrom = (p: Row): Person => ({
  id: p.id,
  name: p.name,
  aliases: JSON.parse(p.aliases),
  ...(p.alias_details
    ? { aliasInfo: aliasInfo(JSON.parse(p.aliases), p.alias_details) }
    : {}),
  candidateIds: JSON.parse(p.candidate_ids),
});
export function resolveReferencePerson(
  people: Person[],
  profileName: string | null,
  username: string | null,
): string | null {
  if (profileName) {
    const matches = people.filter(
      (person) => normalizeName(person.name) === normalizeName(profileName),
    );
    if (matches.length === 1) return matches[0].id;
    return null;
  }
  const usernameKey = normalizeName(username || "").replace(
    /[^\p{L}\p{N}]/gu,
    "",
  );
  if (usernameKey.length < 5) return null;
  const matches = people.filter((person) => {
    const parts = normalizeName(person.name).split(" ").filter(Boolean);
    if (parts.length < 2) return false;
    const compact = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, "");
    return (
      compact(parts.join("")) === usernameKey ||
      compact(parts.slice(0, 2).join("")) === usernameKey
    );
  });
  return matches.length === 1 ? matches[0].id : null;
}

export function buildLibrary({
  userId,
  conversations,
  personRows,
  pendingRows,
  audioRows,
  manualRows,
  documentPersonRows,
  explicitReference,
  documents,
  rows,
  account,
  passages,
  files,
  permissions,
}: LibraryRows): Library {
  const people = personRows.map(personFrom);
  const pendingIds = new Set(pendingRows.map((row) => row.person_id));
  const citationIds = new Set(
    audioRows.filter((r) => r.id !== r.anchor_id).map((r) => r.id),
  );
  const audioLinks = audioRows.map((r) => ({
    id: r.id,
    fromId: r.person_a,
    toId: r.person_b,
    type: r.type,
    claimId: r.claim_id,
  }));
  const relationships = audioLinks.filter(
    (r) => !pendingIds.has(r.fromId) && !pendingIds.has(r.toId),
  );
  const manualRelationships = manualRows.map((r) => ({
    id: r.id,
    fromId: r.person_a,
    toId: r.person_b,
    type: r.type,
    claimId: "",
  }));
  relationships.push(...manualRelationships);
  const documentOnlyIds = new Set(
    documentPersonRows.map((row) => row.person_id),
  );
  const visibleIds = new Set(
    people
      .filter((person) => !documentOnlyIds.has(person.id))
      .map((person) => person.id),
  );
  for (const relation of relationships) {
    visibleIds.add(relation.fromId);
    visibleIds.add(relation.toId);
  }
  const result: Library = { people: [], conversations: [], relationships };
  for (const conversation of conversations) {
    for (const claim of rows.claims(conversation.id)) {
      if (claim.person_id != null) visibleIds.add(claim.person_id);
    }
    for (const event of rows.events.rows(conversation.id)) {
      for (const participant of rows.events.people(event.id))
        visibleIds.add(participant.person_id);
    }
  }
  result.documents = [];
  for (const d of documents) {
    const documentRelationships = rows.relationships(d.id).map((r) => ({
      id: r.id,
      fromId: r.person_a,
      toId: r.person_b,
      type: r.type,
      claimId: r.claim_id,
      sourceDocumentId: d.id,
    }));
    const documentClaims = rows.documentClaims(d.id);
    const confirmed = documentClaims.filter(
      (row) => row.certainty === "confirmed",
    );
    const confirmedClaims = new Set(
      confirmed.map((row) => {
        if (row.person_id) visibleIds.add(row.person_id);
        return row.id;
      }),
    );
    for (const relation of documentRelationships) {
      if (
        !confirmedClaims.has(relation.claimId) ||
        pendingIds.has(relation.fromId) ||
        pendingIds.has(relation.toId)
      )
        continue;
      result.relationships!.push(relation);
      visibleIds.add(relation.fromId);
      visibleIds.add(relation.toId);
    }
    const documentEvents = [];
    for (const event of rows.documentEvents.rows(d.id))
      documentEvents.push({
        id: event.id,
        description: event.description,
        type: event.type,
        year: event.year,
        place: event.place,
        certainty: event.certainty,
        personIds: rows.documentEvents.people(event.id).map((p) => p.person_id),
        claimIds: rows.documentEvents.claims(event.id).map((c) => c.claim_id),
      });
    const detections = rows.detections(d.id);
    result.documents.push({
      approximateDate: d.approximate_date ?? undefined,
      author: d.author ?? undefined,
      perspectiveId: d.perspective_id ?? undefined,
      approvedIds: confirmed
        .filter((row) => row.approved != null)
        .map((row) => row.id),
      exclusions: rows.exclusions(d.id).map((x) => ({
        kind: x.kind,
        ordinal: x.ordinal,
        label: x.label,
        reason: x.reason,
      })),
      detections: detections.map((x) => ({
        id: x.detection_id,
        name: x.original_name,
        targetId: x.target_id,
        decision: x.decision,
      })),
      id: d.id,
      title: d.title,
      kind: d.kind,
      fileName: d.file_name,
      mimeType: d.mime_type,
      createdAt: d.created_at,
      status: d.status,
      summary: d.summary,
      text: d.extracted_text,
      originalText: d.original !== d.extracted_text ? d.original : undefined,
      origin: d.origin ?? undefined,
      error: d.error,
      personIds: rows.documentPeople(d.id).map((p) => p.person_id),
      people: rows.peopleByName(d.id).map(personFrom),
      claims: documentClaims.map((c) => ({
        id: c.id,
        personId: c.person_id,
        quote: c.quote,
        originalQuote:
          c.original_quote !== c.quote ? c.original_quote : undefined,
        originalStatement:
          c.original_statement !== c.statement
            ? c.original_statement
            : undefined,
        statement: c.statement,
        certainty: c.certainty,
      })),
      relationships: documentRelationships,
      events: documentEvents,
    });
  }
  result.relationships = uniqueFamilyLinks(
    result.relationships!.sort(
      (a, b) => Number(citationIds.has(a.id)) - Number(citationIds.has(b.id)),
    ),
  );
  result.people = people.filter(
    (person) => visibleIds.has(person.id) && !pendingIds.has(person.id),
  );
  const visible = new Set(result.people.map((p) => p.id));
  const overrides = personRows.filter(
    (row) => row.gender_override && visible.has(row.id),
  );
  if (overrides.length)
    result.genderOverrides = Object.fromEntries(
      overrides.map((row) => [row.id, row.gender_override]),
    );
  const dated = personRows.filter(
    (row) => row.birth_date && visible.has(row.id),
  );
  if (dated.length)
    result.birthdays = Object.fromEntries(
      dated.map((row) => [row.id, row.birth_date]),
    );
  for (const doc of result.documents) {
    for (const person of doc.people || []) {
      if (visible.has(person.id)) continue;
      person.matches = documentCandidates(
        person,
        doc.relationships,
        result.people,
        result.relationships,
      );
      person.candidateIds = person.matches.map((m) => m.id);
    }
    for (const claim of doc.claims) {
      if (claim.certainty === "confirmed") continue;
      const links = doc.relationships.filter((r) => r.claimId === claim.id);
      const involved = links.flatMap((r) => [r.fromId, r.toId]);
      if (claim.personId) involved.push(claim.personId);
      const issue = doc.detections?.length
        ? citationIssue(
            doc.originalText ?? doc.text,
            claim.originalQuote ?? claim.quote,
            involved,
            doc.detections,
          )
        : undefined;
      claim.reviewReason =
        issue ??
        documentClaimError(
          claim.personId,
          links,
          result.people,
          result.relationships,
          claim.certainty,
        );
    }
  }
  if (userId) {
    const profileName =
      account?.first_name && account?.surname1
        ? [account.first_name, account.surname1, account.surname2]
            .filter(Boolean)
            .join(" ")
        : null;
    result.referencePersonId = result.people.some(
      (person) => person.id === explicitReference,
    )
      ? explicitReference
      : resolveReferencePerson(
          result.people,
          profileName,
          account?.username || null,
        );
  }
  for (const c of conversations) {
    const segments = rows.segments(c.id).map((s) => ({
      id: s.id,
      start: s.start_time,
      end: s.end_time,
      text: s.text,
      originalText: s.original !== s.text ? s.original : undefined,
      origin: s.origin ?? undefined,
      speaker: s.speaker,
      voiceOverride: s.revision
        ? {
            personId: visible.has(s.override_id) ? s.override_id : null,
            inherit: !!s.inherit,
            revision: s.revision,
          }
        : undefined,
    }));
    const claims = rows.claims(c.id).map((x) => ({
      id: x.id,
      conversationId: c.id,
      personId: x.person_id,
      segmentId: x.segment_id,
      ...(x.block_reason && { blockReason: x.block_reason }),
      quote: x.quote,
      quoteOrigin: x.quote_origin ?? undefined,
      originalQuote:
        x.original_quote != null && x.original_quote !== x.quote
          ? x.original_quote
          : undefined,
      originalStatement:
        x.original_statement !== x.statement ? x.original_statement : undefined,
      statement: x.statement,
      certainty: x.certainty,
    }));
    const events = [];
    for (const e of rows.events.rows(c.id)) {
      events.push({
        id: e.id,
        conversationId: c.id,
        description: e.description,
        type: e.type,
        year: e.year,
        place: e.place,
        certainty: e.certainty,
        personIds: rows.events.people(e.id).map((x) => x.person_id),
        claimIds: rows.events.claims(e.id).map((x) => x.claim_id),
      });
    }
    const claimIds = new Set(claims.map((claim) => claim.id));
    const speakers = rows.speakers(c.id);
    const participants = rows.participants(c.id);
    const history = rows.history(c.id);
    const marks = readMarks(c.bookmarks);
    result.conversations.push({
      ...(c.comparison && { interviewComparison: JSON.parse(c.comparison) }),
      ...(!c.keep_audio && { audioAvailable: false }),
      ...(c.keep_audio &&
        Number(c.original_count) > 0 && {
          originalCount: Number(c.original_count),
        }),
      participantIds: participants
        .map((r) => r.person_id)
        .filter((id) => visible.has(id)),
      summaryProposal: proposeSummary(c.summary, segments),
      summaryHistory: history.map((r) => ({
        revision: r.revision,
        previous: r.previous_summary,
        accepted: r.accepted_summary,
        createdAt: r.created_at,
      })),
      speakers: speakers.map((row) => ({
        label: row.speaker,
        personId: visible.has(row.person_id) ? row.person_id : null,
        revision: row.revision,
      })),
      pendingLinks: audioLinks.filter(
        (r) =>
          claimIds.has(r.claimId) &&
          (pendingIds.has(r.fromId) || pendingIds.has(r.toId)),
      ),
      evidenceLinks: relationships.filter((link) => claimIds.has(link.claimId)),
      id: c.id,
      title: c.title,
      createdAt: c.created_at,
      duration: c.duration,
      status: c.status,
      summary: c.summary,
      error: c.error,
      ...(!c.keep_audio &&
        c.status === "failed" &&
        !c.has_progress && {
          canRetry: false,
          error:
            "No se pudo guardar la transcripción. Se ha solicitado el borrado del audio temporal. Si conservas el original, vuelve a importarlo.",
        }),
      mimeType: c.mime_type,
      ...marks,
      ...(c.status === "ready" &&
        c.extraction && {
          highlights: selectHighlights(
            familySegments(segments, marks.assistantRanges).filter(
              (s) =>
                s.start >= 0 &&
                (!c.duration || s.start < c.duration) &&
                s.end > s.start,
            ),
            marks.bookmarks.filter(
              (start) =>
                (!c.duration || start < c.duration) &&
                !overlapsAssistant(
                  { start, end: start },
                  marks.assistantRanges ?? [],
                ),
            ),
            JSON.parse(c.extraction)?.highlights,
          ),
        }),
      segments,
      claims,
      events,
      pendingPeople: people.filter((person) =>
        pendingRows.some(
          (row) => row.person_id === person.id && row.conversation_id === c.id,
        ),
      ),
    });
  }
  const rank = identityIndex(result);
  for (const c of result.conversations)
    for (const p of c.pendingPeople ?? []) {
      p.matches = rank(p, c.pendingLinks ?? []);
    }
  for (const d of result.documents ?? [])
    for (const p of d.people ?? []) {
      if (!visible.has(p.id)) p.matches = rank(p, d.relationships);
    }
  const candidates = indexIdentityChoices(result.people);
  for (const p of result.people) {
    const choices = candidates(p);
    if (choices.length)
      p.matches = rank(p, result.relationships ?? [], choices);
  }
  const locations = new Map(passages.map((row) => [row.claim_id, row]));
  for (const doc of result.documents ?? []) {
    const digest = files.find((f) => f.document_id === doc.id)?.digest;
    if (digest)
      doc.identicalFiles = files
        .filter((f) => f.digest === digest && f.document_id !== doc.id)
        .map((f) => f.document_id);
    for (const c of doc.claims) {
      const row = locations.get(c.id);
      if (row) {
        c.passages = JSON.parse(row.passages);
        c.passageRevision = row.revision;
      }
    }
  }
  if (userId) {
    const byId = new Map(permissions.map((r) => [r.id, r]));
    for (const item of [...result.conversations, ...(result.documents ?? [])]) {
      const row = byId.get(
        ("segments" in item ? "audio:" : "document:") + item.id,
      );
      if (row)
        item.media = {
          revision: row.revision,
          policy: row.policy,
          canEdit: row.manager === userId,
          tags: JSON.parse(row.tags),
          subjects: JSON.parse(row.subjects).filter((id: string) =>
            visible.has(id),
          ),
        };
    }
  }
  return result;
}

export function flagEvidenceConflicts(result: Library) {
  for (const doc of result.documents ?? []) {
    for (const claim of doc.claims) {
      if (
        claim.evidence?.annotated &&
        (claim.evidence.review === "contradictory" ||
          claim.evidence.reasoning === "hypothesis" ||
          claim.evidence.stale)
      )
        claim.reviewReason = "Revisa la evidencia antes de confirmar.";
    }
  }
  return result;
}
