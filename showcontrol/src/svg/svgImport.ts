import { v4 as uuidv4 } from 'uuid';
import { Strip, Vec2 } from '../types';
import { defaultEffect } from '../effects/effectTypes';

interface ParsedLine {
  start: Vec2;
  end: Vec2;
  color: number;
  name?: string | undefined;
}

export interface SvgImportResult {
  strips: Strip[];
  size: Vec2;
}

const MAX_LEDS = 200;
const BASE_LED_COUNT = 60;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const parseSvgNumber = (value: string | null, axisBase: number | null): number | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (trimmed.endsWith('%')) {
    if (axisBase === null || !Number.isFinite(axisBase)) return null;
    const numeric = parseFloat(trimmed.slice(0, -1));
    if (!Number.isFinite(numeric)) return null;
    return (numeric / 100) * axisBase;
  }

  const numeric = parseFloat(trimmed);
  if (!Number.isFinite(numeric)) return null;
  return numeric;
};

const parseTransformList = (value: string | null): DOMMatrix | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const transforms: DOMMatrix[] = [];
  const regex = /([a-zA-Z]+)\(([^)]+)\)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(trimmed))) {
    const matchName = match[1];
    const matchParams = match[2];
    if (!matchName || !matchParams) continue;
    const name = matchName.toLowerCase();
    const params = matchParams
      .split(/[\s,]+/)
      .map((part) => parseFloat(part))
      .filter((num) => Number.isFinite(num));

    if (name === 'matrix' && params.length === 6) {
      transforms.push(new DOMMatrix(params));
      continue;
    }

    if (name === 'translate' && params.length >= 1) {
      const [tx, ty = 0] = params;
      transforms.push(new DOMMatrix().translate(tx, ty));
      continue;
    }

    if (name === 'scale' && params.length >= 1) {
      const [sx, sy = sx] = params;
      transforms.push(new DOMMatrix().scale(sx, sy));
      continue;
    }

    if (name === 'rotate' && params.length >= 1) {
      const [angle, cx = 0, cy = 0] = params;
      const matrix = new DOMMatrix().translate(cx, cy).rotate(angle).translate(-cx, -cy);
      transforms.push(matrix);
      continue;
    }

    if (name === 'skewx' && params.length === 1) {
      transforms.push(new DOMMatrix().skewX(params[0]));
      continue;
    }

    if (name === 'skewy' && params.length === 1) {
      transforms.push(new DOMMatrix().skewY(params[0]));
      continue;
    }
  }

  if (transforms.length === 0) {
    try {
      return new DOMMatrix(trimmed);
    } catch {
      return null;
    }
  }

  return transforms.reduce((combined, transform) => transform.multiply(combined), new DOMMatrix());
};

const getAccumulatedTransform = (element: Element): DOMMatrix | null => {
  let current = new DOMMatrix();
  let hasTransform = false;
  let node: Element | null = element;

  while (node) {
    const transform = parseTransformList(node.getAttribute('transform'));
    if (transform) {
      current = transform.multiply(current);
      hasTransform = true;
    }

    if (node.tagName.toLowerCase() === 'svg') {
      break;
    }
    node = node.parentElement;
  }

  return hasTransform ? current : null;
};

const applyTransform = (point: Vec2, transform: DOMMatrix | null): Vec2 => {
  if (!transform) return point;
  const domPoint: DOMPointInit = { x: point.x, y: point.y };
  const { x, y } = transform.transformPoint(domPoint);
  return { x, y };
};

const parseViewBox = (
  value: string | null
): { minX: number; minY: number; width: number; height: number } | null => {
  if (!value) return null;
  const parts = value.trim().split(/\s+|,/).map((part) => parseFloat(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const minX = parts[0];
  const minY = parts[1];
  const width = parts[2];
  const height = parts[3];
  if (minX === undefined || minY === undefined || width === undefined || height === undefined) return null;
  if (width <= 0 || height <= 0) return null;
  return { minX, minY, width, height };
};

const parseStyle = (style: string | null): Record<string, string> => {
  if (!style) return {};
  const entries = style
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [key, ...rest] = part.split(':');
      return [key?.trim().toLowerCase(), rest.join(':').trim()];
    })
    .filter(([key]) => key);
  return Object.fromEntries(entries);
};

const parseRgbChannel = (value: string): number | null => {
  const trimmed = value.trim();
  if (trimmed.endsWith('%')) {
    const numeric = parseFloat(trimmed.slice(0, -1));
    if (!Number.isFinite(numeric)) return null;
    return clamp(Math.round((numeric / 100) * 255), 0, 255);
  }
  const numeric = parseFloat(trimmed);
  if (!Number.isFinite(numeric)) return null;
  return clamp(Math.round(numeric), 0, 255);
};

const parseSvgColor = (value: string | null): number | null => {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') return null;

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const h0 = hex[0];
      const h1 = hex[1];
      const h2 = hex[2];
      if (!h0 || !h1 || !h2) return null;
      const r = parseInt(h0 + h0, 16);
      const g = parseInt(h1 + h1, 16);
      const b = parseInt(h2 + h2, 16);
      if ([r, g, b].some((v) => Number.isNaN(v))) return null;
      return (r << 16) + (g << 8) + b;
    }
    if (hex.length === 6) {
      const numeric = parseInt(hex, 16);
      return Number.isNaN(numeric) ? null : numeric;
    }
  }

  if (trimmed.startsWith('rgb(') || trimmed.startsWith('rgba(')) {
    const openParen = trimmed.indexOf('(');
    const closeParen = trimmed.indexOf(')');
    if (openParen !== -1 && closeParen !== -1) {
      const parts = trimmed.slice(openParen + 1, closeParen).split(',');
      const p0 = parts[0];
      const p1 = parts[1];
      const p2 = parts[2];
      if (p0 && p1 && p2) {
        const r = parseRgbChannel(p0);
        const g = parseRgbChannel(p1);
        const b = parseRgbChannel(p2);
        if (r === null || g === null || b === null) return null;
        return (r << 16) + (g << 8) + b;
      }
    }
  }

  return null;
};

const parseLineElements = (
  svg: SVGSVGElement,
  widthBase: number | null,
  heightBase: number | null
): ParsedLine[] => {
  const lines: ParsedLine[] = [];
  const elements = Array.from(svg.querySelectorAll('line'));

  for (const line of elements) {
    const x1 = parseSvgNumber(line.getAttribute('x1'), widthBase) ?? 0;
    const y1 = parseSvgNumber(line.getAttribute('y1'), heightBase) ?? 0;
    const x2 = parseSvgNumber(line.getAttribute('x2'), widthBase) ?? 0;
    const y2 = parseSvgNumber(line.getAttribute('y2'), heightBase) ?? 0;

    const transform = getAccumulatedTransform(line);
    const start = applyTransform({ x: x1, y: y1 }, transform);
    const end = applyTransform({ x: x2, y: y2 }, transform);
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length <= 0) continue;

    const style = parseStyle(line.getAttribute('style'));
    const strokeValue = line.getAttribute('stroke') ?? style.stroke ?? null;
    const strokeColor = parseSvgColor(strokeValue) ?? defaultEffect.color;
    const name = line.getAttribute('id')?.trim() || undefined;

    lines.push({
      start,
      end,
      color: strokeColor,
      name,
    });
  }

  return lines;
};

export const importSvgLines = (svgText: string): SvgImportResult => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  const parseError = doc.querySelector('parsererror');

  if (!svg || parseError) {
    throw new Error('Invalid SVG file.');
  }

  const viewBox = parseViewBox(svg.getAttribute('viewBox'));
  const widthBase = viewBox?.width ?? parseSvgNumber(svg.getAttribute('width'), null);
  const heightBase = viewBox?.height ?? parseSvgNumber(svg.getAttribute('height'), null);

  const lines = parseLineElements(svg, widthBase ?? null, heightBase ?? null);
  if (lines.length === 0) {
    throw new Error('No line elements found in SVG.');
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const line of lines) {
    minX = Math.min(minX, line.start.x, line.end.x);
    minY = Math.min(minY, line.start.y, line.end.y);
    maxX = Math.max(maxX, line.start.x, line.end.x);
    maxY = Math.max(maxY, line.start.y, line.end.y);
  }

  const boundsWidth = Math.max(maxX - minX, 1);
  const boundsHeight = Math.max(maxY - minY, 1);

  const viewBoxMinX = viewBox?.minX ?? 0;
  const viewBoxMinY = viewBox?.minY ?? 0;
  const viewBoxWidth = viewBox?.width ?? 0;
  const viewBoxHeight = viewBox?.height ?? 0;

  const linesWithinViewBox =
    viewBox &&
    minX >= viewBoxMinX &&
    minY >= viewBoxMinY &&
    maxX <= viewBoxMinX + viewBoxWidth &&
    maxY <= viewBoxMinY + viewBoxHeight;

  const originX = linesWithinViewBox ? viewBoxMinX : minX;
  const originY = linesWithinViewBox ? viewBoxMinY : minY;
  const width = linesWithinViewBox && viewBox ? viewBoxWidth : boundsWidth;
  const height = linesWithinViewBox && viewBox ? viewBoxHeight : boundsHeight;
  const maxDim = Math.max(width, height);

  const strips: Strip[] = lines.map((line) => {
    const start = { x: line.start.x - originX, y: line.start.y - originY };
    const end = { x: line.end.x - originX, y: line.end.y - originY };
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const ledCount = clamp(Math.round((length / maxDim) * BASE_LED_COUNT), 1, MAX_LEDS);

    return {
      id: uuidv4(),
      name: line.name,
      type: 'strip' as const,
      start,
      end,
      ledCount,
      ledSize: 12,
      effect: { ...defaultEffect, color: line.color },
      enabled: true,
    };
  });

  return {
    strips,
    size: { x: width, y: height },
  };
};
