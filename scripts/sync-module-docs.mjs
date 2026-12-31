import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HELP_TS_PATH = path.join(ROOT, 'src', 'data', 'moduleHelp.ts');
const MEMOIR_PATH = path.join(ROOT, 'docs', 'MEMOIRE_TECHNIQUE.md');

export const MODULE_ORDER = [
  'layout',
  'ops_setup',
  'phase1',
  'settings',
  'overview',
  'variations',
  'gantt',
  'pert',
  'yamazumi',
  'smed',
  'spaghetti',
  'vsm',
  'capacity',
  'studio',
  'pdca',
  'sop',
  'compare',
];

export const START_MARKER = '<!-- MODULE_HELP_START -->';
export const END_MARKER = '<!-- MODULE_HELP_END -->';

export async function loadModuleHelp() {
  const src = fs.readFileSync(HELP_TS_PATH, 'utf8');
  const decl = 'export const MODULE_HELP: Record<ViewId, ModuleHelpEntry> =';
  const idx = src.indexOf(decl);
  if (idx === -1) {
    throw new Error(`Could not find "${decl}" in ${HELP_TS_PATH}`);
  }
  const jsCode = `export const MODULE_HELP =${src.slice(idx + decl.length)}`;
  const encoded = Buffer.from(jsCode, 'utf8').toString('base64');
  const mod = await import(`data:text/javascript;base64,${encoded}`);
  return mod.MODULE_HELP;
}

export function renderModuleHelpMarkdown(moduleHelp) {
  const lines = [START_MARKER];
  MODULE_ORDER.forEach((viewId, index) => {
    const entry = moduleHelp[viewId];
    if (!entry) {
      throw new Error(`Missing MODULE_HELP entry for viewId "${viewId}"`);
    }
    const en = entry.en;
    lines.push('');
    lines.push(`<a id="${entry.anchor}"></a>`);
    lines.push('');
    lines.push(`### ${index + 1}. ${en.title} (\`${viewId}\` — Pillar ${entry.pillar})`);
    lines.push('');
    lines.push(`**Why this module?** ${en.why}`);
    lines.push('');
    lines.push(`**Why this methodological choice?** ${en.whyThisWay}`);
    lines.push('');
    lines.push(`**Cross-module data flow:** ${en.dataFlow}`);
    lines.push('');
    lines.push('**How to use this module properly:**');
    en.howToUse.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
    if (en.quickShortcuts && en.quickShortcuts.length > 0) {
      lines.push('');
      lines.push('**Essential keyboard shortcuts:**');
      lines.push('');
      lines.push('| Shortcut | Action |');
      lines.push('| --- | --- |');
      for (const sc of en.quickShortcuts) {
        lines.push(`| \`${sc.keys}\` | ${sc.action} |`);
      }
    }
    lines.push('');
    lines.push('**Key formulas:**');
    lines.push('```text');
    for (const f of en.formulas) {
      lines.push(f);
    }
    lines.push('```');
    lines.push('');
    lines.push(`**Worked example — ${en.workedExample.title}:**`);
    en.workedExample.steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
    lines.push('');
    lines.push('**Glossary:**');
    for (const g of en.glossary) {
      lines.push(`- **${g.term}**: ${g.def}`);
    }
    lines.push('');
    lines.push('**Model limits:**');
    for (const l of en.limits) {
      lines.push(`- ${l}`);
    }
    lines.push('');
    lines.push('**Best practices:**');
    for (const t of en.tips) {
      lines.push(`- ${t}`);
    }
  });
  lines.push('');
  lines.push(END_MARKER);
  return lines.join('\n');
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  const moduleHelp = await loadModuleHelp();
  const block = renderModuleHelpMarkdown(moduleHelp);

  const memoir = fs.readFileSync(MEMOIR_PATH, 'utf8');
  const startIdx = memoir.indexOf(START_MARKER);
  const endIdx = memoir.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Markers ${START_MARKER} ... ${END_MARKER} not found in ${MEMOIR_PATH}`);
  }

  const nextMemoir =
    memoir.slice(0, startIdx) +
    block +
    memoir.slice(endIdx + END_MARKER.length);

  if (checkOnly) {
    if (nextMemoir !== memoir) {
      console.error('docs/MEMOIRE_TECHNIQUE.md is out of sync with src/data/moduleHelp.ts. Run: npm run docs:sync');
      process.exit(1);
    }
    console.log('docs/MEMOIRE_TECHNIQUE.md is in sync with src/data/moduleHelp.ts.');
    return;
  }

  fs.writeFileSync(MEMOIR_PATH, nextMemoir, 'utf8');
  console.log(`Synced ${MODULE_ORDER.length} modules into docs/MEMOIRE_TECHNIQUE.md`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
