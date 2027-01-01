import { router } from "expo-router";
import { personArchive } from "../lib/person-archive";
import { timeline } from "../lib/timeline";
import { PersonArchive } from "./PersonArchive";
import { PersonSection } from "./PersonSection";
import { Card } from "./ui";

export function PersonStories({
  stories,
}: {
  stories: ReturnType<typeof personArchive>;
}) {
  return (
    <PersonSection
      first
      title="Historias"
      icon="book-open"
      summary={
        stories.length === 1 ? "1 recuerdo" : stories.length + " recuerdos"
      }
    >
      <PersonArchive sources={stories} tab="sources" />
    </PersonSection>
  );
}

export function PersonHistory({
  showStories,
  id,
  entries,
  sources,
}: {
  showStories: boolean;
  id: string;
  entries: ReturnType<typeof timeline>;
  sources: ReturnType<typeof personArchive>;
}) {
  const stories = showStories
    ? sources.filter((s) => "segments" in s.item)
    : [];
  const documents = sources.filter((s) => "text" in s.item);
  const dated = new Set(
    entries.map((e) => JSON.stringify([e.document, e.source, e.id])),
  );
  const additional = sources
    .map((source) => ({
      ...source,
      events: source.events.filter(
        ({ event }) =>
          !dated.has(
            JSON.stringify(["text" in source.item, source.item.id, event.id]),
          ),
      ),
    }))
    .filter((s) => s.events.length);
  const events = additional.flatMap((s) => s.events);

  if (!stories.length && !entries.length && !events.length && !documents.length)
    return null;
  return (
    <Card key={"archive-" + id} style={{ paddingVertical: 4, gap: 0 }}>
      {!!stories.length && <PersonStories stories={stories} />}
      {!!entries.length && (
        <PersonSection
          first={!stories.length}
          title="Cronología personal"
          icon="calendar"
          onNavigate={() =>
            router.push({ pathname: "/timeline", params: { personId: id } })
          }
        />
      )}
      {!!events.length && (
        <PersonSection
          first={!stories.length && !entries.length}
          title="Otros acontecimientos"
          icon="calendar"
          summary={
            events.length === 1
              ? "1 acontecimiento"
              : events.length + " acontecimientos"
          }
        >
          <PersonArchive sources={additional} tab="history" />
        </PersonSection>
      )}
      {!!documents.length && (
        <PersonSection
          first={!stories.length && !entries.length && !events.length}
          title="Archivos"
          icon="folder"
          summary={
            documents.length === 1
              ? "1 documento"
              : documents.length + " documentos"
          }
        >
          <PersonArchive sources={documents} tab="sources" />
        </PersonSection>
      )}
    </Card>
  );
}
