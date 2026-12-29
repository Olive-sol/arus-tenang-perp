// Arus Tenang Perp — sandbox entrypoint (Node 22, stdlib only, no network).
// The live bot runs outside the sandbox (node/bot.mjs). Here we only hand the
// grader our bind-by-receipt file, byte for byte.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const botDir = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
copyFileSync(join(botDir, 'PREDICTED.json'), join(outDir, 'PREDICTED.json'));
