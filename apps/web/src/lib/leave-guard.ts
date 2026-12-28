"use client";

import { useEffect } from "react";

/** Where the person was going: a page of the app, or something else to do. */
export type Destination = string | (() => void);

/**
 * Asked before each navigation of the menus. Returns whether it holds the
 * navigation, and from then on taking the person there is up to it.
 */
type LeaveGuard = (to: Destination) => boolean;

let guard: LeaveGuard | null = null;

/** Lets the screen that is open hold the navigations of the menus. */
export function useLeaveGuard(hold: LeaveGuard) {
  // On every render: it has to see what is on the screen now.
  useEffect(() => {
    guard = hold;
    return () => {
      if (guard === hold) guard = null;
    };
  });
}

export const holdsLeaving: LeaveGuard = (to) => guard?.(to) ?? false;

/**
 * For the `onNavigate` of a `Link`, the way the App Router has to stop a
 * navigation. It is not called when the link opens in another tab.
 */
export const guardedNavigation =
  (href: string) =>
  (event: { preventDefault: () => void }): void => {
    if (holdsLeaving(href)) event.preventDefault();
  };
