// @ts-expect-error Node builtin in Vitest environment without @types/node
import fs from 'node:fs';
// @ts-expect-error Node builtin in Vitest environment without @types/node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MODULE_HELP } from '../../data/moduleHelp';
import { ModuleHelpButton } from '../ModuleHelp';
import { StudyProvider } from '../../state/StudyContext';
import { StudyStore, type ViewId } from '../../state/StudyStore';
import { MemoryKV, ProjectStore } from '../../storage/persistence';
import { buildDemoProject } from '../../data/demoProject';
// @ts-expect-error ESM helper script without .d.ts
import { END_MARKER, MODULE_ORDER, START_MARKER, renderModuleHelpMarkdown } from '../../../scripts/sync-module-docs.mjs';

function makeStore(lang: 'fr' | 'en' = 'fr') {
  const store = new StudyStore(new ProjectStore(new MemoryKV()), buildDemoProject());
  store.setPrefs({ lang });
  return store;
}

describe('ModuleHelp data & MEMOIRE_TECHNIQUE parity', () => {
  it('defines complete FR and EN entries for all 16 modules', () => {
    expect(Object.keys(MODULE_HELP).sort()).toEqual([...MODULE_ORDER].sort());

    for (const viewId of MODULE_ORDER as ViewId[]) {
      const entry = MODULE_HELP[viewId];
      expect(entry.anchor).toBe(`mod-${viewId}`);
      expect([1, 2, 3]).toContain(entry.pillar);

      for (const locale of ['fr', 'en'] as const) {
        const loc = entry[locale];
        expect(loc.title.trim().length).toBeGreaterThan(2);
        expect(loc.why.trim().length).toBeGreaterThan(20);
        expect(loc.whyThisWay.trim().length).toBeGreaterThan(20);
        expect(loc.dataFlow.trim().length).toBeGreaterThan(10);
        expect(loc.howToUse.length).toBeGreaterThanOrEqual(4);
        expect(loc.formulas.length).toBeGreaterThanOrEqual(1);
        expect(loc.workedExample.title.trim().length).toBeGreaterThan(3);
        expect(loc.workedExample.steps.length).toBeGreaterThanOrEqual(2);
        expect(loc.glossary.length).toBeGreaterThanOrEqual(2);
        expect(loc.limits.length).toBeGreaterThanOrEqual(1);
        expect(loc.tips.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('keeps docs/MEMOIRE_TECHNIQUE.md strictly in sync with MODULE_HELP (EN)', () => {
    // @ts-expect-error Node global in Vitest environment without @types/node
    const memoirPath = path.resolve(process.cwd(), 'docs', 'MEMOIRE_TECHNIQUE.md');
    const memoir = fs.readFileSync(memoirPath, 'utf8');
    const startIdx = memoir.indexOf(START_MARKER);
    const endIdx = memoir.indexOf(END_MARKER);

    expect(startIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(startIdx);

    const actualBlock = memoir.slice(startIdx, endIdx + END_MARKER.length);
    const expectedBlock = renderModuleHelpMarkdown(MODULE_HELP);
    expect(actualBlock).toBe(expectedBlock);

    for (const viewId of MODULE_ORDER) {
      expect(actualBlock).toContain(`<a id="mod-${viewId}"></a>`);
    }
  });
});

describe('ModuleHelpButton UI modal', () => {
  it('opens 3-tab modal in FR/EN, switches tabs, links to GitHub anchor, and closes on Escape', () => {
    const store = makeStore('en');
    render(
      <StudyProvider store={store}>
        <ModuleHelpButton viewId="yamazumi" />
      </StudyProvider>,
    );

    const btn = document.getElementById('btn-help-yamazumi');
    expect(btn).not.toBeNull();
    fireEvent.click(btn!);

    const modal = document.getElementById('module-help-modal');
    expect(modal).not.toBeNull();
    expect(screen.getByText('How to use this module properly')).toBeInTheDocument();
    expect(screen.getByText('Why this module?')).toBeInTheDocument();

    const ghLink = modal!.querySelector('a.help-github-link') as HTMLAnchorElement | null;
    expect(ghLink?.href).toContain('docs/MEMOIRE_TECHNIQUE.md#mod-yamazumi');

    fireEvent.click(document.getElementById('tab-help-calc')!);
    expect(screen.getByText('Key formulas')).toBeInTheDocument();

    fireEvent.click(document.getElementById('tab-help-glossary')!);
    expect(screen.getByText('On-screen terms glossary')).toBeInTheDocument();

    fireEvent.click(document.getElementById('tab-help-eng')!);
    expect(screen.getByText('Model limits')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.getElementById('module-help-modal')).toBeNull();
  });

  it('renders phase1 click-by-click guide cleanly in FR with formatted kbd/strong tags, shortcuts card, and zero raw DOM IDs', () => {
    const store = makeStore('fr');
    render(
      <StudyProvider store={store}>
        <ModuleHelpButton viewId="phase1" />
      </StudyProvider>,
    );

    fireEvent.click(document.getElementById('btn-help-phase1')!);
    const modal = document.getElementById('module-help-modal')!;
    expect(modal).not.toBeNull();
    expect(screen.getByText('Guide clic par clic')).toBeInTheDocument();
    expect(screen.getByText('Mémo raccourcis essentiels')).toBeInTheDocument();

    const steps = modal.querySelectorAll('.help-howto-item');
    expect(steps.length).toBe(MODULE_HELP.phase1.fr.howToUse.length);
    expect(modal.querySelectorAll('kbd.help-kbd').length).toBeGreaterThan(10);
    expect(modal.querySelectorAll('strong').length).toBeGreaterThan(5);

    const text = modal.textContent ?? '';
    expect(text).not.toContain('*');
    expect(text).not.toContain('`');
    expect(text).not.toMatch(/#btn-|#chk-|#obs-|#ctx-/);
    expect(modal.querySelectorAll('em').length).toBeGreaterThan(0);
  });
});
