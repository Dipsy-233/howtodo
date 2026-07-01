(el) => {
  const h = window.__howtodo__;
  if (!h) return { error: '__howtodo__ not initialized — run init eval first' };

  const idx = h.nextIndex++;
  const color = h.colors[idx % h.colors.length];
  const label = h.labels[idx] || ('Step ' + (idx + 1));

  // 1. Read bounding rect — viewport-relative, matches position:fixed coords
  //    Do NOT scroll — draw-arrows-and-capture.js handles unified scrolling
  const r = el.getBoundingClientRect();

  // 2. Validate rect — zero-size means stale ref or hidden element
  if (r.width < 1 || r.height < 1) {
    return { error: 'zero-size element', index: idx, label: label };
  }

  // 3. Record document-relative position (survives scrolling)
  const docX = r.left + window.scrollX;
  const docY = r.top + window.scrollY;

  // 4. Create numbered circle BADGE at top-left corner of the element
  //    Center of the 24px circle sits at (r.left, r.top)
  const badge = document.createElement('div');
  badge.className = '__howtodo__badge';
  badge.id = '__howtodo__badge_' + idx;
  Object.assign(badge.style, {
    position: 'fixed',
    left: (r.left - 12) + 'px',
    top: (r.top - 12) + 'px',
    width: '24px',
    height: '24px',
    borderRadius: '50%',
    backgroundColor: color,
    color: '#FFFFFF',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    fontSize: '13px',
    fontWeight: '700',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: '2147483647',
    pointerEvents: 'none',
    boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
    lineHeight: '1'
  });
  badge.textContent = String(idx + 1);

  // 5. Create colored BORDER hugging the element
  const border = document.createElement('div');
  border.className = '__howtodo__border';
  border.id = '__howtodo__border_' + idx;
  Object.assign(border.style, {
    position: 'fixed',
    left: r.left + 'px',
    top: r.top + 'px',
    width: r.width + 'px',
    height: r.height + 'px',
    border: '3px solid ' + color,
    borderRadius: '5px',
    boxSizing: 'border-box',
    zIndex: '2147483646',
    pointerEvents: 'none',
    boxShadow: '0 0 0 2px ' + color + '33'
  });

  // 6. Append to document — border first so badge renders on top
  document.body.appendChild(border);
  document.body.appendChild(badge);

  // 7. Record positions (both viewport-relative and document-relative)
  const stepData = {
    index: idx,
    label: label,
    color: color,
    // badge center (viewport-relative, will be updated after scroll)
    cx: r.left,
    cy: r.top,
    // document-relative position (survives scrolling)
    docX: docX,
    docY: docY,
    // element dimensions (stable)
    width: r.width,
    height: r.height
  };
  h.steps.push(stepData);

  return { index: idx, label: label, cx: r.left, cy: r.top, color: color };
}
