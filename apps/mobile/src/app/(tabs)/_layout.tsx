import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  View,
  Text,
  useWindowDimensions,
} from "react-native";
import { Tabs } from "expo-router";
import { useDevice } from "../../state/DevicePreferences";
import { tabs, tabLayout } from "../../lib/tab-layout";
import { Icon } from "../../components/ui";

function ActiveTabBackground({
  edge,
  bottom,
  index,
  horizontal,
}: {
  index: number;
  horizontal: boolean;
  edge: number;
  bottom: number;
}) {
  const { palette, reduced } = useDevice();
  const [position] = useState(() => new Animated.Value(index));
  const [width, setWidth] = useState(0);
  const slot = (width - 2 * edge) / tabs.length;
  const highlightWidth = Math.min(
    horizontal ? 132 : 100,
    Math.max(0, slot - 8),
  );
  const translateX = useMemo(
    () => Animated.multiply(position, slot),
    [position, slot],
  );

  useEffect(() => {
    const animation = Animated.timing(position, {
      toValue: index,
      duration: reduced ? 0 : 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [index, position, reduced]);

  return (
    <View
      pointerEvents="none"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flex: 1 }}
    >
      {width > 0 && (
        <Animated.View
          testID="tab-selection"
          style={{
            position: "absolute",
            top: 5,
            left: edge + (slot - highlightWidth) / 2,
            width: highlightWidth,
            bottom: bottom - 2,
            borderRadius: 16,
            backgroundColor: palette.mint,
            transform: [{ translateX }],
          }}
        />
      )}
    </View>
  );
}

export default function TabLayout() {
  const { palette, prefs } = useDevice();
  const inset = useSafeAreaInsets();
  const { fontScale, width, height } = useWindowDimensions();
  const layout = tabLayout(width, height, prefs.scale, fontScale, inset);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        tabBarLabelPosition: layout.horizontal ? "beside-icon" : "below-icon",
        tabBarStyle: {
          backgroundColor: palette.card,
          borderTopColor: palette.line,
          height: layout.height,
          paddingTop: 10,
          paddingBottom: layout.bottom,
        },
        tabBarLabel: ({ color, children }) => (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              fontFamily: "JakartaSemi",
              fontSize: layout.fontSize,
              lineHeight: layout.lineHeight,
              width: layout.labelWidth,
              maxWidth: layout.labelWidth,
              textAlign: "center",
              flexShrink: 0,
              color,
            }}
          >
            {children}
          </Text>
        ),
      }}
    >
      {tabs.map(({ name, title, icon }, index) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: name === "index" && prefs.familyHome ? "Inicio" : title,
            tabBarBackground: () => (
              <ActiveTabBackground
                edge={layout.edge}
                bottom={layout.bottom}
                horizontal={layout.horizontal}
                index={index}
              />
            ),
            tabBarIcon: ({ color }) => (
              <Icon
                name={name === "index" && prefs.familyHome ? "home" : icon}
                color={color}
                size={24}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
