// Client-Side 2D Sprite Sheet Background Keyer, Checkerboard De-Janker & Doom Baseline Slicer
// Pure-JS mirror of src/sprite_gen/slicer.py for static GitHub Pages execution.

function medianOf(values) {
  if (!values.length) return 0;
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >> 1;
  return sorted.length & 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function percentileOf(values, p) {
  if (!values.length) return 0;
  const sorted = Float64Array.from(values).sort();
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function erode4(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      if (mask[i] && mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w]) {
        out[i] = 1;
      }
    }
  }
  return out;
}

export function extractForegroundMask(
  rgba,
  w,
  h,
  { alphaThreshold = 28, bgTolerance = 36.0, keyEnclosedHoles = true, minSpeckArea = 24 } = {}
) {
  const total = w * h;
  const cleaned = new Uint8ClampedArray(rgba);

  // 1. Check perimeter native alpha transparency
  let transparentBorderCount = 0;
  let borderTotal = 0;
  const borderR = [];
  const borderG = [];
  const borderB = [];
  const borderLuma = [];

  const sampleBorder = (x, y) => {
    const i = (y * w + x) * 4;
    borderTotal++;
    if (rgba[i + 3] < alphaThreshold) transparentBorderCount++;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    borderR.push(r);
    borderG.push(g);
    borderB.push(b);
    borderLuma.push((r + g + b) / 3);
  };

  for (let x = 0; x < w; x++) {
    sampleBorder(x, 0);
    sampleBorder(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    sampleBorder(0, y);
    sampleBorder(w - 1, y);
  }

  const hasNativeAlpha = borderTotal > 0 && transparentBorderCount / borderTotal > 0.5;
  let fgMask = new Uint8Array(total);

  if (hasNativeAlpha) {
    for (let i = 0; i < total; i++) {
      if (rgba[i * 4 + 3] >= alphaThreshold) fgMask[i] = 1;
    }
  } else {
    // Dual-tone baked checkerboard OR flat solid background estimation
    const p25 = percentileOf(borderLuma, 25);
    const p75 = percentileOf(borderLuma, 75);
    let c1, c2;
    const isDualTone = p75 - p25 > 18.0;
    if (isDualTone) {
      const mid = 0.5 * (p25 + p75);
      const r1 = [], g1 = [], b1 = [], r2 = [], g2 = [], b2 = [];
      for (let i = 0; i < borderLuma.length; i++) {
        if (borderLuma[i] <= mid) {
          r1.push(borderR[i]); g1.push(borderG[i]); b1.push(borderB[i]);
        } else {
          r2.push(borderR[i]); g2.push(borderG[i]); b2.push(borderB[i]);
        }
      }
      c1 = [medianOf(r1), medianOf(g1), medianOf(b1)];
      c2 = [medianOf(r2), medianOf(g2), medianOf(b2)];
    } else {
      c1 = [medianOf(borderR), medianOf(borderG), medianOf(borderB)];
      c2 = null;
    }

    const dist = new Float32Array(total);
    const effTol = Math.max(bgTolerance, 36.0);
    const bgCandidate = new Uint8Array(total);

    for (let i = 0; i < total; i++) {
      const r = rgba[i * 4];
      const g = rgba[i * 4 + 1];
      const b = rgba[i * 4 + 2];
      const dr1 = r - c1[0], dg1 = g - c1[1], db1 = b - c1[2];
      let d = Math.hypot(dr1, dg1, db1);
      if (c2) {
        const dr2 = r - c2[0], dg2 = g - c2[1], db2 = b - c2[2];
        const d2 = Math.hypot(dr2, dg2, db2);
        if (d2 < d) d = d2;
      }
      dist[i] = d;
      if (d <= effTol) bgCandidate[i] = 1;
    }

    // 8-connected flood-fill starting strictly from outer border
    const outerBg = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    const trySeed = (idx) => {
      if (bgCandidate[idx] && !outerBg[idx]) {
        outerBg[idx] = 1;
        queue[qTail++] = idx;
      }
    };
    for (let x = 0; x < w; x++) {
      trySeed(x);
      trySeed((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      trySeed(y * w);
      trySeed(y * w + (w - 1));
    }

    while (qHead < qTail) {
      const curr = queue[qHead++];
      const cy = (curr / w) | 0;
      const cx = curr - cy * w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (bgCandidate[ni] && !outerBg[ni]) {
            outerBg[ni] = 1;
            queue[qTail++] = ni;
          }
        }
      }
    }

    // Key enclosed background pockets (between legs, spine/arm, mace/torso)
    if (keyEnclosedHoles) {
      const tightThresh = Math.max(18.0, effTol * 0.9);
      const minHolePx = Math.max(6, Math.floor(total * 0.000003));
      const visitedHole = new Uint8Array(total);
      const compBuf = [];

      for (let i = 0; i < total; i++) {
        if (outerBg[i] || visitedHole[i] || dist[i] > tightThresh) continue;
        compBuf.length = 0;
        qHead = 0;
        qTail = 0;
        visitedHole[i] = 1;
        queue[qTail++] = i;
        while (qHead < qTail) {
          const curr = queue[qHead++];
          compBuf.push(curr);
          const cy = (curr / w) | 0;
          const cx = curr - cy * w;
          const neighbors = [
            cx > 0 ? curr - 1 : -1,
            cx + 1 < w ? curr + 1 : -1,
            cy > 0 ? curr - w : -1,
            cy + 1 < h ? curr + w : -1,
          ];
          for (const ni of neighbors) {
            if (ni >= 0 && !outerBg[ni] && !visitedHole[ni] && dist[ni] <= tightThresh) {
              visitedHole[ni] = 1;
              queue[qTail++] = ni;
            }
          }
        }
        if (compBuf.length >= minHolePx) {
          for (const hi of compBuf) outerBg[hi] = 1;
        }
      }
    }

    for (let i = 0; i < total; i++) fgMask[i] = outerBg[i] ? 0 : 1;

    // Multi-pass proportional boundary defringe
    const defringePasses = Math.max(2, Math.round(Math.min(h, w) / 500));
    const haloThresh = effTol * 2.6;
    for (let p = 0; p < defringePasses; p++) {
      const eroded = erode4(fgMask, w, h);
      let changed = false;
      for (let i = 0; i < total; i++) {
        if (fgMask[i] && !eroded[i] && dist[i] <= haloThresh) {
          fgMask[i] = 0;
          changed = true;
        }
      }
      if (!changed) break;
    }

    // Inward nearest-core color decontamination (eliminates anti-aliased white/grey edge halos)
    const coreIters = Math.max(2, Math.round(Math.min(h, w) / 420));
    let interiorCore = fgMask;
    for (let it = 0; it < coreIters; it++) interiorCore = erode4(interiorCore, w, h);

    const nearestSrc = new Int32Array(total).fill(-1);
    qHead = 0;
    qTail = 0;
    for (let i = 0; i < total; i++) {
      if (interiorCore[i] && dist[i] > haloThresh) {
        nearestSrc[i] = i;
        queue[qTail++] = i;
      }
    }
    if (qTail > 0) {
      const maxBandDist = effTol * 3.4;
      while (qHead < qTail) {
        const curr = queue[qHead++];
        const srcIdx = nearestSrc[curr];
        const cy = (curr / w) | 0;
        const cx = curr - cy * w;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const ni = ny * w + nx;
            if (fgMask[ni] && nearestSrc[ni] < 0) {
              nearestSrc[ni] = srcIdx;
              queue[qTail++] = ni;
            }
          }
        }
      }
      for (let i = 0; i < total; i++) {
        if (fgMask[i] && nearestSrc[i] >= 0 && nearestSrc[i] !== i && dist[i] <= maxBandDist) {
          const s = nearestSrc[i] * 4;
          cleaned[i * 4] = cleaned[s];
          cleaned[i * 4 + 1] = cleaned[s + 1];
          cleaned[i * 4 + 2] = cleaned[s + 2];
        }
      }
    }
  }

  // Remove isolated dust specks (< minSpeckArea)
  if (minSpeckArea > 1) {
    const seen = new Uint8Array(total);
    const queue = new Int32Array(total);
    const comp = [];
    for (let i = 0; i < total; i++) {
      if (!fgMask[i] || seen[i]) continue;
      comp.length = 0;
      let qh = 0, qt = 0;
      seen[i] = 1;
      queue[qt++] = i;
      while (qh < qt) {
        const curr = queue[qh++];
        comp.push(curr);
        const cy = (curr / w) | 0;
        const cx = curr - cy * w;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const ni = ny * w + nx;
            if (fgMask[ni] && !seen[ni]) {
              seen[ni] = 1;
              queue[qt++] = ni;
            }
          }
        }
      }
      if (comp.length < minSpeckArea) {
        for (const ci of comp) fgMask[ci] = 0;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    cleaned[i * 4 + 3] = fgMask[i] ? 255 : 0;
  }
  return { fgMask, cleanedRgba: cleaned };
}

function makeSubCompRecord(pixels, w, h) {
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let k = 0; k < pixels.length; k++) {
    const idx = pixels[k];
    const y = (idx / w) | 0;
    const x = idx - y * w;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return {
    pixels,
    area: pixels.length,
    minX,
    maxX,
    minY,
    maxY,
    centroidX: 0.5 * (minX + maxX),
  };
}

function findBestTouchSplitX(rec, w, h, refBodyWidth, refBodyArea, maxValleyRatio = 0.24) {
  const width = rec.maxX - rec.minX + 1;
  if (width < Math.max(32, refBodyWidth * 1.48)) return null;

  const colCounts = new Float32Array(width);
  for (let k = 0; k < rec.pixels.length; k++) {
    const idx = rec.pixels[k];
    const y = (idx / w) | 0;
    const x = idx - y * w;
    colCounts[x - rec.minX]++;
  }
  let peak = 0;
  for (let i = 0; i < width; i++) if (colCounts[i] > peak) peak = colCounts[i];
  if (peak <= 0) return null;

  const smoothed = new Float32Array(width);
  for (let i = 0; i < width; i++) {
    let sum = 0;
    let cnt = 0;
    for (let d = -2; d <= 2; d++) {
      if (i + d >= 0 && i + d < width) {
        sum += colCounts[i + d];
        cnt++;
      }
    }
    smoothed[i] = sum / cnt;
  }

  const lo = Math.max(4, Math.floor(width * 0.25));
  const hi = Math.min(width - 4, Math.floor(width * 0.75));
  if (hi <= lo) return null;

  let bestRel = lo;
  for (let i = lo + 1; i < hi; i++) {
    if (smoothed[i] < smoothed[bestRel]) bestRel = i;
  }
  if (smoothed[bestRel] > Math.max(18.0, peak * maxValleyRatio)) return null;

  let leftPeak = 0;
  for (let i = 0; i < bestRel; i++) if (colCounts[i] > leftPeak) leftPeak = colCounts[i];
  let rightPeak = 0;
  for (let i = bestRel; i < width; i++) if (colCounts[i] > rightPeak) rightPeak = colCounts[i];
  if (leftPeak < peak * 0.65 || rightPeak < peak * 0.65) return null;

  const cutX = rec.minX + bestRel;
  let leftArea = 0;
  for (let i = 0; i < bestRel; i++) leftArea += colCounts[i];
  const rightArea = rec.area - leftArea;
  const minHalfArea = refBodyArea * 0.35;
  if (leftArea < minHalfArea || rightArea < minHalfArea) return null;

  return cutX;
}

export function clusterSpriteMasks(fgMask, w, h, expectedCount) {
  const total = w * h;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  const records = [];

  for (let i = 0; i < total; i++) {
    if (!fgMask[i] || seen[i]) continue;
    const px = [];
    let qh = 0, qt = 0;
    seen[i] = 1;
    queue[qt++] = i;
    while (qh < qt) {
      const curr = queue[qh++];
      px.push(curr);
      const cy = (curr / w) | 0;
      const cx = curr - cy * w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (fgMask[ni] && !seen[ni]) {
            seen[ni] = 1;
            queue[qt++] = ni;
          }
        }
      }
    }
    records.push(makeSubCompRecord(px, w, h));
  }

  if (!records.length) return [];
  records.sort((a, b) => b.area - a.area);
  const topAreas = records.slice(0, Math.min(records.length, expectedCount)).map((r) => r.area);
  const refBodyArea = medianOf(topAreas);
  const primaryThresh = Math.max(64, Math.floor(refBodyArea * 0.24));

  let primaries = [];
  const fragments = [];
  for (const r of records) {
    if (r.area >= primaryThresh) primaries.push(r);
    else fragments.push(r);
  }
  if (!primaries.length) {
    primaries = [records[0]];
    fragments.push(...records.slice(1));
  }
  primaries.sort((a, b) => a.centroidX - b.centroidX);

  // Valley-safe touch splitting (4 invariants — never saws kneeling/prone death corpses!)
  while (primaries.length < expectedCount) {
    const refBodyWidth = medianOf(primaries.map((p) => p.maxX - p.minX + 1)) || 64;
    let bestIdx = -1;
    let bestCutX = null;
    let bestW = 0;
    primaries.forEach((p, idx) => {
      const pw = p.maxX - p.minX + 1;
      const cutX = findBestTouchSplitX(p, w, h, refBodyWidth, refBodyArea, 0.24);
      if (cutX !== null && pw > bestW) {
        bestW = pw;
        bestIdx = idx;
        bestCutX = cutX;
      }
    });
    if (bestIdx < 0 || bestCutX === null) break;
    const target = primaries[bestIdx];
    const leftPx = [];
    const rightPx = [];
    for (let k = 0; k < target.pixels.length; k++) {
      const idx = target.pixels[k];
      const x = idx % w;
      if (x < bestCutX) leftPx.push(idx);
      else rightPx.push(idx);
    }
    if (!leftPx.length || !rightPx.length) break;
    primaries.splice(bestIdx, 1, makeSubCompRecord(leftPx, w, h), makeSubCompRecord(rightPx, w, h));
    primaries.sort((a, b) => a.centroidX - b.centroidX);
  }

  // Merge closest X neighbors if > expectedCount
  while (primaries.length > expectedCount) {
    let minGap = Infinity;
    let mergeI = 0;
    for (let i = 0; i < primaries.length - 1; i++) {
      const gap = primaries[i + 1].centroidX - primaries[i].centroidX;
      if (gap < minGap) {
        minGap = gap;
        mergeI = i;
      }
    }
    const mergedPx = primaries[mergeI].pixels.concat(primaries[mergeI + 1].pixels);
    primaries.splice(mergeI, 2, makeSubCompRecord(mergedPx, w, h));
  }

  // Attach detached accessories/debris via multi-source BFS nearest-boundary wave
  if (fragments.length && primaries.length) {
    if (primaries.length === 1) {
      let combined = primaries[0].pixels.slice();
      for (const f of fragments) combined = combined.concat(f.pixels);
      primaries[0] = makeSubCompRecord(combined, w, h);
    } else {
      const ownerGrid = new Int16Array(total).fill(-1);
      let qh = 0, qt = 0;
      primaries.forEach((p, pIdx) => {
        for (let k = 0; k < p.pixels.length; k++) {
          const idx = p.pixels[k];
          ownerGrid[idx] = pIdx;
          queue[qt++] = idx;
        }
      });
      while (qh < qt) {
        const curr = queue[qh++];
        const own = ownerGrid[curr];
        const cy = (curr / w) | 0;
        const cx = curr - cy * w;
        const nbs = [
          cx > 0 ? curr - 1 : -1,
          cx + 1 < w ? curr + 1 : -1,
          cy > 0 ? curr - w : -1,
          cy + 1 < h ? curr + w : -1,
        ];
        for (const ni of nbs) {
          if (ni >= 0 && ownerGrid[ni] < 0) {
            ownerGrid[ni] = own;
            queue[qt++] = ni;
          }
        }
      }
      for (const frag of fragments) {
        const sampleOwner = ownerGrid[frag.pixels[0]];
        const targetOwner = sampleOwner >= 0 ? sampleOwner : 0;
        const mergedPx = primaries[targetOwner].pixels.concat(frag.pixels);
        primaries[targetOwner] = makeSubCompRecord(mergedPx, w, h);
      }
    }
  }

  primaries.sort((a, b) => a.centroidX - b.centroidX);
  return primaries;
}

function computeTrunkCenterX(opaqueMask, w, h) {
  if (w <= 2 || h <= 4) return w >> 1;
  const y0 = Math.floor(h * 0.35);
  const y1 = Math.max(y0 + 1, Math.floor(h * 0.95));
  let totalWeight = 0;
  let weightedSum = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      if (opaqueMask[y * w + x]) {
        totalWeight++;
        weightedSum += x;
      }
    }
  }
  if (totalWeight <= 0) return w >> 1;
  const weightedCenter = weightedSum / totalWeight;
  const bboxCenter = (w - 1) * 0.5;
  const center = Math.round(0.7 * weightedCenter + 0.3 * bboxCenter);
  return Math.max(1, Math.min(w - 1, center));
}

export function computeSheetReferenceRatio(rgba, w, h, { expectedCount = 5, alphaThreshold = 28, bgTolerance = 36.0 } = {}) {
  const { fgMask } = extractForegroundMask(rgba, w, h, { alphaThreshold, bgTolerance });
  const recs = clusterSpriteMasks(fgMask, w, h, expectedCount);
  if (!recs.length) return 0.58;
  const heights = recs.map((r) => r.maxY - r.minY + 1);
  return medianOf(heights) / h;
}

export function sliceAndScaleSheet(
  rgba,
  w,
  h,
  {
    expectedCount = 5,
    targetHeight = 72,
    referenceHeightRatio = null,
    anchorFirstColumn = false,
    footSinkPx = 3,
    alphaThreshold = 28,
    bgTolerance = 36.0,
    keyEnclosedHoles = true,
  } = {}
) {
  const { fgMask, cleanedRgba } = extractForegroundMask(rgba, w, h, {
    alphaThreshold,
    bgTolerance,
    keyEnclosedHoles,
  });
  const recs = clusterSpriteMasks(fgMask, w, h, expectedCount);
  if (!recs.length) return [];

  let scale;
  if (anchorFirstColumn) {
    const firstH = Math.max(1, recs[0].maxY - recs[0].minY + 1);
    scale = targetHeight / firstH;
  } else if (!referenceHeightRatio || referenceHeightRatio <= 0) {
    const medH = Math.max(1, medianOf(recs.map((r) => r.maxY - r.minY + 1)));
    scale = targetHeight / medH;
  } else {
    scale = targetHeight / Math.max(1, referenceHeightRatio * h);
  }

  const results = [];
  recs.forEach((rec, idx) => {
    const x0 = rec.minX;
    const x1 = rec.maxX + 1;
    const y0 = rec.minY;
    const y1 = rec.maxY + 1;
    const cropW = x1 - x0;
    const cropH = y1 - y0;

    // Mask out pixels belonging to any neighboring component inside overlapping bbox
    const compSet = new Uint8Array(cropW * cropH);
    for (let k = 0; k < rec.pixels.length; k++) {
      const p = rec.pixels[k];
      const py = (p / w) | 0;
      const px = p - py * w;
      compSet[(py - y0) * cropW + (px - x0)] = 1;
    }

    const newW = Math.max(1, Math.round(cropW * scale));
    const newH = Math.max(1, Math.round(cropH * scale));
    const scaledRgba = new Uint8ClampedArray(newW * newH * 4);

    for (let ny = 0; ny < newH; ny++) {
      const sy = Math.min(cropH - 1, Math.floor((ny + 0.5) / scale));
      for (let nx = 0; nx < newW; nx++) {
        const sx = Math.min(cropW - 1, Math.floor((nx + 0.5) / scale));
        if (!compSet[sy * cropW + sx]) continue;
        const srcBase = ((y0 + sy) * w + (x0 + sx)) * 4;
        const dstBase = (ny * newW + nx) * 4;
        scaledRgba[dstBase] = cleanedRgba[srcBase];
        scaledRgba[dstBase + 1] = cleanedRgba[srcBase + 1];
        scaledRgba[dstBase + 2] = cleanedRgba[srcBase + 2];
        scaledRgba[dstBase + 3] = 255;
      }
    }

    // Tight trim transparent edges after nearest-neighbor resample
    let tx0 = newW, tx1 = -1, ty0 = newH, ty1 = -1;
    for (let ny = 0; ny < newH; ny++) {
      for (let nx = 0; nx < newW; nx++) {
        if (scaledRgba[(ny * newW + nx) * 4 + 3] >= alphaThreshold) {
          if (nx < tx0) tx0 = nx;
          if (nx > tx1) tx1 = nx;
          if (ny < ty0) ty0 = ny;
          if (ny > ty1) ty1 = ny;
        }
      }
    }
    if (tx1 < tx0) {
      tx0 = 0; tx1 = newW - 1; ty0 = 0; ty1 = newH - 1;
    }
    const finalW = tx1 - tx0 + 1;
    const finalH = ty1 - ty0 + 1;
    const finalRgba = new Uint8ClampedArray(finalW * finalH * 4);
    const opaqueMask = new Uint8Array(finalW * finalH);
    for (let fy = 0; fy < finalH; fy++) {
      for (let fx = 0; fx < finalW; fx++) {
        const sBase = ((ty0 + fy) * newW + (tx0 + fx)) * 4;
        const dBase = (fy * finalW + fx) * 4;
        finalRgba[dBase] = scaledRgba[sBase];
        finalRgba[dBase + 1] = scaledRgba[sBase + 1];
        finalRgba[dBase + 2] = scaledRgba[sBase + 2];
        finalRgba[dBase + 3] = scaledRgba[sBase + 3];
        if (scaledRgba[sBase + 3] >= alphaThreshold) opaqueMask[fy * finalW + fx] = 1;
      }
    }

    const leftOffset = computeTrunkCenterX(opaqueMask, finalW, finalH);
    const topOffset = Math.max(1, finalH - footSinkPx);

    results.push({
      index: idx,
      width: finalW,
      height: finalH,
      rgba: finalRgba,
      left_offset: leftOffset,
      top_offset: topOffset,
    });
  });
  return results;
}
