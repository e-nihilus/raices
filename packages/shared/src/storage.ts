export type ArchiveFile = {
  id: string;
  kind: "audio" | "document" | "answer";
  position?: number;
  mime: string;
  size: number | null;
  excluded: boolean;
};
export type StorageReport = { files: ArchiveFile[]; stamp: string };
export type ArchivePlan = {
  files: (ArchiveFile & { url: string })[];
  stamp: string;
  data: Record<string, unknown> & {
    conversations: { id: string }[];
    limited?: boolean;
  };
  account: unknown;
  excluded: number;
};
