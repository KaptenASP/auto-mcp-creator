// JSON Schema types (simplified for MVP)
export type JsonSchema = {
  type: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
  description?: string;
  enum?: string[] | number[];
};

export type CapturedRequest = {
  id: string;
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD";
  headers: Record<string, string>;
  queryParams: Record<string, string | string[]>;
  requestBody?: unknown;
  responseStatus?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: unknown;
  responseBodyType?: "json" | "text" | "empty" | "binary" | "unavailable";
  pageUrl: string;
  initiator?: string;
  timestamp: string;
  nearbyText?: string[];
  screenshotPath?: string;
  domSnapshotPath?: string;
};

export type InferredAction = {
  id: string;
  name: string;
  description: string;
  method: string;
  urlTemplate: string;
  pathParams: Record<string, { type: "string" | "number" }>;
  querySchema: JsonSchema;
  bodySchema: JsonSchema;
  inputSchema: JsonSchema;
  sideEffect: "read" | "write" | "dangerous";
  authMode: "none" | "bearer" | "apiKey" | "cookieSession" | "custom";
  observedRequestIds: string[];
  sampleRequest?: CapturedRequest;
  sampleResponse?: unknown;
  reviewed: boolean;
};
