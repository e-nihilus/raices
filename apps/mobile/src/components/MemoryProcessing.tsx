import type { Conversation } from "@raices/shared";
import { useState } from "react";
import { apiUrl } from "../lib/api";
import { memoryStatus, processingMessage } from "../lib/memory-status";
import { useLibrary } from "../state/LibraryProvider";
import { Badge, Button, Card, Copy } from "./ui";

export function MemoryProcessing({ memory }: { memory: Conversation }) {
  const lib = useLibrary();
  const [retrying, setRetrying] = useState(false);
  const { label, uploading, action } = memoryStatus(memory, lib.uploadingIds);
  if (memory.status === "ready") return null;
  const failed = memory.status === "failed";
  return (
    <Card>
      <Badge tone={failed ? "error" : "pending"}>{label}</Badge>
      {!uploading && <Copy>{processingMessage(memory, lib.aiConfigured)}</Copy>}
      {action && !!apiUrl && (
        <Button
          label={action}
          icon={failed ? "refresh-cw" : "upload-cloud"}
          disabled={lib.busy || retrying}
          loading={retrying}
          onPress={() => {
            setRetrying(true);
            void lib
              .run(() => lib.retry(memory))
              .finally(() => setRetrying(false));
          }}
        />
      )}
    </Card>
  );
}
