import type { ShapeKind } from '../scene/types';

export function ShapeGlyph({ shape, size = 18 }: { shape: ShapeKind; size?: number }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (shape) {
    case 'box':
      return (
        <svg {...props}>
          <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" />
          <path d="M4 7.5 12 12l8-4.5M12 12v9" />
        </svg>
      );
    case 'sphere':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" />
          <ellipse cx="12" cy="12" rx="3.7" ry="8.5" />
          <path d="M3.7 12h16.6" />
        </svg>
      );
    case 'cylinder':
      return (
        <svg {...props}>
          <ellipse cx="12" cy="6.5" rx="6.5" ry="2.8" />
          <path d="M5.5 6.5v11c0 1.55 2.9 2.8 6.5 2.8s6.5-1.25 6.5-2.8v-11" />
        </svg>
      );
    case 'cone':
      return (
        <svg {...props}>
          <path d="M12 3.5 18.5 17.5M12 3.5 5.5 17.5" />
          <ellipse cx="12" cy="17.5" rx="6.5" ry="2.8" />
        </svg>
      );
    case 'torus':
      return (
        <svg {...props}>
          <ellipse cx="12" cy="12" rx="9" ry="5.6" />
          <ellipse cx="12" cy="11.4" rx="4.2" ry="2.2" />
        </svg>
      );
    case 'capsule':
      return (
        <svg {...props}>
          <rect x="8" y="3" width="8" height="18" rx="4" />
          <path d="M8 10.5c1.1.8 2.5 1.2 4 1.2s2.9-.4 4-1.2" />
        </svg>
      );
    case 'extrude':
      return (
        <svg {...props}>
          <path d="M5 8h9l5 4-5 4H5V8Z" />
          <path d="M5 8v8" />
        </svg>
      );
    case 'mesh':
      return (
        <svg {...props}>
          <path d="M12 3 20 8v8l-8 5-8-5V8l8-5Z" />
          <path d="M4 8l8 5 8-5M12 13v8" />
        </svg>
      );
    case 'wedge':
    default:
      return (
        <svg {...props}>
          <path d="M4 19V6h11l-3 13H4Z" />
          <path d="M15 6l4 13h-6" />
        </svg>
      );
  }
}
