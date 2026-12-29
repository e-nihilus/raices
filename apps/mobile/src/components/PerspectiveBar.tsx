import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTreePerspective } from "../state/TreePerspective";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { PersonPicker } from "./PersonalSettings";
import { Button, Copy, Icon, styles } from "./ui";

import { Tool } from "./FamilyExplorer";

export function PerspectiveBar({ name }: { name: string }) {
  const { ownId, viewFrom } = useTreePerspective();
  const { demo, preferences } = useLibrary();
  const { palette } = useDevice();
  return (
    <View
      style={{
        backgroundColor: palette.mint,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 14,
        gap: 4,
      }}
    >
      <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
        <Copy
          kind="small"
          style={{ flexGrow: 1, flexBasis: 140 }}
          accessibilityLiveRegion="polite"
        >
          Viendo el árbol desde {name}
        </Copy>
        <Button
          style={{
            minHeight: 44,
            paddingVertical: 6,
            paddingHorizontal: 10,
          }}
          icon="corner-up-left"
          label={ownId ? "Volver a mí" : "Vista inicial"}
          onPress={() => viewFrom()}
        />
      </View>
      {!demo && !preferences.kinshipLabels && (
        <Copy kind="small">
          Las etiquetas de parentesco están desactivadas en tus preferencias.
        </Copy>
      )}
    </View>
  );
}

export function TreeSearch({
  onLocate,
  onRecenter,
}: {
  onLocate: (id: string) => void;
  onRecenter: () => void;
}) {
  const { ownId, viewFrom, center, perspectiveId } = useTreePerspective();
  const { palette } = useDevice();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const actions = [
    {
      label: "Centrar",
      icon: "crosshair",
      run(id: string) {
        if (center === id) onRecenter();
        else onLocate(id);
      },
    },
    {
      label: "Cambiar perspectiva",
      icon: "users",
      run(id: string) {
        if (!center && id === (perspectiveId || ownId)) onRecenter();
        viewFrom(id);
      },
    },
  ] as const;
  return (
    <>
      <Tool
        icon="search"
        label="Buscar persona"
        onPress={() => setOpen(true)}
      />
      {open && (
        <Modal visible transparent onRequestClose={close}>
          <SafeAreaView
            style={{
              flex: 1,
              backgroundColor: "#0006",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <View
              style={{
                maxHeight: "90%",
                width: "100%",
                maxWidth: 520,
                alignSelf: "center",
                backgroundColor: palette.card,
                padding: 16,
                borderRadius: 18,
                gap: 12,
              }}
            >
              <Copy kind="heading">Buscar persona</Copy>
              <Copy kind="small">
                Centrar mueve el mapa. Cambiar perspectiva muestra los
                parentescos desde esa persona.
              </Copy>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 8 }}
              >
                <PersonPicker
                  renderResult={({ id }, label) => (
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: palette.line,
                        paddingTop: 10,
                        gap: 6,
                      }}
                    >
                      <Copy kind="label">{label}</Copy>
                      <View style={[styles.row, { gap: 6 }]}>
                        {actions.map((action) => (
                          <Pressable
                            key={action.icon}
                            accessibilityRole="button"
                            accessibilityLabel={action.label + ", " + label}
                            onPress={() => {
                              close();
                              action.run(id);
                            }}
                            style={({ pressed }) => [
                              styles.row,
                              {
                                flex: action.icon === "crosshair" ? 1 : 1.75,
                                justifyContent: "center",
                                gap: 5,
                                paddingHorizontal: 5,
                                paddingVertical: 6,
                                minHeight: 44,
                                borderRadius: 12,
                                backgroundColor: pressed
                                  ? palette.mint
                                  : palette.soft,
                              },
                            ]}
                          >
                            <Icon name={action.icon} size={16} />
                            <Copy
                              kind="small"
                              style={{
                                fontFamily: "JakartaSemi",
                                color: palette.primary,
                                textAlign: "center",
                              }}
                            >
                              {action.label}
                            </Copy>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}
                />
              </ScrollView>
              <Button secondary label="Cancelar" onPress={close} />
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}
