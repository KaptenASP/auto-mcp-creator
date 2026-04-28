import fs from 'fs/promises';
import readline from 'readline/promises';
import { InferredAction } from './types.js';

export interface ReviewOptions {
  approveAll?: boolean;
}

export async function runReview(actionsFile: string, options: ReviewOptions = {}) {
  let content: string;
  try {
    content = await fs.readFile(actionsFile, 'utf-8');
  } catch (err) {
    console.error(`\x1b[31m[review] Could not read ${actionsFile}.\x1b[0m`);
    return;
  }

  let actions: InferredAction[] = JSON.parse(content);
  
  if (actions.length === 0) {
    console.log('\x1b[33m[review] No actions found to review.\x1b[0m');
    return;
  }

  if (options.approveAll) {
    const curated = actions.map(a => ({ ...a, reviewed: true }));
    await fs.writeFile(actionsFile, JSON.stringify(curated, null, 2));
    console.log(`\x1b[32m✔ Auto-approved all ${actions.length} tools.\x1b[0m`);
    return;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  console.log(`\n\x1b[1m\x1b[34m--- Tool Review Manager ---\x1b[0m`);
  console.log(`Found \x1b[1m${actions.length}\x1b[0m potential API tools.\n`);

  // Summary list
  actions.forEach((a, i) => {
    console.log(`  \x1b[1m[${i + 1}]\x1b[0m \x1b[36m${a.name.padEnd(25)}\x1b[0m \x1b[2m${a.method} ${a.urlTemplate}\x1b[0m`);
  });

  console.log(`\n\x1b[1mWhat would you like to do?\x1b[0m`);
  console.log(`  \x1b[1m[a]\x1b[0m Approve All`);
  console.log(`  \x1b[1m[r]\x1b[0m Review One-by-One`);
  console.log(`  \x1b[1m[x]\x1b[0m Reject All & Exit`);

  const choice = (await rl.question(`\nSelection: `)).trim().toLowerCase();

  let curatedActions: InferredAction[] = [];

  if (choice === 'a') {
    curatedActions = actions.map(a => ({ ...a, reviewed: true }));
    console.log(`\x1b[32m✔ Approved all ${actions.length} tools.\x1b[0m`);
  } else if (choice === 'r') {
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      console.log(`\n\x1b[1m[Action ${i + 1}/${actions.length}]\x1b[0m`);
      console.log(`Name:        \x1b[36m${action.name}\x1b[0m`);
      console.log(`Endpoint:    \x1b[2m${action.method} ${action.urlTemplate}\x1b[0m`);
      
      if (action.sampleResponse) {
        let snippet = JSON.stringify(action.sampleResponse, null, 2);
        if (snippet.length > 150) snippet = snippet.substring(0, 150) + '...';
        console.log(`Sample Res:  \x1b[2m${snippet}\x1b[0m`);
      }

      const answer = (await rl.question(`Keep this tool? [y/N/e (edit)]: `)).trim().toLowerCase();
      if (answer === 'y' || answer === 'yes') {
        action.reviewed = true;
        curatedActions.push(action);
        console.log(`\x1b[32m  Added.\x1b[0m`);
      } else if (answer === 'e' || answer === 'edit') {
        console.log(`\x1b[33m  Manual editing via terminal not yet implemented. Keep for now?\x1b[0m`);
        const keep = (await rl.question(`  Keep anyway? [y/N]: `)).trim().toLowerCase();
        if (keep === 'y') {
          action.reviewed = true;
          curatedActions.push(action);
        }
      } else {
        console.log(`\x1b[31m  Skipped.\x1b[0m`);
      }
    }
  } else {
    console.log(`\x1b[33mExiting without changes.\x1b[0m`);
    rl.close();
    return;
  }

  rl.close();

  await fs.writeFile(actionsFile, JSON.stringify(curatedActions, null, 2));
  console.log(`\n\x1b[32m[review] Saved ${curatedActions.length} reviewed actions to ${actionsFile}.\x1b[0m`);
}
