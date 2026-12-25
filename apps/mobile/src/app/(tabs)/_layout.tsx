import { useEffect, useState } from "react";
import { Animated, Easing, View, Text, useWindowDimensions } from "react-native";
import { Tabs, usePathname } from "expo-router";
import { useDevice } from "../../state/DevicePreferences";
import { Icon } from "../../components/ui";

function ActiveTabBackground() {
  const {palette,reduced}=useDevice();
  const pathname = usePathname();
  const index = pathname.startsWith("/memories") ? 1 : pathname.startsWith("/family") ? 2 : pathname.startsWith("/archive") ? 3 : 0;
  const [position] = useState(() => new Animated.Value(index));
  const [width, setWidth] = useState(0);
  const highlightWidth = Math.min(100, Math.max(0, width / 4 - 8));

  useEffect(() => {
    const animation = Animated.timing(position, { toValue: index, duration: reduced?0:260, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [index, position,reduced]);

  return <View pointerEvents="none" onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flex: 1 }}>
    {width > 0 && <Animated.View style={{ position: "absolute", top: 5, left: (width / 4 - highlightWidth) / 2, width: highlightWidth, bottom: 16, borderRadius: 20, backgroundColor: palette.mint, transform: [{ translateX: Animated.multiply(position, width / 4) }] }} />}
  </View>;
}

export default function TabLayout() {
  const {palette,prefs}=useDevice();
  const {fontScale,width}=useWindowDimensions();
  const scale=Math.min(prefs.scale, Math.max(1,width/296));
  const [lines,setLines]=useState(18);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        tabBarBackground: () => <ActiveTabBackground />,
        tabBarStyle: {
          backgroundColor: palette.bg,
          borderTopColor: palette.line,
          height: 68+Math.max(lines,18*fontScale),
          paddingTop: 10,
          paddingBottom: 22,
        },
        tabBarLabel:({color,children})=><Text onLayout={e=>{const h=e.nativeEvent.layout.height;setLines(previous=>Math.max(h,previous))}} style={{fontFamily:prefs.simpleFont?undefined:"JakartaSemi",fontSize:12*scale,lineHeight:17*scale,textAlign:"center",flexShrink:0,maxWidth:"100%",color}}>{children}</Text>,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Grabar",
          tabBarIcon: ({ color }) => <Icon name="mic" color={color} />,
        }}
      />
      <Tabs.Screen
        name="memories"
        options={{
          title: "Recuerdos",
          tabBarIcon: ({ color }) => <Icon name="book-open" color={color} />,
        }}
      />
      <Tabs.Screen
        name="family"
        options={{
          title: "Familia",
          tabBarIcon: ({ color }) => <Icon name="users" color={color} />,
        }}
      />
      <Tabs.Screen
        name="archive"
        options={{
          title: "Archivo IA",
          tabBarIcon: ({ color }) => <Icon name="zap" color={color} />,
        }}
      />
    </Tabs>
  );
}
