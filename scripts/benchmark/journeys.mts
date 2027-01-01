import assert from "node:assert/strict";

// Only installed in a temporary Chromium profile with a fake microphone.
export async function interactions(page: any, origin: string) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const people = '[aria-label^="Ver ficha de "]';
  const cards = '[aria-label^="Abrir Recuerdo "]';
  await page.addInitScript(() => {
    const state = {
      root: null as any,
      probe: null as null | (() => void),
      renders: 0,
      commits: 0,
      frames: 0,
      peak: 0,
      start: 0,
      initial: 0,
      active: false,
    };
    Object.assign(window, {
      benchmark: state,
      __REACT_DEVTOOLS_GLOBAL_HOOK__: {
        supportsFiber: true,
        inject() {
          return 1;
        },
        onCommitFiberRoot(_id: number, root: any) {
          state.root = root;
          if (state.active) state.probe?.();
          state.commits++;
        },
        onCommitFiberUnmount() {},
      },
    });
  });
  async function begin(target?: "memory" | "explorer") {
    await page.evaluate((target?: string) => {
      const s = (window as any).benchmark;
      s.renders = 0;
      s.probe = null;
      if (target) {
        // Locate the first MemoryCard or FamilyTreeMap by props, even in a
        // minified build. Follow just its path on subsequent React commits.
        const path: number[] = [];
        const probe = {
          locate(node: any): boolean {
            if (
              typeof node.type === "function" &&
              node.memoizedProps?.[target!]
            )
              return true;
            let index = 0;
            for (let child = node.child; child; child = child.sibling) {
              path.push(index++);
              if (probe.locate(child)) return true;
              path.pop();
            }
            return false;
          },
          read() {
            let node = s.root.current;
            for (const index of path) {
              node = node.child;
              for (let i = 0; i < index; i++) node = node.sibling;
            }
            // Each screen supplies a new props object when rendering its child.
            return node.memoizedProps;
          },
        };
        if (!probe.locate(s.root.current))
          throw Error("Falta componente " + target);
        let props = probe.read();
        s.probe = () => {
          const next = probe.read();
          if (!next?.[target]) s.invalid = true;
          if (props !== next) s.renders++;
          props = next;
        };
      }
      s.start = performance.now();
      s.frames = s.peak = 0;
      s.initial = s.commits;
      s.active = true;
      const loop = {
        frame() {
          if (!s.active) return;
          s.frames++;
          s.peak = Math.max(s.peak, (performance as any).memory.usedJSHeapSize);
          requestAnimationFrame(loop.frame);
        },
      };
      requestAnimationFrame(loop.frame);
    }, target);
  }
  async function end(selector: string) {
    const value = await page.evaluate((selector: string) => {
      const s = (window as any).benchmark;
      s.active = false;
      if (s.invalid) throw Error("Cambió la ruta del componente medido");
      const duration = performance.now() - s.start;
      return {
        durationMs: Math.round(duration),
        fps: Math.round((10000 * s.frames) / duration) / 10,
        peakHeapBytes: s.peak,
        commits: s.commits - s.initial,
        screenRenders: s.probe ? s.renders : undefined,
        nodes: document.querySelectorAll(selector).length,
      };
    }, selector);
    assert(value.nodes > 0 && value.peakHeapBytes > 0 && value.fps > 0);
    return value;
  }
  await page.goto(origin + "/memories");
  await page
    .getByRole("button", { name: "Ordenar y filtrar", exact: true })
    .click();
  await page.getByRole("button", { name: "Audios", exact: true }).click();
  await page.getByText("Todos los estados · 500", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Cerrar opciones", exact: true })
    .click();
  await begin();
  await page.evaluate(async (selector: string) => {
    let element = document.querySelector<HTMLElement>(selector);
    while (
      element &&
      !(
        element.scrollHeight > element.clientHeight &&
        ["auto", "scroll"].includes(getComputedStyle(element).overflowY)
      )
    )
      element = element.parentElement;
    if (!element) throw Error("Falta la lista desplazable");
    for (let i = 1; i <= 60; i++) {
      await new Promise(requestAnimationFrame);
      element.scrollTop =
        ((element.scrollHeight - element.clientHeight) * i) / 60;
    }
    if (!element.scrollTop) throw Error("La lista no se desplazó");
  }, cards);
  const list = await end(cards);
  await page.getByText("Grabar", { exact: true }).last().click();
  const handsFree = process.env.BENCHMARK_HANDS_FREE === "1";
  if (handsFree) await page.getByLabel(/^Consultas con «/).click();
  await button("Grabar conversación").click();
  if (handsFree) await button("Usar solo el archivo").click();
  await button("Minimizar").click();
  const timer = page
    .getByRole("button", { name: /^Abrir grabación · Grabando/ })
    .first();
  async function measureRecording(
    target: "memory" | "explorer",
    selector: string,
  ) {
    await timer.waitFor();
    await page.waitForTimeout(1000);
    const start = await timer.getAttribute("aria-label");
    await begin(target);
    await page.waitForTimeout(5000);
    const measurement = await end(selector);
    const finish = await timer.getAttribute("aria-label");
    assert(start && finish && start !== finish, "El contador no avanzó");
    return { ...measurement, start, finish };
  }
  await page.getByText("Recuerdos", { exact: true }).last().click();
  await page
    .getByRole("button", { name: "Ordenar y filtrar", exact: true })
    .click();
  await page.getByRole("button", { name: "Audios", exact: true }).click();
  await page.getByText("Todos los estados · 500", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Cerrar opciones", exact: true })
    .click();
  const recordingList = await measureRecording("memory", cards);
  await page.getByText("Familia", { exact: true }).last().click();
  const node = page.locator(people).first();
  await node.waitFor();
  const recording = await measureRecording("explorer", people);
  assert(recording.commits > 0, "Sin medición de actualizaciones React");
  await button("Pausar grabación").click();
  await button("Continuar grabación").waitFor();
  const paused = page
    .getByRole("button", { name: /^Abrir grabación · En pausa/ })
    .first();
  const stoppedAt = await paused.getAttribute("aria-label");
  const viewport = await node.evaluate((el: HTMLElement) => {
    let parent = el.parentElement;
    while (
      parent &&
      !(
        getComputedStyle(parent).overflow === "hidden" &&
        parent.clientHeight >= 300
      )
    )
      parent = parent.parentElement;
    if (!parent) throw Error("Falta la vista del árbol");
    const { x, y, width, height } = parent.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  const start = await node.boundingBox();
  await page.mouse.move(viewport.x, viewport.y);
  await page.mouse.down();
  await begin();
  await page.mouse.move(viewport.x - 115, viewport.y - 60, { steps: 60 });
  await page.mouse.up();
  const tree = await end(people);
  const finish = await node.boundingBox();
  assert(start.x !== finish.x || start.y !== finish.y, "El árbol no se movió");
  assert.equal(await paused.getAttribute("aria-label"), stoppedAt);
  await button("Continuar grabación").click();
  await timer.waitFor();
  await timer.click();
  await button("Pausar").waitFor();
  await page.getByLabel("Nivel de sonido del micrófono").waitFor();
  const counter = page.getByText(/^\d+:\d\d$/).first();
  const resumed = await counter.innerText();
  await page.waitForTimeout(1400);
  assert.notEqual(await counter.innerText(), resumed);
  await button("Pausar").click();
  await page.getByLabel("Onda de sonido en pausa").waitFor();
  const [minutes, seconds] = (await counter.innerText()).split(":").map(Number);
  await button("Terminar y guardar recuerdo").click();
  await button("Editar título").waitFor();
  const { duration, decodedSeconds } = await page.evaluate(async () => {
    const { user } = JSON.parse(
      localStorage.getItem("raices-account-session-v1")!,
    );
    const library = JSON.parse(
      localStorage.getItem("raices-library-" + user.id + "-v1")!,
    );
    const take = library.conversations.find(
      (c: any) => c.title === "Una conversación familiar" && c.audioUri,
    );
    const audio = await new Promise<Blob>((resolve, reject) => {
      const open = indexedDB.open("raices-audio", 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const get = open.result
          .transaction("audio")
          .objectStore("audio")
          .get(take.audioUri.slice(4));
        get.onerror = () => reject(get.error);
        get.onsuccess = () => resolve(get.result);
        open.result.close();
      };
    });
    const ctx = new AudioContext();
    try {
      const decoded = await ctx.decodeAudioData(await audio.arrayBuffer());
      return { duration: take.duration, decodedSeconds: decoded.duration };
    } finally {
      await ctx.close();
    }
  });
  assert(
    duration >= 10 && Math.abs(duration - (minutes * 60 + seconds)) <= 1,
    "Duración guardada incorrecta: " + duration,
  );
  assert(
    Math.abs(duration - decodedSeconds) < 1,
    "El audio no coincide con su duración",
  );
  return {
    list,
    recordingList,
    recording,
    tree,
    handsFree,
    duration,
    decodedSeconds,
  };
}

export async function poll(page: any, origin: string) {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    (window as any).writes = 0;
    Storage.prototype.setItem = function (key, value) {
      original.call(this, key, value);
      if (key.startsWith("raices-library-")) (window as any).writes++;
    };
  });
  await page.goto(origin + "/memories");
  await page.getByText("Procesando (1)", { exact: true }).waitFor();
  const current = () => page.evaluate(() => (window as any).writes);
  const initial = await current();
  assert(initial > 0);
  let requests = 0,
    fullDownloads = 0,
    bytes = 0;
  page.on("response", (response: any) => {
    const path = new URL(response.url()).pathname;
    if (!path.startsWith("/api/") || path.startsWith("/api/auth/")) return;
    assert(response.ok());
    if (path === "/api/library") fullDownloads++;
    else {
      assert.equal(path, "/api/library/status");
      assert.equal(response.request().postDataJSON().length, 1);
    }
    requests++;
    const size = Number(response.headers()["content-length"]);
    assert(size > 0 && size <= 1024);
    bytes += size;
  });
  await page.waitForTimeout(120000);
  const writes = (await current()) - initial;
  assert(requests >= 23 && requests <= 24);
  assert.equal(fullDownloads, 0);
  assert.equal(writes, 0);
  return { seconds: 120, requests, bytes, writes, fullDownloads };
}

// Exercise the same large library with and without windowing.
export async function lists(page: any, origin: string) {
  page.setDefaultTimeout(7500);
  // Walk each window to verify access to every row, including the last one.
  async function traverse(kind: "Recuerdo" | "Alias" | "Carta", count: number) {
    const { ids, peak } = await page.evaluate(
      async ({ kind, count }: { kind: string; count: number }) => {
        const seen = new Set<number>();
        // Favorite buttons also include the title. Count only the card opener.
        const pattern = new RegExp(
          (kind === "Recuerdo" ? "^Abrir " : "") + kind + " ([0-9]+)",
        );
        let peak = 0;
        let viewport: HTMLElement | null = null;
        const deadline = performance.now() + 45000;
        while (performance.now() < deadline) {
          let last: Element | undefined;
          const bounds = viewport?.getBoundingClientRect();
          let mounted = 0;
          for (const row of document.querySelectorAll('[role="button"]')) {
            const label =
              kind === "Recuerdo"
                ? row.getAttribute("aria-label")
                : kind === "Carta"
                  ? row.querySelector('[role="heading"]')?.textContent
                  : row.textContent;
            const match = label?.match(pattern);
            if (!match) continue;
            // Mount order includes offscreen buffers. Read in viewport order.
            const rect = row.getBoundingClientRect();
            if (bounds && rect.top < bounds.bottom && rect.bottom > bounds.top)
              seen.add(Number(match[1]));
            mounted++;
            last = row;
          }
          peak = Math.max(peak, mounted);
          if (seen.size >= count || seen.has(kind === "Alias" ? count - 1 : 0))
            break;
          // The last mounted item can be several screens ahead. Move less
          // than a viewport so that the test never skips an unmounted row.
          if (!viewport && last) {
            viewport = last.parentElement;
            while (
              viewport &&
              !["auto", "scroll"].includes(getComputedStyle(viewport).overflowY)
            )
              viewport = viewport.parentElement;
            if (!viewport) throw Error("Falta desplazamiento vertical");
            viewport.scrollTop = 0;
          } else if (viewport && last && bounds) {
            // A virtual list may still be mounting the next batch. Never move
            // past the last measured row into a spacer between batches.
            const available =
              last.getBoundingClientRect().bottom - bounds.bottom;
            if (available > 0)
              viewport.scrollTop += Math.min(
                available,
                viewport.clientHeight * 0.55,
              );
          }
          await new Promise(requestAnimationFrame);
        }
        return { ids: [...seen], peak };
      },
      { kind, count },
    );
    assert.equal(
      ids.length,
      count,
      kind + " incompleto " + ids.slice(0, 12) + " ... " + ids.slice(-12),
    );
    assert(
      ids.every(
        (id: number, index: number) =>
          id ===
          (kind === "Alias"
            ? index
            : (count - index - 1) * (kind === "Carta" ? 5 : 1)),
      ),
      kind + " fuera de orden: " + ids.join(","),
    );
    return { count, peak };
  }
  const card = page.locator('[aria-label^="Abrir Recuerdo "]');
  await page.goto(origin + "/memories");
  await page
    .getByRole("button", { name: "Ordenar y filtrar", exact: true })
    .click();
  await page.getByRole("button", { name: "Audios", exact: true }).click();
  await page.getByText("Todos los estados · 500", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Cerrar opciones", exact: true })
    .click();
  const search = page.getByLabel("Buscar recuerdos", { exact: true });
  await search.fill("ferrocarril");
  await page.getByLabel(/^Abrir Recuerdo 495\. Listo\./).waitFor();
  assert(await search.evaluate((e: Element) => document.activeElement === e));
  const mounted = await card.count();
  const target = page.getByLabel(/^Abrir Recuerdo 485\. Listo\./);
  await target.evaluate((e: Element) => e.scrollIntoView({ block: "center" }));
  const y = (await target.boundingBox()).y;
  await target.click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  await button("Escuchar audio").click();
  await button("Pausar audio").click();
  await button("Volver").click();
  await target.waitFor();
  await page.waitForTimeout(350);
  assert.equal(await search.inputValue(), "ferrocarril");
  const shift = Math.abs((await target.boundingBox()).y - y);
  assert(shift < 3, "Desplazamiento tras volver: " + shift);
  await search.fill("sincoincidencias");
  await button("Quitar filtro").click();
  await button("Borrar búsqueda").click();
  await page
    .getByRole("button", { name: "Ordenar y filtrar", exact: true })
    .click();
  await page.getByRole("button", { name: "Audios", exact: true }).click();
  await page.getByText("Todos los estados · 500", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Cerrar opciones", exact: true })
    .click();
  await page.getByLabel(/^Abrir Recuerdo 499\. Listo\./).waitFor();
  await button("Actualizar actividad").waitFor();
  const memories = await traverse("Recuerdo", 500);
  await page.getByText("Archivo IA", { exact: true }).last().click();
  await button("Explorar").click();
  const lookup = page.getByLabel("Búsqueda universal", { exact: true });
  await lookup.waitFor();
  const letters = page.getByText(/^Carta [0-9]+$/);
  await letters.first().waitFor();
  const docs = await letters.count();
  await lookup.fill("Alias");
  const names = page.getByText(/^Alias [0-9]+$/);
  await names.first().waitFor();
  assert(await lookup.evaluate((e: Element) => document.activeElement === e));
  const people = await names.count();
  const aliases = await traverse("Alias", 1000);
  await lookup.scrollIntoViewIfNeeded();
  await lookup.fill("Persona 0999");
  await page.getByText("Alias 999", { exact: true }).waitFor();
  await lookup.scrollIntoViewIfNeeded();
  await lookup.fill("");
  await letters.first().waitFor();
  const documents = await traverse("Carta", 100);
  await page.getByText("Carta 0", { exact: true }).click();
  await page.getByText("Fuente documental", { exact: true }).waitFor();
  await button("Volver").click();
  await page.getByText("Carta 0", { exact: true }).waitFor();
  return { mounted, shift, docs, people, memories, aliases, documents };
}

export async function tree(page: any, origin: string) {
  page.setDefaultTimeout(7500);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const nodes = page.locator('[aria-label^="Ver ficha de "]');
  const root = page.getByLabel("Ver ficha de José Prueba, Tú", { exact: true });
  const target = page.locator('[aria-label^="Ver ficha de Persona 0750"]');
  async function find(action: string) {
    await button("Buscar persona").click();
    await page.getByLabel("Buscar ficha", { exact: true }).fill("Persona 0750");
    await button(action + ", Persona 0750 · Alias 750").click();
  }
  await page.goto(origin + "/memories");
  await page
    .getByRole("button", { name: "Ordenar y filtrar", exact: true })
    .click();
  await page.getByRole("button", { name: "Audios", exact: true }).click();
  await page.getByText("Todos los estados · 500", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Cerrar opciones", exact: true })
    .click();
  await page.getByText("Familia", { exact: true }).last().click();
  await root.waitFor();
  const initial = await nodes.count();
  assert(initial > 0 && initial < 1000);
  assert.equal(await target.count(), 0);
  const lines = page.locator('path[stroke="#497B65"]');
  const path = await lines.first().getAttribute("d");
  assert(path && path.length > 1000);
  await find("Centrar");
  await target.waitFor();
  assert.match(
    await target.getAttribute("aria-label"),
    /Resultado de búsqueda/,
  );
  const dense = await nodes.count();
  assert(dense > 1 && dense < 1000);
  const width = (await target.boundingBox()).width;
  await button("Acercar").click();
  assert((await target.boundingBox()).width > width);
  await button("Alejar").click();
  assert(Math.abs((await target.boundingBox()).width - width) < 1);
  // Drag across several card widths to force both mounting and eviction.
  await target.scrollIntoViewIfNeeded();
  const rect = await target.boundingBox();
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(x + 115, y);
    await page.mouse.down();
    await page.mouse.move(x - 115, y, { steps: 10 });
    await page.mouse.up();
  }
  await target.waitFor({ state: "detached" });
  const moved = await nodes.count();
  assert(moved > 0 && moved < 1000);
  assert.equal(await lines.first().getAttribute("d"), path);
  await button("Volver al centro elegido").click();
  await target.waitFor();
  await button("Ver todo el árbol").click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[aria-label^="Ver ficha de "]').length ===
      1000,
  );
  const overview = await nodes.count();
  await button("Volver al centro elegido").click();
  assert.equal(await nodes.count(), dense);
  await find("Ver desde aquí");
  await page
    .getByText("Viendo el árbol desde Persona 0750", { exact: true })
    .waitFor();
  await page
    .getByLabel("Ver ficha de Persona 0750, Desde aquí", { exact: true })
    .waitFor();
  await button("Abrir árbol en pantalla completa").click();
  await button("Cerrar pantalla completa").click();
  await button("Cerrar pantalla completa").waitFor({ state: "hidden" });
  await button("Volver a mí").click();
  await root.waitFor();
  await find("Centrar");
  await target.click();
  await page.getByText("Ficha biográfica", { exact: true }).waitFor();
  return { initial, dense, moved, overview };
}
