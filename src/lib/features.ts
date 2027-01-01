/**
 * Pick-up (words and motifs picked by hand) works, but is hidden for now. To
 * bring it back, set this to true and add "Pick-up charts for words and motifs"
 * to the feature list in index.html. VITE_PICKUP=1 shows it in one build only.
 */
export const PICKUP = import.meta.env.VITE_PICKUP === "1";
