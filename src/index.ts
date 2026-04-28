#!/usr/bin/env node
import { Command } from "commander";
import { runTrace } from "./trace.js";
import { runInfer } from "./infer.js";
import { runReview } from "./review.js";
import { runGenerate } from "./generate.js";
import { runAuthSetup } from "./auth.js";

const program = new Command();

program
  .name("automcp")
  .description("Turn websites into MCP servers automatically")
  .version("1.0.0");

program
  .command("trace <url>")
  .description("Opens the URL in a browser and records network traffic")
  .option("--out <dir>", "Output directory", "./output")
  .option("--manual", "Manual exploration mode")
  .option("--script <name>", "Scripted exploration for known targets (e.g. sandbox)")
  .option("--executable-path <path>", "Launch a specific browser executable (e.g. ChatGPT Atlas) with CDP enabled")
  .action(async (url, options) => {
    console.log(`[trace] Target: ${url}`);
    console.log(`[trace] Options: ${JSON.stringify(options)}`);
    try {
      await runTrace(url, {
        outDir: options.out,
        manual: options.manual,
        script: options.script,
        executablePath: options.executablePath
      });
      console.log("[trace] Done.");
      process.exit(0);
    } catch (err) {
      console.error("[trace] Failed:", err);
      process.exit(1);
    }
  });

program
  .command("infer <requests.json>")
  .description("Converts raw captured traffic into candidate API actions")
  .option("--out <file>", "Output file for actions", "./output/actions.json")
  .action(async (requestsJson, options) => {
    console.log(`[infer] Input: ${requestsJson}`);
    console.log(`[infer] Output: ${options.out}`);
    try {
      await runInfer(requestsJson, options.out);
      console.log("[infer] Done.");
      process.exit(0);
    } catch (err) {
      console.error("[infer] Failed:", err);
      process.exit(1);
    }
  });

program
  .command("review <actions.json>")
  .description("AI-assisted review to filter and refine inferred actions")
  .option("--approve-all", "Approve all inferred actions without interaction")
  .action(async (actionsJson, options) => {
    try {
      await runReview(actionsJson, { approveAll: options.approveAll });
      process.exit(0);
    } catch (err) {
      console.error("[review] Failed:", err);
      process.exit(1);
    }
  });

program
  .command("generate <actions.json>")
  .description("Generates a runnable TypeScript MCP server")
  .requiredOption("--out <dir>", "Output directory for the generated project")
  .option("--name <name>", "Name of the generated server", "generated-mcp-server")
  .action(async (actionsJson, options) => {
    console.log(`[generate] Input: ${actionsJson}`);
    console.log(`[generate] Output Directory: ${options.out}`);
    try {
      await runGenerate(actionsJson, options.out, options.name);
      console.log("[generate] Done.");
      process.exit(0);
    } catch (err) {
      console.error("[generate] Failed:", err);
      process.exit(1);
    }
  });

program
  .command("create <url>")
  .description("End-to-end pipeline: trace -> infer -> review -> generate")
  .option("--out <dir>", "Final output directory for the server", "./generated-server")
  .option("--name <name>", "Name of the generated server", "generated-mcp-server")
  .option("--manual", "Manual exploration mode", true)
  .option("--approve-all", "Automatically approve all discovered tools")
  .option("--executable-path <path>", "Launch a specific browser executable (e.g. ChatGPT Atlas) with CDP enabled")
  .action(async (url, options) => {
    const tempDir = "./output-temp";
    
    console.log(`\n\x1b[1m\x1b[34m======================================================\x1b[0m`);
    console.log(`\x1b[1m\x1b[34m   AutoMCP: Transforming ${url} into a Server\x1b[0m`);
    console.log(`\x1b[1m\x1b[34m======================================================\x1b[0m\n`);
    
    try {
      console.log(`\x1b[1m\x1b[32m[1/4] Tracing Network Traffic...\x1b[0m`);
      console.log(`\x1b[2m      Opening browser to capture API calls. Please interact with the site.\x1b[0m`);
      
      await runTrace(url, {
        outDir: tempDir,
        manual: options.manual,
        executablePath: options.executablePath
      });
      
      console.log(`\n\x1b[1m\x1b[32m[2/4] Inferring API Actions...\x1b[0m`);
      const requestsJson = `${tempDir}/requests.json`;
      const actionsJson = `${tempDir}/actions.json`;
      await runInfer(requestsJson, actionsJson);
      
      console.log(`\n\x1b[1m\x1b[32m[3/4] Reviewing & Curating Tools...\x1b[0m`);
      await runReview(actionsJson, { approveAll: options.approveAll });
      
      console.log(`\n\x1b[1m\x1b[32m[4/4] Configuring Authentication & Generating...\x1b[0m`);
      await runAuthSetup(actionsJson, options.out);
      await runGenerate(actionsJson, options.out, options.name);
      
      console.log(`\n\x1b[1m\x1b[35m======================================================\x1b[0m`);
      console.log(`\x1b[1m\x1b[35m   Success! Your MCP server is ready in:\x1b[0m`);
      console.log(`\x1b[1m\x1b[35m   ${options.out}\x1b[0m`);
      console.log(`\x1b[1m\x1b[35m======================================================\x1b[0m\n`);
      
      process.exit(0);
    } catch (err) {
      console.error(`\n\x1b[1m\x1b[31m[!] Pipeline failed:\x1b[0m`, err);
      process.exit(1);
    }
  });

program
  .command("test <generated-server>")
  .description("Starts the generated MCP server and validates basic behavior")
  .option("--actions <file>", "The reviewed actions file to compare against")
  .action((generatedServer, options) => {
    console.log(`[test] Server Target: ${generatedServer}`);
    console.log(`[test] Actions File: ${options.actions}`);
    console.log("[test] Not yet implemented.");
  });

program.parse();
