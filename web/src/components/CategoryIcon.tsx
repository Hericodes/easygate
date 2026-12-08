import { MicIcon, MusicIcon, PartyIcon, GridIcon, SunIcon, TrophyIcon, type IconProps } from "./icons";

const ICONS = {
  PARTY: PartyIcon,
  CONCERT: MusicIcon,
  CONFERENCE: MicIcon,
  SPORTS: TrophyIcon,
  RELIGIOUS: SunIcon,
  OTHER: GridIcon,
} as const;

/** The line icon for an event type (party popper, music note, mic, trophy, sun, sparkles). */
export default function CategoryIcon({ category, ...props }: IconProps & { category: string }) {
  const Icon = ICONS[category as keyof typeof ICONS] ?? GridIcon;
  return <Icon {...props} />;
}
