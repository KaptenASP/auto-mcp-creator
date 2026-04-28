import fs from 'fs/promises';
import { CapturedRequest, InferredAction, JsonSchema } from './types.js';
import { isJunkPath } from './filters.js';
import { v4 as uuidv4 } from 'uuid';

export async function runInfer(requestsFile: string, outFile: string) {
  const content = await fs.readFile(requestsFile, 'utf-8');
  const requests: CapturedRequest[] = JSON.parse(content);

  const groups = new Map<string, CapturedRequest[]>();

  for (const req of requests) {
    // Aggressive Evaluation Heuristics
    if (req.responseStatus === 204) continue; // No content usually means telemetry/ping
    if (req.responseBodyType !== 'json') continue; // AI tools need structured JSON data
    if (isJunkPath(req.url)) continue; // Filter known junk endpoints
    
    const templated = templatePath(new URL(req.url).pathname);
    const key = `${req.method} ${templated.template}`;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key)!.push(req);
  }

  const actions: InferredAction[] = [];

  for (const [key, reqs] of groups.entries()) {
    const firstReq = reqs[0];
    const templated = templatePath(new URL(firstReq.url).pathname);
    
    // Aggregate queries and bodies
    const aggregatedQueries: Record<string, unknown[]> = {};
    const aggregatedBodies: any[] = [];
    
    for (const req of reqs) {
      for (const [k, v] of Object.entries(req.queryParams)) {
        if (!aggregatedQueries[k]) aggregatedQueries[k] = [];
        aggregatedQueries[k].push(v);
      }
      if (req.requestBody !== undefined) {
        aggregatedBodies.push(req.requestBody);
      }
    }

    const querySchema = inferObjectSchemaFromSamples(aggregatedQueries);
    const bodySchema = inferSchemaFromSamples(aggregatedBodies);
    
    const inputSchema: JsonSchema = {
      type: "object",
      properties: {},
      required: []
    };

    // Merge path params into input schema
    for (const [k, v] of Object.entries(templated.params)) {
      inputSchema.properties![k] = { type: v.type };
      inputSchema.required!.push(k);
    }

    // Merge body schema properties if it's an object
    if (bodySchema.type === 'object' && bodySchema.properties) {
      for (const [k, v] of Object.entries(bodySchema.properties)) {
        inputSchema.properties![k] = v;
      }
      if (bodySchema.required) {
        inputSchema.required!.push(...bodySchema.required);
      }
    }

    // Clean up empty objects
    if (Object.keys(inputSchema.properties!).length === 0) {
      delete inputSchema.properties;
      delete inputSchema.required;
    }

    const action: InferredAction = {
      id: uuidv4(),
      name: inferName(firstReq.method, templated.template),
      description: `Auto-inferred action for ${key}`,
      method: firstReq.method,
      urlTemplate: templated.template,
      pathParams: templated.params,
      querySchema,
      bodySchema,
      inputSchema,
      sideEffect: inferSideEffect(firstReq.method),
      authMode: 'none', // We'll detect this later or let user review
      observedRequestIds: reqs.map(r => r.id),
      sampleRequest: firstReq,
      sampleResponse: reqs.find(r => r.responseBody !== undefined)?.responseBody,
      reviewed: false
    };

    actions.push(action);
  }

  await fs.writeFile(outFile, JSON.stringify(actions, null, 2));
  console.log(`[infer] Generated ${actions.length} candidate actions in ${outFile}`);
}

function templatePath(pathname: string) {
  const parts = pathname.split('/').filter(Boolean);
  const params: Record<string, { type: "string" | "number" }> = {};
  
  const templatedParts = parts.map((part, index) => {
    // If it's a pure number
    if (/^\d+$/.test(part)) {
      const paramName = `id${index > 1 ? index : ''}`;
      params[paramName] = { type: 'string' }; // keeping string as safer bet for URLs
      return `{${paramName}}`;
    }
    // If it looks like a UUID
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part)) {
      const paramName = `uuid${index > 1 ? index : ''}`;
      params[paramName] = { type: 'string' };
      return `{${paramName}}`;
    }
    return part;
  });

  return {
    template: '/' + templatedParts.join('/'),
    params
  };
}

function inferName(method: string, template: string): string {
  const parts = template.split('/').filter(Boolean);
  const lastResource = [...parts].reverse().find(p => !p.startsWith('{')) || 'resource';
  
  let baseName = lastResource.replace(/[^a-zA-Z0-9]/g, '_');
  if (baseName.length > 40) {
    let hash = 0;
    for (let i = 0; i < template.length; i++) {
      hash = (Math.imul(31, hash) + template.charCodeAt(i)) | 0;
    }
    const shortHash = Math.abs(hash).toString(16).substring(0, 6);
    baseName = baseName.substring(0, 30) + '_' + shortHash;
  }
  
  switch (method.toUpperCase()) {
    case 'GET': return `list_${baseName}`;
    case 'POST': return `create_${baseName}`;
    case 'PUT':
    case 'PATCH': return `update_${baseName}`;
    case 'DELETE': return `delete_${baseName}`;
    default: return `${method.toLowerCase()}_${baseName}`;
  }
}

function inferSideEffect(method: string): "read" | "write" | "dangerous" {
  switch (method.toUpperCase()) {
    case 'GET':
    case 'HEAD':
    case 'OPTIONS':
      return 'read';
    case 'POST':
    case 'PUT':
    case 'PATCH':
      return 'write';
    case 'DELETE':
      return 'dangerous';
    default:
      return 'dangerous';
  }
}

function inferSchemaFromSamples(samples: any[]): JsonSchema {
  if (samples.length === 0) return { type: "object" };

  // Just grab the first valid object we can find for the MVP schema inference.
  // In a production version, we would deeply merge and find optional fields.
  const obj = samples.find(s => s && typeof s === 'object' && !Array.isArray(s));
  if (!obj) return { type: "object" };

  return inferObjectSchemaFromSamples(obj);
}

function inferObjectSchemaFromSamples(obj: Record<string, any>): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];

  for (const [k, v] of Object.entries(obj)) {
    required.push(k); // assume required for MVP
    
    let inferredType: any = typeof v;
    if (inferredType === 'number' && Number.isInteger(v)) {
      inferredType = 'integer'; // JSON Schema standard
    }
    
    properties[k] = { type: inferredType };
  }

  return {
    type: "object",
    properties,
    required
  };
}
