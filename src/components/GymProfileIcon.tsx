import {
  Building2,
  Home,
  PersonStanding,
  School,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import type { GymProfileId } from '../types/workout';

export const GYM_PROFILE_ICONS: Record<GymProfileId, LucideIcon> = {
  school: School,
  commercial: Building2,
  home: Home,
  bodyweight: PersonStanding,
  custom: SlidersHorizontal,
};

/**
 * Returns the distinct Lucide icon component representing the given gym equipment profile.
 */
export function getGymProfileIcon(profile: GymProfileId): LucideIcon {
  return GYM_PROFILE_ICONS[profile] ?? SlidersHorizontal;
}

/**
 * Renders the distinct icon for a gym equipment profile (`school`, `commercial`, `home`, `bodyweight`, `custom`).
 */
export function GymProfileIcon({
  profile,
  className,
}: {
  profile: GymProfileId;
  className?: string;
}) {
  const Icon = getGymProfileIcon(profile);
  return <Icon className={className} aria-hidden="true" />;
}
