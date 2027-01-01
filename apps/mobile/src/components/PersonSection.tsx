import { useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { Copy, Icon, styles } from "./ui";

export function PersonSection({
  title,
  summary,
  icon,
  children,
  keepMounted = false,
  initiallyOpen = false,
  onNavigate,
  first = false,
}: {
  title: string;
  summary?: string;
  icon?: ComponentProps<typeof Icon>["name"];
  children?: ReactNode;
  onNavigate?: () => void;
  keepMounted?: boolean;
  initiallyOpen?: boolean;
  first?: boolean;
}) {
  const { palette } = useDevice();
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [visited, setVisited] = useState(initiallyOpen);
  return (
    <View
      style={{ borderTopWidth: first ? 0 : 1, borderTopColor: palette.line }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[title, summary].filter(Boolean).join(", ")}
        accessibilityState={onNavigate ? undefined : { expanded }}
        onPress={
          onNavigate ??
          (() => {
            setVisited(true);
            setExpanded(!expanded);
          })
        }
        style={({ pressed }) => [
          styles.row,
          { minHeight: 52, paddingVertical: 10, opacity: pressed ? 0.65 : 1 },
        ]}
      >
        {icon && <Icon name={icon} size={19} />}
        <View style={{ flex: 1, gap: 3 }}>
          <Copy
            kind={icon ? "label" : "body"}
            numberOfLines={expanded ? undefined : 2}
          >
            {title}
          </Copy>
          {!!summary && <Copy kind="small">{summary}</Copy>}
        </View>
        <Icon
          name={
            onNavigate
              ? "chevron-right"
              : expanded
                ? "chevron-up"
                : "chevron-down"
          }
          size={19}
        />
      </Pressable>
      {/* Preserve unfinished forms after the first visit. */}
      {(expanded || (keepMounted && visited)) && (
        <View
          style={{
            display: expanded ? "flex" : "none",
            gap: 8,
            ...(!icon && {
              borderLeftWidth: 2,
              borderLeftColor: palette.line,
              paddingLeft: 10,
            }),
            paddingBottom: 12,
          }}
        >
          {children}
        </View>
      )}
    </View>
  );
}
