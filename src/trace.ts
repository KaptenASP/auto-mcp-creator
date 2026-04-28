import { chromium, BrowserContext, Page, Request } from 'playwright';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs/promises';
import path from 'path';
import { CapturedRequest } from './types.js';
import { filterHeaders, isStaticAsset, isTrackingOrAnalytics } from './filters.js';

export interface TraceOptions {
  outDir: string;
  manual: boolean;
  script?: string;
  executablePath?: string;
}

export async function runTrace(url: string, options: TraceOptions) {
  const { outDir, executablePath, script, manual } = options;
  
  await fs.mkdir(outDir, { recursive: true });
  await fs.mkdir(path.join(outDir, 'screenshots'), { recursive: true });
  await fs.mkdir(path.join(outDir, 'dom_snapshots'), { recursive: true });

  const requestsJsonPath = path.join(outDir, 'requests.json');
  const harPath = path.join(outDir, 'trace.har');

  let context: BrowserContext;

  console.log(`[trace] Initializing browser...`);
  if (executablePath) {
    console.log(`[trace] Launching custom executable via CDP: ${executablePath}`);
    // In a real scenario, we might need to spawn the executable with --remote-debugging-port
    // and then connect. For this MVP, we assume the user/we can spawn it or connect.
    // For simplicity, we launch it using Playwright's launchPersistentContext with the executablePath
    // and specific args, which essentially does the same thing if it's Chromium-based.
    context = await chromium.launchPersistentContext('', {
      executablePath,
      headless: false,
      recordHar: { path: harPath },
      viewport: null, // use default window size
    });
  } else {
    console.log(`[trace] Launching bundled Chromium`);
    context = await chromium.launchPersistentContext('', {
      headless: false,
      recordHar: { path: harPath },
    });
  }

  // Use the first page or create a new one
  const pages = context.pages();
  const page: Page = pages.length > 0 ? pages[0] : await context.newPage();

  const capturedRequests: CapturedRequest[] = [];

  page.on('response', async (response) => {
    const request = response.request();
    const reqUrl = request.url();
    const method = request.method() as CapturedRequest['method'];

    if (method === 'OPTIONS' || method === 'HEAD') return;
    if (isStaticAsset(reqUrl) || isTrackingOrAnalytics(reqUrl)) return;

    try {
      const id = uuidv4();
      const headers = filterHeaders(request.headers());
      const resHeaders = filterHeaders(response.headers());
      
      const parsedUrl = new URL(reqUrl);
      const queryParams: Record<string, string> = {};
      parsedUrl.searchParams.forEach((val, key) => { queryParams[key] = val; });

      let requestBody: unknown = undefined;
      const postData = request.postData();
      if (postData) {
        try {
          requestBody = JSON.parse(postData);
        } catch {
          requestBody = postData; // save as string if not JSON
        }
      }

      let responseBody: unknown = undefined;
      let responseBodyType: CapturedRequest['responseBodyType'] = 'unavailable';
      
      try {
        const bodyBuffer = await response.body();
        const contentType = resHeaders['content-type'] || '';
        
        if (contentType.includes('application/json')) {
          responseBody = JSON.parse(bodyBuffer.toString('utf-8'));
          responseBodyType = 'json';
        } else if (contentType.includes('text/')) {
          responseBody = bodyBuffer.toString('utf-8');
          responseBodyType = 'text';
        } else {
          responseBodyType = 'binary';
        }
      } catch (e) {
        responseBodyType = 'empty';
      }

      const isApi = (resHeaders['content-type'] || '').includes('application/json') || 
                    reqUrl.includes('/api/') || 
                    reqUrl.includes('/trpc/');

      if (isApi) {
        process.stdout.write(`\r\x1b[K\x1b[2m      • Intercepted: \x1b[0m\x1b[1m\x1b[36m${method}\x1b[0m \x1b[2m${parsedUrl.pathname}\x1b[0m\n`);
      }

      capturedRequests.push({
        id,
        url: reqUrl,
        method,
        headers,
        queryParams,
        requestBody,
        responseStatus: response.status(),
        responseHeaders: resHeaders,
        responseBody,
        responseBodyType,
        pageUrl: page.url(),
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error(`[trace] Error capturing response for ${reqUrl}`, err);
    }
  });

  console.log(`[trace] Navigating to ${url}`);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
  } catch (err: any) {
    console.log(`\x1b[33m[trace] Navigation interrupted (browser may have been closed): ${err.message}\x1b[0m`);
  }

  if (script === 'sandbox') {
    console.log(`[trace] Running sandbox script...`);
    // Wait for the tasks container to load
    await page.waitForSelector('#tasks-container');
    
    // Create a task
    await page.fill('#new-title', 'Generated Task by Script');
    await page.fill('#new-priority', '10');
    await page.click('button[type="submit"]');
    
    // Wait for network
    await page.waitForTimeout(1000);
    
    // Update the task (just click the first update button)
    const updateButtons = await page.$$('text=Update');
    if (updateButtons.length > 0) {
      await updateButtons[0].click();
      await page.waitForTimeout(1000);
    }
    
    // Delete the task
    const deleteButtons = await page.$$('text=Delete');
    if (deleteButtons.length > 0) {
      await deleteButtons[0].click();
      await page.waitForTimeout(1000);
    }
  } else if (manual) {
    if (!page.isClosed()) {
      console.log(`[trace] Manual mode. Please interact with the browser. Close the browser window when done.`);
      // Wait for the context or the main page to close
      await new Promise<void>((resolve) => {
        page.on('close', () => resolve());
        context.on('close', () => resolve());
      });
    }
  } else {
    // Just wait a bit and close
    await page.waitForTimeout(5000);
  }

  // Take final screenshots and snapshots if possible
  try {
    if (!page.isClosed()) {
      const screenshotPath = path.join(outDir, 'screenshots', 'final.png');
      await page.screenshot({ path: screenshotPath });
      
      const domPath = path.join(outDir, 'dom_snapshots', 'final.html');
      const html = await page.content();
      await fs.writeFile(domPath, html);
    }
  } catch (err) {
    // Ignore errors if page is already gone
  } finally {
    try {
      await context.close();
    } catch (e) {}
  }

  // Save requests
  await fs.writeFile(requestsJsonPath, JSON.stringify(capturedRequests, null, 2));
  console.log(`[trace] Captured ${capturedRequests.length} API requests to ${requestsJsonPath}`);
  console.log(`[trace] Trace saved to ${harPath}`);
}
