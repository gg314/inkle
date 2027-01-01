let region: HTMLElement | null = null;

/** Tells screen readers about a change that is only visible elsewhere. */
export function announce(message: string) {
  if (!region) {
    region = document.createElement("div");
    region.setAttribute("role", "status");
    region.className = "sr-only";
    document.body.append(region);
  }
  // The same words twice in a row are only read out if the text differs
  region.textContent =
    region.textContent === message ? `${message}\u00a0` : message;
}
