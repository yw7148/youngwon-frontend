export type ModelRequest = { id: number } & (
  { type: "load" } | { type: "compare"; requirements: string[]; passages: string[] }
);

export type ModelReply = { id: number } & (
  | { type: "progress"; percent?: number }
  | { type: "ready" }
  | { type: "result"; similarities: number[][] }
  | { type: "unavailable" }
);
