/**
 * On a bad connection the design can get lost on the way, and the page would stay without it.
 * Then the page is loaded again, but only once: when that does not help either, it stays as it is.
 */
const lost = () =>
  [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].some((link) => {
    try {
      return !link.sheet?.cssRules.length;
    } catch {
      // Chrome answers this way for a file that did not arrive.
      return true;
    }
  });

addEventListener('load', () => {
  try {
    if (!lost()) sessionStorage.removeItem('again');
    else if (!sessionStorage.getItem('again')) {
      sessionStorage.setItem('again', '1');
      location.reload();
    }
  } catch {
    // Without storage nobody knows if this is the second time, so nothing is loaded again.
  }
});

export {};
