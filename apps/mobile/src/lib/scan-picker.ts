type ScanPicker<T> = {
  requestCameraPermissionsAsync: () => Promise<{ granted: boolean }>;
  launchCameraAsync: () => Promise<T>;
  launchImageLibraryAsync: () => Promise<T>;
};

export async function pickScanImage<T>(
  picker: ScanPicker<T>,
  camera: boolean,
  web: boolean,
) {
  if (!camera) return picker.launchImageLibraryAsync();
  if (!web && !(await picker.requestCameraPermissionsAsync()).granted)
    throw Error(
      "Sin acceso a la cámara. Puedes elegir una imagen o habilitar la cámara en Ajustes.",
    );
  return picker.launchCameraAsync();
}
