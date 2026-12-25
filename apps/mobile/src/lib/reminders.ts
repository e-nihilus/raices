import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { reminderText, type DevicePreferences } from "./device-preferences";
const identifier = "origins-recordatorio";
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
export async function scheduleReminder(p: DevicePreferences) {
  if (p.reminder === "off") {
    await Notifications.cancelScheduledNotificationAsync(identifier);
    return;
  }
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync(identifier, {
      name: "Recordatorios de Origins",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: false,
    });
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain)
    permission = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: false, allowBadge: false },
    });
  if (!permission.granted)
    throw Error(
      "Las notificaciones están desactivadas. Permítelas en los ajustes del dispositivo para recibir recordatorios.",
    );
  const time = { hour: p.hour, minute: 0, channelId: identifier };
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: { title: "Origins", body: reminderText, sound: false },
    trigger:
      p.reminder === "daily"
        ? { ...time, type: Notifications.SchedulableTriggerInputTypes.DAILY }
        : {
            ...time,
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: 1,
          },
  });
}
