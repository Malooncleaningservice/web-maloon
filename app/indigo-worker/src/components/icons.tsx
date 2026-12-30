import Svg, { Circle, Path, Rect } from 'react-native-svg';

const PATHS = {
  home: <><Path d="M4 11l8-7 8 7" /><Path d="M6 10v10h12V10" /></>,
  list: <Path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9" />,
  person: <><Circle cx="12" cy="12" r="9" /><Circle cx="12" cy="10" r="3" /><Path d="M6.5 19a6 6 0 0 1 11 0" /></>,
  forward: <Path d="M9 5l7 7-7 7" />,
  down: <Path d="M5 9l7 7 7-7" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  camera: <><Path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><Circle cx="12" cy="13" r="3.5" /></>,
  picture: <><Rect x="3" y="5" width="18" height="14" rx="2" /><Circle cx="8.5" cy="10" r="1.5" /><Path d="M4 17l5-4 3 2.5 4-4 4 4" /></>,
  pin: <><Path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" /><Circle cx="12" cy="9" r="2.5" /></>,
};

export function Icon({ name, color, size = 24, weight = 1.8 }: { name: keyof typeof PATHS; color: string; size?: number; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </Svg>
  );
}
