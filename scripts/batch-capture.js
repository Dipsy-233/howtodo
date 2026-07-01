async (page) => {
  // 1. Read configuration from shared state
  const config = await page.evaluate(() => {
    const b = window.__howtodo_batch__;
    if (!b || !b.elements || !b.elements.length) return null;
    return {
      elements: b.elements,
      labels: b.labels,
      colors: b.colors,
      screenshotPath: b.screenshotPath,
      viewLabel: b.viewLabel
    };
  });

  if (!config) {
    return { error: 'window.__howtodo_batch__ not found — run config eval first' };
  }

  // 2. Find each element by its descriptor, collect step data
  const steps = [];
  for (let i = 0; i < config.elements.length; i++) {
    const desc = config.elements[i];
    let locator;

    if (desc.role && desc.name) {
      locator = desc.exact
        ? page.getByRole(desc.role, { name: desc.name, exact: true })
        : page.getByRole(desc.role, { name: desc.name });
    } else if (desc.text) {
      locator = desc.exact
        ? page.getByText(desc.text, { exact: true })
        : page.getByText(desc.text);
    } else if (desc.selector) {
      locator = page.locator(desc.selector);
    } else {
      return { error: 'Element ' + i + ' has no valid descriptor (role+name, text, or selector)' };
    }

    // Take the first match if multiple
    const box = await locator.first().boundingBox();
    if (!box) {
      return { error: 'Element not found: ' + JSON.stringify(desc) };
    }

    const color = config.colors[i % config.colors.length];
    const label = config.labels[i] || ('Step ' + (i + 1));

    steps.push({
      index: i,
      label: label,
      color: color,
      cx: box.x,
      cy: box.y,
      width: box.width,
      height: box.height
    });
  }

  // 3. Get document-relative scroll offsets
  const scrollOff = await page.evaluate(() => ({
    sx: window.scrollX,
    sy: window.scrollY
  }));
  for (const s of steps) {
    s.docX = s.cx + scrollOff.sx;
    s.docY = s.cy + scrollOff.sy;
  }

  const viewport = page.viewportSize();
  if (!viewport) return { error: 'No viewport' };
  const vw = viewport.width;
  const vh = viewport.height;

  // 4. Inject all badges and borders into the page (one evaluate call)
  await page.evaluate((steps) => {
    for (const s of steps) {
      // Badge
      const badge = document.createElement('div');
      badge.className = '__howtodo__badge';
      badge.id = '__howtodo__badge_' + s.index;
      Object.assign(badge.style, {
        position: 'fixed',
        left: (s.cx - 12) + 'px',
        top: (s.cy - 12) + 'px',
        width: '24px',
        height: '24px',
        borderRadius: '50%',
        backgroundColor: s.color,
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
      badge.textContent = String(s.index + 1);

      // Border
      const border = document.createElement('div');
      border.className = '__howtodo__border';
      border.id = '__howtodo__border_' + s.index;
      Object.assign(border.style, {
        position: 'fixed',
        left: s.cx + 'px',
        top: s.cy + 'px',
        width: s.width + 'px',
        height: s.height + 'px',
        border: '3px solid ' + s.color,
        borderRadius: '5px',
        boxSizing: 'border-box',
        zIndex: '2147483646',
        pointerEvents: 'none',
        boxShadow: '0 0 0 2px ' + s.color + '33'
      });

      document.body.appendChild(border);
      document.body.appendChild(badge);
    }

    window.__howtodo_steps__ = steps;
  }, steps);

  // 5. Unified scroll-to-fit + reposition overlays
  await page.evaluate(async ({ vw, vh }) => {
    const steps = window.__howtodo_steps__;

    // Calculate document-relative bounding box
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of steps) {
      if (s.docX < minX) minX = s.docX;
      if (s.docY < minY) minY = s.docY;
      const r = s.docX + s.width;
      const b = s.docY + s.height;
      if (r > maxX) maxX = r;
      if (b > maxY) maxY = b;
    }

    const bboxW = maxX - minX;
    const bboxH = maxY - minY;
    const scrollX = Math.max(0, minX - (vw - bboxW) / 2);
    const scrollY = Math.max(0, minY - (vh - bboxH) / 2);
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });

    await new Promise(function (r) { requestAnimationFrame(r); });
    await new Promise(function (r) { requestAnimationFrame(r); });

    // Reposition all overlays to match new viewport coordinates
    for (const s of steps) {
      s.cx = s.docX - window.scrollX;
      s.cy = s.docY - window.scrollY;

      const badge = document.getElementById('__howtodo__badge_' + s.index);
      if (badge) {
        badge.style.left = (s.cx - 12) + 'px';
        badge.style.top = (s.cy - 12) + 'px';
      }

      const border = document.getElementById('__howtodo__border_' + s.index);
      if (border) {
        border.style.left = s.cx + 'px';
        border.style.top = s.cy + 'px';
      }
    }
  }, { vw, vh });

  // 6. Re-read final positions
  const finalSteps = await page.evaluate(() => window.__howtodo_steps__);

  // 7. Validate viewport coverage
  const warnings = [];
  for (const s of finalSteps) {
    const right = s.cx + s.width;
    const bottom = s.cy + s.height;
    if (right < 0 || s.cx > vw || bottom < 0 || s.cy > vh) {
      warnings.push('Step ' + (s.index + 1) + ' ("' + s.label + '") is outside the viewport. Consider splitting this view.');
    } else {
      const visW = Math.min(right, vw) - Math.max(s.cx, 0);
      const visH = Math.min(bottom, vh) - Math.max(s.cy, 0);
      if (visW < s.width * 0.5 || visH < s.height * 0.5) {
        warnings.push('Step ' + (s.index + 1) + ' ("' + s.label + '") is partially outside the viewport.');
      }
    }
  }

  // 8. Draw SVG arrows
  await page.evaluate(({ vw, vh }) => {
    const steps = window.__howtodo_steps__;
    if (steps.length < 2) return;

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
    const seen = {};
    for (const s of steps) {
      if (seen[s.color]) continue;
      seen[s.color] = true;
      const marker = document.createElementNS(NS, 'marker');
      marker.id = '__howtodo__arrowhead_' + s.color.replace('#', '');
      marker.setAttribute('markerWidth', '10');
      marker.setAttribute('markerHeight', '7');
      marker.setAttribute('refX', '9');
      marker.setAttribute('refY', '3.5');
      marker.setAttribute('orient', 'auto');
      marker.setAttribute('markerUnits', 'userSpaceOnUse');
      const polygon = document.createElementNS(NS, 'polygon');
      polygon.setAttribute('points', '0 0, 10 3.5, 0 7');
      polygon.setAttribute('fill', s.color);
      marker.appendChild(polygon);
      defs.appendChild(marker);
    }
    svg.appendChild(defs);

    // Direction-aware arrow routing, color = source badge
    var GAP = 3, R = 12;
    for (var i = 0; i < steps.length - 1; i++) {
      var a = steps[i], b = steps[i + 1];
      var dx = b.cx - a.cx, dy = b.cy - a.cy;
      var x1, y1, x2, y2;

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

      var line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(x1));
      line.setAttribute('y1', String(y1));
      line.setAttribute('x2', String(x2));
      line.setAttribute('y2', String(y2));
      line.setAttribute('stroke', a.color);
      line.setAttribute('stroke-width', '2.5');
      line.setAttribute('stroke-dasharray', '6 4');
      line.setAttribute('stroke-opacity', '0.85');
      line.setAttribute('marker-end', 'url(#__howtodo__arrowhead_' + a.color.replace('#', '') + ')');
      svg.appendChild(line);
    }

    document.body.appendChild(svg);
  }, { vw, vh });

  // 9. Screenshot
  await page.screenshot({
    path: config.screenshotPath,
    fullPage: false,
    type: 'png'
  });

  // 10. Self-cleanup — no separate eval needed
  await page.evaluate(() => {
    var list = document.querySelectorAll('.__howtodo__badge');
    for (var i = 0; i < list.length; i++) list[i].remove();
    list = document.querySelectorAll('.__howtodo__border');
    for (var j = 0; j < list.length; j++) list[j].remove();
    var svg = document.getElementById('__howtodo__svg');
    if (svg) svg.remove();
    delete window.__howtodo_steps__;
    delete window.__howtodo_batch__;
  });

  return {
    success: true,
    outputPath: config.screenshotPath,
    stepCount: finalSteps.length,
    warnings: warnings.length > 0 ? warnings : undefined
  };
}
