import Svg, { Circle, Path, Rect } from 'react-native-svg';

const PATHS = {
  today: <Path d="M4 6h16M4 12h16M4 18h10" />,
  calendar: <><Rect x="3.5" y="5" width="17" height="15.5" rx="3" /><Path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  quote: <><Path d="M6 3h9l4 4v14H6z" /><Path d="M9.5 12h6M9.5 16h4" /></>,
  crew: <><Circle cx="9" cy="8" r="3.5" /><Path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3.2 2.7 3.5 5.5" /></>,
  phone: <Path d="M6 3h3.5l1.7 4.6-2.2 1.6a12 12 0 0 0 5.8 5.8l1.6-2.2L21 14.5V18a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z" />,
  forward: <Path d="M9 5l7 7-7 7" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  picture: <><Rect x="3" y="5" width="18" height="14" rx="2" /><Circle cx="8.5" cy="10" r="1.5" /><Path d="M4 17l5-4 3 2.5 4-4 4 4" /></>,
};

export function Icon({ name, color, size = 24, weight = 1.8 }: { name: keyof typeof PATHS; color: string; size?: number; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </Svg>
  );
}
