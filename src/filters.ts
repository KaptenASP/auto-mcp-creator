export function isStaticAsset(url: string): boolean {
  const staticExtensions = [
    '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.svg', 
    '.woff', '.woff2', '.ttf', '.eot', '.ico', '.mp4', '.webm', 
    '.ogg', '.mp3', '.wav', '.flac', '.aac'
  ];
  
  try {
    const parsedUrl = new URL(url);
    const pathname = parsedUrl.pathname.toLowerCase();
    return staticExtensions.some(ext => pathname.endsWith(ext));
  } catch {
    return false;
  }
}

export function isTrackingOrAnalytics(url: string): boolean {
  const trackingDomainsAndPaths = [
    'google-analytics.com',
    'analytics.google.com',
    'googletagmanager.com',
    'sentry.io',
    'datadoghq.com',
    'segment.com',
    'mixpanel.com',
    'amplitude.com',
    'hotjar.com',
    '/api/telemetry',
    '/api/events',
    '/api/metrics',
    'play.google.com/log'
  ];

  try {
    const parsedUrl = new URL(url);
    const urlString = parsedUrl.toString().toLowerCase();
    return trackingDomainsAndPaths.some(tracker => urlString.includes(tracker));
  } catch {
    return false;
  }
}

export function isJunkPath(url: string): boolean {
  try {
    const parsedUrl = new URL(url);
    const pathname = parsedUrl.pathname.toLowerCase();
    
    const junkPatterns = [
      '/gen_204',
      '/ping',
      '/log',
      '/metrics',
      '/telemetry',
      '/_/' // Common Google internal JS chunk routing
    ];
    
    return junkPatterns.some(pattern => pathname.includes(pattern));
  } catch {
    return false;
  }
}

export function shouldRedactHeader(headerName: string): boolean {
  const sensitiveHeaders = [
    'authorization',
    'cookie',
    'set-cookie',
    'x-api-key',
    'api-key',
    'session-id',
    'token'
  ];
  return sensitiveHeaders.includes(headerName.toLowerCase());
}

export function filterHeaders(headers: Record<string, string>): Record<string, string> {
  const filtered: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (shouldRedactHeader(key)) {
      filtered[key] = '[REDACTED]';
    } else {
      filtered[key] = value;
    }
  }
  return filtered;
}
