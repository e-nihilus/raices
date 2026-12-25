import type { Href } from "expo-router";
export const sections = {
  appearance: "Apariencia",
  accessibility: "Accesibilidad",
  notifications: "Notificaciones",
  recording: "Grabación",
  intelligence: "Inteligencia artificial",
  tree: "Árbol familiar",
  security:"Cuenta y seguridad",
  profile: "Información personal",
  reference: "Mi ficha en el árbol",
  privacy: "Privacidad y permisos",
  media: "Permisos del archivo",
  connections: "Familia y conexiones",
  requests: "Solicitudes familiares",
  find: "Buscar familiares",
  shared: "Árbol compartido",
  storage: "Almacenamiento",
  sync: "Sincronización",
  data: "Exportar mis datos",
  help: "Ayuda y primeros pasos",
  diagnostics: "Diagnóstico y soporte",
  about: "Acerca de Origins",
};
export type Section = keyof typeof sections;
export function preference(section: Section): Href {
  return { pathname: "/preferences/[section]", params: { section } } as Href;
}
