// The simple page is white or nearly black. The page itself and the site around it both have to know.
const night = matchMedia('(prefers-color-scheme: dark)');

/** What a visitor chose on this device. It goes before the setting of the site. */
export function chosenPaper(): string | null {
  try {
    return localStorage.getItem('paper');
  } catch {
    // No storage in this browser: a choice only holds until the page is closed.
    return null;
  }
}
/** @param paper light, dark, or auto for what the device is set to */
export const isDark = (paper: string) => (paper === 'auto' ? night.matches : paper === 'dark');
export const paperColour = (dark: boolean) => (dark ? '#0b0b0c' : '#ffffff');
