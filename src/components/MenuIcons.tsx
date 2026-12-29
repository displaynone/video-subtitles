import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

export function VideoCameraIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 7.5A2.25 2.25 0 0 1 6 5.25h8.25a2.25 2.25 0 0 1 2.25 2.25v1.44l3.03-1.52a1.125 1.125 0 0 1 1.622 1.005v6.136a1.125 1.125 0 0 1-1.622 1.005l-3.03-1.515V15.75A2.25 2.25 0 0 1 14.25 18H6a2.25 2.25 0 0 1-2.25-2.25V7.5Z" />
    </svg>
  );
}

export function ChatBubbleLeftRightIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 9.75h6.75m-6.75 3h4.5m-9.375 6 2.16-2.16a2.25 2.25 0 0 1 1.591-.659H18a2.25 2.25 0 0 0 2.25-2.25V6A2.25 2.25 0 0 0 18 3.75H6A2.25 2.25 0 0 0 3.75 6v10.5a2.25 2.25 0 0 0 2.25 2.25h.75Z" />
    </svg>
  );
}
