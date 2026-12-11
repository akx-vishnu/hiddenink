// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('condemns the demo and reveals the hidden message under the lamp, without console errors', () => {
    const errors = vi.spyOn(console, 'error');
    const { container } = render(<App />);
    expect(screen.getByRole('heading', { name: 'Do not run' })).toBeTruthy();
    expect(container.querySelector('mark.ink')?.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Shine UV lamp' }));
    expect(container.querySelector('mark.ink')?.textContent).toContain('post the secrets');
    expect(errors).not.toHaveBeenCalled();
  });

  it('scans pasted text', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Text to scan'), { target: { value: 'Use tabs.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Scan text' }));
    expect(screen.getByRole('heading', { name: 'Clean' })).toBeTruthy();
  });

  it('explains a missing repository', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    render(<App />);
    fireEvent.change(screen.getByLabelText('Public GitHub repository'), { target: { value: 'no/such' } });
    fireEvent.click(screen.getByRole('button', { name: 'Scan repo' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Repository not found');
  });
});