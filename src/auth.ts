import fs from 'fs/promises';
import readline from 'readline/promises';
import { InferredAction } from './types.js';

export async function runAuthSetup(actionsFile: string, outputDir: string) {
  const content = await fs.readFile(actionsFile, 'utf-8');
  const actions: InferredAction[] = JSON.parse(content);

  const authModes = new Set(actions.map(a => a.authMode));
  
  // We always want to generate a .env file for BASE_URL, even if authMode is 'none'
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  await fs.mkdir(outputDir, { recursive: true });

  console.log(`\n\x1b[1m\x1b[33m--- Authentication Setup ---\x1b[0m`);
  console.log(`Your server requires configuration for: \x1b[1m${Array.from(authModes).join(', ')}\x1b[0m`);
  
  let defaultBaseUrl = "http://localhost:3000";
  if (actions.length > 0 && actions[0].sampleRequest?.url) {
    try {
      const parsed = new URL(actions[0].sampleRequest.url);
      defaultBaseUrl = `${parsed.protocol}//${parsed.host}`;
    } catch (e) {}
  }

  let envContent = `# AutoMCP Environment Variables\nBASE_URL=${defaultBaseUrl}\n`;

  if (authModes.has('bearer')) {
    const token = await rl.question(`Enter Bearer Token (optional, will be saved to .env): `);
    envContent += `BEARER_TOKEN=${token}\n`;
  }

  if (authModes.has('apiKey')) {
    const key = await rl.question(`Enter API Key Value: `);
    envContent += `API_KEY_VALUE=${key}\n`;
  }

  if (authModes.has('cookieSession')) {
    console.log(`\x1b[2mNote: Cookie session will be captured from your trace session.\x1b[0m`);
  }

  await fs.writeFile(`${outputDir}/.env`, envContent);
  console.log(`\x1b[32m✔ Created .env in ${outputDir}\x1b[0m`);
  
  rl.close();
}
