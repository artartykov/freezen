import { describe, expect, it } from 'vitest';

function stored() {
  return JSON.parse(localStorage.getItem('freezen-ui') ?? '{}') as {
    state: object;
    version: number;
  };
}

describe('UI state', () => {
  it('ignores Trash keys hidden by an earlier version and keeps the rest', async () => {
    localStorage.setItem(
      'freezen-ui',
      JSON.stringify({
        state: {
          onboardingCompleted: true,
          lastPath: '/trash',
          clearedTrash: ['["task","a",null]'],
        },
        version: 1,
      }),
    );
    const { useUiState } = await import('./uiState');

    expect(useUiState.getState()).not.toHaveProperty('clearedTrash');
    expect(useUiState.getState()).toMatchObject({
      onboardingCompleted: true,
      lastPath: '/trash',
    });

    useUiState.getState().setLastPath('/inbox');

    expect(stored().version).toBe(1);
    expect(stored().state).not.toHaveProperty('clearedTrash');
    expect(stored().state).toMatchObject({
      onboardingCompleted: true,
      lastPath: '/inbox',
    });
  });
});
