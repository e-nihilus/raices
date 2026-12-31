import type { Conversation } from "@raices/shared";
import { useState } from "react";
import { apiUrl } from "../lib/api";
import { memoryStatus, processingMessage } from "../lib/memory-status";
import { useLibrary } from "../state/LibraryProvider";
import { Badge, Button, Card, Copy } from "./ui";

export function MemoryProcessing({
  memory,
  afterSave = false,
}: {
  memory: Conversation;
  afterSave?: boolean;
}) {
  const lib = useLibrary();
  const [retrying, setRetrying] = useState(false);
  const { label, uploading, action } = memoryStatus(memory, lib.uploadingIds);
  if (memory.status === "ready") return null;
  const failed = memory.status === "failed";
  return (
    <Card>
      {afterSave && !failed && memory.status !== "local" ? (
        <Copy kind="label" accessibilityLiveRegion="polite">
          {memory.status === "queued"
            ? "1 de 3"
            : memory.status === "transcribing"
              ? "2 de 3"
              : "3 de 3"}{" "}
          · {label}
        </Copy>
      ) : (
        (!afterSave || uploading || failed) && (
          <Badge tone={failed ? "error" : "pending"}>{label}</Badge>
        )
      )}
      {!uploading && (
        <Copy>
          {afterSave &&
          memory.status === "queued" &&
          !memory.error &&
          lib.aiConfigured !== false
            ? "El audio está a la espera de transcripción."
            : processingMessage(memory, lib.aiConfigured)}
        </Copy>
      )}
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
