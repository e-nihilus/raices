import assert from "node:assert/strict";

// New document and React tree on every launch. The browser keeps IndexedDB
// and localStorage. Only the native filesystem and decoder are simulated.
export async function restart(browser, script, os, scenario) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const key = "origins-take-v1/a";
  const boot = async (user, fault = "ok") => {
    await page.goto(
      "http://localhost/?" +
        [os, scenario === "interview" ? "turns" : "record", fault].join("/") +
        "#" +
        user,
    );
    await page.reload();
    await page.addScriptTag({ content: script });
    await page.waitForFunction(() => window.lib?.loaded);
  };
  try {
    if (scenario === "interview") {
      await boot("a", "cut");
      await page.evaluate(() => lib.setParticipantIds(["person"]));
      await page.waitForFunction(() => lib.participantIds.length === 1);
      await page.evaluate(() => lib.start("interview"));
      await click("Entrevista por turnos");
      await click("Interrumpir y responder");
      await click("Terminar y guardar entrevista");
      await page.waitForFunction(() => log.cut);
      await boot("b");
      assert.equal(await page.evaluate(() => lib.error), "");
      await boot("a");
      await page.evaluate(() => lib.start("interview"));
      await click("Recuperar entrevista por turnos");
      await page.waitForFunction(() =>
        document.body.innerText.includes("1 respuesta grabada"),
      );
      await click("Terminar y guardar entrevista");
      await page.waitForFunction(() => log.upload);
      const draft = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("origins-interview-v1/a")),
      );
      assert.deepEqual(draft.participants, ["person"]);
      assert.equal(draft.clips.length, 1);
      assert.equal(draft.clips[0].duration, 2);
      assert(!draft.pendingClip);
      return;
    }
    await boot("a", scenario === "source" ? "persist" : "index");
    if (scenario === "webm") await page.evaluate(() => window.useWebM());
    await page.evaluate(() => lib.setParticipantIds(["person"]));
    await page.waitForFunction(() => lib.participantIds.length === 1);
    await page.evaluate(() => lib.start());
    await page.waitForFunction(() => lib.recording);
    await page.evaluate(() => lib.finish());
    await page.waitForFunction(() => lib.audioSave.phase === "pending");
    const take = await page.evaluate(
      ([key, scenario]) => {
        const take = JSON.parse(localStorage.getItem(key));
        take.item.bookmarks = [0.5, 1.25];
        if (scenario === "duration") take.item.duration = 12;
        if (scenario === "mark") take.item.bookmarks = [99];
        if (scenario === "indexed" || scenario === "participants") {
          const entry = { ...take.item, audioUri: take.planned };
          if (scenario === "participants") entry.participantIds = ["other"];
          localStorage.setItem(
            "raices-library-a-v1",
            JSON.stringify({
              conversations: [entry],
              people: [],
              documents: [],
            }),
          );
        }
        localStorage.setItem(key, JSON.stringify(take));
        return take;
      },
      [key, scenario],
    );
    assert(take.planned);
    if (scenario === "corrupt") {
      await page.evaluate(
        (ref) =>
          new Promise((resolve, reject) => {
            const open = indexedDB.open("raices-audio");
            open.onsuccess = () => {
              const tx = open.result.transaction("audio", "readwrite");
              tx.objectStore("audio").put(new Blob(["broken"]), ref.slice(4));
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error);
            };
          }),
        take.planned,
      );
    }
    await boot("b");
    assert.deepEqual(
      await page.evaluate(() => [
        lib.audioSave.phase,
        lib.actualData.conversations.length,
      ]),
      ["idle", 0],
    );
    await boot("a");
    await page.waitForFunction(() => lib.audioSave.phase === "pending");
    if (scenario === "copy") {
      await click("Revisar más tarde");
      await page.waitForFunction(() => lib.audioSave.postponed);
      await page.evaluate(() => lib.start());
      await page.waitForFunction(() => !lib.audioSave.postponed);
      assert.equal(await page.evaluate(() => lib.recording), false);
    }
    if (scenario === "discard") {
      await click("Descartar grabación");
      await click("Eliminar definitivamente");
      await page.waitForFunction(() => lib.audioSave.phase === "idle");
      assert((await page.evaluate(() => log.deleted)).includes(take.planned));
    } else {
      await page.evaluate(() =>
        Promise.all([lib.audioSave.retry(), lib.audioSave.retry()]),
      );
      if (
        ["duration", "mark", "participants", "corrupt"].includes(scenario) ||
        (os === "web" && scenario === "source")
      ) {
        await page.waitForFunction(() => lib.audioSave.phase === "pending");
        assert(await page.evaluate((key) => !!localStorage.getItem(key), key));
        assert.deepEqual(await page.evaluate(() => log.deleted), []);
        assert.equal(await page.evaluate(() => log.saved), undefined);
        return;
      }
      await page.waitForFunction(() => log.saved);
      const state = await page.evaluate(() => log);
      assert.equal(state.copies.length, scenario === "source" ? 1 : 0);
      assert.equal(state.writes, scenario === "indexed" ? 0 : 1);
      await boot("a");
      const items = await page.evaluate(() => lib.actualData.conversations);
      assert.equal(items.length, 1);
      assert.equal(items[0].id, take.id);
      assert.equal(items[0].duration, 2);
      assert.deepEqual(items[0].bookmarks, [0.5, 1.25]);
      assert.deepEqual(items[0].participantIds, ["person"]);
    }
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
  } catch (error) {
    console.error(
      os,
      scenario,
      await page.evaluate(() => [
        window.log,
        document.body.innerText,
        window.lib?.audioSave.phase,
      ]),
    );
    throw error;
  } finally {
    await page.close();
    assert.deepEqual(errors, []);
  }
}
