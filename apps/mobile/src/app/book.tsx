import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Platform, View } from "react-native";
import { useIsFocused } from "expo-router";
import {
  normalizeName,
  bookKey,
  linkedPeople,
  type LifeStory,
} from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { useDeviceLocked } from "../components/DeviceLock";
import { Button, Card, Copy, Field, Screen, styles } from "../components/ui";
import { Choices } from "../components/MemoryOptions";
import { ApiError, request, requireAccount } from "../lib/api";
import { shareCopy } from "../lib/audio-files";
import {
  bookChoices,
  bookHtml,
  buildBook,
  changedBook,
  types,
  validateBook,
  validPhoto,
  type BookChoice,
  type Block,
  type Book,
  type Selection,
} from "../lib/memory-book";

type Preview = {
  selection: Selection;
  book: Book;
  images: Map<string, string>;
};
export default function MemoryBook() {
  const { user, demo } = useLibrary();
  return user && !demo ? (
    <Editor key={user} user={user} />
  ) : (
    <Screen title="Libro de recuerdos" back>
      <Copy>Abre tu biblioteca personal para preparar un libro.</Copy>
    </Screen>
  );
}
function Editor({ user }: { user: string }) {
  const lib = useLibrary();
  const [selection, set] = useState<Selection>({ keys: [], title: "" });
  const [automatic, setAutomatic] = useState(false);
  const [personId, pick] = useState("");
  const [personQuery, findPerson] = useState("");
  const [personLimit, morePeople] = useState(8);
  const [reviewPermissions, review] = useState<BookChoice[] | null>(null);
  const choices = useMemo(
    () => bookChoices(lib.data, selection.keys, true),
    [lib.data, selection.keys],
  );
  const candidates = useMemo(() => {
    const byKey = new Map(choices.map((c) => [c.key, c]));
    const pieces = new Map<string, BookChoice[]>();
    for (const piece of [
      ...lib.data.conversations,
      ...(lib.data.documents ?? []),
    ]) {
      const choice = byKey.get(bookKey(piece));
      if (!choice || choice.blocked) continue;
      for (const id of linkedPeople(piece)) {
        const list = pieces.get(id) ?? [];
        list.push(choice);
        pieces.set(id, list);
      }
    }
    return lib.data.people
      .flatMap((p) => {
        const list = pieces.get(p.id);
        return list
          ? [
              {
                ...p,
                titles: list.map((c) => c.label),
                pending: list.filter((c) => c.permission),
              },
            ]
          : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [lib.data, choices]);
  const chosen = candidates.find((p) => p.id === personId);
  const people = candidates.filter((p) =>
    [p.name, ...p.aliases].some((n) =>
      normalizeName(n).includes(normalizeName(personQuery)),
    ),
  );
  const [category, choose] = useState<keyof typeof types>("story");
  const [query, search] = useState("");
  const [preview, show] = useState<Preview>();
  const [busy, working] = useState(false);
  const [message, tell] = useState("");
  const [limit, more] = useState(10);
  const focused = useIsFocused(),
    locked = useDeviceLocked();
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [focused, locked],
  );
  const selected = new Set(selection.keys);
  const available = choices.filter((c) => !c.blocked && selected.has(c.key));
  const needsPermission = available.filter((c) => c.permission);
  const count = available.filter((c) => c.kind !== "person").length;
  const lost = available.length !== selected.size;
  const lookup = normalizeName(query);
  const matches = choices.filter(
    (c) =>
      c.kind === category &&
      normalizeName(c.label + " " + c.detail).includes(lookup),
  );
  const selectable = matches.filter((c) => !c.blocked);
  const allSelected = selectable.every((c) => selected.has(c.key));
  const valid = useMemo(() => {
    if (!preview) return false;
    try {
      validateBook(preview.book, lib.data, preview.selection);
      return true;
    } catch {
      return false;
    }
  }, [preview, lib.data]);
  function toggle(keys: string[], remove: boolean) {
    const updated = new Set(selected);
    for (const key of keys) {
      if (remove) updated.delete(key);
      else updated.add(key);
    }
    const next = [...updated];
    const allowed = new Set(
      bookChoices(lib.data, next, true)
        .filter((c) => !c.blocked)
        .map((c) => c.key),
    );
    set({ ...selection, keys: next.filter((k) => allowed.has(k)) });
    tell("");
    show(undefined);
  }
  async function authorize(items: BookChoice[]) {
    if (pending.current || !focused || locked || busy || !items.length) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    working(true);
    tell("");
    let saved = false;
    try {
      requireAccount(user, "Vuelve a abrir el libro.");
      await request("/media/book-permissions", {
        method: "POST",
        signal: ctrl.signal,
        body: JSON.stringify(items.map((c) => c.permission)),
      });
      saved = true;
      if (ctrl.signal.aborted) return;
      requireAccount(user, "Vuelve a abrir el libro.");
      if (!(await lib.refreshForReview())) throw Error();
      tell(
        items.length === 1
          ? "Se autorizó una pieza."
          : "Se autorizaron " + items.length + " piezas.",
      );
    } catch (error) {
      if (!ctrl.signal.aborted) {
        if (!saved) await lib.refreshForReview().catch(() => null);
        tell(
          saved
            ? "Permisos guardados. Vuelve a abrir el libro para actualizar la lista."
            : error instanceof ApiError
              ? error.message
              : "No se pudo confirmar el cambio. Comprueba los permisos antes de repetir.",
        );
      }
    } finally {
      review(null);
      pending.current = null;
      working(false);
    }
  }
  async function prepare(exporting = false) {
    if (
      pending.current ||
      !focused ||
      locked ||
      busy ||
      (automatic
        ? !chosen || chosen.titles.length === chosen.pending.length
        : lost || !count || !!needsPermission.length)
    )
      return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    const check = () => {
      if (ctrl.signal.aborted) throw Error("Operación cancelada.");
      requireAccount(user, "Vuelve a abrir el libro.");
    };
    working(true);
    tell("");
    try {
      check();
      const current = await lib.refreshForReview();
      check();
      if (!current)
        throw Error(
          "No se pudieron comprobar los permisos. Vuelve a intentarlo.",
        );
      if (exporting && preview && valid) {
        validateBook(preview.book, current, preview.selection);
        const auto = preview.selection.auto;
        if (auto) {
          await request("/media/person-book", {
            method: "POST",
            signal: ctrl.signal,
            body: JSON.stringify({
              personId: auto.personId,
              stamp: auto.story.stamp,
            }),
          });
          check();
        }
        await shareCopy(bookHtml(preview.book, preview.images), "book", check);
        if (Platform.OS === "web") tell("Descarga iniciada.");
      } else {
        let selectedBook = selection;
        if (automatic) {
          const story = await request<LifeStory>(
            "/media/person-book",
            {
              method: "POST",
              signal: ctrl.signal,
              body: JSON.stringify({ personId }),
            },
            300000,
          );
          check();
          selectedBook = {
            keys: [],
            title: selection.title,
            auto: { personId, story },
          };
        }
        const book = buildBook(current, selectedBook);
        const images = new Map<string, string>();
        for (const [key, revision] of book.revisions) {
          if (!key.startsWith("photo:")) continue;
          const id = key.slice(6);
          const { uri } = await request<{ uri: string }>(
            "/media/document/" + id + "/thumbnail?book=1&revision=" + revision,
            { signal: ctrl.signal },
          );
          check();
          if (!validPhoto(uri))
            throw Error("No se pudo comprobar una fotografía.");
          images.set(id, uri);
        }
        show({ book, images, selection: selectedBook });
      }
    } catch (e) {
      if (!ctrl.signal.aborted) {
        if (preview) show(undefined);
        tell(
          e instanceof ApiError
            ? e.message
            : e instanceof Error && e.message === changedBook
              ? changedBook
              : "No se pudo preparar el libro. Comprueba la conexión y los permisos. No se ha compartido nada.",
        );
      }
    } finally {
      pending.current = null;
      working(false);
    }
  }
  if (reviewPermissions)
    return (
      <Permissions
        items={reviewPermissions}
        automatic={automatic}
        busy={busy}
        cancel={() => review(null)}
        confirm={authorize}
      />
    );
  if (preview && valid)
    return (
      <Review
        preview={preview}
        busy={busy}
        message={message}
        back={() => {
          tell("");
          show(undefined);
        }}
        confirm={() => void prepare(true)}
      />
    );
  return (
    <Screen back title="Libro de recuerdos" key="selection">
      <Copy kind="title">Prepara tu libro</Copy>
      <Button
        disabled={busy}
        secondary={automatic}
        icon="book-open"
        label={automatic ? "Volver al libro manual" : "Crear con IA"}
        onPress={() => {
          setAutomatic(!automatic);
          tell("");
          show(undefined);
        }}
      />
      {automatic ? (
        <Copy kind="small">
          Elige a una persona. La IA redactará su biografía con los textos de
          todos los recuerdos autorizados vinculados a su ficha. El libro
          incluirá las piezas completas y sus fuentes. La selección dura hasta
          que salgas.
        </Copy>
      ) : (
        <Copy kind="small">
          Elige los recuerdos en el orden de lectura. Puedes autorizar juntos
          los que estén en «Solo archivo».
        </Copy>
      )}
      <Field
        style={styles.input}
        accessibilityLabel="Título del libro"
        placeholder={
          automatic && chosen
            ? "La vida de " + chosen.name
            : "Libro de recuerdos"
        }
        maxLength={100}
        value={selection.title}
        editable={!busy}
        onChangeText={(title) => set({ ...selection, title })}
      />
      {automatic ? (
        <>
          {(!!message || !!preview) && (
            <Copy accessibilityLiveRegion="polite">
              {message || changedBook}
            </Copy>
          )}
          {chosen ? (
            <Card>
              <Copy kind="heading">{chosen.name}</Copy>
              <Copy>
                {chosen.titles.length === 1
                  ? "1 recuerdo"
                  : chosen.titles.length + " recuerdos"}
              </Copy>
              <Copy kind="small">
                {chosen.titles.slice(0, 4).join(" · ")}
                {chosen.titles.length > 4 ? "…" : ""}
              </Copy>
              {!!chosen.pending.length && (
                <>
                  <Copy>
                    {chosen.titles.length - chosen.pending.length} con
                    autorización · {chosen.pending.length} por autorizar
                  </Copy>
                  <Button
                    secondary
                    disabled={busy}
                    label="Elegir recuerdos para autorizar"
                    onPress={() => review(chosen.pending)}
                  />
                </>
              )}
              {busy && (
                <Copy accessibilityLiveRegion="polite">
                  Redactando capítulos y comprobando las fuentes…
                </Copy>
              )}
              <Button
                icon="book-open"
                loading={busy}
                disabled={
                  busy || chosen.pending.length === chosen.titles.length
                }
                label="Generar biografía"
                onPress={() => {
                  show(undefined);
                  void prepare();
                }}
              />
              <Button
                secondary
                disabled={busy}
                label="Cambiar persona"
                onPress={() => {
                  pick("");
                  tell("");
                  show(undefined);
                }}
              />
            </Card>
          ) : (
            <>
              <Field
                style={styles.input}
                accessibilityLabel="Buscar persona para el libro"
                placeholder="Nombre o alias…"
                value={personQuery}
                onChangeText={(v) => {
                  findPerson(v);
                  morePeople(8);
                }}
              />
              {!people.length && (
                <Copy>
                  No hay personas que coincidan con recuerdos disponibles.
                  Comprueba que el análisis haya terminado y que cada pieza esté
                  vinculada a su ficha y no esté excluida.
                </Copy>
              )}
              {people.slice(0, personLimit).map((p) => (
                <Card key={p.id}>
                  <Copy kind="label">{p.name}</Copy>
                  <Copy kind="small">
                    {p.titles.length === 1
                      ? "1 recuerdo"
                      : p.titles.length + " recuerdos"}{" "}
                    · {p.titles.slice(0, 2).join(" · ")}
                  </Copy>
                  <Button
                    secondary
                    label={"Elegir · " + p.name}
                    onPress={() => {
                      pick(p.id);
                      tell("");
                      show(undefined);
                    }}
                  />
                </Card>
              ))}
              {people.length > personLimit && (
                <Button
                  secondary
                  label="Mostrar más"
                  onPress={() => morePeople(personLimit + 8)}
                />
              )}
            </>
          )}
        </>
      ) : (
        <>
          <Card>
            <Copy kind="heading">
              {count} {count === 1 ? "pieza" : "piezas"} ·{" "}
              {available.length - count} en portada
            </Copy>
            <Copy kind="small">
              La selección dura hasta que salgas del libro.
            </Copy>
            {(lost || preview) && (
              <Copy accessibilityLiveRegion="polite">{changedBook}</Copy>
            )}
            {!!message && !lost && (
              <Copy accessibilityLiveRegion="polite">{message}</Copy>
            )}
            {lost ? (
              <Button
                secondary
                label="Quitar elementos no disponibles"
                disabled={busy}
                onPress={() => {
                  set({
                    ...selection,
                    keys: selection.keys.filter((k) =>
                      available.some((c) => c.key === k),
                    ),
                  });
                  show(undefined);
                  tell("");
                }}
              />
            ) : needsPermission.length ? (
              <Button
                disabled={busy}
                label={"Revisar permisos (" + needsPermission.length + ")"}
                onPress={() => review(needsPermission.slice(0, 500))}
              />
            ) : (
              <Button
                icon="book-open"
                label="Vista previa del libro"
                loading={busy}
                disabled={!count || busy}
                onPress={() => {
                  show(undefined);
                  void prepare();
                }}
              />
            )}
            {!!selected.size && (
              <Button
                secondary
                label="Vaciar selección"
                disabled={busy}
                onPress={() => {
                  set({ ...selection, keys: [] });
                  show(undefined);
                  tell("");
                }}
              />
            )}
          </Card>
          <Choices
            label="Seleccionar"
            choices={Object.entries(types).map(
              ([k, v]) =>
                [
                  k as keyof typeof types,
                  v +
                    " · " +
                    choices.filter((c) => !c.blocked && c.kind === k).length,
                ] as const,
            )}
            value={category}
            change={(k) => {
              choose(k);
              search("");
              more(10);
            }}
          />
          {category === "person" && (
            <Copy>
              Elige quién aparece en portada entre las personas vinculadas a las
              piezas seleccionadas. Los textos y las fotos pueden incluir a
              otras personas.
            </Copy>
          )}
          <Field
            style={styles.input}
            placeholder="Buscar por nombre o título"
            accessibilityLabel="Buscar para el libro"
            value={query}
            onChangeText={(v) => {
              search(v);
              more(10);
            }}
          />
          {selectable.length > 1 && (
            <Button
              secondary
              disabled={busy}
              label={
                (allSelected ? "Quitar todos" : "Seleccionar todos") +
                " (" +
                selectable.length +
                ")"
              }
              onPress={() =>
                toggle(
                  selectable.map((c) => c.key),
                  allSelected,
                )
              }
            />
          )}
          {!matches.length && (
            <Copy>
              {lookup
                ? "No hay coincidencias con esta búsqueda."
                : category === "person"
                  ? "Añade primero recuerdos con personas vinculadas."
                  : "No hay recuerdos procesados en esta categoría."}
            </Copy>
          )}
          {matches.slice(0, limit).map((c) => (
            <Card key={c.key}>
              <Copy kind="label">{c.label}</Copy>
              {!!c.detail && <Copy kind="small">{c.detail}</Copy>}
              {c.blocked ? (
                <Copy kind="small">{c.blocked}</Copy>
              ) : (
                <>
                  {!!c.permission && (
                    <Copy kind="small">
                      Solo archivo · Requiere autorización
                    </Copy>
                  )}
                  <Button
                    secondary={!selected.has(c.key)}
                    disabled={busy}
                    icon={selected.has(c.key) ? "check" : "plus"}
                    label={
                      (selected.has(c.key) ? "Quitar · " : "Añadir · ") +
                      c.label
                    }
                    onPress={() => {
                      show(undefined);
                      toggle([c.key], selected.has(c.key));
                    }}
                  />
                </>
              )}
            </Card>
          ))}
          {matches.length > limit && (
            <Button
              secondary
              label="Mostrar más"
              onPress={() => more(limit + 10)}
            />
          )}
        </>
      )}
    </Screen>
  );
}

function Permissions({
  items,
  automatic,
  busy,
  cancel,
  confirm,
}: {
  items: BookChoice[];
  automatic: boolean;
  busy: boolean;
  cancel: () => void;
  confirm: (items: BookChoice[]) => void;
}) {
  const [ids, setIds] = useState(new Set<string>());
  const picked = automatic ? items.filter((c) => ids.has(c.key)) : items;
  const batch = items.slice(0, 500);
  return (
    <Screen
      title="Autorizar uso multimedia"
      hideSettings
      list={{
        data: items,
        keyExtractor: (c) => c.key,
        renderItem: ({ item }) => (
          <Card>
            <Copy kind="label">{item.label}</Copy>
            <Copy kind="small">
              {types[item.kind]} · {item.detail}
            </Copy>
            {automatic && (
              <Button
                secondary={!ids.has(item.key)}
                disabled={busy || (ids.size >= 500 && !ids.has(item.key))}
                label={
                  (ids.has(item.key) ? "Quitar · " : "Añadir · ") + item.label
                }
                onPress={() => {
                  const next = new Set(ids);
                  if (next.has(item.key)) next.delete(item.key);
                  else next.add(item.key);
                  setIds(next);
                }}
              />
            )}
          </Card>
        ),
      }}
    >
      <Copy>
        Las piezas que autorices pasarán de «Solo archivo» a uso multimedia.
        También podrán usarse en perfiles, historias y clips de audio. El
        permiso se mantiene al salir del libro.
      </Copy>
      <Copy kind="small">
        Puedes cambiarlo en Ajustes → Permisos del archivo. Autorizar no genera
        el libro ni envía contenido a la IA.
      </Copy>
      {items.some((c) => c.permission?.revision === null) && (
        <Copy>
          Al autorizar piezas antiguas sin responsable, pasarás a gestionar sus
          permisos.
        </Copy>
      )}
      {items.length >= 500 && (
        <Copy>Puedes autorizar hasta 500 piezas por lote.</Copy>
      )}
      {automatic && (
        <Button
          disabled={busy}
          secondary
          label={
            ids.size
              ? "Vaciar selección"
              : "Seleccionar todos (" + batch.length + ")"
          }
          onPress={() =>
            setIds(new Set(ids.size ? [] : batch.map((c) => c.key)))
          }
        />
      )}
      <Button
        disabled={busy || !picked.length}
        loading={busy}
        label={"Autorizar uso multimedia (" + picked.length + ")"}
        onPress={() => confirm(picked)}
      />
      <Button
        secondary
        disabled={busy}
        label="Volver sin cambios"
        onPress={cancel}
      />
    </Screen>
  );
}

function Review({
  preview,
  busy,
  message,
  back,
  confirm,
}: {
  preview: Preview;
  busy: boolean;
  message: string;
  back: () => void;
  confirm: () => void;
}) {
  const { book, images } = preview;
  const [approved, approve] = useState(false);
  const [failed, fail] = useState(false);
  const rows = useMemo(
    () =>
      book.chapters.flatMap((c) => [
        { kind: "chapter" as const, text: c.title, category: c.category },
        ...c.blocks,
      ]),
    [book],
  );
  return (
    <Screen
      key="review"
      title="Vista previa"
      hideSettings
      list={{
        data: rows,
        keyExtractor: (_, i) => String(i),
        renderItem: ({ item }) =>
          item.kind === "chapter" ? (
            <View>
              <Copy kind="small">{item.category}</Copy>
              <Copy kind="heading">{item.text}</Copy>
            </View>
          ) : (
            <Excerpt item={item} images={images} failed={() => fail(true)} />
          ),
        ListFooterComponent: (
          <Card>
            <Copy kind="heading">Revisión final</Copy>
            <Copy>
              {preview.selection.auto &&
                "La IA puede equivocarse. Contrasta cada capítulo con las fuentes y revisa también los textos completos incluidos al final. "}
              Revisa nombres, citas y fotografías. El archivo HTML incluye las
              imágenes y referencias de tiempo. El audio permanece en Origins.
              Una copia descargada queda fuera del control de permisos de la
              aplicación.
            </Copy>
            {failed ? (
              <Copy>
                Una fotografía no se pudo mostrar. Revisa la selección.
              </Copy>
            ) : !approved ? (
              <Button
                label="He revisado el libro"
                onPress={() => approve(true)}
              />
            ) : (
              <Button
                icon="download"
                label={
                  Platform.OS === "web"
                    ? "Descargar libro HTML"
                    : "Guardar o compartir el libro"
                }
                loading={busy}
                disabled={busy}
                onPress={confirm}
              />
            )}
            {!!message && (
              <Copy accessibilityLiveRegion="polite">{message}</Copy>
            )}
            <Button
              secondary
              label="Volver a la selección"
              disabled={busy}
              onPress={back}
            />
          </Card>
        ),
      }}
    >
      <Button
        secondary
        icon="edit-2"
        label="Editar selección"
        disabled={busy}
        onPress={back}
      />
      <Card>
        <Copy kind="small">Origins · Memoria familiar</Copy>
        <Copy kind="title">{book.title}</Copy>
        {!!book.names.length && <Copy>{book.names.join(" · ")}</Copy>}
      </Card>
    </Screen>
  );
}
function Excerpt({
  item,
  images,
  failed,
}: {
  item: Block;
  images: Map<string, string>;
  failed: () => void;
}) {
  if (item.kind === "photo")
    return (
      <Image
        source={{ uri: images.get(item.image!) }}
        accessibilityLabel={item.text}
        resizeMode="contain"
        style={{ width: "100%", height: 224 }}
        onError={failed}
      />
    );
  return (
    <Copy
      kind={
        item.kind === "credit"
          ? "small"
          : item.kind === "heading" || item.kind === "date"
            ? "label"
            : "body"
      }
    >
      {item.kind === "quote" ? "«" + item.text + "»" : item.text}
    </Copy>
  );
}
