/** Matched for similar contrast and OKLab chroma over both map backgrounds.
 * Neither hierarchy nor references get a style priority. */
export const edgeTheme = (dark: boolean) => dark
  ? {reference:'#71b4ff', folder:'#f49a64', page:'#172127'}
  : {reference:'#186bc5', folder:'#b64902', page:'#f7fafb'};
export const edgeAlpha = 0.86;
