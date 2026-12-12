const shapes = {
  character: '<path fill="currentColor" stroke="none" d="M12 0C13.6 9.5 14.5 10.4 24 12C14.5 13.6 13.6 14.5 12 24C10.4 14.5 9.5 13.6 0 12C9.5 10.4 10.4 9.5 12 0Z"/>',
  place: '<rect x="5" y="5" width="14" height="14"/>',
  event: '<circle cx="12" cy="12" r="7.5"/>',
  item: '<path fill="currentColor" stroke="none" d="M12 3 21 19H3Z"/>',
  group: '<g fill="currentColor" stroke="none"><circle cx="12" cy="6.4" r="3.6"/><circle cx="6.4" cy="16.5" r="3.6"/><circle cx="17.6" cy="16.5" r="3.6"/></g>',
  concept: '<path d="M12 3 21 12 12 21 3 12Z"/>',
};
export const kinds = Object.keys(shapes);
export const kind = s => s[0].toUpperCase() + s.slice(1);
export function glyph(type) {
  if (!Object.hasOwn(shapes,type)) throw Error("Unkeyed shape");
  return '<svg aria-hidden="true" class="mark" data-kind="'+type+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">'+shapes[type]+'</svg>';
}
