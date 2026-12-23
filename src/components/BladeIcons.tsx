import React from 'react';

interface IconProps {
  index: number;
  color: string;
  bg?: string;
}

export const BladeTileIcon: React.FC<IconProps> = ({ index, color, bg = '#151b21' }) => {
  switch (index) {
    case 0: // Músicas
      return (
        <svg width="30" height="30" viewBox="0 0 32 30" fill="none" aria-hidden="true">
          <path
            d="M11 22V6.5L26 3.5V19"
            stroke={color}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="7.5" cy="22.5" r="4.5" fill={color} />
          <circle cx="22.5" cy="19.5" r="4.5" fill={color} />
          <path d="M11 10.5L26 7.5" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 1: // Vídeos
      return (
        <svg width="31" height="28" viewBox="0 0 32 28" fill="none" aria-hidden="true">
          <rect
            x="2"
            y="3"
            width="28"
            height="22"
            rx="5"
            stroke={color}
            strokeWidth="2.6"
          />
          <path d="M13 9.2L22 14L13 18.8V9.2Z" fill={color} />
        </svg>
      );
    case 2: // Favoritos
      return (
        <svg width="30" height="28" viewBox="0 0 32 28" fill="none" aria-hidden="true">
          <path
            d="M16 25.2C16 25.2 3.2 17.5 3.2 9.4C3.2 5.4 6.2 2.4 10 2.4C12.5 2.4 14.8 3.8 16 6C17.2 3.8 19.5 2.4 22 2.4C25.8 2.4 28.8 5.4 28.8 9.4C28.8 17.5 16 25.2 16 25.2Z"
            fill={color}
          />
        </svg>
      );
    case 3: // Fila
      return (
        <svg width="30" height="28" viewBox="0 0 30 28" fill="none" aria-hidden="true">
          <circle cx="4" cy="6" r="2.2" fill={color} />
          <rect x="10" y="4.5" width="18" height="3" rx="1.5" fill={color} />
          <circle cx="4" cy="14" r="2.2" fill={color} />
          <rect x="10" y="12.5" width="18" height="3" rx="1.5" fill={color} />
          <circle cx="4" cy="22" r="2.2" fill={color} />
          <rect x="10" y="20.5" width="18" height="3" rx="1.5" fill={color} />
        </svg>
      );
    case 4: // Biblioteca
      return (
        <svg width="30" height="28" viewBox="0 0 32 28" fill="none" aria-hidden="true">
          <path
            d="M2.5 7C2.5 5.34 3.84 4 5.5 4H12.2L15.2 7H26.5C28.16 7 29.5 8.34 29.5 10V21.5C29.5 23.16 28.16 24.5 26.5 24.5H5.5C3.84 24.5 2.5 23.16 2.5 21.5V7Z"
            stroke={color}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 5: // Retomar
      return (
        <svg width="28" height="28" viewBox="0 0 30 30" fill="none" aria-hidden="true">
          <circle cx="15" cy="15" r="12" stroke={color} strokeWidth="2.7" />
          <path
            d="M15 8.5V15.5L20.5 18.2"
            stroke={color}
            strokeWidth="2.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 6: // Opções
      return (
        <svg width="30" height="28" viewBox="0 0 32 28" fill="none" aria-hidden="true">
          <path d="M2 6H30M2 14H30M2 22H30" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="9" cy="6" r="3.6" fill={bg} stroke={color} strokeWidth="2.4" />
          <circle cx="22" cy="14" r="3.6" fill={bg} stroke={color} strokeWidth="2.4" />
          <circle cx="13" cy="22" r="3.6" fill={bg} stroke={color} strokeWidth="2.4" />
        </svg>
      );
    default: // Controles
      return (
        <svg width="32" height="28" viewBox="0 0 34 28" fill="none" aria-hidden="true">
          <rect
            x="2"
            y="4"
            width="30"
            height="20"
            rx="10"
            stroke={color}
            strokeWidth="2.5"
          />
          <path
            d="M11 10.5V17.5M7.5 14H14.5"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="22.5" cy="16" r="1.9" fill={color} />
          <circle cx="26.5" cy="12" r="1.9" fill={color} />
        </svg>
      );
  }
};

export const FavoriteHeart: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 18" fill="none" aria-hidden="true">
    <path
      d="M10 16.5C10 16.5 1.8 11.4 1.8 5.9C1.8 3.2 3.8 1.2 6.3 1.2C7.9 1.2 9.3 2.1 10 3.5C10.7 2.1 12.1 1.2 13.7 1.2C16.2 1.2 18.2 3.2 18.2 5.9C18.2 11.4 10 16.5 10 16.5Z"
      fill="#28e08b"
    />
  </svg>
);

export const VinylDisc: React.FC<{ size?: 'mini' | 'full' }> = ({ size = 'mini' }) => {
  if (size === 'mini') {
    return (
      <svg width="66" height="66" viewBox="0 0 66 66" fill="none" aria-hidden="true">
        <circle cx="33" cy="33" r="33" fill="#070a0e" />
        <circle cx="33" cy="33" r="24" stroke="#262e35" strokeWidth="2.2" />
        <circle cx="33" cy="33" r="11" fill="#28e08b" />
        <circle cx="33" cy="33" r="3.2" fill="#070a0e" />
      </svg>
    );
  }
  return (
    <svg width="208" height="208" viewBox="0 0 208 208" fill="none" aria-hidden="true">
      <rect width="208" height="208" rx="10" fill="#0d1318" />
      {[96, 86, 76, 66, 56, 46].map((r) => (
        <circle key={r} cx="104" cy="104" r={r} stroke="#2c353b" strokeWidth="1.2" />
      ))}
      <circle cx="104" cy="104" r="33" fill="#28e08b" />
      <text
        x="104"
        y="115"
        textAnchor="middle"
        fill="#070a0e"
        fontSize="31"
        fontWeight="600"
        fontFamily="Inter, system-ui, sans-serif"
      >
        K
      </text>
    </svg>
  );
};
