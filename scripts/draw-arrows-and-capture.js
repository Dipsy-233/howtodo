async (page) => {
  // 1. Read accumulated step data from the page's shared state
  const data = await page.evaluate(() => {
    const h = window.__howtodo__;
    if (!h || !h.steps || !h.steps.length) return null;
    return {
      steps: h.steps,
      screenshotPath: h.screenshotPath,
      viewLabel: h.viewLabel
    };
  });

  if (!data) {
    return { error: 'No steps found in __howtodo__ — run inject-badge eval calls first' };
  }

  const { steps, screenshotPath } = data;
  const warnings = [];
  const viewport = page.viewportSize();
  if (!viewport) {
    return { error: 'No viewport — is the page open?' };
  }
  const vw = viewport.width;
  const vh = viewport.height;

  // 2. Unified scroll-to-fit: calculate optimal scroll position,
  //    scroll the page, then reposition all overlays to match
  await page.evaluate(async ({ vw, vh }) => {
    const h = window.__howtodo__;
    const steps = h.steps;

    // Calculate document-relative bounding box of all annotated elements
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of steps) {
      const left = s.docX;
      const top = s.docY;
      const right = s.docX + s.width;
      const bottom = s.docY + s.height;
      if (left < minX) minX = left;
      if (top < minY) minY = top;
      if (right > maxX) maxX = right;
      if (bottom > maxY) maxY = bottom;
    }

    const bboxW = maxX - minX;
    const bboxH = maxY - minY;

    // Scroll to center the bounding box in the viewport
    const scrollX = Math.max(0, minX - (vw - bboxW) / 2);
    const scrollY = Math.max(0, minY - (vh - bboxH) / 2);
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });

    // Wait for scroll to settle
    await new Promise(function (r) { requestAnimationFrame(r); });
    await new Promise(function (r) { requestAnimationFrame(r); });

    // Recalculate viewport-relative positions after scroll
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const newCx = s.docX - window.scrollX;
      const newCy = s.docY - window.scrollY;

      // Update stored positions
      s.cx = newCx;
      s.cy = newCy;

      // Reposition badge
      const badge = document.getElementById('__howtodo__badge_' + i);
      if (badge) {
        badge.style.left = (newCx - 12) + 'px';
        badge.style.top = (newCy - 12) + 'px';
      }

      // Reposition border
      const border = document.getElementById('__howtodo__border_' + i);
      if (border) {
        border.style.left = newCx + 'px';
        border.style.top = newCy + 'px';
      }
    }
  }, { vw, vh });

  // 3. Re-read updated steps after repositioning
  const updatedData = await page.evaluate(() => {
    const h = window.__howtodo__;
    return { steps: h.steps };
  });
  const finalSteps = updatedData.steps;

  // 4. Validate viewport coverage (using updated positions)
  for (const s of finalSteps) {
    const left = s.cx;
    const top = s.cy;
    const right = s.cx + s.width;
    const bottom = s.cy + s.height;

    if (right < 0 || left > vw || bottom < 0 || top > vh) {
      warnings.push(
        'Step ' + (s.index + 1) + ' ("' + s.label + '") is outside the viewport. Consider splitting this view.'
      );
    } else {
      const visibleWidth = Math.min(right, vw) - Math.max(left, 0);
      const visibleHeight = Math.min(bottom, vh) - Math.max(top, 0);
      if (visibleWidth < s.width * 0.5 || visibleHeight < s.height * 0.5) {
        warnings.push(
          'Step ' + (s.index + 1) + ' ("' + s.label + '") is partially outside the viewport.'
        );
      }
    }
  }

  // 5. Inject SVG overlay for arrows
  await page.evaluate(({ vw, vh }) => {
    const steps = window.__howtodo__.steps;
    if (steps.length < 2) return;

    // Remove any previous SVG overlay
    const oldSvg = document.getElementById('__howtodo__svg');
    if (oldSvg) oldSvg.remove();

    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.id = '__howtodo__svg';
    svg.setAttribute('width', String(vw));
    svg.setAttribute('height', String(vh));
    Object.assign(svg.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      zIndex: '2147483645',
      pointerEvents: 'none'
    });

    // Arrowhead marker definitions (one per used color)
    const defs = document.createElementNS(NS, 'defs');
    const colorsUsed = [];
    const seen = {};
    for (const s of steps) {
      if (!seen[s.color]) {
        seen[s.color] = true;
        colorsUsed.push(s.color);
      }
    }

    for (const color of colorsUsed) {
      const marker = document.createElementNS(NS, 'marker');
      marker.id = '__howtodo__arrowhead_' + color.replace('#', '');
      marker.setAttribute('markerWidth', '10');
      marker.setAttribute('markerHeight', '7');
      marker.setAttribute('refX', '9');
      marker.setAttribute('refY', '3.5');
      marker.setAttribute('orient', 'auto');
      marker.setAttribute('markerUnits', 'userSpaceOnUse');

      const polygon = document.createElementNS(NS, 'polygon');
      polygon.setAttribute('points', '0 0, 10 3.5, 0 7');
      polygon.setAttribute('fill', color);
      marker.appendChild(polygon);
      defs.appendChild(marker);
    }
    svg.appendChild(defs);

    // Draw dashed arrows between consecutive steps
    // Arrow color = SOURCE badge color (a.color), forming a natural color chain
    const GAP = 3;
    const R = 12;
    for (let i = 0; i < steps.length - 1; i++) {
      const a = steps[i];
      const b = steps[i + 1];
      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;

      let x1, y1, x2, y2;

      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0) {
          x1 = a.cx + R + GAP;  y1 = a.cy;
          x2 = b.cx - R - GAP;  y2 = b.cy;
        } else {
          x1 = a.cx - R - GAP;  y1 = a.cy;
          x2 = b.cx + R + GAP;  y2 = b.cy;
        }
      } else {
        if (dy > 0) {
          x1 = a.cx;  y1 = a.cy + R + GAP;
          x2 = b.cx;  y2 = b.cy - R - GAP;
        } else {
          x1 = a.cx;  y1 = a.cy - R - GAP;
          x2 = b.cx;  y2 = b.cy + R + GAP;
        }
      }

      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(x1));
      line.setAttribute('y1', String(y1));
      line.setAttribute('x2', String(x2));
      line.setAttribute('y2', String(y2));
      // Arrow uses SOURCE badge color
      line.setAttribute('stroke', a.color);
      line.setAttribute('stroke-width', '2.5');
      line.setAttribute('stroke-dasharray', '6 4');
      line.setAttribute('stroke-opacity', '0.85');
      line.setAttribute('marker-end', 'url(#__howtodo__arrowhead_' + a.color.replace('#', '') + ')');

      svg.appendChild(line);
    }

    document.body.appendChild(svg);
  }, { vw, vh });

  // 6. Take viewport screenshot
  await page.screenshot({
    path: screenshotPath,
    fullPage: false,
    type: 'png'
  });

  // 7. Remove the SVG overlay (badges and borders stay for separate cleanup)
  await page.evaluate(() => {
    const svg = document.getElementById('__howtodo__svg');
    if (svg) svg.remove();
  });

  return {
    success: true,
    outputPath: screenshotPath,
    stepCount: finalSteps.length,
    warnings: warnings.length > 0 ? warnings : undefined
  };
}
