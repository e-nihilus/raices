import { useEffect, useRef, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle, Polygon } from "react-native-svg";
import { pickScanImage } from "../lib/scan-picker";
import * as Picker from "expo-image-picker";
import type { DocumentPickerAsset as Asset } from "expo-document-picker";
import { documentFileError } from "@raices/shared";
import { mimeOf } from "../lib/document-import";
import {
  rectangle,
  validFrame,
  type Point,
  type Frame,
} from "../lib/scan-geometry";
import {
  disposeCopy,
  scanPdf,
  transform,
  type ScanPage,
} from "../lib/scan-files";
import { Button, Card, Copy, Screen, styles } from "./ui";

type Props = {
  source?: Asset;
  cancel: () => void;
  finish: (file: Asset, originals: Asset[]) => void;
};
const corners = [
  "superior izquierda",
  "superior derecha",
  "inferior derecha",
  "inferior izquierda",
];
async function pageOf(image: Asset): Promise<ScanPage> {
  const { width, height } = await new Promise<{
    width: number;
    height: number;
  }>((resolve, reject) =>
    Image.getSize(
      image.uri,
      (width, height) => resolve({ width, height }),
      reject,
    ),
  );
  if (!width || !height) throw Error("La imagen no se puede abrir.");
  return { image, original: image, width, height };
}
export function PhotoStudio({ source, cancel, finish }: Props) {
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [index, select] = useState(0);
  const [mode, setMode] = useState<"crop" | "perspective">();
  const [points, mark] = useState<Point[]>([]);
  const [busy, setBusy] = useState(!!source);
  const [error, setError] = useState("");
  const [keep, setKeep] = useState(false);
  const owned = useRef(new Set<Asset>());
  const mounted = useRef(true);
  const screen = useWindowDimensions();
  const page = pages[index];
  useEffect(() => {
    const assets = owned.current;
    mounted.current = true;
    let active = true;
    if (source)
      void pageOf(source).then(
        (item) => {
          if (active) {
            setPages([item]);
            setBusy(false);
          }
        },
        () => {
          if (active) {
            setError("No se pudo abrir la imagen.");
            setBusy(false);
          }
        },
      );
    return () => {
      mounted.current = active = false;
      for (const file of assets) disposeCopy(file);
      assets.clear();
    };
  }, [source]);
  const track = (file: Asset) => {
    if (!mounted.current) disposeCopy(file);
    else owned.current.add(file);
    return file;
  };
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo preparar la foto.");
    } finally {
      setBusy(false);
    }
  };
  const capture = async (camera: boolean) => {
    const result = await pickScanImage(
      {
        requestCameraPermissionsAsync: Picker.requestCameraPermissionsAsync,
        launchCameraAsync: () =>
          Picker.launchCameraAsync({
            mediaTypes: ["images"],
            quality: 1,
            cameraType: Picker.CameraType.back,
          }),
        launchImageLibraryAsync: () =>
          Picker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 1,
          }),
      },
      camera,
      Platform.OS === "web",
    );
    if (result.canceled) return;
    const asset = result.assets[0];
    const original: Asset = {
      uri: asset.uri,
      file: asset.file,
      name: asset.fileName || asset.uri.split("/").pop() || "Foto.jpg",
      size: asset.fileSize,
      mimeType: asset.mimeType,
      lastModified: Date.now(),
    };
    track(original);
    if (!mounted.current) return;
    const next = await pageOf(original);
    setPages([...pages, next]);
    select(pages.length);
  };
  function edit(next: ScanPage) {
    if (next.image !== next.original) track(next.image);
    if (page.image !== page.original && owned.current.delete(page.image))
      disposeCopy(page.image);
    setPages(pages.map((p, i) => (i === index ? next : p)));
    setMode(undefined);
    mark([]);
  }
  function move(delta: number) {
    const copy = pages.slice();
    copy.splice(index, 1);
    copy.splice(index + delta, 0, page);
    setPages(copy);
    select(index + delta);
  }
  const done = async (pdf: boolean) => {
    const file = pdf ? track(await scanPdf(pages)) : page.image;
    const originals = keep
      ? pages.map((p) => p.original).filter((o) => o !== file)
      : [];
    if (!mounted.current) return;
    for (const asset of [file, ...originals]) owned.current.delete(asset);
    finish(file, originals);
  };
  const count = mode === "crop" ? 2 : 4;
  const frame: Frame | undefined =
    points.length !== count
      ? undefined
      : mode === "crop"
        ? rectangle(points[0], points[1])
        : (points as Frame);
  const scale = page
    ? Math.min(
        (screen.width - 72) / page.width,
        (screen.height * 0.42) / page.height,
      )
    : 1;
  const width = page?.width * scale,
    height = page?.height * scale;
  const compatible =
    page &&
    !documentFileError(
      "Fotografía antigua",
      mimeOf(page.image),
      page.image.size,
    );
  return (
    <Modal
      visible
      onRequestClose={() => {
        if (!busy) cancel();
      }}
    >
      <Screen title="Escanear" hideSettings>
        <Button
          label="Cancelar escaneo"
          secondary
          disabled={busy}
          onPress={cancel}
        />
        <Copy kind="small">
          Los cambios se aplican a una copia. Nada se envía hasta que guardes en
          Importar.
        </Copy>
        {!!error && <Copy accessibilityRole="alert">{error}</Copy>}
        {busy && (
          <Copy accessibilityLiveRegion="polite">Preparando imagen…</Copy>
        )}
        {page && (
          <>
            <Copy kind="heading">
              Página {index + 1} de {pages.length}
            </Copy>
            {mode && (
              <Copy>
                {frame
                  ? validFrame(frame)
                    ? "Revisa la zona marcada."
                    : "Las esquinas se cruzan o están demasiado cerca."
                  : mode === "crop"
                    ? points.length
                      ? "Toca la esquina opuesta."
                      : "Toca una esquina del recorte."
                    : "Toca la esquina " + corners[points.length] + "."}
              </Copy>
            )}
            <Pressable
              accessibilityLabel="Imagen de la página"
              disabled={!mode || busy || !!frame}
              style={{ width, height, alignSelf: "center" }}
              onPress={(event) => {
                const { locationX, locationY } = event.nativeEvent;
                const mouse = event.nativeEvent as unknown as MouseEvent;
                const x = Platform.OS === "web" ? mouse.offsetX : locationX;
                const y = Platform.OS === "web" ? mouse.offsetY : locationY;
                if (!Number.isFinite(x) || !Number.isFinite(y)) return;
                const clamp = (n: number) => Math.max(0, Math.min(1, n));
                mark([
                  ...points,
                  { x: clamp(x / width), y: clamp(y / height) },
                ]);
              }}
            >
              <View pointerEvents="none">
                <Image
                  source={{ uri: page.image.uri }}
                  style={{ width, height }}
                  resizeMode="contain"
                />
              </View>
              {!!points.length && (
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", top: 0, left: 0 }}
                >
                  <Svg width={width} height={height}>
                    {frame && (
                      <Polygon
                        points={frame
                          .map((p) => p.x * width + "," + p.y * height)
                          .join(" ")}
                        fill="#155c4833"
                        stroke="#fff"
                        strokeWidth={3}
                      />
                    )}
                    {points.map((p, i) => (
                      <Circle
                        key={i}
                        cx={p.x * width}
                        cy={p.y * height}
                        r={7}
                        fill="#155c48"
                        stroke="#fff"
                        strokeWidth={2}
                      />
                    ))}
                  </Svg>
                </View>
              )}
            </Pressable>
            {mode ? (
              <>
                <Button
                  label="Aplicar ajuste"
                  disabled={busy || !frame || !validFrame(frame)}
                  onPress={() =>
                    void run(async () => edit(await transform(page, frame)))
                  }
                />
                <Button
                  secondary
                  label="Deshacer punto"
                  disabled={busy || !points.length}
                  onPress={() => mark(points.slice(0, -1))}
                />
                <Button
                  secondary
                  label="Cancelar ajuste"
                  disabled={busy}
                  onPress={() => {
                    setMode(undefined);
                    mark([]);
                    setError("");
                  }}
                />
              </>
            ) : (
              <>
                <View style={[styles.row, { flexWrap: "wrap" }]}>
                  <Button
                    secondary
                    label="Girar 90°"
                    disabled={busy}
                    onPress={() =>
                      void run(async () => edit(await transform(page)))
                    }
                  />
                  <Button
                    secondary
                    label="Recortar"
                    disabled={busy}
                    onPress={() => setMode("crop")}
                  />
                  <Button
                    secondary
                    label="Perspectiva"
                    disabled={busy}
                    onPress={() => setMode("perspective")}
                  />
                </View>
                {page.image !== page.original && (
                  <Button
                    secondary
                    label="Restaurar original"
                    disabled={busy}
                    onPress={() =>
                      void run(async () => edit(await pageOf(page.original)))
                    }
                  />
                )}
                {pages.length > 1 && (
                  <Card>
                    <View style={[styles.row, { flexWrap: "wrap" }]}>
                      {pages.map((p, i) => (
                        <Button
                          key={p.image.uri}
                          secondary={i !== index}
                          label={"Página " + (i + 1)}
                          disabled={busy}
                          onPress={() => select(i)}
                        />
                      ))}
                    </View>
                    {index > 0 && (
                      <Button
                        secondary
                        disabled={busy}
                        label="Mover antes"
                        onPress={() => move(-1)}
                      />
                    )}
                    {index < pages.length - 1 && (
                      <Button
                        secondary
                        disabled={busy}
                        label="Mover después"
                        onPress={() => move(1)}
                      />
                    )}
                  </Card>
                )}
                <Button
                  secondary
                  disabled={busy}
                  label="Quitar página"
                  onPress={() => {
                    setPages(pages.filter((_, i) => i !== index));
                    select(Math.max(0, index - 1));
                  }}
                />
              </>
            )}
          </>
        )}
        {!mode && (
          <>
            <Copy kind="label">
              {page ? "Añadir otra página" : "Fotografía o documento"}
            </Copy>
            <Button
              icon="camera"
              label="Hacer foto"
              disabled={busy}
              onPress={() => void run(() => capture(true))}
            />
            <Button
              secondary
              icon="image"
              label="Elegir imagen"
              disabled={busy}
              onPress={() => void run(() => capture(false))}
            />
            {page && (
              <Card>
                <Copy kind="small">
                  Puedes añadir los originales como archivos independientes. Las
                  capturas de cámara son temporales y no se guardan
                  automáticamente en la galería.
                </Copy>
                <Button
                  secondary
                  label={"Añadir originales · " + (keep ? "Sí" : "No")}
                  disabled={busy}
                  onPress={() => setKeep(!keep)}
                />
                {pages.length === 1 && compatible && (
                  <Button
                    label="Usar fotografía"
                    disabled={busy}
                    onPress={() => void run(() => done(false))}
                  />
                )}
                {pages.length === 1 && !compatible && (
                  <Copy kind="small">
                    Para este formato usa PDF o edita una copia en JPG.
                  </Copy>
                )}
                <Button
                  label={
                    "Preparar PDF · " +
                    pages.length +
                    (pages.length === 1 ? " página" : " páginas")
                  }
                  disabled={busy}
                  onPress={() => void run(() => done(true))}
                />
              </Card>
            )}
          </>
        )}
      </Screen>
    </Modal>
  );
}
