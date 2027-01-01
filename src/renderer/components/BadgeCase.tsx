import type { ReactNode } from 'react';
import type { Badges } from '../../shared/home';
import { BADGES, badgeLine, badgesLine, type BadgePicture } from '../lib/badges';
import { PROFILE_ROW_NAMES } from '../lib/layout';
import { Progress } from './Progress';

const PICTURES: Record<BadgePicture, ReactNode> = {
  flame: <path d="M12 3c.6 3.4 5 5.2 5 10.2A5 5 0 0 1 12 18.5a5 5 0 0 1-5-5.3c0-2 1-3.4 2.2-4.5.2 1.4.8 2.2 1.7 2.5C10.5 8 10.8 5.2 12 3Z" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m15 9-1.8 4.2L9 15l1.8-4.2L15 9Z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  heart: <path d="M12 19s-7-4.3-7-9a3.8 3.8 0 0 1 7-2.1A3.8 3.8 0 0 1 19 10c0 4.7-7 9-7 9Z" />,
  star: <path d="m12 4 2.4 5 5.5.7-4 3.8 1 5.4L12 16.3 7.1 18.9l1-5.4-4-3.8 5.5-.7L12 4Z" />,
  crown: <path d="m5 17-1-9 4.5 3.5L12 6l3.5 5.5L20 8l-1 9H5Z" />,
  bag: <path d="M6 8.5h12l1 10.5H5L6 8.5ZM9 11V7.5a3 3 0 0 1 6 0V11" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 4v1.5M12 18.5V20M4 12h1.5M18.5 12H20M6.3 6.3l1.1 1.1M16.6 16.6l1.1 1.1M6.3 17.7l1.1-1.1M16.6 7.4l1.1-1.1" />
    </>
  ),
  moon: <path d="M19 14.2A7.5 7.5 0 0 1 9.8 5a7.5 7.5 0 1 0 9.2 9.2Z" />,
};

/** Every badge, with how to earn it and how far the owner has got. */
export function BadgeCase({ badges, now }: { badges: Badges; now: Date }) {
  return (
    <section className="game-section" aria-labelledby="profile-badges" data-show="badges">
      <h2 id="profile-badges">{PROFILE_ROW_NAMES.badges}</h2>
      <p>{badgesLine(badges)}</p>
      <ul className="badges">
        {badges.all.map((badge) => {
          const about = BADGES[badge.id];
          if (!about) return null;
          return (
            <li key={badge.id} className="badge" data-earned={badge.earned !== null}>
              <svg className="badge-picture" width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {PICTURES[about.picture]}
              </svg>
              <div>
                <h3>{about.name}</h3>
                <p>{about.how}</p>
                <p className="card-quiet">{badgeLine(badge, now)}</p>
                {!badge.earned && <Progress label={`${about.name}: how far you’ve got`} value={Math.floor((badge.done / badge.goal) * 100)} />}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
