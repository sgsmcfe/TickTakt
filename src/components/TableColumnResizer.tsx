import { useEffect } from 'react';

const MIN_COL_W = 36;

/**
 * Compute and apply cumulative horizontal `left` offsets for tables declaring
 * `data-sticky-cols="<N>"` (sticky leading columns up to Operation Name, etc.).
 */
export function syncStickyColumns(table: HTMLTableElement) {
  const raw = table.getAttribute('data-sticky-cols');
  const count = raw ? parseInt(raw, 10) : 0;
  if (!Number.isFinite(count) || count <= 0) return;

  const headRow = table.querySelector('thead tr:first-child');
  if (!headRow) return;
  const ths = Array.from(headRow.children) as HTMLElement[];
  if (ths.length === 0) return;

  const effective = Math.min(count, ths.length);
  const lefts: number[] = [];
  let acc = 0;
  for (let i = 0; i < effective; i++) {
    lefts.push(acc);
    const w = ths[i]!.getBoundingClientRect().width;
    acc += Math.round(w);
  }

  const applyRow = (tr: Element) => {
    const cells = Array.from(tr.children) as HTMLElement[];
    // Skip spanning subrows (e.g. expanded advanced row with colSpan > 1)
    if (cells.length === 1 && (cells[0] as HTMLTableCellElement).colSpan > 1) return;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      if (i < effective) {
        c.classList.add('sticky-col');
        c.classList.toggle('sticky-col-edge', i === effective - 1);
        c.style.left = `${lefts[i] ?? 0}px`;
      } else {
        c.classList.remove('sticky-col', 'sticky-col-edge');
        c.style.left = '';
      }
    }
  };

  table.querySelectorAll('thead tr').forEach(applyRow);
  table.querySelectorAll('tbody tr').forEach(applyRow);
}

export function syncAllStickyTables() {
  document.querySelectorAll<HTMLTableElement>('table.t[data-sticky-cols]').forEach(syncStickyColumns);
}

function attachResizers() {
  const headers = document.querySelectorAll<HTMLTableCellElement>('table.t thead tr:first-child th');
  headers.forEach(th => {
    if (th.closest('tr')?.classList.contains('ops-filter-row')) return;
    if (th.querySelector(':scope > .col-resizer')) return;
    // Never replace position: sticky with relative; sticky already contains absolute children
    const pos = getComputedStyle(th).position;
    if (pos === 'static') th.style.position = 'relative';

    const handle = document.createElement('span');
    handle.className = 'col-resizer';
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', 'vertical');
    handle.setAttribute('data-tip', 'Drag to resize column · Double-click to reset');

    handle.addEventListener('mousedown', (ev: MouseEvent) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();

      const table = th.closest('table') as HTMLTableElement | null;
      if (table) {
        const row = th.parentElement;
        if (row) {
          let totalW = 0;
          Array.from(row.children).forEach(cell => {
            const c = cell as HTMLElement;
            const cw = Math.round(c.getBoundingClientRect().width);
            if (!c.style.width && cw > 0) c.style.width = `${cw}px`;
            totalW += cw;
          });
          if (totalW > 0 && table.dataset.allowExpand !== 'false') {
            table.style.width = `${totalW}px`;
            table.style.minWidth = '100%';
          }
        }
        table.style.tableLayout = 'fixed';
      }

      const startX = ev.clientX;
      const startW = Math.max(MIN_COL_W, Math.round(th.getBoundingClientRect().width) || MIN_COL_W);
      const tableStartW = table ? Math.round(table.getBoundingClientRect().width) : 0;
      handle.classList.add('resizing');
      document.body.classList.add('col-resizing-active');

      const onMove = (m: MouseEvent) => {
        const w = Math.max(MIN_COL_W, Math.round(startW + (m.clientX - startX)));
        const delta = w - startW;
        th.style.width = `${w}px`;
        th.style.minWidth = `${w}px`;
        th.dataset.customWidth = '1';
        if (table && tableStartW > 0 && table.dataset.allowExpand !== 'false') {
          table.style.width = `${Math.max(1, tableStartW + delta)}px`;
        }
        if (table) syncStickyColumns(table);
      };

      const onUp = () => {
        handle.classList.remove('resizing');
        document.body.classList.remove('col-resizing-active');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (table) syncStickyColumns(table);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    handle.addEventListener('dblclick', (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const table = th.closest('table') as HTMLTableElement | null;
      th.style.width = '';
      th.style.minWidth = '';
      delete th.dataset.customWidth;
      if (table) {
        const anyCustom = Array.from(table.querySelectorAll('thead tr:first-child th')).some(c => (c as HTMLElement).dataset.customWidth === '1');
        if (!anyCustom) {
          table.querySelectorAll<HTMLElement>('thead tr:first-child th').forEach(c => {
            c.style.width = '';
            c.style.minWidth = '';
          });
          table.style.tableLayout = '';
          table.style.width = '';
          table.style.minWidth = '';
        }
        requestAnimationFrame(() => syncStickyColumns(table));
      }
    });

    th.appendChild(handle);
  });
}

/** Global observer attaching Excel-style column resize handles & keeping sticky-left column offsets synced. */
export const TableColumnResizer: React.FC = () => {
  useEffect(() => {
    attachResizers();
    syncAllStickyTables();
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        attachResizers();
        syncAllStickyTables();
      });
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    resizeObserver?.observe(document.body);
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return null;
};
