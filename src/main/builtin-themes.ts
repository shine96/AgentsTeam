import type { ThemeManifest } from './themes'

/**
 * Theme plugins that ship with AgentsTeam. They use the same format as
 * user-installed theme.json files (see docs/theme-plugins.md).
 */
export const BUILTIN_THEME_PLUGINS: ThemeManifest[] = [
  {
    id: 'christmas',
    name: { zh: '圣诞', en: 'Christmas', ja: 'クリスマス' },
    base: 'dark',
    swatch: ['#b91c1c', '#15803d'],
    // Limited time: only offered from December 1 to January 6.
    window: { from: '12-01', to: '01-06' },
    effects: ['snow', 'snowdrift'],
    titleBar: { color: '#0b1210', symbolColor: '#fecaca' },
    vars: {
      '--color-bg': '#0b1210',
      '--color-panel': '#101b17',
      '--color-panel-2': '#15241e',
      '--color-line': '#24392f',
      '--color-muted': '#a3b8ad',
      '--color-fg': '#fff7ed',
      '--color-accent': '#f87171',
      '--color-accent-2': '#facc15',
      '--color-ok': '#4ade80',
      '--color-warn': '#fbbf24',
      '--color-bad': '#fb7185',
      '--color-field': '#0d1714',
      '--glow-1': 'rgba(239, 68, 68, 0.16)',
      '--glow-2': 'rgba(34, 197, 94, 0.14)',
      '--grid': 'rgba(254, 202, 202, 0.03)',
      '--glass-a': 'rgba(20, 34, 29, 0.74)',
      '--glass-b': 'rgba(12, 21, 18, 0.64)',
      '--glass-strong-a': 'rgba(24, 40, 34, 0.92)',
      '--glass-strong-b': 'rgba(15, 26, 22, 0.9)',
      '--glass-line': 'rgba(248, 113, 113, 0.14)',
      '--glass-strong-line': 'rgba(250, 204, 21, 0.2)',
      '--neon-a': '#f87171',
      '--neon-b': '#facc15',
      '--hud': 'rgba(254, 202, 202, 0.85)',
      '--thumb': 'rgba(248, 113, 113, 0.22)',
      '--avatar-a': '#1a2b24',
      '--avatar-b': '#0d1714',
      '--logo-core': '#14231d',
      '--code-inline': '#fde68a'
    },
    css: `
/* String of lights along the top of the sidebar */
aside::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 3px;
  z-index: 5;
  background: repeating-linear-gradient(90deg, #ef4444 0 14px, #facc15 14px 28px, #22c55e 28px 42px, #60a5fa 42px 56px);
  box-shadow: 0 0 10px rgba(250, 204, 21, 0.55);
  animation: xmas-twinkle 2.4s ease-in-out infinite;
}
@keyframes xmas-twinkle {
  50% { filter: brightness(1.5) saturate(1.3); }
}
/* A little hat on the master's crown */
aside .fill-warn { filter: drop-shadow(0 0 5px #ef4444); }
.btn-neon { color: #2a0a0a; }
`
  }
]
