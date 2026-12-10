import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';

/** Renders `ui` inside a router at `path`. */
export function renderAt(ui: ReactElement, path = '/'): RenderResult {
  return render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
}

/** Renders `ui` at `/` and a marker element at every other route, to assert where a component navigated to. */
export function renderWithNavigation(ui: ReactElement, path = '/'): RenderResult {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path.split('?')[0]} element={ui} />
        <Route path="*" element={<p data-testid="navigated">navigated away</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
