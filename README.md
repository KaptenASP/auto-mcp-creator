# AutoMCP 🚀

AutoMCP is a powerful CLI tool that reverse-engineers website APIs into functional **Model Context Protocol (MCP)** servers. 

It intercepts real network traffic from your browser, infers API structures, and generates a type-safe TypeScript MCP server that you can immediately use with AI assistants like Claude, Cursor, or Gemini.

## Features

- **Guided Workflow**: A single command (`create`) takes you from URL to a runnable MCP server.
- **Real-time Tracing**: Watch API calls being intercepted live in your terminal while you interact with the site.
- **AI-Assisted Inference**: Automatically detects endpoint structures, parameters, and authentication requirements.
- **Interactive Review**: Curate and refine the discovered tools before generating the server.
- **Ready-to-Use Servers**: Generates a complete TypeScript project with Zod validation and MCP SDK integration.

## Installation

```bash
# Clone the repository
git clone https://github.com/your-username/MCPCreator.git
cd MCPCreator

# Install dependencies and link the CLI
npm install
npm run build
npm link
```

## Usage

### The "All-in-One" Command

The fastest way to get started is the `create` command:

```bash
automcp create https://example.com
```

This will:
1. Open a browser for you to interact with the site.
2. Capture relevant API calls.
3. Guide you through reviewing and naming the tools.
4. Prompt for necessary authentication (Bearer tokens, API keys).
5. Generate a new MCP server project in `./generated-server`.

### Options

- `--out <dir>`: Specify a different output directory (default: `./generated-server`).
- `--name <name>`: Set the name of the generated MCP server (e.g., `substack-server`).
- `--approve-all`: Skip the interactive review and approve all discovered tools.

## Testing Your Generated Server

1. Navigate to the output directory: `cd generated-server`
2. Install dependencies: `npm install`
3. Build the server: `npm run build`
4. Test with the **MCP Inspector**:
   ```bash
   npx @modelcontextprotocol/inspector node ./dist/index.js
   ```

## Configuration

The generated server uses a `.env` file for configuration:
- `BASE_URL`: The origin of the API (automatically inferred).
- `AUTH_TOKEN` / `API_KEY`: Credentials required to make authorized requests.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

---
Built with ❤️ for the MCP ecosystem.
