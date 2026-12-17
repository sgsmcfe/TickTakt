import { render } from '@testing-library/react';
import { App } from '../../App';
import { StudyProvider } from '../../state/StudyContext';
import { StudyStore } from '../../state/StudyStore';
import { MemoryKV, ProjectStore } from '../../storage/persistence';
import { buildDemoProject } from '../../data/demoProject';

export function mountApp() {
  const store = new StudyStore(new ProjectStore(new MemoryKV()), buildDemoProject());
  const utils = render(
    <StudyProvider store={store}>
      <App />
    </StudyProvider>,
  );
  return { store, ...utils };
}
