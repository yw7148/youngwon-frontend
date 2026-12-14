export type ModelRequest = { type: "load" } | { type: "compare"; requirements: string[]; passages: string[] };

export type ModelReply =
  | { type: "progress"; percent: number }
  | { type: "ready" }
  | { type: "result"; similarities: number[][] }
  | { type: "unavailable" };
