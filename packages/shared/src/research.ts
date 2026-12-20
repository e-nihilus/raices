export type InternalEvidence = {
  kind: "audio" | "document";
  id: string;
  sourceId: string;
  segmentId?: string;
  statement: string;
  quote: string;
  title: string;
  stamp: string;
};
export type ResearchDecision = "pending" | "rejected" | "accepted";
export type ResearchReview = {
  decision: ResearchDecision;
  revision: number;
  note: string;
  reviewedAt: string;
  reviewer: string;
  stale: boolean;
  fact?: InternalEvidence;
};
export type SourceSearch = {
  id: string;
  query: string;
  createdAt: string;
  text: string;
  citations: {
    url: string;
    title: string;
    start: number;
    end: number;
    review?: ResearchReview;
  }[];
};
