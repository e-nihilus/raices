import type { Person, Relationship } from "@raices/shared";
import { useCallback, useEffect, useState } from "react";
import { Animated, Easing, Modal, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { initialFilter, type TreeFilter } from "../lib/tree-views";
import { useDevice } from "../state/DevicePreferences";
import { type ExplorerProps } from "./FamilyExplorer";
import { RecordingBar } from "./ui";

import { useLibrary } from "../state/LibraryProvider";
import { useTreeCards } from "./useTreeCards";
import { FamilyTreeCanvas } from "./FamilyTreeCanvas";
export type FamilyTreeMapProps = {
  people: Person[];
  relationships?: Relationship[];
  demo?: boolean;
  focusId?: string;
  perspectiveId?: string;
  explorer?: ExplorerProps;
  referencePersonId?: string | null;
  previewIds?: Set<string>;
  liveIds?: Set<string>;
  onOpenPerson: (id: string) => void;
};

export function FamilyTreeMap(props: FamilyTreeMapProps) {
  const { palette, reduced } = useDevice();
  const origin = JSON.stringify([
    props.explorer?.start,
    props.focusId,
    props.perspectiveId,
    props.explorer?.focus,
  ]);
  const [selection, select] = useState<{
    origin: string;
    value: TreeFilter | string;
  }>();
  if (selection && selection.origin !== origin) select(undefined);
  const value = selection?.origin === origin ? selection.value : initialFilter;
  const { user } = useLibrary();
  const manual = useTreeCards(props.demo ? null : user, !!props.explorer);
  const controls = {
    manual,
    value,
    show: (next: TreeFilter | string) => select({ origin, value: next }),
  };
  // Recenter both canvases without dismissing the full-screen modal.
  const canvasKey = JSON.stringify([origin, value]);
  const [fullscreen, setFullscreen] = useState(false);
  const [fade] = useState(() => new Animated.Value(0));
  const open = () => {
    fade.setValue(0);
    setFullscreen(true);
    Animated.timing(fade, {
      toValue: 1,
      duration: reduced ? 0 : 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  };
  const close = useCallback(
    (afterClose?: () => void) => {
      Animated.timing(fade, {
        toValue: 0,
        duration: reduced ? 0 : 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
      }).start(({ finished }) => {
        if (finished) {
          setFullscreen(false);
          afterClose?.();
        }
      });
    },
    [fade, reduced],
  );
  useEffect(() => {
    if (!fullscreen || Platform.OS !== "web") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, close]);
  return (
    <>
      <FamilyTreeCanvas
        key={canvasKey}
        {...props}
        {...controls}
        onFullscreen={open}
      />
      <Modal
        visible={fullscreen}
        transparent
        animationType="none"
        onRequestClose={() => close()}
      >
        <Animated.View
          style={{ flex: 1, opacity: fade, backgroundColor: palette.bg }}
        >
          <SafeAreaView style={{ flex: 1 }}>
            <RecordingBar beforeOpen={close} />
            <View
              style={{ flex: 1, paddingHorizontal: 16, paddingVertical: 12 }}
            >
              <FamilyTreeCanvas
                key={canvasKey}
                {...props}
                {...controls}
                fullscreen
                onFullscreen={() => close()}
                onOpenPerson={(id) => close(() => props.onOpenPerson(id))}
              />
            </View>
          </SafeAreaView>
        </Animated.View>
      </Modal>
    </>
  );
}
