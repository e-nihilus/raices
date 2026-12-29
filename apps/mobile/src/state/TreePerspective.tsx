import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { demoUser } from "../lib/demo";
import { useLibrary } from "./LibraryProvider";

const TreePerspective = createContext<{
  ownId?: string | null;
  perspectiveId?: string;
  center: string;
  setCenter: (id: string) => void;
  viewFrom: (id?: string) => void;
} | null>(null);

export function TreePerspectiveProvider({ children }: { children: ReactNode }) {
  const { data, demo, user } = useLibrary();
  const ownId = demo ? demoUser.personId : data.referencePersonId;
  const [selection, select] = useState<{
    id: string;
    user: typeof user;
    demo: boolean;
  }>();
  const [center, setCenter] = useState("");
  const perspectiveId =
    selection &&
    selection.user === user &&
    selection.demo === demo &&
    selection.id !== ownId &&
    data.people.some((p) => p.id === selection.id)
      ? selection.id
      : undefined;

  if (selection && !perspectiveId) {
    select(undefined);
    setCenter("");
  }

  function viewFrom(id?: string) {
    select(id && id !== ownId ? { id, user, demo } : undefined);
    setCenter("");
  }

  return (
    <TreePerspective.Provider
      value={{ ownId, perspectiveId, center, setCenter, viewFrom }}
    >
      {children}
    </TreePerspective.Provider>
  );
}

export function useTreePerspective() {
  const state = useContext(TreePerspective);
  if (!state) throw new Error("Missing TreePerspectiveProvider");
  return state;
}
